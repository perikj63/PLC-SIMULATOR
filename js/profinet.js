// Profinet-demo: givare med M12-kontakter sitter på en decentral I/O-nod
// (IO-device). Noden skickar ingångarna över Profinet till PLC:n
// (IO-controller), som skickar tillbaka utgångarna. En frekvensomriktare på
// samma Profinet-linje får styrord och börvärde och driver bandmotorn.
// Bara för demo: inga övningar. Ingen byggkedja, fungerar från file://.
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function html(tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  // ------------------------------------------------------------------
  // Signalerna på I/O-noden (port X1–X8, M12) och i frekvensomriktaren.
  // ------------------------------------------------------------------
  const DI = [
    { port: 'X1', name: 'B1_Start', text: 'Givare: pack vid start', addr: 'I10.0', x: 220 },
    { port: 'X2', name: 'B2_Mitt', text: 'Givare: pack i mitten', addr: 'I10.1', x: 610 },
    { port: 'X3', name: 'B3_Slut', text: 'Givare: pack vid slut', addr: 'I10.2', x: 1000 },
    { port: 'X4', name: 'S1_Start', text: 'Tryckknapp Start (NO)', addr: 'I10.3' },
    { port: 'X5', name: 'S2_Stopp', text: 'Tryckknapp Stopp (NC)', addr: 'I10.4' },
  ];
  const DQ = [
    { port: 'X6', name: 'H1_Gron', text: 'Ljuspelare grön', addr: 'Q10.0' },
    { port: 'X7', name: 'H2_Gul', text: 'Ljuspelare gul', addr: 'Q10.1' },
  ];
  const PACK_W = 90, BAND = [120, 1100];

  // Fältet och nätet
  const S = {
    pack: 150,           // batteripackets vänsterkant (px)
    speed: 0,            // motorns ärvärde, -1..1
    belt: 0, angle: 0,
    linkA: true,         // kabeln PLC – I/O-nod
    linkB: true,         // kabeln I/O-nod – frekvensomriktare
    s1: false, s2: false,   // knapparna intryckta
    tele: 0,             // telegrammen: 0 normal, 1 slow motion, 2 paus
    t: 0, animT: 0,      // animT står still när telegrammen är pausade
  };
  // PLC:n
  // waitMs och crawl är inställningarna i programmet, ändras i koden och laddas ner.
  const P = { kor: false, steg: 0, tid: 0, krypa: false, ib: 0, qb: 0, stw1: 0x047e, sp: 0, dir: 0, waitMs: 2000, crawl: 0.4 };
  // Det frekvensomriktaren har fått senast
  const D = { stw1: 0x047e, sp: 0 };

  const etOk = () => S.linkA;                  // I/O-noden nås bara via kabel A
  const g120Ok = () => S.linkA && S.linkB;     // omriktaren sitter efter I/O-noden i linjen
  const over = (x) => S.pack <= x && x <= S.pack + PACK_W;
  // Det som finns på I/O-nodens ingångar, i ordning .0–.4
  const phys = () => [over(DI[0].x), over(DI[1].x), over(DI[2].x), S.s1, !S.s2];
  const bit = (b, n) => !!((b >> n) & 1);
  const toWord = (v) => Math.round(v * 0x4000) & 0xffff;   // 100 % = 16#4000
  const hex = (w) => '16#' + w.toString(16).toUpperCase().padStart(4, '0');
  const bits8 = (b) => [7, 6, 5, 4, 3, 2, 1, 0].map((n) => (bit(b, n) ? 1 : 0)).join('').replace(/^(\d{4})/, '$1 ');

  // ------------------------------------------------------------------
  // En cykel: Profinet för över data, PLC:n kör programmet, omriktaren
  // och bandet följer. Profinet går egentligen var 4:e ms, här varje bild.
  // ------------------------------------------------------------------
  function step(dt) {
    if (S.tele === 2) return;   // paus: allt står still
    S.t += dt;
    S.animT += dt;
    // Ingångar in till PLC:n. Utan förbindelse ser PLC:n 0 (ersättningsvärde).
    P.ib = etOk() ? phys().reduce((b, v, n) => b | (v ? 1 << n : 0), 0) : 0;
    const [b1, b2, b3, s1, s2] = [0, 1, 2, 3, 4].map((n) => bit(P.ib, n));
    const pnOk = etOk() && g120Ok();

    // Programmet
    if (s1 && s2 && pnOk) P.kor = true;
    if (!s2 || !pnOk) P.kor = false;
    const go = (n) => { P.steg = n; P.tid = 0; P.krypa = false; };
    if (!P.kor) { if (P.steg) go(0); }
    else if (P.steg === 0) go(b3 ? 30 : 10);   // står packet redan vid slutet kör det tillbaka först
    P.tid += dt;
    if (P.steg === 10) { if (b2) P.krypa = true; if (b3) go(20); }
    else if (P.steg === 20) { if (P.tid > P.waitMs) go(30); }
    else if (P.steg === 30) { if (b2) P.krypa = true; if (b1) go(40); }
    else if (P.steg === 40) { if (P.tid > P.waitMs) go(10); }
    P.dir = P.steg === 10 ? 1 : P.steg === 30 ? -1 : 0;
    P.sp = toWord(P.dir * (P.krypa ? P.crawl : 1));
    P.stw1 = P.kor ? 0x047f : 0x047e;
    const blink = S.t % 1000 < 500;
    P.qb = (P.kor && P.dir ? 1 : 0) | ((!P.kor || P.steg === 20 || P.steg === 40) && (pnOk || blink) ? 2 : 0);

    // Utgångar ut. Utan förbindelse sätter noden utgångarna till 0.
    S.out = etOk() ? P.qb : 0;
    if (g120Ok()) { D.stw1 = P.stw1; D.sp = P.sp; }
    // Omriktaren: kör bara med styrordet "drift" och förbindelse. Annars
    // kommunikationsfel och den bromsar till stopp.
    const spv = ((D.sp << 16) >> 16) / 0x4000;
    const target = g120Ok() && D.stw1 === 0x047f ? spv : 0;
    const ramp = dt / 700;
    S.speed += Math.max(-ramp, Math.min(ramp, target - S.speed));
    S.pack += S.speed * 260 * dt / 1000;
    S.pack = Math.max(BAND[0] + 5, Math.min(BAND[1] - PACK_W - 5, S.pack));
    S.belt = (S.belt + S.speed * 260 * dt / 1000) % 24;
    S.angle = (S.angle + S.speed * dt * 0.6) % 360;
  }

  // ------------------------------------------------------------------
  // Scenen
  // ------------------------------------------------------------------
  const svg = $('scene');
  const upd = [];
  const tog = (e, cls, f) => upd.push(() => e.classList.toggle(cls, !!f()));
  const defs = el('defs', {}, svg);
  const mg = el('linearGradient', { id: 'metal', x1: 0, y1: 0, x2: 1, y2: 0 }, defs);
  el('stop', { offset: 0, 'stop-color': '#6c757d' }, mg);
  el('stop', { offset: 0.5, 'stop-color': '#e3e7ea' }, mg);
  el('stop', { offset: 1, 'stop-color': '#6c757d' }, mg);

  function led(x, y, label, state, parent) {
    const c = el('circle', { cx: x, cy: y, r: 6, class: 'led2' }, parent || svg);
    el('text', { x: x + 10, y: y + 4, class: 'mono' }, parent || svg, label);
    upd.push(() => c.setAttribute('class', 'led2 ' + state()));
    return c;
  }

  // ---- PLC ----
  el('rect', { x: 40, y: 50, width: 252, height: 200, rx: 8, class: 'box' }, svg);
  el('text', { x: 58, y: 78, class: 'ttl' }, svg, 'PLC');
  el('text', { x: 58, y: 96, class: 'sub' }, svg, 'IO-controller · 192.168.0.1');
  led(66, 120, 'RUN', () => 'ok');
  led(136, 120, 'ERROR', () => (etOk() && g120Ok() ? '' : 'bad'));
  el('text', { x: 58, y: 150, class: 'sub' }, svg, 'Profinet-stationer:');
  const diagA = el('text', { x: 58, y: 172, class: 'diag' }, svg);
  const diagB = el('text', { x: 58, y: 192, class: 'diag' }, svg);
  const diagC = el('text', { x: 58, y: 222, class: 'diag' }, svg);
  upd.push(() => {
    diagA.textContent = etOk() ? '● et200-trp1   OK' : '✖ et200-trp1   svarar inte';
    diagB.textContent = g120Ok() ? '● g120-trp1    OK' : '✖ g120-trp1    svarar inte';
    diagA.setAttribute('class', 'diag' + (etOk() ? '' : ' bad'));
    diagB.setAttribute('class', 'diag' + (g120Ok() ? '' : ' bad'));
    diagC.textContent = etOk() && g120Ok() ? `Steg ${P.steg}${P.kor ? ' · kör' : ' · står'}` : 'Linjen stoppad: Profinet-fel';
    diagC.setAttribute('class', 'diag' + (etOk() && g120Ok() ? '' : ' bad'));
  });
  el('rect', { x: 278, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('text', { x: 266, y: 138, class: 'mono', 'text-anchor': 'middle' }, svg, 'X1 P1');

  // ---- Decentral I/O-nod ----
  const ET = { x0: 440, x1: 760 };
  el('rect', { x: ET.x0, y: 50, width: ET.x1 - ET.x0, height: 200, rx: 8, class: 'box' }, svg);
  el('text', { x: 458, y: 78, class: 'ttl' }, svg, 'Decentral I/O, IP67');
  el('text', { x: 458, y: 96, class: 'sub' }, svg, 'IO-device et200-trp1 · 192.168.0.10');
  el('rect', { x: 430, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('rect', { x: 748, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('text', { x: 470, y: 138, class: 'mono' }, svg, 'P1');
  el('text', { x: 732, y: 138, class: 'mono' }, svg, 'P2');
  el('line', { x1: 452, y1: 110, x2: 748, y2: 110, stroke: '#6c7f92', 'stroke-width': 2, 'stroke-dasharray': '6 5' }, svg);
  el('text', { x: 600, y: 130, class: 'sub', 'text-anchor': 'middle' }, svg, 'inbyggd switch: Profinet går vidare');
  led(470, 160, 'RUN', () => (etOk() ? 'ok' : 'warn'));
  led(540, 160, 'BF', () => (etOk() ? '' : 'bad'));
  el('text', { x: 600, y: 164, class: 'sub' }, svg, 'BF = bussfel');
  const portX = (i) => 474 + i * 38;
  const portOn = (i) => (i < DI.length ? phys()[i] : i < 7 ? bit(S.out, i - DI.length) : false);
  for (let i = 0; i < 8; i++) {
    const x = portX(i);
    const g = el('g', {}, svg);
    el('text', { x, y: 192, class: 'mono', 'text-anchor': 'middle' }, g, 'X' + (i + 1));
    const l = el('circle', { cx: x, cy: 202, r: 4, class: 'm12led' }, g);
    tog(l, 'on', () => portOn(i));
    el('circle', { cx: x, cy: 226, r: 12, class: 'm12' }, g);
    for (const [dx, dy] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) el('circle', { cx: x + dx, cy: 226 + dy, r: 1.8, class: 'm12pin' }, g);
    el('text', { x, y: 246, class: 'sub', 'text-anchor': 'middle', style: 'font-size:10px' }, g, i < 5 ? 'DI' : i < 7 ? 'DQ' : '–');
    const sig = i < 5 ? DI[i] : i < 7 ? DQ[i - 5] : null;
    el('title', {}, g, sig
      ? `${sig.port}: ${sig.text} (%${sig.addr}). M12-uttag. Lysdioden lyser när signalen är 1.`
      : 'X8: ledig port');
  }

  // ---- Frekvensomriktare ----
  el('rect', { x: 920, y: 50, width: 200, height: 200, rx: 8, class: 'box' }, svg);
  el('text', { x: 936, y: 78, class: 'ttl' }, svg, 'Frekvensomriktare');
  el('text', { x: 936, y: 96, class: 'sub' }, svg, 'IO-device g120-trp1 · .0.11');
  el('rect', { x: 910, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('text', { x: 944, y: 138, class: 'mono' }, svg, 'P1');
  el('rect', { x: 980, y: 116, width: 124, height: 34, rx: 3, class: 'lcd' }, svg);
  const lcd = el('text', { x: 1042, y: 139, class: 'lcdtxt', 'text-anchor': 'middle' }, svg, '');
  upd.push(() => {
    lcd.textContent = !g120Ok() ? 'KOMM.FEL' : `${S.speed >= 0.005 ? '▶' : S.speed <= -0.005 ? '◀' : '■'} ${Math.round(Math.abs(S.speed) * 100)} %`;
  });
  led(936, 176, 'RDY', () => (g120Ok() ? 'ok' : 'warn'));
  led(1006, 176, 'BF', () => (g120Ok() ? '' : 'bad'));
  el('text', { x: 936, y: 214, class: 'sub' }, svg, 'Telegram 1: styrord + börvärde');
  el('text', { x: 936, y: 232, class: 'sub' }, svg, 'Motor: 400 V, 3 faser');

  // ---- Profinet-kablar: klicka för att dra ur ----
  function pnCable(x1, x2, key, title) {
    const g = el('g', {}, svg);
    const hit = el('line', { x1, y1: 110, x2, y2: 110, class: 'pnhit', tabindex: 0, role: 'button' }, g);
    const line = el('line', { x1, y1: 110, x2, y2: 110, class: 'pn' }, g);
    el('text', { x: (x1 + x2) / 2, y: 98, class: 'sub', 'text-anchor': 'middle' }, g, 'PROFINET');
    const mx = (x1 + x2) / 2;
    const x = el('g', {}, g);
    el('line', { x1: mx - 9, y1: 101, x2: mx + 9, y2: 119, class: 'xmark' }, x);
    el('line', { x1: mx - 9, y1: 119, x2: mx + 9, y2: 101, class: 'xmark' }, x);
    el('title', {}, hit, title);
    const flip = () => { S[key] = !S[key]; };
    hit.addEventListener('click', flip);
    hit.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); } });
    upd.push(() => {
      line.classList.toggle('lost', !S[key]);
      x.setAttribute('display', S[key] ? 'none' : '');
    });
  }
  pnCable(300, 430, 'linkA', 'Profinet-kabel PLC – I/O-nod. Klicka för att dra ur eller sätta i. Dras den ur tappar PLC:n båda stationerna, eftersom omriktaren sitter efter I/O-noden i linjen.');
  pnCable(770, 910, 'linkB', 'Profinet-kabel I/O-nod – frekvensomriktare. Klicka för att dra ur eller sätta i. Då tappar PLC:n bara omriktaren.');

  // ---- Transportbandet och batteripacket ----
  const BY = 484;   // bandets överkant
  el('rect', { x: BAND[0] - 20, y: BY, width: BAND[1] - BAND[0] + 40, height: 36, rx: 18, fill: '#2b2f33', stroke: '#0f1214', 'stroke-width': 2 }, svg);
  const beltLine = el('line', { x1: BAND[0], y1: BY + 18, x2: BAND[1], y2: BY + 18, stroke: '#6c7680', 'stroke-width': 3, 'stroke-dasharray': '14 10' }, svg);
  for (const x of [BAND[0], BAND[1]]) el('circle', { cx: x, cy: BY + 18, r: 13, fill: '#4a525a', stroke: '#0f1214' }, svg);
  for (const x of [200, 600, 1000]) el('rect', { x: x - 5, y: BY + 36, width: 10, height: 70, fill: '#4a525a' }, svg);
  el('text', { x: BAND[0] - 10, y: BY + 66, class: 'sub' }, svg, 'Transportband TRP');
  upd.push(() => beltLine.setAttribute('stroke-dashoffset', -S.belt));

  const pack = el('g', {}, svg);
  el('rect', { x: 0, y: BY - 42, width: PACK_W, height: 42, rx: 4, fill: '#1f5fa8', stroke: '#0e3b6e', 'stroke-width': 2 }, pack);
  for (let k = 0; k < 6; k++) el('rect', { x: 6 + k * 14, y: BY - 36, width: 10, height: 30, rx: 3, fill: '#4f8fd8', stroke: '#0e3b6e' }, pack);
  el('rect', { x: 10, y: BY - 48, width: 14, height: 6, fill: '#c9ced3' }, pack);
  el('rect', { x: PACK_W - 24, y: BY - 48, width: 14, height: 6, fill: '#c9ced3' }, pack);
  el('rect', { x: 8, y: BY - 27, width: PACK_W - 16, height: 14, rx: 2, fill: '#0e3b6e' }, pack);
  el('text', { x: PACK_W / 2, y: BY - 16, class: 'sub', 'text-anchor': 'middle', style: 'fill:#fff;font-size:10px;font-weight:700' }, pack, 'BATTERIPACK');
  el('title', {}, pack, 'Batteripacket åker på bandet. Givarna B1, B2 och B3 ser när det står under dem.');
  upd.push(() => pack.setAttribute('transform', `translate(${S.pack} 0)`));

  // Motorn
  el('rect', { x: 1124, y: 468, width: 54, height: 48, rx: 6, fill: '#5b6b7b', stroke: '#1b2632', 'stroke-width': 2 }, svg);
  el('circle', { cx: 1151, cy: 492, r: 15, fill: '#2b3742', stroke: '#1b2632' }, svg);
  const rotor = el('g', {}, svg);
  for (let k = 0; k < 3; k++) el('line', { x1: 1151, y1: 492, x2: 1151, y2: 480, stroke: '#ffd23f', 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(${k * 120} 1151 492)` }, rotor);
  el('text', { x: 1151, y: 530, class: 'sub', 'text-anchor': 'middle' }, svg, 'Motor M1');
  upd.push(() => rotor.setAttribute('transform', `rotate(${S.angle} 1151 492)`));
  el('path', { d: 'M 1060 250 L 1060 300 Q 1060 320 1080 320 L 1140 320 Q 1151 320 1151 335 L 1151 468', class: 'motorcable' }, svg);
  el('text', { x: 1160, y: 400, class: 'sub', transform: 'rotate(90 1160 400)' }, svg, 'motorkabel');

  // ---- M12-kablar från givare och knappar till noden ----
  function m12Cable(i, x, y) {
    const px = portX(i);
    const d = `M ${px} 238 C ${px} 320, ${x} ${y - 70}, ${x} ${y}`;
    const c = el('path', { d, class: 'cable' }, svg);
    el('path', { d, class: 'cabletop' }, svg);
    tog(c, 'on', () => portOn(i));
  }

  // Givarna ovanför bandet (M18, optiska)
  DI.slice(0, 3).forEach((s, i) => {
    m12Cable(i, s.x, 388);
    const g = el('g', {}, svg);
    el('rect', { x: s.x - 10, y: 392, width: 20, height: 40, rx: 3, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    el('rect', { x: s.x - 7, y: 384, width: 14, height: 9, rx: 2, fill: '#1b2632' }, g);
    el('rect', { x: s.x - 10, y: 432, width: 20, height: 6, fill: '#f39200' }, g);
    const l = el('circle', { cx: s.x + 6, cy: 400, r: 3, class: 'm12led' }, g);
    tog(l, 'on', () => phys()[i]);
    const beam = el('line', { x1: s.x, y1: 438, x2: s.x, y2: BY, class: 'beam2' }, g);
    tog(beam, 'on', () => phys()[i]);
    upd.push(() => beam.setAttribute('y2', phys()[i] ? BY - 42 : BY));
    el('text', { x: s.x + 16, y: 410, class: 'ttl', style: 'font-size:13px' }, g, s.name.split('_')[0]);
    el('text', { x: s.x + 16, y: 426, class: 'mono' }, g, '%' + s.addr);
    el('title', {}, g, `${s.text}. Optisk givare med M12-kontakt, kopplad till port ${s.port} på I/O-noden.`);
  });

  // Knappdosan: Start (slutande) och Stopp (brytande)
  const box = el('g', {}, svg);
  el('rect', { x: 316, y: 330, width: 120, height: 74, rx: 6, fill: '#e8c400', stroke: '#6b5a00', 'stroke-width': 2 }, box);
  el('text', { x: 376, y: 396, class: 'sub', 'text-anchor': 'middle', fill: '#3a3000', style: 'fill:#3a3000' }, box, 'Knappdosa');
  m12Cable(3, 350, 330);
  m12Cable(4, 402, 330);
  function pbutton(x, color, label, key, title) {
    const g = el('g', { class: 'pbtn', tabindex: 0, role: 'button' }, svg);
    const c = el('circle', { cx: x, cy: 362, r: 17, fill: color, stroke: '#1b2632', 'stroke-width': 2 }, g);
    el('text', { x, y: 366, class: 'mono', 'text-anchor': 'middle', style: 'fill:#fff;font-weight:700' }, g, label);
    el('title', {}, g, title);
    const set = (v) => { S[key] = v; };
    g.addEventListener('pointerdown', (e) => { g.setPointerCapture(e.pointerId); set(true); });
    g.addEventListener('pointerup', () => set(false));
    g.addEventListener('pointercancel', () => set(false));
    g.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } });
    g.addEventListener('keyup', () => set(false));
    upd.push(() => c.setAttribute('transform', S[key] ? `translate(0 2)` : ''));
  }
  pbutton(350, '#2fa84f', 'I', 's1', 'S1 Start (slutande, %I10.3). Tryck för att starta bandet.');
  pbutton(402, '#d6342b', 'O', 's2', 'S2 Stopp (brytande, %I10.4). Ger 1 när den inte är intryckt.');

  // Ljuspelaren
  const tower = el('g', {}, svg);
  el('rect', { x: 836, y: 404, width: 24, height: 26, fill: '#3a4148' }, tower);
  const tg = el('rect', { x: 832, y: 330, width: 32, height: 34, rx: 3, fill: '#174d25', stroke: '#0f1820' }, tower);
  const ty = el('rect', { x: 832, y: 366, width: 32, height: 34, rx: 3, fill: '#5a4a00', stroke: '#0f1820' }, tower);
  el('text', { x: 872, y: 352, class: 'mono' }, tower, 'H1 %Q10.0');
  el('text', { x: 872, y: 388, class: 'mono' }, tower, 'H2 %Q10.1');
  el('title', {}, tower, 'Ljuspelare på I/O-nodens utgångar X6 och X7. Grön: bandet kör. Gul: står eller väntar, blinkar vid Profinet-fel.');
  upd.push(() => {
    tg.setAttribute('fill', bit(S.out, 0) ? '#3ad04f' : '#174d25');
    ty.setAttribute('fill', bit(S.out, 1) ? '#ffcc00' : '#5a4a00');
  });
  m12Cable(5, 842, 430);
  m12Cable(6, 854, 430);

  // ---- M12-kontakten förklarad ----
  // Under bandet, mellan benen, så att den inte skymmer kablarna.
  const inset = el('g', {}, svg);
  const IX = 230, IY = 600;
  el('rect', { x: IX, y: IY, width: 350, height: 84, rx: 8, fill: '#24384d', stroke: '#3d5670' }, inset);
  el('text', { x: IX + 92, y: IY + 20, class: 'ttl', style: 'font-size:13px' }, inset, 'M12-kontakt, 4 poler');
  const cx = IX + 44, cy = IY + 44;
  el('circle', { cx, cy, r: 32, fill: '#1b2632', stroke: '#9aa3ab', 'stroke-width': 3 }, inset);
  const PINS = [[1, '#8b5a2b', 'brun', '+24 V'], [2, '#f4f6f8', 'vit', 'signal 2'], [3, '#2f7ad8', 'blå', '0 V'], [4, '#111', 'svart', 'signal']];
  const pos = [[12, -12], [-12, -12], [-12, 12], [12, 12]];
  PINS.forEach(([n, color, name, what], k) => {
    el('circle', { cx: cx + pos[k][0], cy: cy + pos[k][1], r: 6, fill: color, stroke: '#c9a227', 'stroke-width': 2 }, inset);
    el('text', { x: cx + pos[k][0] * 1.9, y: cy + 4 + pos[k][1] * 1.9, class: 'mono', 'text-anchor': 'middle', style: 'font-size:10px' }, inset, n);
    const lx = IX + 92 + (k % 2) * 128, ly = IY + 40 + Math.floor(k / 2) * 22;
    el('rect', { x: lx, y: ly - 10, width: 12, height: 12, fill: color, stroke: '#9aa3ab' }, inset);
    el('text', { x: lx + 18, y: ly, class: 'mono' }, inset, `${n} ${name} ${what}`);
  });
  el('title', {}, inset, 'M12 är en skruvkontakt som tål vatten och damm (IP67). Givare med 3 trådar använder stift 1 (+24 V), 3 (0 V) och 4 (signal).');

  // ---- Telegrammen på kabeln ----
  // Paket ut (blått, PLC → enheter) och in (grönt, enheter → PLC). De visas
  // långsamt så att de går att se.
  function packet(cls, y) {
    const g = el('g', { class: 'pkt ' + cls }, svg);
    el('rect', { x: -78, y: y - 14, width: 156, height: 28, stroke: '#fff', 'stroke-width': 1.5 }, g);
    const t = el('text', { x: 0, y: y + 5, 'text-anchor': 'middle' }, g, '');
    return { g, t };
  }
  // Ut ovanför kabeln, in under den.
  const pk = { outEt: packet('out', 80), outG: packet('out', 80), inEt: packet('in', 142), inG: packet('in', 142) };
  el('rect', { x: 300, y: 18, width: 16, height: 16, rx: 3, fill: '#2f9bff' }, svg);
  el('text', { x: 322, y: 31, class: 'ttl', style: 'font-size:14px;font-weight:normal' }, svg, 'Ut: PLC → enheterna');
  el('rect', { x: 520, y: 18, width: 16, height: 16, rx: 3, fill: '#22a447' }, svg);
  el('text', { x: 542, y: 31, class: 'ttl', style: 'font-size:14px;font-weight:normal' }, svg, 'In: enheterna → PLC');
  const X = { plc: 300, etA: 430, etB: 770, g: 910 };
  const BREAK_A = (X.plc + X.etA) / 2, BREAK_B = (X.etB + X.g) / 2;
  upd.push(() => {
    const cyc = S.tele ? 4000 : 1400;
    const f = (S.animT % cyc) / cyc;
    const len = X.g - X.plc;
    const show = (p, x, visible, label) => {
      p.g.setAttribute('display', visible ? '' : 'none');
      p.g.setAttribute('transform', `translate(${x} 0)`);
      p.t.textContent = label;
    };
    const spPct = Math.round((((P.sp << 16) >> 16) / 0x4000) * 100);
    if (f < 0.5) {
      const x = X.plc + (f / 0.5) * len;
      show(pk.outEt, Math.min(x, X.etA), x <= X.etA && (S.linkA || x < BREAK_A), 'QB10 ' + bits8(P.qb));
      show(pk.outG, x, (S.linkA || x < BREAK_A) && (S.linkB || x < BREAK_B), `STW1 ${P.stw1.toString(16).toUpperCase().padStart(4, '0')} ${spPct}%`);
      show(pk.inEt, 0, false, '');
      show(pk.inG, 0, false, '');
    } else {
      // Omriktarens paket startar längst bort, nodens vid noden. Båda går mot PLC:n.
      const x = X.g - ((f - 0.5) / 0.5) * len;
      const xe = x - (X.g - X.etA);
      const ib = phys().reduce((b, v, n) => b | (v ? 1 << n : 0), 0);   // det noden skickar
      show(pk.outEt, 0, false, '');
      show(pk.outG, 0, false, '');
      show(pk.inEt, xe, xe >= X.plc && (S.linkA || xe > BREAK_A), 'IB10 ' + bits8(ib));
      show(pk.inG, x, S.linkB && (S.linkA || x > BREAK_A), `Ärvärde ${Math.round(S.speed * 100)}%`);
    }
  });

  // ------------------------------------------------------------------
  // Sidopanelen: telegram, programmet och adresserna
  // ------------------------------------------------------------------
  const spPct = () => Math.round((((P.sp << 16) >> 16) / 0x4000) * 100);
  function renderTele() {
    const t = $('tele');
    t.textContent = '';
    const line = (cls, txt) => { const d = html('div', cls, t); d.innerHTML = txt; };
    if (etOk()) {
      line('', `PLC → et200-trp1: <b>%QB10</b> = ${bits8(P.qb)}`);
      line('in', `et200-trp1 → PLC: <b>%IB10</b> = ${bits8(P.ib)}`);
    } else line('lost', 'et200-trp1: inget svar. Ingångarna är 0 (ersättningsvärde), utgångarna på noden släcks.');
    if (g120Ok()) {
      line('', `PLC → g120-trp1: <b>STW1</b> = ${hex(P.stw1)} (${P.stw1 === 0x047f ? 'kör' : 'stopp'}), <b>börvärde</b> = ${hex(P.sp)} (${spPct()} %)`);
      line('in', `g120-trp1 → PLC: <b>status</b> = ${Math.abs(S.speed) > 0.01 ? 'i drift' : 'klar'}, <b>ärvärde</b> = ${Math.round(S.speed * 100)} %`);
    } else line('lost', 'g120-trp1: inget svar. Omriktaren har kommunikationsfel och bromsar motorn.');
  }

  // Programmet med levande värden. {namn} byts mot taggen: grön när den är
  // TRUE. {namn:v} visar också värdet, för tal. [wait] och [crawl] är
  // rutor där läraren ändrar inställningarna och laddar ner dem.
  const ST = [
    '// Inställningar: ändra och tryck Ladda ner till PLC.',
    '{Vantetid} := T#[wait]s;   // väntan i varje ände',
    '{Krypfart_v} := [crawl] %;   // fart efter mitten',
    '',
    '// Start och stopp. Stopp är brytande (NC).',
    'IF {S1_Start} AND {S2_Stopp} AND {Profinet_OK} THEN {Kor} := TRUE; END_IF;',
    'IF NOT {S2_Stopp} OR NOT {Profinet_OK} THEN {Kor} := FALSE; END_IF;',
    '',
    '// Stegsekvens: fram till B3, vänta, back till B1, vänta.',
    'CASE {Steg:v} OF',
    '  10: IF {B3_Slut} THEN {Steg} := 20; END_IF;   // fram',
    '  20: IF {Tid:v} > {Vantetid} THEN {Steg} := 30; END_IF;',
    '  30: IF {B1_Start} THEN {Steg} := 40; END_IF;  // back',
    '  40: IF {Tid} > {Vantetid} THEN {Steg} := 10; END_IF;',
    'END_CASE;',
    '// Krypfart efter mitten, så att packet inte smäller i stoppet',
    'IF {B2_Mitt} THEN {Krypfart} := TRUE; END_IF;',
    '',
    '// Till frekvensomriktaren över Profinet (telegram 1)',
    'IF {Kor} THEN {STW1} := 16#047F; ELSE {STW1} := 16#047E; END_IF;',
    '{Borvarde} := Riktning * ({Krypfart_v} eller 100 %);  // 100 % = 16#4000',
    '// Just nu: {STW1:v}  {Borvarde:v}',
    '',
    '// Ljuspelaren på I/O-noden',
    '{H1_Gron} := {Kor} AND ({Steg} = 10 OR {Steg} = 30);',
    '{H2_Gul} := NOT {Kor} OR {Steg} = 20 OR {Steg} = 40;',
  ];
  const VALS = {
    S1_Start: () => bit(P.ib, 3), S2_Stopp: () => bit(P.ib, 4), B1_Start: () => bit(P.ib, 0),
    B2_Mitt: () => bit(P.ib, 1), B3_Slut: () => bit(P.ib, 2),
    Profinet_OK: () => etOk() && g120Ok(), Kor: () => P.kor, Krypfart: () => P.krypa,
    H1_Gron: () => bit(P.qb, 0), H2_Gul: () => bit(P.qb, 1),
    Steg: () => String(P.steg), Tid: () => (P.tid / 1000).toFixed(1) + ' s',
    STW1: () => hex(P.stw1), Borvarde: () => `${hex(P.sp)} = ${spPct()} %`,
    Vantetid: () => `T#${P.waitMs / 1000}s`, Krypfart_v: () => `${Math.round(P.crawl * 100)} %`,
  };
  // Rutorna för inställningarna och vad som finns i PLC:n just nu.
  const SET = {
    wait: { min: 0, max: 30, step: 0.5, get: () => P.waitMs / 1000, set: (v) => { P.waitMs = v * 1000; } },
    crawl: { min: 5, max: 100, step: 5, get: () => Math.round(P.crawl * 100), set: (v) => { P.crawl = v / 100; } },
  };
  const inputs = {};
  function pending() { return Object.keys(inputs).some((k) => +inputs[k].value !== SET[k].get()); }
  function showPending() {
    const p = pending();
    $('btnDl').classList.toggle('pending', p);
    $('dlNote').textContent = p ? 'Ändrat, inte nedladdat' : '';
  }
  function download() {
    for (const k in inputs) {
      const s = SET[k];
      const v = Math.max(s.min, Math.min(s.max, +inputs[k].value || 0));
      inputs[k].value = v;
      s.set(v);
    }
    $('btnDl').classList.remove('pending');
    $('dlNote').textContent = S.tele === 2
      ? 'Nedladdat. Tryck ▶ för att köra vidare.'
      : 'Nedladdat. PLC:n kör vidare med de nya värdena.';
  }
  const stUpd = [];
  const pre = $('st');
  for (const line of ST) {
    // Kommentaren i slutet av raden blir grön, taggar i den visas ändå.
    const ci = line.indexOf('//');
    const parent = (i) => (ci >= 0 && i >= ci ? cm : pre);
    let cm = null, pos = 0;
    for (const p of line.split(/(\{\w+(?::v)?\}|\[\w+\])/)) {
      if (ci >= 0 && !cm && pos + p.length > ci) {
        const head = p.slice(0, ci - pos);
        if (head) pre.append(head);
        cm = html('span', 'cm', pre);
        const m0 = /^\{(\w+)(:v)?\}$/.exec(p);
        if (!m0) { cm.append(p.slice(ci - pos)); pos += p.length; continue; }
      }
      const box = /^\[(\w+)\]$/.exec(p);
      if (box) {
        const s = SET[box[1]];
        const inp = html('input', 'tin', parent(pos));
        Object.assign(inp, { type: 'number', min: s.min, max: s.max, step: s.step, value: s.get() });
        inp.setAttribute('aria-label', box[1] === 'wait' ? 'Väntetid i sekunder' : 'Krypfart i procent');
        inp.addEventListener('input', showPending);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') download(); });
        inputs[box[1]] = inp;
        pos += p.length;
        continue;
      }
      const m = /^\{(\w+)(:v)?\}$/.exec(p);
      if (!m) { parent(pos).append(p); pos += p.length; continue; }
      const [, k, showVal] = m;
      const t = html('span', 'tok', parent(pos), `"${k}"`);
      if (showVal) {
        const v = html('span', 'val', parent(pos), '');
        stUpd.push(() => { v.textContent = String(VALS[k]()); });
      }
      stUpd.push(() => { const v = VALS[k](); if (typeof v === 'boolean') t.classList.toggle('on', v); });
      pos += p.length;
    }
    pre.append('\n');
  }

  // Adresserna
  const ROWS = [
    ...DI.map((s, i) => ['et200-trp1', s.port, s.text, '%' + s.addr, () => (bit(P.ib, i) ? 1 : 0)]),
    ...DQ.map((s, i) => ['et200-trp1', s.port, s.text, '%' + s.addr, () => (bit(P.qb, i) ? 1 : 0)]),
    ['g120-trp1', 'Telegram 1', 'Styrord STW1', '%QW20', () => hex(P.stw1)],
    ['g120-trp1', 'Telegram 1', 'Börvärde', '%QW22', () => spPct() + ' %'],
    ['g120-trp1', 'Telegram 1', 'Statusord ZSW1', '%IW20', () => (!g120Ok() ? 'fel' : Math.abs(S.speed) > 0.01 ? 'i drift' : 'klar')],
    ['g120-trp1', 'Telegram 1', 'Ärvärde', '%IW22', () => Math.round(S.speed * 100) + ' %'],
  ];
  const rowUpd = ROWS.map((r) => {
    const tr = html('tr', '', $('tagBody'));
    for (let k = 0; k < 4; k++) html('td', '', tr, r[k]);
    const b = html('span', 'bit', html('td', '', tr), '');
    return () => {
      const v = r[4]();
      b.textContent = v;
      b.classList.toggle('on', v === 1);
    };
  });

  // ------------------------------------------------------------------
  // Knappar och loopen
  // ------------------------------------------------------------------
  // Telegramknappen: normal → slow motion → paus → normal. P pausar direkt.
  const TELE_TXT = ['🐢 Slow motion', '⏸ Paus', '▶ Normal fart'];
  function setTele(m) {
    S.tele = m;
    $('btnSlow').textContent = TELE_TXT[m];
    $('btnSlow').setAttribute('aria-pressed', m > 0);
  }
  $('btnSlow').addEventListener('click', () => setTele((S.tele + 1) % 3));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'p' || e.key === 'P') setTele(S.tele === 2 ? 1 : 2);
  });
  $('btnDl').addEventListener('click', download);
  $('btnReset').addEventListener('click', () => {
    Object.assign(S, { pack: 150, speed: 0, linkA: true, linkB: true, s1: false, s2: false });
    Object.assign(P, { kor: false, steg: 0, tid: 0, krypa: false });
  });

  let last = performance.now(), lastSide = 0;
  function frame(now) {
    const dt = Math.min(now - last, 100);
    last = now;
    step(dt);
    for (const f of upd) f();
    if (now - lastSide > 100) {
      lastSide = now;
      renderTele();
      for (const f of stUpd) f();
      for (const f of rowUpd) f();
    }
    requestAnimationFrame(frame);
  }
  S.out = 0;
  requestAnimationFrame(frame);
})();
