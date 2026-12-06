// Sekvens (GRAPH): en transportbana med motor, startknapp, startgivare B1
// och stoppgivare B2. Banan och PLC:n möts bara via in- och utgångar:
//   in:  Start, B1, B2      ut: Motor, Klar
// Sekvensen har tre steg: 0 Vila, 10 Kör, 20 Framme.
(function () {
  'use strict';
  const { el, st } = window.LAR;
  const $ = (id) => document.getElementById(id);

  // ---- Banan (anläggningen) ----
  const B1_X = 215, B2_X = 690, STOPP_X = 742, BOX_W = 70, FART = 115;   // px och px/s
  const bana = { lada: null, start: false, b2Fel: false };                // lada = lådans mitt i x, eller null
  // ---- PLC:n ----
  const plc = { steg: 0, Motor: false, Klar: false };
  const io = { Start: false, B1: false, B2: false };
  // Tagglistan. Samma adresser som på sidan ST-grunder, där namnen finns på båda.
  const ADR = { Start: '%I0.3', B1: '%I1.0', B2: '%I1.1', Motor: '%Q0.1', Klar: '%Q0.3', steg: '%MW10' };
  let fart = 1, paus = false;                                             // begränsad hastighet och paus

  function givare() {
    io.Start = bana.start;
    io.B1 = bana.lada !== null && Math.abs(bana.lada - B1_X) <= 26;
    io.B2 = !bana.b2Fel && bana.lada !== null && Math.abs(bana.lada - B2_X) <= 26;
  }

  // En PLC-cykel: samma program som visas i ST på sidan.
  function plcCykel() {
    switch (plc.steg) {
      case 0: if (io.Start && io.B1) plc.steg = 10; break;
      case 10: if (io.B2) plc.steg = 20; break;
      case 20: if (!io.B2) plc.steg = 0; break;
    }
    plc.Motor = plc.steg === 10;
    plc.Klar = plc.steg === 20;
  }

  const ST = [
    { t: 'CASE steg OF' },
    { t: '    0:  IF Start AND B1 THEN steg := 10; END_IF;   // Vila: vänta på låda och start', s: 0 },
    { t: '    10: IF B2 THEN steg := 20; END_IF;             // Kör: vänta på stoppgivaren', s: 10 },
    { t: '    20: IF NOT B2 THEN steg := 0; END_IF;          // Framme: vänta på att lådan tas bort', s: 20 },
    { t: 'END_CASE;' },
    { t: '' },
    { t: 'Motor := steg = 10;   // motorn går bara i steg 10', s: 10 },
    { t: 'Klar  := steg = 20;   // lampan lyser bara i steg 20', s: 20 },
  ];

  // ---- Rita banan ----
  const svg = $('bana');
  const BY = 196;                                        // bandets överkant
  el('rect', { x: 0, y: 0, width: 900, height: 300, fill: '#0f2236' }, svg);
  el('line', { x1: 20, y1: 284, x2: 880, y2: 284, stroke: '#3a5068', 'stroke-width': 3 }, svg);
  for (const x of [150, 760]) el('rect', { x, y: BY + 22, width: 10, height: 66, fill: '#5d6a78' }, svg);
  el('rect', { x: 110, y: BY, width: 690, height: 24, rx: 12, fill: '#2f3b47', stroke: '#8a96a3', 'stroke-width': 2 }, svg);
  const band = el('line', { x1: 124, y1: BY + 4, x2: 786, y2: BY + 4, stroke: '#aab6c2', 'stroke-width': 3, 'stroke-dasharray': '14 12' }, svg);
  for (const x of [122, 788]) el('circle', { cx: x, cy: BY + 12, r: 9, fill: '#8a96a3' }, svg);
  el('rect', { x: 792, y: BY - 44, width: 8, height: 46, fill: '#c9d4de' }, svg);          // mekaniskt stopp

  // Motorn
  el('line', { x1: 96, y1: 246, x2: 120, y2: BY + 14, stroke: '#8a96a3', 'stroke-width': 4 }, svg);
  const motor = el('circle', { cx: 78, cy: 250, r: 26, fill: '#1f6fd0', stroke: '#c9d4de', 'stroke-width': 3 }, svg);
  const mvis = el('line', { x1: 78, y1: 250, x2: 78, y2: 228, stroke: '#fff', 'stroke-width': 4, 'stroke-linecap': 'round' }, svg);
  const motorTxt = el('text', { x: 78, y: 296, 'text-anchor': 'middle', fill: '#c9d4de', style: 'font:13px Segoe UI,sans-serif' }, svg, 'Motor');

  // Givarna: en fotocell ovanför bandet
  function ritaGivare(x, namn, text) {
    el('rect', { x: x - 3, y: 60, width: 6, height: 44, fill: '#5d6a78' }, svg);
    el('rect', { x: x - 13, y: 96, width: 26, height: 30, rx: 4, fill: '#f0c040', stroke: '#fff', 'stroke-width': 1.5 }, svg);
    const stråle = el('line', { x1: x, y1: 126, x2: x, y2: BY, stroke: '#ff6b5e', 'stroke-width': 2, 'stroke-dasharray': '4 5' }, svg);
    const led = el('circle', { cx: x, cy: 106, r: 5, fill: '#5d6a78' }, svg);
    el('text', { x, y: 38, 'text-anchor': 'middle', fill: '#fff', style: 'font:700 16px Segoe UI,sans-serif' }, svg, namn);
    const txt = el('text', { x, y: 54, 'text-anchor': 'middle', fill: '#aab6c2', style: 'font:13px Segoe UI,sans-serif' }, svg, text);
    return { led, stråle, txt, text, namn };
  }
  const g1 = ritaGivare(B1_X, 'B1', 'Startgivare');
  const g2 = ritaGivare(B2_X, 'B2', 'Stoppgivare');
  const kryss = el('text', { x: B2_X + 22, y: 118, fill: '#ff6b5e', style: 'font:700 22px Segoe UI,sans-serif', visibility: 'hidden' }, svg, '✖');

  // Lampan Klar
  const lampa = el('circle', { cx: 846, cy: 96, r: 17, fill: '#3a4b5c', stroke: '#c9d4de', 'stroke-width': 3 }, svg);
  const lampTxt = el('text', { x: 836, y: 136, 'text-anchor': 'middle', fill: '#c9d4de', style: 'font:13px Segoe UI,sans-serif' }, svg, 'Lampa Klar');

  // Lådan: klicka på den för att ta bort den
  const lada = el('g', { style: 'cursor:pointer', visibility: 'hidden' }, svg);
  el('rect', { x: 0, y: 0, width: BOX_W, height: 56, rx: 3, fill: '#c98b4a', stroke: '#7a4f22', 'stroke-width': 2 }, lada);
  el('rect', { x: BOX_W / 2 - 6, y: 0, width: 12, height: 56, fill: '#e6c79a' }, lada);
  el('title', {}, lada, 'Klicka för att ta bort lådan');
  lada.addEventListener('click', () => { stoppaDemo(); bana.lada = null; });

  // ---- Rita GRAPH ----
  const graph = $('graph');
  const SX = 60, SW = 130, SH = 56, AX = 214, AW = 206;
  const STEG = [
    { nr: 0, namn: 'Vila', y: 34, akt: ['Motor = 0', 'Klar = 0'] },
    { nr: 10, namn: 'Kör', y: 204, akt: ['Motor = 1', 'bandet går'] },
    { nr: 20, namn: 'Framme', y: 374, akt: ['Klar = 1', 'lampan lyser'] },
  ];
  const TRANS = [
    { efter: 0, y: 147, namn: 'T1', termer: [['Start', () => io.Start], ['AND'], ['B1', () => io.B1]], text: 'låda vid start och startknapp' },
    { efter: 10, y: 317, namn: 'T2', termer: [['B2', () => io.B2]], text: 'lådan framme' },
    { efter: 20, y: 487, namn: 'T3', termer: [['NOT B2', () => !io.B2]], text: 'lådan borttagen' },
  ];
  const mx = SX + SW / 2;
  // Återgången från sista villkoret upp till startsteget
  el('path', { d: `M ${mx} 430 V 540 H 30 V 12 H ${mx} V 30`, class: 'gline' }, graph);
  el('path', { d: `M ${mx - 7} 20 L ${mx} 33 L ${mx + 7} 20 Z`, fill: '#1d2733' }, graph);
  el('text', { x: 18, y: 280, class: 'gs', transform: 'rotate(-90 18 280)', 'text-anchor': 'middle' }, graph, 'tillbaka till startsteget');
  for (let i = 0; i < STEG.length - 1; i++) el('line', { x1: mx, y1: STEG[i].y + SH, x2: mx, y2: STEG[i + 1].y, class: 'gline' }, graph);
  for (const s of STEG) {
    if (s.nr === 0) el('rect', { x: SX - 6, y: s.y - 6, width: SW + 12, height: SH + 12, fill: 'none', stroke: '#1d2733', 'stroke-width': 2 }, graph);
    s.box = el('rect', { x: SX, y: s.y, width: SW, height: SH, class: 'gstep' }, graph);
    el('text', { x: mx, y: s.y + 24, class: 'gt', 'text-anchor': 'middle' }, graph, 'Steg ' + s.nr);
    el('text', { x: mx, y: s.y + 44, class: 'gs', 'text-anchor': 'middle' }, graph, s.namn);
    el('line', { x1: SX + SW, y1: s.y + SH / 2, x2: AX, y2: s.y + SH / 2, class: 'gline' }, graph);
    s.act = el('rect', { x: AX, y: s.y, width: AW, height: SH, class: 'gact' }, graph);
    el('text', { x: AX + 12, y: s.y + 24, class: 'gt' }, graph, s.akt[0]);
    s.sub = el('text', { x: AX + 12, y: s.y + 44, class: 'gs' }, graph, s.akt[1]);
  }
  for (const t of TRANS) {
    t.g = el('g', { class: 'gtrans' }, graph);
    t.bar = el('line', { x1: mx - 26, y1: t.y, x2: mx + 26, y2: t.y, class: 'gbar' }, t.g);
    el('text', { x: mx - 36, y: t.y + 5, class: 'gs', 'text-anchor': 'end' }, t.g, t.namn);
    let x = mx + 40;
    t.spans = t.termer.map(([txt, fn]) => {
      const e = el('text', { x, y: t.y + 1, class: 'gterm' }, t.g, txt);
      x += txt.length * 8.6 + 10;
      return { e, fn };
    });
    el('text', { x: mx + 40, y: t.y + 20, class: 'gs' }, t.g, t.text);
    t.adr = el('text', { x: mx + 40, y: t.y + 37, class: 'sm', visibility: 'hidden' }, t.g,
      t.termer.map(([txt]) => txt.replace(/Start|B1|B2/, (n) => ADR[n])).join(' '));
  }

  // ---- Rita om det som ändras ----
  let rot = 0, dash = 0;
  function rita(dt) {
    if (plc.Motor) { rot += 300 * dt; dash -= FART * dt; }
    mvis.setAttribute('transform', `rotate(${rot} 78 250)`);
    band.setAttribute('stroke-dashoffset', dash);
    motor.setAttribute('fill', plc.Motor ? '#22a447' : '#1f6fd0');
    lada.setAttribute('visibility', bana.lada === null ? 'hidden' : 'visible');
    if (bana.lada !== null) lada.setAttribute('transform', `translate(${bana.lada - BOX_W / 2} ${BY - 56})`);
    g1.led.setAttribute('fill', io.B1 ? '#3ad04f' : '#5d6a78');
    g2.led.setAttribute('fill', io.B2 ? '#3ad04f' : '#5d6a78');
    g2.stråle.setAttribute('visibility', bana.b2Fel ? 'hidden' : 'visible');
    kryss.setAttribute('visibility', bana.b2Fel ? 'visible' : 'hidden');
    lampa.setAttribute('fill', plc.Klar ? '#ffc81a' : '#3a4b5c');
    lampa.setAttribute('style', plc.Klar ? 'filter:drop-shadow(0 0 10px #ffc81a)' : '');

    for (const [id, v] of [['cStart', io.Start], ['cB1', io.B1], ['cB2', io.B2], ['cMotor', plc.Motor], ['cKlar', plc.Klar]]) $(id).classList.toggle('on', v);
    $('btnStart').classList.toggle('on', bana.start);
    $('btnLada').disabled = bana.lada !== null;
    $('btnBort').disabled = bana.lada === null;

    for (const s of STEG) {
      s.box.setAttribute('class', 'gstep' + (plc.steg === s.nr ? ' on' : ''));
      s.act.setAttribute('class', 'gact' + (plc.steg === s.nr ? ' on' : ''));
    }
    for (const t of TRANS) {
      const armed = plc.steg === t.efter;
      t.g.setAttribute('class', 'gtrans' + (armed ? '' : ' sover'));
      t.bar.setAttribute('class', 'gbar' + (armed ? ' armed' : ''));
      for (const { e, fn } of t.spans) e.setAttribute('class', 'gterm' + (fn && armed ? (fn() ? ' ok' : ' no') : ''));
    }

    const env = { Start: io.Start, B1: io.B1, B2: io.B2, Motor: plc.Motor, Klar: plc.Klar, steg: plc.steg };
    const html = ST.map((l) => `<span class="ln${l.s === plc.steg ? ' aktiv' : ''}">${st(l.t, env) || ' '}</span>`).join('');
    if (html !== rita.html) { $('stkod').innerHTML = html; rita.html = html; }

    const [fast, text] = berätta();
    if (text !== rita.text) { $('nu').innerHTML = text; $('nu').classList.toggle('stuck', fast); rita.text = text; }
  }

  // Texten under banan: vilket steg som är aktivt och vad sekvensen väntar på.
  function berätta() {
    const s = (nr, namn) => `<b class="steg">Steg ${nr} ${namn}</b>`;
    if (plc.steg === 0) {
      if (!io.B1 && bana.lada !== null) return [false, `${s(0, 'Vila')} Lådan står inte vid startgivaren B1. Ta bort den och lägg på en ny.`];
      if (!io.B1) return [false, `${s(0, 'Vila')} Motorn står still. Sekvensen väntar på <b>Start AND B1</b>. Lägg på en låda, så blir B1 = 1.`];
      if (!io.Start) return [false, `${s(0, 'Vila')} B1 ser lådan, men det räcker inte. Villkoret är <b>Start AND B1</b>. Tryck START.`];
      return [false, `${s(0, 'Vila')} Villkoret är uppfyllt.`];
    }
    if (plc.steg === 10) {
      if (bana.lada === null) return [true, `${s(10, 'Kör')} <b>Sekvensen har fastnat.</b> Motorn går, men ingen låda kommer fram till B2. Steget väntar på <b>B2</b>, och det blir aldrig 1. Tryck Återställ.`];
      if (bana.lada >= STOPP_X - 1) return [true, `${s(10, 'Kör')} <b>Sekvensen har fastnat.</b> Lådan är framme, men B2 ger 0. Steget väntar på <b>B2</b>, så motorn fortsätter gå. Det aktiva steget och dess villkor visar var felet är: givaren B2.`];
      if (io.Start) return [false, `${s(10, 'Kör')} Motorn går. Att du trycker START nu spelar ingen roll: sekvensen väntar bara på <b>B2</b>.`];
      return [false, `${s(10, 'Kör')} Steget sätter Motor = 1 och bandet går. Sekvensen väntar på <b>B2</b>, stoppgivaren.`];
    }
    return [false, `${s(20, 'Framme')} B2 såg lådan, så steg 10 lämnades och motorn stannade. Lampan Klar lyser. Sekvensen väntar på <b>NOT B2</b>: ta bort lådan.`];
  }

  // ---- Knapparna ----
  const startBtn = $('btnStart');
  const tryck = (v) => { bana.start = v; };
  startBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); stoppaDemo(); tryck(true); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) startBtn.addEventListener(ev, () => { if (!demo) tryck(false); });
  startBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); stoppaDemo(); tryck(true); } });
  startBtn.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') tryck(false); });
  $('btnLada').addEventListener('click', () => { stoppaDemo(); bana.lada = B1_X; });
  $('btnBort').addEventListener('click', () => { stoppaDemo(); bana.lada = null; });
  $('chkFel').addEventListener('change', (e) => { bana.b2Fel = e.target.checked; });
  function nolla() { bana.lada = null; bana.start = false; plc.steg = 0; }
  $('btnNoll').addEventListener('click', () => { stoppaDemo(); nolla(); });

  // Visa hela förloppet: en lista med händelser som spelas upp i tur och ordning.
  let demo = null;
  function stoppaDemo() {
    if (!demo) return;
    demo = null; bana.start = false;
    $('btnDemo').setAttribute('aria-pressed', 'false');
    $('btnDemo').textContent = '▶ Visa hela förloppet';
  }
  $('btnDemo').addEventListener('click', () => {
    if (demo) { stoppaDemo(); return; }
    nolla();
    for (const d of DEMO) d.klar = false;
    demo = { i: 0, t: 0 };
    $('btnDemo').setAttribute('aria-pressed', 'true');
    $('btnDemo').textContent = '■ Stoppa';
  });
  // Varje del: vänta tills villkoret är sant, vänta sedan en stund till, och gör något.
  const DEMO = [
    { paus: 2.5, gör: () => { bana.lada = B1_X; } },
    { paus: 3, gör: () => { bana.start = true; } },
    { paus: 0.6, gör: () => { bana.start = false; } },
    { när: () => plc.steg === 20 || (plc.steg === 10 && bana.lada >= STOPP_X - 1), paus: 4, gör: () => { bana.lada = null; } },
    { paus: 3, gör: () => { if (plc.steg !== 0) nolla(); } },
  ];
  function körDemo(dt) {
    const d = DEMO[demo.i];
    if (d.när && !d.klar) { if (!d.när()) return; d.klar = true; }
    demo.t += dt;
    if (demo.t < d.paus) return;
    d.gör(); d.klar = false; demo.t = 0; demo.i++;
    if (demo.i >= DEMO.length) stoppaDemo();
  }

  // Hastighet och paus: banan, motorn och bandet går långsammare. PLC:n kör som vanligt.
  $('selFart').addEventListener('change', (e) => { fart = Number(e.target.value); });
  fart = Number($('selFart').value);
  $('btnPaus').addEventListener('click', () => {
    paus = !paus;
    $('btnPaus').setAttribute('aria-pressed', String(paus));
    $('btnPaus').textContent = paus ? '▶ Fortsätt' : '⏸ Paus';
  });

  // Visa adresser: vid givarna, motorn och lampan, på signalerna, i GRAPH och i en tagglista vid ST.
  const CHIP = { cStart: 'Start', cB1: 'B1', cB2: 'B2', cMotor: 'Motor', cKlar: 'Klar' };
  let visaAdr = false;
  function sättAdr(v) {
    visaAdr = v;
    document.body.classList.toggle('visa-adr', v);
    $('btnAdr').setAttribute('aria-pressed', String(v));
    $('btnAdr').textContent = v ? 'Dölj adresser' : 'Visa adresser';
    const med = (n) => (v ? `${n} ${ADR[n]}` : n);
    for (const id in CHIP) $(id).textContent = med(CHIP[id]);
    for (const g of [g1, g2]) g.txt.textContent = v ? `${g.text} ${ADR[g.namn]}` : g.text;
    motorTxt.textContent = med('Motor');
    lampTxt.textContent = v ? 'Lampa Klar ' + ADR.Klar : 'Lampa Klar';
    STEG[1].sub.textContent = v ? `${ADR.Motor} · ${STEG[1].akt[1]}` : STEG[1].akt[1];
    STEG[2].sub.textContent = v ? `${ADR.Klar} · ${STEG[2].akt[1]}` : STEG[2].akt[1];
    for (const t of TRANS) t.adr.setAttribute('visibility', v ? 'visible' : 'hidden');
    try { localStorage.setItem('stgrunder.adr', v ? '1' : '0'); } catch (e) { /* utan lagring fungerar sidan ändå */ }
  }
  $('btnAdr').addEventListener('click', () => sättAdr(!visaAdr));
  let sparat = false;
  try { sparat = localStorage.getItem('stgrunder.adr') === '1'; } catch (e) { /* se ovan */ }
  if (sparat) sättAdr(true);

  // ---- Huvudslingan ----
  let last = performance.now();
  function tick(now) {
    const verklig = Math.min(0.1, (now - last) / 1000);
    const dt = paus ? 0 : verklig * fart;                // tiden på banan
    last = now;
    if (demo && !paus) körDemo(verklig);                // pauserna i förloppet går i verklig tid
    if (plc.Motor && bana.lada !== null) bana.lada = Math.min(STOPP_X, bana.lada + FART * dt);
    givare();
    plcCykel();
    rita(dt);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
