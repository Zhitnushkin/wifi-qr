/* Wi-Fi QR — движок карточки: раскладка страницы, превью (canvas), PDF (jsPDF), Word (.docx через JSZip).
   Все размеры в миллиметрах, шрифты в пунктах. Стиль взят из шаблона «шаблон 2.0»:
   Montserrat, текст #1F1F1F, золотой акцент #A8834A, серые подписи #8C8C8C. */
(function (g) {
  'use strict';
  const PT = 25.4 / 72;                 // мм в одном пункте
  const ASC = 0.968, DSC = 0.251;       // метрики Montserrat (typo)
  const LH = 1.25;                      // точная высота строки = размер × 1.25
  const COL = { ink: '#1F1F1F', gold: '#A8834A', gray: '#8C8C8C' };
  const GRID = {
    L: { 1: [1], 2: [2], 3: [3], 4: [2, 2], 5: [3, 2], 6: [3, 3] },
    P: { 1: [1], 2: [1, 1], 3: [1, 1, 1], 4: [2, 2], 5: [2, 2, 1], 6: [2, 2, 2] }
  };
  const SP = { logoAfter: 6, titleAfter: 4, gridBefore: 14, passBefore: 4, qrBefore: 8, rowGap: 16, capBefore: 12 };
  const CAPTION = 'Наведите камеру телефона на QR-код, чтобы подключиться';

  /* ---------- QR ---------- */
  function wifiString(n) {
    const esc = s => String(s).replace(/([\\;,:"])/g, '\\$1');
    const ssid = esc(n.ssid || '');
    if (!n.pass) return 'WIFI:T:nopass;S:' + ssid + ';;';
    return 'WIFI:T:WPA;S:' + ssid + ';P:' + esc(n.pass) + ';;';
  }
  function qrMatrix(text) {
    const q = g.qrcode(0, 'M');
    const prev = g.qrcode.stringToBytes;
    g.qrcode.stringToBytes = g.qrcode.stringToBytesFuncs['UTF-8'];
    try { q.addData(text, 'Byte'); q.make(); } finally { g.qrcode.stringToBytes = prev; }
    const n = q.getModuleCount(), m = [];
    for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c)); m.push(row); }
    return m;
  }
  const QZ = 2; // белая рамка вокруг QR, в модулях (входит в размер картинки)

  /* ---------- раскладка ---------- */
  /* ---------- темы ---------- */
  // Стиль задаёт оформление, палитра — цвета. Классика = вид версии 1.0.
  const STYLES = {
    classic: { name: 'Классика', cardPad: 0, frame: false, tile: false, bar: false, pageBg: false },
    // «Ч/Б печать» (раньше «Рамка», ключ frame сохранён): чёрная плашка с WI-FI, уголки-видоискатель вокруг QR, тонкие разделители
    frame:   { name: 'Ч/Б печать', cardPad: 0, frame: false, tile: false, bar: false, pageBg: false, bw: true },
    night:   { name: 'Ночь',     cardPad: 0, frame: false, tile: true,  bar: true,  pageBg: true }
  };
  const PAL = {
    classic: { bg: '#FFFFFF', ink: '#1F1F1F', accent: '#A8834A', label: '#8C8C8C', card: '#FFFFFF', qr: '#000000' },
    // Рамка — под чёрно-белую печать: только чёрные линии, без заливок
    frame:   { bg: '#FFFFFF', ink: '#000000', accent: '#000000', label: '#000000', card: '#FFFFFF', qr: '#000000' },
    night:   { bg: '#15171C', ink: '#FFFFFF', accent: '#D4AF6A', label: '#9AA0AA', card: '#FFFFFF', qr: '#111111' }
  };
  function lum(hex) {
    const v = [1, 3, 5].map(i => parseInt(hex.substr(i, 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  }
  function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  // st: {orient:'L'|'P', nets:[{ssid,pass}]}; logos: [{w,h,s}] (0–3, s — масштаб); measure(text,bold,pt)->мм
  // theme: {style:'classic'|'frame'|'night', pal:{bg,ink,accent,label,card,qr}}
  function layout(st, logos, measure, theme) {
    theme = theme || { style: 'classic', pal: PAL.classic };
    const S = STYLES[theme.style] || STYLES.classic;
    const P = Object.assign({}, PAL[theme.style] || PAL.classic, theme.pal || {});
    logos = (logos || []).filter(l => l && l.w && l.h).slice(0, 3);
    const L = st.orient !== 'P';
    const nets = st.nets.slice(0, 6);
    const N = Math.max(1, nets.length);
    const pw = L ? 297 : 210, ph = L ? 210 : 297;
    const mx = S.frame ? 18 : 15, my = (L ? 12 : 15) + (S.frame ? 5 : 0);
    const cw = pw - 2 * mx, ch = ph - 2 * my;
    const rows = GRID[L ? 'L' : 'P'][N];
    const maxCols = Math.max.apply(null, rows);
    const cellW = cw / maxCols;
    const small = N >= 4;
    const pad = S.cardPad;

    // логотипы стоят в ряд по центру, одной высоты; слишком широкие ужимаются
    let logoH = 0, logoW = 0, logoWs = [];
    const LGAP = 10;
    if (logos.length) {
      const base = (L ? 22 : 26) * (small ? 0.75 : 1) * (N === 3 && !L ? 0.85 : 1);
      // l.s — размер, выбранный пользователем (1 = обычный, 0.4…2.5)
      const sc = logos.map(l => Math.max(0.4, Math.min(2.5, +l.s || 1)));
      const maxH = L ? 60 : 80, maxAll = cw;
      logoWs = logos.map((l, i) => Math.min((L ? 100 : 90) * sc[i], base * sc[i] * l.w / l.h, maxH * l.w / l.h));
      const hs = logos.map((l, i) => logoWs[i] * l.h / l.w);
      let tot = logoWs.reduce((a, b) => a + b, 0) + LGAP * (logos.length - 1);
      if (tot > maxAll) { const k = (maxAll - LGAP * (logos.length - 1)) / (tot - LGAP * (logos.length - 1)); logoWs = logoWs.map(w => w * k); hs.forEach((h, i) => hs[i] = h * k); tot = maxAll; }
      logoW = tot; logoH = Math.max.apply(null, hs);
      logoWs = logoWs.map((w, i) => ({ w, h: hs[i] }));
    }
    const titlePt = small ? 18 : 20, capPt = 10;
    const fixed = (logoH ? logoH + SP.logoAfter * PT : 0) + titlePt * LH * PT + (SP.titleAfter + SP.gridBefore + SP.capBefore) * PT +
      capPt * LH * PT + (rows.length - 1) * SP.rowGap * PT;
    const availRow = (ch - fixed - 2) / rows.length - 2 * pad;
    const k = 2.2, txt = (SP.passBefore + SP.qrBefore) * PT;
    const qMax = Math.min(cellW - 10 - 2 * pad - (S.tile ? 6 : 0) - (S.bw ? 8 : 0), L ? 80 : 95);
    let F = (availRow - txt) / (2 * LH * PT + k);
    let q = k * F;
    if (q > qMax) { q = qMax; F = (availRow - txt - q) / (2 * LH * PT); }
    F = Math.min(F, L ? 30 : 40, q / k * 1.25);
    F = Math.max(10, Math.floor(F * 2) / 2);
    q = Math.min(q, qMax, availRow - txt - 2 * F * LH * PT);
    q = Math.floor(q * 10) / 10;

    // строки сетей: подбираем размер, чтобы влезло по ширине ячейки
    const lim = cellW - 6 - 2 * pad - (S.bw ? 8 : 0);
    const lines = nets.map(n => {
      const mk = (label, value, empty) => {
        const v = value || empty;
        let fl = Math.round(F * 0.46 * 2) / 2, fv = F;
        const w = () => measure(label + ': ', false, fl) + measure(v, !!value || label === 'Сеть', fv);
        let guard = 0;
        while (w() > lim && fv > 6 && guard++ < 200) { fv -= 0.5; fl = Math.max(5, Math.round(fv * 0.46 * 2) / 2); }
        return { runs: [{ t: label + ': ', pt: fl, bold: false, color: P.label }, { t: v, pt: fv, bold: true, color: value ? P.ink : P.label }], w: w() };
      };
      const nm = mk('Сеть', n.ssid, 'Имя сети'), ps = mk('Пароль', n.pass, 'без пароля');
      if (!n.pass) ps.runs[1].bold = false;
      return { name: nm.runs, pass: ps.runs, tw: Math.max(nm.w, ps.w), qr: qrMatrix(wifiString(n)) };
    });

    const lineH = F * LH * PT;
    const cellH = 2 * lineH + txt + q + 2 * pad;
    const H = fixed + rows.length * cellH;
    let y = my + Math.max(0, (ch - H) / 2);
    const items = [], deco = [];
    if (S.pageBg || P.bg.toUpperCase() !== '#FFFFFF') deco.push({ x: 0, y: 0, w: pw, h: ph, r: 0, fill: P.bg });
    if (S.frame) {
      deco.push({ x: 7, y: 7, w: pw - 14, h: ph - 14, r: 5, stroke: P.accent, lw: 0.8 });
      deco.push({ x: 10, y: 10, w: pw - 20, h: ph - 20, r: 3.5, stroke: P.accent, lw: 0.25 });
    }
    if (logoH) {
      let x = (pw - logoW) / 2;
      logoWs.forEach((d, i) => { items.push({ type: 'logo', i, x, y: y + (logoH - d.h) / 2, w: d.w, h: d.h }); x += d.w + LGAP; });
      y += logoH + SP.logoAfter * PT;
    }
    items.push({ type: 'line', cx: pw / 2, y, h: titlePt * LH * PT, runs: [{ t: 'WI-FI', pt: titlePt, bold: true, color: S.bw ? P.bg : P.accent }] });
    if (S.bw) { const tw0 = measure('WI-FI', true, titlePt) + 18, th0 = titlePt * LH * PT + 1.6; deco.push({ x: pw / 2 - tw0 / 2, y: y - 0.8, w: tw0, h: th0, r: th0 / 2, fill: P.accent }); }
    if (S.bar) deco.push({ x: pw / 2 - 9, y: y + titlePt * LH * PT + 1.2, w: 18, h: 0.9, r: 0.45, fill: P.accent });
    y += titlePt * LH * PT + (SP.titleAfter + SP.gridBefore) * PT;
    let idx = 0;
    const qrBg = S.tile ? P.card : (pad ? P.card : P.bg);
    rows.forEach((n, ri) => {
      const x0 = (pw - n * cellW) / 2;
      for (let c = 0; c < n; c++, idx++) {
        const cx = x0 + cellW * (c + 0.5), l = lines[idx];
        if (pad) {
          const cwid = Math.min(cellW - 6, Math.max(q + 2 * pad + 24, l.tw + 2 * pad + 8));
          deco.push({ x: cx - cwid / 2, y, w: cwid, h: cellH, r: 5, fill: P.card, stroke: P.accent, lw: 0.35 });
        }
        let yy = y + pad;
        items.push({ type: 'line', cx, y: yy, h: lineH, runs: l.name }); yy += lineH + SP.passBefore * PT;
        items.push({ type: 'line', cx, y: yy, h: lineH, runs: l.pass }); yy += lineH + SP.qrBefore * PT;
        if (S.tile) deco.push({ x: cx - q / 2 - 1.5, y: yy - 1.5, w: q + 3, h: q + 3, r: 3, fill: P.card });
        items.push({ type: 'qr', x: cx - q / 2, y: yy, size: q, m: l.qr, net: idx, color: P.qr, bg: qrBg });
        if (S.bw) {
          // уголки «видоискателя» вокруг QR
          const g = 1.2, t = 0.8, a = Math.max(5, q * 0.16), X0 = cx - q / 2 - g, Y0 = yy - g, X1 = cx + q / 2 + g, Y1 = yy + q + g;
          [[X0, Y0, 1, 1], [X1, Y0, -1, 1], [X0, Y1, 1, -1], [X1, Y1, -1, -1]].forEach(([x, y2, dx, dy]) => {
            deco.push({ x: dx > 0 ? x - t : x - a + t, y: dy > 0 ? y2 - t : y2, w: a, h: t, fill: P.accent });
            deco.push({ x: dx > 0 ? x - t : x, y: dy > 0 ? y2 - t : y2 - a + t, w: t, h: a, fill: P.accent });
          });
          if (c > 0) deco.push({ x: x0 + cellW * c - 0.15, y: y + 1, w: 0.3, h: cellH - 2, fill: P.accent });
        }
      }
      if (S.bw && ri < rows.length - 1) deco.push({ x: pw / 2 - cw * 0.3, y: y + cellH + SP.rowGap * PT / 2 - 0.15, w: cw * 0.6, h: 0.3, fill: P.accent });
      y += cellH + (ri < rows.length - 1 ? SP.rowGap * PT : 0);
    });
    y += SP.capBefore * PT;
    items.push({ type: 'line', cx: pw / 2, y, h: capPt * LH * PT, runs: [{ t: CAPTION, pt: capPt, bold: false, color: P.label }] });
    return { L, pw, ph, mx, my, rows, cellW, F, q, lineH, titlePt, capPt, logoW, logoH, LGAP, pad, items, deco, lines, nets, pal: P, qrContrast: contrast(P.qr, qrBg) };
  }

  function rr(c, d, s) {
    const r = Math.min(d.r || 0, d.w / 2, d.h / 2) * s, x = d.x * s, y = d.y * s, w = d.w * s, h = d.h * s;
    c.beginPath();
    if (c.roundRect && r) c.roundRect(x, y, w, h, r); else if (!r) c.rect(x, y, w, h);
    else { c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  }
  function drawDeco(c, model, s) {
    c.fillStyle = '#fff'; c.fillRect(0, 0, model.pw * s, model.ph * s);
    for (const d of model.deco) {
      rr(c, d, s);
      if (d.fill) { c.fillStyle = d.fill; c.fill(); }
      if (d.stroke) { c.strokeStyle = d.stroke; c.lineWidth = d.lw * s; c.stroke(); }
    }
  }

  /* ---------- превью на canvas ---------- */
  const FAM = 'WQ Montserrat';
  function baseOf(it) { const m = Math.max.apply(null, it.runs.map(r => r.pt)) * PT; return it.y + (it.h - (ASC + DSC) * m) / 2 + ASC * m; }
  function drawCanvas(cv, model, logoImgs, pxPerMm) {
    const s = pxPerMm;
    cv.width = Math.round(model.pw * s); cv.height = Math.round(model.ph * s);
    const c = cv.getContext('2d');
    drawDeco(c, model, s);
    for (const it of model.items) {
      if (it.type === 'logo' && logoImgs[it.i]) { c.imageSmoothingQuality = 'high'; c.drawImage(logoImgs[it.i], it.x * s, it.y * s, it.w * s, it.h * s); }
      if (it.type === 'qr') {
        const n = it.m.length, mod = it.size / (n + 2 * QZ);
        c.fillStyle = it.color || '#000';
        for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (it.m[r][k]) {
          const x0 = Math.floor((it.x + (k + QZ) * mod) * s), y0 = Math.floor((it.y + (r + QZ) * mod) * s);
          const x1 = Math.floor((it.x + (k + 1 + QZ) * mod) * s), y1 = Math.floor((it.y + (r + 1 + QZ) * mod) * s);
          c.fillRect(x0, y0, x1 - x0, y1 - y0);
        }
      }
      if (it.type === 'line') {
        const fonts = it.runs.map(r => (r.bold ? '700 ' : '400 ') + (r.pt * PT * s) + 'px "' + FAM + '"');
        const ws = it.runs.map((r, i) => { c.font = fonts[i]; return c.measureText(r.t).width; });
        let x = it.cx * s - ws.reduce((a, b) => a + b, 0) / 2;
        const b = baseOf(it) * s;
        c.textBaseline = 'alphabetic';
        it.runs.forEach((r, i) => { c.font = fonts[i]; c.fillStyle = r.color; c.fillText(r.t, x, b); x += ws[i]; });
      }
    }
  }

  /* ---------- PNG картинка QR (для Word) ---------- */
  function qrPng(m, px, color, bg) {
    const n = m.length, tot = n + 2 * QZ, mod = Math.max(4, Math.ceil((px || 1000) / tot));
    const cv = document.createElement('canvas'); cv.width = cv.height = tot * mod;
    const c = cv.getContext('2d'); c.fillStyle = bg || '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.fillStyle = color || '#000';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (m[r][k]) c.fillRect((k + QZ) * mod, (r + QZ) * mod, mod, mod);
    return new Promise(res => cv.toBlob(b => res(b), 'image/png'));
  }

  /* ---------- PDF ---------- */
  // fonts: {regular: base64, bold: base64}; logos: [{dataUrl, fmt:'PNG'|'JPEG'}]
  function buildPdf(model, fonts, logos) {
    const { jsPDF } = g.jspdf;
    const doc = new jsPDF({ orientation: model.L ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    doc.addFileToVFS('Montserrat-Regular.ttf', fonts.regular); doc.addFont('Montserrat-Regular.ttf', 'Montserrat', 'normal');
    doc.addFileToVFS('Montserrat-Bold.ttf', fonts.bold); doc.addFont('Montserrat-Bold.ttf', 'Montserrat', 'bold');
    doc.setProperties({ title: 'Wi-Fi', creator: 'Wi-Fi QR' });
    for (const d of model.deco) {
      const st = d.fill && d.stroke ? 'FD' : d.fill ? 'F' : 'S';
      if (d.fill) doc.setFillColor(d.fill);
      if (d.stroke) { doc.setDrawColor(d.stroke); doc.setLineWidth(d.lw); }
      if (d.r) doc.roundedRect(d.x, d.y, d.w, d.h, Math.min(d.r, d.w / 2, d.h / 2), Math.min(d.r, d.w / 2, d.h / 2), st); else doc.rect(d.x, d.y, d.w, d.h, st);
    }
    for (const it of model.items) {
      if (it.type === 'logo' && logos[it.i]) doc.addImage(logos[it.i].dataUrl, logos[it.i].fmt, it.x, it.y, it.w, it.h, 'logo' + it.i, 'SLOW');
      if (it.type === 'qr') {
        const n = it.m.length, mod = it.size / (n + 2 * QZ);
        doc.setFillColor(it.color || '#000000');
        for (let r = 0; r < n; r++) {
          let k = 0;
          while (k < n) {
            if (!it.m[r][k]) { k++; continue; }
            let e = k; while (e < n && it.m[r][e]) e++;
            const ov = r < n - 1 ? 0.03 : 0;
            doc.rect(it.x + (k + QZ) * mod, it.y + (r + QZ) * mod, (e - k) * mod, mod + ov, 'F');
            k = e;
          }
        }
      }
      if (it.type === 'line') {
        const ws = it.runs.map(r => { doc.setFont('Montserrat', r.bold ? 'bold' : 'normal'); doc.setFontSize(r.pt); return doc.getTextWidth(r.t); });
        let x = it.cx - ws.reduce((a, b) => a + b, 0) / 2;
        const b = baseOf(it);
        it.runs.forEach((r, i) => { doc.setFont('Montserrat', r.bold ? 'bold' : 'normal'); doc.setFontSize(r.pt); doc.setTextColor(r.color); doc.text(r.t, x, b); x += ws[i]; });
      }
    }
    return doc.output('blob');
  }

  /* ---------- Word (.docx) ---------- */
  const xe = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const tw = mm => Math.round(mm / 25.4 * 1440);
  const emu = mm => Math.round(mm * 36000);
  const FONT_KEYS = { r: '{6E1B8B5A-2C4D-4E8F-9A10-3B5C7D9E1F20}', b: '{A7C3E5F1-9B2D-4C6E-8F01-2D4B6A8C0E13}' };
  function obfuscate(bytes, guid) {
    const hex = guid.replace(/[{}-]/g, ''); const key = [];
    for (let i = 0; i < 16; i++) key.push(parseInt(hex.substr(i * 2, 2), 16));
    key.reverse();
    const out = new Uint8Array(bytes); for (let i = 0; i < 32; i++) out[i] ^= key[i % 16];
    return out;
  }
  function rPr(r) {
    return '<w:rPr><w:rFonts w:ascii="Montserrat" w:hAnsi="Montserrat" w:eastAsia="Montserrat" w:cs="Montserrat"/>' + (r.bold ? '<w:b/><w:bCs/>' : '') +
      '<w:color w:val="' + r.color.slice(1) + '"/><w:sz w:val="' + Math.round(r.pt * 2) + '"/><w:szCs w:val="' + Math.round(r.pt * 2) + '"/></w:rPr>';
  }
  function pText(runs, lineMm, before, after) {
    return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="' + Math.round(before * 20) + '" w:after="' + Math.round(after * 20) + '" w:line="' + tw(lineMm) + '" w:lineRule="exact"/><w:jc w:val="center"/></w:pPr>' +
      runs.map(r => '<w:r>' + rPr(r) + '<w:t xml:space="preserve">' + xe(r.t) + '</w:t></w:r>').join('') + '</w:p>';
  }
  let picId = 1;
  function drawing(rid, wMm, hMm, name) {
    const id = picId++;
    return '<w:r><w:rPr><w:noProof/><w:sz w:val="2"/></w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="' + emu(wMm) + '" cy="' + emu(hMm) + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/>' +
      '<wp:docPr id="' + id + '" name="' + xe(name) + '"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + xe(name) + '"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(wMm) + '" cy="' + emu(hMm) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  }
  function anchorBg(rid, wMm, hMm) {
    const id = picId++;
    return '<w:r><w:rPr><w:noProof/><w:sz w:val="2"/></w:rPr><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="1" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>' +
      '<wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>' +
      '<wp:extent cx="' + emu(wMm) + '" cy="' + emu(hMm) + '"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="' + id + '" name="Фон"/><wp:cNvGraphicFramePr/>' +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:nvPicPr><pic:cNvPr id="' + id + '" name="Фон"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="' + rid + '"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>' +
      '<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="' + emu(wMm) + '" cy="' + emu(hMm) + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>';
  }
  function pImg(rid, wMm, hMm, name, after) {
    return '<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="' + Math.round(after * 20) + '" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>' + drawing(rid, wMm, hMm, name) + '</w:p>';
  }
  // fontsBytes: {regular: Uint8Array, bold: Uint8Array}; logos: [{bytes, ext:'png'|'jpeg'}]
  async function buildDocx(model, fontsBytes, logos) {
    picId = 1;
    const zip = new g.JSZip();
    const rels = [], media = [];
    let rn = 10;
    const addImg = (bytes, ext) => { const rid = 'rId' + (rn++); const fn = 'image' + (media.length + 1) + '.' + ext; media.push({ fn, bytes }); rels.push('<Relationship Id="' + rid + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/' + fn + '"/>'); return rid; };
    let body = '';
    const it = model.items;
    // отступ сверху, чтобы содержимое стояло по центру листа (как в превью и PDF)
    const top = Math.max(0, it[0].y - model.my);
    // фон и украшения темы — одной картинкой за текстом на всю страницу
    let bgRun = '';
    if (model.deco.length) {
      const cv = document.createElement('canvas'), s = 8; // ~200 dpi
      cv.width = Math.round(model.pw * s); cv.height = Math.round(model.ph * s);
      drawDeco(cv.getContext('2d'), model, s);
      const png = new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/png'))).arrayBuffer());
      bgRun = anchorBg(addImg(png, 'png'), model.pw, model.ph);
    }
    if (top > 0.3 || bgRun) body += '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="' + tw(Math.max(top, 0.2)) + '" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>' + bgRun + '</w:p>';
    let i = 0;
    const lg = it.filter(x => x.type === 'logo');
    if (lg.length === 1) { const rid = addImg(logos[0].bytes, logos[0].ext); body += pImg(rid, lg[0].w, lg[0].h, 'Логотип', SP.logoAfter); }
    else if (lg.length > 1) {
      // несколько логотипов: таблица без рамок в одну строку, по центру
      const g = model.LGAP;
      body += '<w:tbl><w:tblPr><w:tblW w:w="' + tw(model.logoW + g) + '" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>' +
        lg.map(x => '<w:gridCol w:w="' + tw(x.w + g) + '"/>').join('') + '</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>' +
        lg.map((x, k) => { const rid = addImg(logos[k].bytes, logos[k].ext); return '<w:tc><w:tcPr><w:tcW w:w="' + tw(x.w + g) + '" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>' + pImg(rid, x.w, x.h, 'Логотип ' + (k + 1), 0) + '</w:tc>'; }).join('') +
        '</w:tr></w:tbl>';
      body += '<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="' + Math.round(SP.logoAfter * 20) + '" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
    }
    i += lg.length;
    body += pText(it[i].runs, it[i].h, 0, SP.titleAfter); i++;
    // таблицы по строкам сетки
    const qrItems = it.filter(x => x.type === 'qr');
    let idx = 0;
    for (let ri = 0; ri < model.rows.length; ri++) {
      const n = model.rows[ri];
      const before = ri === 0 ? SP.gridBefore : SP.rowGap;
      body += '<w:p><w:pPr><w:keepNext/><w:spacing w:before="0" w:after="0" w:line="' + Math.round(before * 20) + '" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';
      const cwTw = tw(model.cellW);
      body += '<w:tbl><w:tblPr><w:tblW w:w="' + cwTw * n + '" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>' +
        '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="' + tw(model.pad) + '" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="' + tw(model.pad) + '" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>';
      for (let c = 0; c < n; c++) body += '<w:gridCol w:w="' + cwTw + '"/>';
      body += '</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>';
      for (let c = 0; c < n; c++, idx++) {
        const l = model.lines[idx], qi = qrItems[idx];
        const png = new Uint8Array(await (await qrPng(l.qr, 1200, qi.color, qi.bg)).arrayBuffer());
        const rid = addImg(png, 'png');
        body += '<w:tc><w:tcPr><w:tcW w:w="' + cwTw + '" w:type="dxa"/></w:tcPr>' +
          pText(l.name, model.lineH, 0, 0) + pText(l.pass, model.lineH, SP.passBefore, 0) +
          '<w:p><w:pPr><w:spacing w:before="' + SP.qrBefore * 20 + '" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="center"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr>' + drawing(rid, qi.size, qi.size, 'QR ' + (idx + 1)) + '</w:p></w:tc>';
      }
      body += '</w:tr></w:tbl>';
    }
    const cap = it[it.length - 1];
    body += pText(cap.runs, cap.h, SP.capBefore, 0);
    const L = model.L;
    const sect = '<w:sectPr><w:pgSz w:w="' + (L ? 16838 : 11906) + '" w:h="' + (L ? 11906 : 16838) + '"' + (L ? ' w:orient="landscape"' : '') + '/>' +
      '<w:pgMar w:top="' + tw(model.my) + '" w:right="' + tw(model.mx) + '" w:bottom="' + tw(model.my) + '" w:left="' + tw(model.mx) + '" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>';
    const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>' + body + sect + '</w:body></w:document>';

    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Wi-Fi</dc:title><dc:creator>Wi-Fi QR</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created></cp:coreProperties>');
    zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>' + rels.join('') + '</Relationships>');
    zip.file('word/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Montserrat" w:hAnsi="Montserrat" w:eastAsia="Montserrat" w:cs="Montserrat"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>');
    zip.file('word/settings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:embedTrueTypeFonts/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>');
    zip.file('word/fontTable.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:font w:name="Montserrat"><w:charset w:val="00"/><w:family w:val="auto"/><w:pitch w:val="variable"/><w:embedRegular r:id="rId1" w:fontKey="' + FONT_KEYS.r + '"/><w:embedBold r:id="rId2" w:fontKey="' + FONT_KEYS.b + '"/></w:font></w:fonts>');
    zip.file('word/_rels/fontTable.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font1.odttf"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="fonts/font2.odttf"/></Relationships>');
    zip.file('word/fonts/font1.odttf', obfuscate(fontsBytes.regular, FONT_KEYS.r));
    zip.file('word/fonts/font2.odttf', obfuscate(fontsBytes.bold, FONT_KEYS.b));
    zip.file('word/document.xml', docXml);
    media.forEach(m => zip.file('word/media/' + m.fn, m.bytes));
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
  }

  g.WQ = { layout, drawCanvas, buildPdf, buildDocx, wifiString, qrMatrix, FAM, PT, STYLES, PAL, contrast };
})(window);
