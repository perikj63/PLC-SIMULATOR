// Illustrationer till quizfrågorna. Varje bild är en liten SVG som visar vad
// frågan handlar om (knappen, givaren, PLC:n, lampan …) utan att avslöja svaret.
// En fråga i quizfragor.js pekar på en bild med bild: 'namn'.
// Bilderna är tänkta för nybörjare: få delar, stora etiketter, samma färger som simulatorn.
(function () {
  'use strict';
  const MÖRK = '#1d2733', GRÅ = '#5d6a78', LJUS = '#c3ccd5', BLÅ = '#1f6fd0', GRÖN = '#22a447', RÖD = '#d23b3b', GUL = '#ffd400', ORANGE = '#e08a00';
  const T = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 15}" font-weight="${o.bold ? 700 : 400}" fill="${o.fill || MÖRK}" text-anchor="${o.anchor || 'middle'}"${o.mono ? ' font-family="Cascadia Mono, Consolas, monospace"' : ''}>${s}</text>`;
  const linje = (d, o = {}) => `<path d="${d}" fill="none" stroke="${o.färg || GRÅ}" stroke-width="${o.bredd || 3}" stroke-linecap="round" stroke-linejoin="round"${o.streck ? ` stroke-dasharray="${o.streck}"` : ''}${o.pil ? ' marker-end="url(#qpil)"' : ''}/>`;
  const fråga = (x, y) => `<circle cx="${x}" cy="${y}" r="15" fill="#fff" stroke="${BLÅ}" stroke-width="2.5"/>` + T(x, y + 6, '?', { size: 19, bold: true, fill: BLÅ });

  // PLC:n med plintar: in till vänster, ut till höger. tänd: vilka lysdioder som lyser.
  function plc(x, y, o = {}) {
    const b = 150, h = o.h || 130;
    let s = `<rect x="${x}" y="${y}" width="${b}" height="${h}" rx="10" fill="#34495e" stroke="${MÖRK}" stroke-width="2"/>`;
    s += `<rect x="${x + 28}" y="${y + 10}" width="${b - 56}" height="${h - 20}" rx="5" fill="#2b3d50"/>`;
    s += T(x + b / 2, y + 34, 'PLC', { size: 18, bold: true, fill: '#fff' });
    if (o.text) s += T(x + b / 2, y + 56, o.text, { size: 12, fill: '#cfd8e1' });
    s += T(x + 14, y + h + 18, 'IN', { size: 13, bold: true, fill: GRÅ }) + T(x + b - 14, y + h + 18, 'UT', { size: 13, bold: true, fill: GRÅ });
    for (let i = 0; i < 3; i++) {
      const yy = y + 30 + i * 34;
      s += `<circle cx="${x + 14}" cy="${yy}" r="6" fill="${o.inTänd && o.inTänd.includes(i) ? GRÖN : '#56636f'}"/>`;
      s += `<circle cx="${x + b - 14}" cy="${yy}" r="6" fill="${o.utTänd && o.utTänd.includes(i) ? GRÖN : '#56636f'}"/>`;
    }
    return s;
  }
  function knapp(x, y, färg, namn) {
    return `<rect x="${x - 26}" y="${y}" width="52" height="22" rx="4" fill="#3a4148"/>` +
      `<rect x="${x - 18}" y="${y - 12}" width="36" height="16" rx="7" fill="${färg}" stroke="${MÖRK}" stroke-width="1.5"/>` +
      (namn ? T(x, y + 42, namn, { bold: true }) : '');
  }
  function lampa(x, y, på, namn) {
    let s = '';
    if (på) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; s += linje(`M${x + Math.cos(a) * 24} ${y + Math.sin(a) * 24}L${x + Math.cos(a) * 32} ${y + Math.sin(a) * 32}`, { färg: GUL, bredd: 3 }); }
    s += `<circle cx="${x}" cy="${y}" r="18" fill="${på ? GUL : '#dfe4e9'}" stroke="${MÖRK}" stroke-width="2"/>`;
    return s + (namn ? T(x, y + 44, namn, { bold: true }) : '');
  }
  function induktiv(x, y, namn) {
    let s = `<rect x="${x}" y="${y - 12}" width="62" height="24" rx="4" fill="${GRÅ}" stroke="${MÖRK}" stroke-width="1.5"/>`;
    for (let k = 1; k < 7; k++) s += `<line x1="${x + k * 8}" y1="${y - 12}" x2="${x + k * 8}" y2="${y + 12}" stroke="#3b4a5a" stroke-width="1.5"/>`;
    s += `<rect x="${x + 62}" y="${y - 10}" width="8" height="20" fill="${ORANGE}"/>`;
    return s + (namn ? T(x + 35, y + 36, namn, { bold: true }) : '');
  }
  function motor(x, y, namn = 'Motor') {
    return `<circle cx="${x}" cy="${y}" r="24" fill="#5b6b7b" stroke="${MÖRK}" stroke-width="2"/>` + T(x, y + 7, 'M', { size: 20, bold: true, fill: '#fff' }) + (namn ? T(x, y + 48, namn, { bold: true }) : '');
  }
  function ventil(x, y) {
    return `<rect x="${x - 34}" y="${y - 16}" width="18" height="32" fill="#3a4148" stroke="${MÖRK}" stroke-width="1.5"/>` +
      `<rect x="${x - 16}" y="${y - 16}" width="50" height="32" fill="#f4f6f8" stroke="${MÖRK}" stroke-width="2"/>` +
      linje(`M${x - 8} ${y + 8}L${x + 26} ${y - 8}`, { färg: MÖRK, bredd: 2 }) +
      T(x - 25, y - 22, 'Y1', { size: 12, fill: GRÅ }) + T(x, y + 40, 'Magnetventil', { bold: true });
  }
  // Ladder: kontakt (slutande eller brytande) och spole
  function kontakt(x, y, namn, brytande, färg = MÖRK) {
    return `<line x1="${x}" y1="${y - 16}" x2="${x}" y2="${y + 16}" stroke="${färg}" stroke-width="3"/>` +
      `<line x1="${x + 18}" y1="${y - 16}" x2="${x + 18}" y2="${y + 16}" stroke="${färg}" stroke-width="3"/>` +
      (brytande ? `<line x1="${x + 22}" y1="${y - 16}" x2="${x - 4}" y2="${y + 16}" stroke="${färg}" stroke-width="2.5"/>` : '') +
      T(x + 9, y - 24, namn, { size: 14, bold: true });
  }
  function spole(x, y, namn) {
    return `<path d="M${x + 6} ${y - 16}Q${x - 4} ${y} ${x + 6} ${y + 16}M${x + 26} ${y - 16}Q${x + 36} ${y} ${x + 26} ${y + 16}" fill="none" stroke="${MÖRK}" stroke-width="3"/>` +
      T(x + 16, y - 24, namn, { size: 14, bold: true });
  }
  const skena = (x, y1, y2) => `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${MÖRK}" stroke-width="5"/>`;
  const tråd = (x1, y, x2) => `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${GRÅ}" stroke-width="3"/>`;

  // Adressen delad i färgade delar med en fråga under varje del
  function adress(bokstav, byte, bit, kort, vald) {
    const delar = [['%', GRÅ], [bokstav, BLÅ], [byte, ORANGE], ['.', GRÅ], [bit, GRÖN]];
    let s = '', x = 60;
    for (const [t, f] of delar) { s += T(x, 92, t, { size: 56, bold: true, fill: f, mono: true }); x += t === '.' ? 30 : 40; }
    s += fråga(100, 140) + fråga(140, 140) + fråga(210, 140);
    s += linje('M100 104V122', { färg: BLÅ, bredd: 2 }) + linje('M140 104V122', { färg: ORANGE, bredd: 2 }) + linje('M210 104V122', { färg: GRÖN, bredd: 2 });
    // Ett kort med åtta lysdioder, .0 till .7
    s += `<rect x="300" y="36" width="230" height="110" rx="8" fill="#34495e" stroke="${MÖRK}" stroke-width="2"/>`;
    s += T(415, 60, kort, { size: 14, bold: true, fill: '#fff' });
    for (let k = 0; k < 8; k++) {
      const cx = 322 + k * 27;
      s += `<circle cx="${cx}" cy="92" r="8" fill="${k === vald ? GRÖN : '#56636f'}"/>` + T(cx, 124, '.' + k, { size: 13, fill: '#cfd8e1', mono: true });
    }
    return s;
  }

  const BILDER = {
    cykel: () =>
      knapp(60, 92, GRÖN, 'Knapp') + linje('M90 100H180', { pil: true }) + plc(185, 35) +
      linje('M335 100H425', { pil: true }) + lampa(470, 100, true, 'Lampa') +
      `<path d="M245 150 a 25 14 0 1 0 50 0" fill="none" stroke="${GUL}" stroke-width="3" marker-end="url(#qpilgul)"/>` +
      T(260, 206, 'om och om igen, många gånger per sekund', { size: 13, fill: GRÅ }),
    givare: () =>
      induktiv(40, 100, 'Induktiv givare') + linje('M110 100H190', { färg: MÖRK, bredd: 4 }) + fråga(205, 100) +
      plc(250, 35) + T(250 + 75, 200, 'Var ska kabeln in?', { size: 13, fill: GRÅ }),
    styrdon: () =>
      plc(40, 35) + fråga(240, 100) + linje('M255 92L280 70H346M255 108L280 125H436', { färg: MÖRK, bredd: 3 }) +
      motor(370, 70) + ventil(470, 125) + T(300, 206, 'Ska motorn och ventilen sitta på IN eller UT?', { size: 13, fill: GRÅ }),
    'adress-i': () => adress('I', '0', '2', 'Ingångskort', 2),
    'adress-q': () => adress('Q', '0', '3', 'Utgångskort', 3),
    och: () =>
      skena(30, 50, 140) + tråd(30, 95, 80) + kontakt(80, 95, 'Start') + tråd(98, 95, 210) + kontakt(210, 95, 'Metall') + tråd(228, 95, 330) +
      spole(330, 95, 'Lampa') + tråd(362, 95, 420) + skena(420, 50, 140) +
      T(225, 176, 'OCH: kontakterna sitter efter varandra', { size: 14, fill: GRÅ }),
    eller: () =>
      skena(30, 40, 170) + tråd(30, 80, 100) + kontakt(100, 80, 'Start') + tråd(118, 80, 220) +
      linje('M60 80V140H100', { färg: GRÅ }) + kontakt(100, 140, 'Låda') + linje('M118 140H220V80', { färg: GRÅ }) +
      tråd(220, 80, 300) + spole(300, 80, 'Lampa') + tråd(332, 80, 400) + skena(400, 40, 170) +
      T(215, 196, 'ELLER: kontakterna sitter bredvid varandra', { size: 14, fill: GRÅ }),
    sjalvhallning: () =>
      skena(30, 40, 170) + tråd(30, 80, 90) + kontakt(90, 80, 'Start') + tråd(108, 80, 200) +
      linje('M60 80V140H90', { färg: GRÅ }) + kontakt(90, 140, 'Motor', false, BLÅ) + linje('M108 140H200V80', { färg: GRÅ }) +
      tråd(200, 80, 260) + kontakt(260, 80, 'Stopp') + tråd(278, 80, 360) + spole(360, 80, 'Motor') + tråd(392, 80, 450) + skena(450, 40, 170) +
      T(99, 196, 'Motorns egen kontakt', { size: 13, fill: BLÅ, bold: true }),
    nc: () =>
      knapp(70, 92, RÖD, 'Stopp') + linje('M100 100H200', { färg: MÖRK, bredd: 4 }) +
      `<g transform="translate(210 100)"><path d="M0 -14L10 0L0 14" fill="none" stroke="${RÖD}" stroke-width="3"/><path d="M22 -14L12 0L22 14" fill="none" stroke="${RÖD}" stroke-width="3"/></g>` +
      T(222, 140, 'Kabeln går av', { size: 13, fill: RÖD, bold: true }) +
      linje('M240 100H330', { färg: MÖRK, bredd: 4 }) + plc(335, 35, { text: 'Ingång %I0.1' }) +
      T(160, 196, 'Brytande knapp (NC): ger 1 när ingen trycker', { size: 13, fill: GRÅ }),
    stop: () =>
      plc(40, 35, { text: 'Läge: STOP' }) +
      `<rect x="88" y="132" width="54" height="22" rx="11" fill="${RÖD}"/>` + T(115, 148, 'STOP', { size: 12, bold: true, fill: '#fff' }) +
      linje('M190 48H362M190 105H356M190 162H362', { färg: MÖRK, bredd: 3 }) + fråga(275, 78) +
      lampa(380, 48, false) + motor(380, 105, '') + lampa(380, 162, false) +
      T(418, 53, 'Lampa', { bold: true, anchor: 'start' }) + T(418, 110, 'Motor', { bold: true, anchor: 'start' }) + T(418, 167, 'Lampa', { bold: true, anchor: 'start' }),
  };

  // Ritar bilden som SVG-text. Pilspetsar finns i varje bild, så att bilderna kan stå var som helst.
  function bild(namn, beskrivning) {
    const f = BILDER[namn];
    if (!f) return '';
    return `<svg viewBox="0 0 560 210" role="img" aria-label="${beskrivning.replace(/"/g, '&quot;')}" font-family="Segoe UI, Arial, sans-serif">` +
      `<defs><marker id="qpil" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L10 5L0 10z" fill="${GRÅ}"/></marker>` +
      `<marker id="qpilgul" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10z" fill="${GUL}"/></marker></defs>` +
      f() + '</svg>';
  }
  window.QUIZBILD = bild;
})();
