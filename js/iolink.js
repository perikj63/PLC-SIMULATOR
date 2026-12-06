// IO-Link-demo: en vattentank med smarta givare. Givarna pratar IO-Link med
// en IO-Link-master över vanliga M12-kablar (stift 4, C/Q). Mastern sitter på
// Profinet och skickar alla värden till PLC:n. Samma port på mastern kan också
// vara en vanlig digital in- eller utgång (SIO-läge).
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
  const bit = (b, n) => !!((b >> n) & 1);
  const bits8 = (b) => [7, 6, 5, 4, 3, 2, 1, 0].map((n) => (bit(b, n) ? 1 : 0)).join('').replace(/^(\d{4})/, '$1 ');
  const sv = (v, d) => v.toFixed(d).replace('.', ',');   // decimalkomma
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ------------------------------------------------------------------
  // Portarna på IO-Link-mastern. iol = IO-Link, di/dq = vanlig 0/1 (SIO).
  // ------------------------------------------------------------------
  const PORTS = [
    { port: 'X1', mode: 'dq', id: 'pump', text: 'Pump M1', addr: '%Q70.0' },
    { port: 'X2', mode: 'dq', id: 'heat', text: 'Värmeelement E1', addr: '%Q70.1' },
    { port: 'X3', mode: 'iol', id: 'level', text: 'Nivågivare B1 (radar)', addr: '%IW68' },
    { port: 'X4', mode: 'di', id: 'float', text: 'Nivåvakt B4 (överfyllning)', addr: '%I74.0' },
    { port: 'X5', mode: 'iol', id: 'temp', text: 'Temperaturgivare B2', addr: '%IW70' },
    { port: 'X6', mode: 'iol', id: 'flow', text: 'Flödesgivare B3', addr: '%IW72' },
    { port: 'X7', mode: 'di', id: 'auto', text: 'Omkopplare S1 Auto', addr: '%I74.1' },
    { port: 'X8', mode: 'iol', id: 'tower', text: 'Ljuspelare P1', addr: '%QW68' },
  ];
  const MODE_TXT = { iol: 'IO-Link', di: 'DI', dq: 'DQ' };
  const CAP = 50, H_MM = 600;          // tanken: 50 liter, 600 mm hög
  const PUMP_LPM = 60, TAP = [0, 20, 40];
  const FLOAT = 0.92;                  // nivåvakten sitter på 92 %

  // Fältet: tanken, kablarna och enheterna
  const S = {
    V: 15, T: 16,        // liter och °C
    tap: 1, total: 0,    // tappkranen (index i TAP) och tappat totalt
    auto: true,          // S1
    link: true,          // Profinet-kabeln PLC – master
    plug: PORTS.map(() => true),
    boot: PORTS.map(() => 0),   // ms kvar tills en nyss isatt IO-Link-enhet är igång
    lvl: 180,            // nivågivarens filtrerade värde, mm
    pumpAng: 0,
    tele: 0,             // telegrammen: 0 normal, 1 slow motion, 2 paus
    t: 0, animT: 0,
    out: { pump: false, heat: false, bar: null, alarm: false },   // det som når enheterna
  };
  const dev = { damp: 1 };   // parametern som ligger i nivågivaren
  const DS = { damp: 1 };    // mastern kopia av den (data storage)
  // PLC:n. start, stop och temp är inställningarna i programmet.
  const P = { niva: 0, tmp: 0, flode: 0, ib74: 0, pqi: 0, pump: false, heat: false, bar: 0, alarm: false, start: 40, stop: 80, temp: 40 };

  const iolOk = (i) => S.plug[i] && S.boot[i] <= 0;
  const flow = () => (S.V > 0.05 ? TAP[S.tap] : 0);
  const floatPhys = () => S.V / CAP >= FLOAT;
  const qb70 = () => (P.pump ? 1 : 0) | (P.heat ? 2 : 0);
  // Vad som finns på portens stift 4 just nu (för lysdioden och kabeln)
  const sioVal = (i) => ({ pump: S.out.pump, heat: S.out.heat, float: floatPhys(), auto: S.auto })[PORTS[i].id];

  // ------------------------------------------------------------------
  // Händelser
  // ------------------------------------------------------------------
  const logEl = $('log');
  function log(msg, cls) {
    const li = html('li', cls || '');
    const s = Math.floor(S.t / 1000);
    html('time', '', li, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    li.append(msg);
    logEl.prepend(li);
    while (logEl.children.length > 10) logEl.lastChild.remove();
  }
  function togglePlug(i) {
    const p = PORTS[i];
    S.plug[i] = !S.plug[i];
    if (!S.plug[i]) {
      S.boot[i] = 0;
      if (p.id === 'level') dev.damp = 0;   // nästa givare kommer med fabriksinställningen
      log(`${p.port}: ${p.text} borta. Mastern sätter PQI-biten till 0 och skickar en händelse till PLC:n.` +
        (p.id === 'level' ? ' Sätt i kabeln igen, så blir det som att byta till en ny givare.' : ''), 'bad');
    } else {
      S.boot[i] = 1500;
      log(`${p.port}: enhet hittad. Mastern väcker den och startar IO-Link (COM3, 230 kbit/s).`);
    }
  }
  function booted(i) {
    const p = PORTS[i];
    if (p.id === 'level') {
      dev.damp = DS.damp;
      log(`X3: ny nivågivare av samma typ (Vendor-ID och Device-ID stämmer). Mastern skriver tillbaka parametern från data storage: dämpning ${sv(DS.damp, 1)} s. Ingen behöver ställa in något.`, 'ok');
    } else log(`${p.port}: ${p.text} igång. Processdata giltig, PQI = 1.`, 'ok');
  }
  function toggleLink() {
    S.link = !S.link;
    if (S.link) log('Profinet: mastern svarar igen. PLC:n får riktiga värden.', 'ok');
    else log('Profinet: mastern svarar inte. PLC:n får 0 som ersättningsvärden, och mastern stänger av sina utgångar.', 'bad');
  }

  // ------------------------------------------------------------------
  // En cykel: mastern läser givarna, Profinet för över, PLC:n kör
  // programmet, utgångarna går ut och tanken följer.
  // ------------------------------------------------------------------
  const E = { float: false };
  function step(dt) {
    if (S.tele === 2) return;   // paus: allt står still
    S.t += dt;
    S.animT += dt;
    const s = dt / 1000;
    S.boot.forEach((b, i) => { if (b > 0) { S.boot[i] -= dt; if (S.boot[i] <= 0) booted(i); } });

    // In till PLC:n. Utan Profinet ser PLC:n 0 (ersättningsvärde).
    if (S.link) {
      P.pqi = PORTS.reduce((b, p, i) => b | ((p.mode !== 'iol' || iolOk(i)) ? 1 << i : 0), 0);
      P.niva = iolOk(2) ? Math.round(S.lvl) : 0;
      P.tmp = iolOk(4) ? Math.round(S.T * 10) : 0;
      P.flode = iolOk(5) ? Math.round(flow() * 10) : 0;
      P.ib74 = (floatPhys() ? 1 : 0) | (S.auto ? 2 : 0);
    } else Object.assign(P, { pqi: 0, niva: 0, tmp: 0, flode: 0, ib74: 0 });

    // Programmet
    const pct = P.niva / 6, t = P.tmp / 10;
    const ok = bit(P.pqi, 2) && bit(P.pqi, 4);
    const fl = bit(P.ib74, 0), auto = bit(P.ib74, 1);
    if (auto && ok && pct < P.start) P.pump = true;
    if (!auto || !ok || pct > P.stop || fl) P.pump = false;
    if (t < P.temp - 1) P.heat = true;
    if (t > P.temp + 1) P.heat = false;
    if (!auto || !ok || pct < 20) P.heat = false;
    P.bar = Math.round(clamp(pct, 0, 100));
    P.alarm = !ok || fl;
    if (fl && !E.float) log('Nivåvakt B4 (X4) löste ut. PLC:n stoppar pumpen.', 'bad');
    E.float = fl;

    // Ut. Utan Profinet stänger mastern av utgångarna och ljuspelaren får ingen data.
    S.out.pump = S.link && P.pump;
    S.out.heat = S.link && P.heat;
    S.out.bar = S.link && iolOk(7) ? P.bar : null;
    S.out.alarm = P.alarm;

    // Tanken
    const qin = S.out.pump ? PUMP_LPM / 60 : 0;
    const qout = flow() / 60;
    S.V = clamp(S.V + (qin - qout) * s, 0, CAP);
    S.total += qout * s;
    if (S.V > 1) {
      S.T += (qin * s / S.V) * (10 - S.T);         // kallt vatten in, 10 °C
      if (S.out.heat) S.T += 45 * s / S.V;         // värmen, långsammare med mer vatten
    }
    S.T = Math.min(95, S.T - 0.01 * (S.T - 18) * s);   // förluster till rummet
    if (S.out.pump) S.pumpAng = (S.pumpAng + dt * 0.8) % 360;

    // Nivågivaren: vågor på ytan när pumpen går eller kranen är öppen.
    // Dämpningen (parametern i givaren) filtrerar bort dem.
    const a = (S.out.pump ? 7 : 0) + (flow() ? 3 : 0);
    const raw = S.V / CAP * H_MM + a * (Math.sin(S.t * 0.013) + 0.5 * Math.sin(S.t * 0.031));
    S.lvl += (raw - S.lvl) * (dev.damp > 0 ? Math.min(1, s / dev.damp) : 1);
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

  function led(x, y, label, state) {
    const c = el('circle', { cx: x, cy: y, r: 6, class: 'led2' }, svg);
    el('text', { x: x + 10, y: y + 4, class: 'mono' }, svg, label);
    upd.push(() => c.setAttribute('class', 'led2 ' + state()));
  }
  // Klickbar grupp, även med tangentbordet
  function clickable(g, title, fn) {
    g.setAttribute('class', 'click');
    g.setAttribute('tabindex', 0);
    g.setAttribute('role', 'button');
    el('title', {}, g, title);
    g.addEventListener('click', fn);
    g.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fn(); } });
  }
  // En liten display på en smart givare
  function display(x, y, w, text) {
    el('rect', { x, y, width: w, height: 18, rx: 2, class: 'disp' }, svg);
    const t = el('text', { x: x + w / 2, y: y + 13, class: 'disptxt', 'text-anchor': 'middle' }, svg, '');
    upd.push(() => { t.textContent = text(); });
  }
  const devText = (i, f) => () => (!S.plug[i] ? '' : S.boot[i] > 0 ? '…' : f());

  // ---- PLC ----
  el('rect', { x: 30, y: 50, width: 220, height: 200, rx: 8, class: 'box' }, svg);
  el('text', { x: 48, y: 78, class: 'ttl' }, svg, 'PLC');
  el('text', { x: 48, y: 96, class: 'sub' }, svg, 'IO-controller · 192.168.0.1');
  led(56, 120, 'RUN', () => 'ok');
  led(126, 120, 'ERROR', () => (S.link && !P.alarm ? '' : 'bad'));
  const diag = [150, 172, 194, 222].map((y) => el('text', { x: 48, y, class: 'diag' }, svg));
  upd.push(() => {
    diag[0].textContent = S.link ? '● iolm-tank   OK' : '✖ iolm-tank   svarar inte';
    diag[0].setAttribute('class', 'diag' + (S.link ? '' : ' bad'));
    diag[1].textContent = `Pump ${P.pump ? 'PÅ' : 'av'} · Värme ${P.heat ? 'PÅ' : 'av'}`;
    diag[2].textContent = `Nivå ${P.bar} % · ${sv(P.tmp / 10, 1)} °C`;
    const ok = bit(P.pqi, 2) && bit(P.pqi, 4);
    diag[3].textContent = !S.link ? 'Profinet-fel' : !ok ? 'Larm: givare saknas' : bit(P.ib74, 0) ? 'Larm: nivåvakt' : !bit(P.ib74, 1) ? 'S1 i läge 0' : 'Auto';
    diag[3].setAttribute('class', 'diag' + (P.alarm || !S.link ? ' bad' : ''));
  });
  el('rect', { x: 236, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('text', { x: 226, y: 138, class: 'mono', 'text-anchor': 'middle' }, svg, 'X1 P1');

  // ---- IO-Link-master ----
  el('rect', { x: 460, y: 50, width: 480, height: 200, rx: 8, class: 'box' }, svg);
  el('text', { x: 482, y: 78, class: 'ttl' }, svg, 'IO-Link-master, IP67');
  el('text', { x: 482, y: 96, class: 'sub' }, svg, 'IO-device iolm-tank · 192.168.0.20');
  el('rect', { x: 448, y: 100, width: 22, height: 20, rx: 3, class: 'port' }, svg);
  el('text', { x: 482, y: 138, class: 'mono' }, svg, 'P1');
  led(530, 134, 'RUN', () => (S.link ? 'ok' : 'warn'));
  led(600, 134, 'BF', () => (S.link ? '' : 'bad'));
  el('text', { x: 660, y: 126, class: 'sub' }, svg, '8 portar, klass A. Varje port är');
  el('text', { x: 660, y: 142, class: 'sub' }, svg, 'IO-Link eller vanlig DI/DQ (SIO).');
  const portX = (i) => 500 + i * 58;
  for (let i = 0; i < 8; i++) {
    const x = portX(i), p = PORTS[i];
    const g = el('g', {}, svg);
    el('text', { x, y: 176, class: 'mono', 'text-anchor': 'middle' }, g, p.port);
    const l = el('circle', { cx: x, cy: 190, r: 4, class: 'm12led' }, g);
    upd.push(() => {
      const st = p.mode !== 'iol' ? (sioVal(i) ? 'on' : '') : !S.plug[i] ? 'err' : S.boot[i] > 0 ? 'boot' : 'iol';
      l.setAttribute('class', 'm12led ' + st);
    });
    el('circle', { cx: x, cy: 214, r: 12, class: 'm12' }, g);
    for (const [dx, dy] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) el('circle', { cx: x + dx, cy: 214 + dy, r: 1.8, class: 'm12pin' }, g);
    el('text', { x, y: 162, class: 'sub', 'text-anchor': 'middle', style: 'font-size:10px' + (p.mode === 'iol' ? ';fill:#c9b3ff;font-weight:700' : '') }, g, MODE_TXT[p.mode]);
    el('title', {}, g, `${p.port}: ${p.text}, ${p.mode === 'iol' ? 'IO-Link' : 'vanlig ' + MODE_TXT[p.mode] + ' (SIO)'}. ` +
      (p.mode === 'iol' ? 'Lysdioden blinkar grönt när IO-Link pratar, rött när enheten saknas.' : 'Lysdioden lyser gult när signalen är 1.'));
  }

  // ---- Profinet-kabeln ----
  {
    const g = el('g', {}, svg);
    const hit = el('line', { x1: 258, y1: 110, x2: 448, y2: 110, class: 'pnhit', tabindex: 0, role: 'button' }, g);
    const line = el('line', { x1: 258, y1: 110, x2: 448, y2: 110, class: 'pn' }, g);
    el('text', { x: 353, y: 98, class: 'sub', 'text-anchor': 'middle' }, g, 'PROFINET');
    const xg = el('g', {}, g);
    el('line', { x1: 344, y1: 101, x2: 362, y2: 119, class: 'xmark' }, xg);
    el('line', { x1: 344, y1: 119, x2: 362, y2: 101, class: 'xmark' }, xg);
    el('title', {}, hit, 'Profinet-kabel PLC – IO-Link-master. Klicka för att dra ur eller sätta i.');
    hit.addEventListener('click', toggleLink);
    hit.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleLink(); } });
    upd.push(() => { line.classList.toggle('lost', !S.link); xg.setAttribute('display', S.link ? 'none' : ''); });
  }

  // ---- Rör och tank ----
  const TK = { x0: 480, x1: 720, top: 380, bot: 650 };
  const wy = () => 644 - (S.V / CAP) * 250;   // vattenytan
  el('path', { d: 'M 20 610 L 278 610', class: 'pipe' }, svg);
  el('path', { d: 'M 20 610 L 278 610', class: 'pipein' }, svg);
  el('path', { d: 'M 322 610 L 360 610 L 360 300 L 520 300 L 520 392', class: 'pipe' }, svg);
  el('path', { d: 'M 322 610 L 360 610 L 360 300 L 520 300 L 520 392', class: 'pipein' }, svg);
  el('text', { x: 24, y: 636, class: 'sub' }, svg, 'Kallvatten in, 10 °C');
  el('path', { d: 'M 720 638 L 990 638 L 990 664', class: 'pipe' }, svg);
  el('path', { d: 'M 720 638 L 990 638 L 990 664', class: 'pipein' }, svg);

  const water = el('rect', { x: TK.x0 + 4, width: TK.x1 - TK.x0 - 8, class: 'water' }, svg);
  const inStream = el('rect', { x: 516, y: 392, width: 8, class: 'stream' }, svg);
  upd.push(() => {
    const y = wy();
    water.setAttribute('y', y);
    water.setAttribute('height', 644 - y);
    inStream.setAttribute('height', Math.max(0, y - 392));
    inStream.setAttribute('display', S.out.pump ? '' : 'none');
  });
  el('rect', { x: TK.x0, y: TK.top, width: TK.x1 - TK.x0, height: TK.bot - TK.top, rx: 6, class: 'tank' }, svg);
  el('text', { x: 540, y: 420, class: 'sub' }, svg, 'Tank 50 l');
  // Start- och stoppnivån från programmet, så att man ser var pumpen slår om
  const markS = el('line', { x1: 660, x2: 716, class: 'mark' }, svg);
  const markP = el('line', { x1: 660, x2: 716, class: 'mark' }, svg);
  const markSt = el('text', { x: 656, class: 'marktxt', 'text-anchor': 'end' }, svg, '');
  const markPt = el('text', { x: 656, class: 'marktxt', 'text-anchor': 'end' }, svg, '');
  upd.push(() => {
    const y1 = 644 - P.start * 2.5, y2 = 644 - P.stop * 2.5;
    for (const [m, t, y, txt] of [[markS, markSt, y1, `start ${P.start} %`], [markP, markPt, y2, `stopp ${P.stop} %`]]) {
      m.setAttribute('y1', y); m.setAttribute('y2', y);
      t.setAttribute('y', y + 4); t.textContent = txt;
    }
  });

  // ---- M12-kablar från portarna. IO-Link-kablarna går att dra ur. ----
  const PATHS = [
    'M 500 226 C 500 380, 300 420, 300 584',
    'M 558 226 C 558 320, 440 300, 440 420 L 440 600 Q 440 612 452 612',
    'M 616 226 C 616 290, 600 280, 600 318',
    'M 674 226 C 674 290, 680 290, 680 334',
    'M 732 226 C 732 330, 762 400, 762 578',
    'M 790 226 C 790 400, 845 450, 845 594',
    'M 848 226 C 848 400, 1040 400, 1040 518',
    'M 906 226 C 906 420, 1180 360, 1180 560 L 1180 630 Q 1180 642 1168 642 L 1150 642',
  ];
  const cablePath = [];
  PATHS.forEach((d, i) => {
    const p = PORTS[i];
    const g = el('g', {}, svg);
    if (p.mode === 'iol') {
      const hit = el('path', { d, class: 'cablehit', tabindex: 0, role: 'button' }, g);
      el('title', {}, hit, `M12-kabel till ${p.text} (IO-Link på stift 4). Klicka för att dra ur eller sätta i.`);
      hit.addEventListener('click', () => togglePlug(i));
      hit.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePlug(i); } });
    }
    const c = el('path', { d, class: 'cable' + (p.mode === 'iol' ? ' iol' : '') }, g);
    el('path', { d, class: 'cabletop' }, g);
    cablePath[i] = c;
    if (p.mode === 'iol') tog(c, 'lost', () => !S.plug[i]);
    else tog(c, 'on', () => sioVal(i));
  });

  // ---- X1 pumpen ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 284, y: 570, width: 32, height: 18, rx: 3, fill: '#5b6b7b', stroke: '#1b2632' }, g);
    el('circle', { cx: 300, cy: 610, r: 23, fill: '#5b6b7b', stroke: '#1b2632', 'stroke-width': 2 }, g);
    el('circle', { cx: 300, cy: 610, r: 14, fill: '#2b3742' }, g);
    const rotor = el('g', {}, g);
    for (let k = 0; k < 3; k++) el('line', { x1: 300, y1: 610, x2: 300, y2: 598, stroke: '#ffd23f', 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(${k * 120} 300 610)` }, rotor);
    upd.push(() => rotor.setAttribute('transform', `rotate(${S.pumpAng} 300 610)`));
    el('text', { x: 300, y: 652, class: 'ttl', style: 'font-size:13px', 'text-anchor': 'middle' }, g, 'M1 Pump');
    el('text', { x: 300, y: 668, class: 'mono', 'text-anchor': 'middle' }, g, '%Q70.0 · 60 l/min');
    el('title', {}, g, 'Pump M1 på X1, vanlig digital utgång (SIO). I verkligheten styr utgången en kontaktor.');
  }

  // ---- X2 värmeelementet ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 452, y: 598, width: 28, height: 28, rx: 3, fill: '#5b6b7b', stroke: '#1b2632' }, g);
    let d = 'M 480 618 L 498 618';
    for (let x = 498, k = 0; x < 640; x += 10, k++) d += ` L ${x + 10} ${k % 2 ? 622 : 638}`;
    d += ' L 650 630';
    const h = el('path', { d, class: 'heater' }, g);
    tog(h, 'on', () => S.out.heat);
    el('text', { x: 470, y: 670, class: 'ttl', style: 'font-size:13px', 'text-anchor': 'middle' }, g, 'E1 Värme');
    el('text', { x: 470, y: 686, class: 'mono', 'text-anchor': 'middle' }, g, '%Q70.1');
    el('title', {}, g, 'Värmeelement E1 på X2, vanlig digital utgång (SIO), via kontaktor.');
  }

  // ---- X3 nivågivaren (radar, IO-Link) ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 570, y: 318, width: 60, height: 54, rx: 5, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    el('rect', { x: 586, y: 372, width: 28, height: 10, fill: '#8c98a4' }, g);
    el('path', { d: 'M 590 382 L 584 398 L 616 398 L 610 382 Z', fill: '#4a525a' }, g);
    el('title', {}, g, 'Nivågivare B1 på X3: radar som mäter avståndet till ytan. Skickar nivån i mm över IO-Link. Dämpningen är en parameter i givaren.');
    display(574, 346, 52, devText(2, () => `${Math.round(S.lvl)} mm`));
    el('text', { x: 600, y: 336, class: 'mono', 'text-anchor': 'middle', style: 'fill:#1b2632;font-weight:700' }, g, 'B1');
    const b1 = el('line', { x1: 594, y1: 398, x2: 590, class: 'radar' }, svg);
    const b2 = el('line', { x1: 606, y1: 398, x2: 610, class: 'radar' }, svg);
    upd.push(() => {
      for (const b of [b1, b2]) { b.setAttribute('y2', wy()); b.setAttribute('display', iolOk(2) ? '' : 'none'); }
      b1.setAttribute('stroke-dashoffset', -S.animT / 30);
      b2.setAttribute('stroke-dashoffset', -S.animT / 30);
    });
  }

  // ---- X4 nivåvakten (vibrationsgaffel, SIO) ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 668, y: 334, width: 24, height: 38, rx: 4, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    el('rect', { x: 674, y: 372, width: 12, height: 8, fill: '#8c98a4' }, g);
    const y = 644 - FLOAT * 250;
    el('rect', { x: 678, y: 380, width: 4, height: y - 380, fill: '#9aa3ab' }, g);
    el('rect', { x: 675, y: y - 4, width: 3, height: 10, fill: '#c9ced3' }, g);
    el('rect', { x: 682, y: y - 4, width: 3, height: 10, fill: '#c9ced3' }, g);
    const l = el('circle', { cx: 680, cy: 344, r: 3, class: 'm12led' }, g);
    tog(l, 'on', floatPhys);
    el('text', { x: 696, y: 352, class: 'ttl', style: 'font-size:13px' }, g, 'B4');
    el('title', {}, g, 'Nivåvakt B4 på X4, vanlig digital ingång (SIO). Gaffeln känner när vattnet når 92 %. Skydd mot överfyllning.');
  }

  // ---- X5 temperaturgivaren (IO-Link) ----
  {
    const g = el('g', {}, svg);
    el('line', { x1: 650, y1: 618, x2: 722, y2: 618, stroke: '#c9ced3', 'stroke-width': 5, 'stroke-linecap': 'round' }, g);
    el('rect', { x: 720, y: 608, width: 16, height: 18, fill: '#8c98a4' }, g);
    el('rect', { x: 734, y: 578, width: 56, height: 42, rx: 5, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    display(738, 598, 48, devText(4, () => `${S.T.toFixed(1)}°C`));
    el('text', { x: 762, y: 592, class: 'mono', 'text-anchor': 'middle', style: 'fill:#1b2632;font-weight:700' }, g, 'B2');
    el('title', {}, g, 'Temperaturgivare B2 på X5: skickar temperaturen i tiondels grader över IO-Link (412 = 41,2 °C).');
  }

  // ---- X6 flödesgivaren (IO-Link) och tappkranen ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 822, y: 624, width: 46, height: 28, rx: 4, fill: '#5b6b7b', stroke: '#1b2632' }, g);
    el('rect', { x: 812, y: 594, width: 66, height: 30, rx: 5, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    display(816, 602, 58, devText(5, () => `${flow().toFixed(1)} l/m`));
    el('text', { x: 845, y: 676, class: 'ttl', style: 'font-size:13px', 'text-anchor': 'middle' }, g, 'B3 Flöde');
    el('title', {}, g, 'Flödesgivare B3 på X6: mäter hur mycket vatten som tappas, i tiondels liter per minut, över IO-Link.');

    const v = el('g', {}, svg);
    el('path', { d: 'M 916 626 L 916 650 L 944 626 L 944 650 Z', fill: '#c0392b', stroke: '#1b2632', class: 'hl' }, v);
    el('line', { x1: 930, y1: 638, x2: 930, y2: 616, stroke: '#1b2632', 'stroke-width': 3 }, v);
    const handle = el('rect', { x: 908, y: 610, width: 44, height: 8, rx: 3, fill: '#d6342b', stroke: '#1b2632', class: 'hl' }, v);
    const vt = el('text', { x: 930, y: 676, class: 'ttl', style: 'font-size:13px', 'text-anchor': 'middle' }, v, '');
    clickable(v, 'Tappkran: klicka för att tappa 0, 20 eller 40 liter per minut.', () => {
      S.tap = (S.tap + 1) % TAP.length;
      log(`Tappkranen: ${TAP[S.tap]} l/min.`);
    });
    upd.push(() => {
      // Spaken längs röret = öppen, tvärs = stängd
      handle.setAttribute('transform', `rotate(${[90, 45, 0][S.tap]} 930 614)`);
      vt.textContent = `Kran ${TAP[S.tap]} l/min`;
    });
    const out = el('rect', { x: 985, y: 664, width: 10, height: 26, class: 'stream' }, svg);
    upd.push(() => out.setAttribute('display', flow() ? '' : 'none'));
  }

  // ---- X7 omkopplaren S1 ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 1004, y: 518, width: 72, height: 74, rx: 6, fill: '#e8c400', stroke: '#6b5a00', 'stroke-width': 2, class: 'hl' }, g);
    el('text', { x: 1012, y: 536, class: 'mono', style: 'fill:#3a3000;font-weight:700' }, g, '0');
    el('text', { x: 1068, y: 536, class: 'mono', 'text-anchor': 'end', style: 'fill:#3a3000;font-weight:700' }, g, 'AUTO');
    el('circle', { cx: 1040, cy: 562, r: 18, fill: '#1b2632' }, g);
    const knob = el('rect', { x: 1036, y: 544, width: 8, height: 36, rx: 3, fill: '#d0d5da' }, g);
    el('text', { x: 1040, y: 608, class: 'ttl', style: 'font-size:13px', 'text-anchor': 'middle' }, g, 'S1 %I74.1');
    clickable(g, 'Omkopplare S1 på X7, vanlig digital ingång (SIO). Klicka för att växla mellan 0 och AUTO.', () => {
      S.auto = !S.auto;
      log(S.auto ? 'S1 i AUTO.' : 'S1 i 0: PLC:n stänger av pumpen och värmen.');
    });
    upd.push(() => knob.setAttribute('transform', `rotate(${S.auto ? 45 : -45} 1040 562)`));
  }

  // ---- X8 ljuspelaren (IO-Link): stapel med nivån, rött vid larm ----
  {
    const g = el('g', {}, svg);
    el('rect', { x: 1126, y: 470, width: 8, height: 172, fill: '#4a525a' }, g);
    el('rect', { x: 1100, y: 640, width: 60, height: 10, rx: 2, fill: '#4a525a' }, g);
    el('rect', { x: 1108, y: 322, width: 44, height: 10, rx: 4, fill: '#3a4148' }, g);
    const seg = [];
    for (let k = 0; k < 5; k++) seg.push(el('rect', { x: 1110, y: 442 - k * 28, width: 40, height: 26, rx: 2, stroke: '#0f1820' }, g));
    el('text', { x: 1100, y: 310, class: 'ttl', style: 'font-size:13px' }, g, 'P1 %QW68');
    el('title', {}, g, 'Ljuspelare P1 på X8, IO-Link. PLC:n skickar nivån i procent, och pelaren visar den som en stapel. Det översta fältet blinkar rött vid larm.');
    upd.push(() => {
      const b = S.out.bar;
      const blink = S.t % 800 < 400;
      seg.forEach((r, k) => {
        let c = '#2a3540';
        if (b !== null && b >= k * 20 + 10) c = '#2f9bff';
        if (k === 4 && b !== null && S.out.alarm) c = blink ? '#ff3b30' : '#5a1a16';
        r.setAttribute('fill', c);
      });
    });
  }

  // ---- IO-Link i M12-kontakten ----
  {
    const g = el('g', {}, svg);
    const IX = 20, IY = 300;
    el('rect', { x: IX, y: IY, width: 300, height: 190, rx: 8, fill: '#24384d', stroke: '#3d5670' }, g);
    el('text', { x: IX + 14, y: IY + 22, class: 'ttl', style: 'font-size:13px' }, g, 'IO-Link i M12-kontakten');
    const cx = IX + 50, cy = IY + 66;
    el('circle', { cx, cy, r: 30, fill: '#1b2632', stroke: '#9aa3ab', 'stroke-width': 3 }, g);
    const PINS = [[1, '#8b5a2b', 'brun +24 V'], [2, '#f4f6f8', 'vit DI/DQ (extra)'], [3, '#2f7ad8', 'blå 0 V'], [4, '#111', 'svart C/Q: IO-Link']];
    const pos = [[11, -11], [-11, -11], [-11, 11], [11, 11]];
    PINS.forEach(([n, color, what], k) => {
      el('circle', { cx: cx + pos[k][0], cy: cy + pos[k][1], r: 6, fill: color, stroke: n === 4 ? '#c9b3ff' : '#c9a227', 'stroke-width': 2 }, g);
      const ly = IY + 46 + k * 16;
      el('text', { x: IX + 96, y: ly, class: 'mono', style: n === 4 ? 'fill:#c9b3ff;font-weight:700' : '' }, g, `${n} ${what}`);
    });
    [
      'Samma 3-trådiga kabel som en vanlig givare,',
      'men digital: värden, status, inställningar',
      'och larm. Ingen analog signal som störs.',
      'Max 20 m · 230 kbit/s (COM3) · ca 2 ms',
    ].forEach((t, k) => el('text', { x: IX + 14, y: IY + 124 + k * 17, class: 'sub' }, g, t));
    el('title', {}, g, 'I SIO-läge är stift 4 en vanlig digital signal. I IO-Link-läge pratar mastern och givaren digitalt på samma stift.');
  }

  // ---- Telegrammen ----
  // Profinet: paket ut (blått) och in (grönt) mellan PLC:n och mastern.
  function packet(cls, y, h, lines) {
    const g = el('g', { class: 'pkt ' + cls }, svg);
    el('rect', { x: -86, y: y - h / 2, width: 172, height: h, stroke: '#fff', 'stroke-width': 1.5 }, g);
    const t = [];
    for (let k = 0; k < lines; k++) t.push(el('text', { x: 0, y: y - h / 2 + 17 + k * 17, 'text-anchor': 'middle', style: 'font-size:13px' }, g, ''));
    return { g, t };
  }
  const pnOut = packet('out', 66, 40, 2), pnIn = packet('in', 156, 40, 2);
  // IO-Link: små paket längs M12-kablarna
  const iolPk = PORTS.map((p, i) => {
    if (p.mode !== 'iol') return null;
    const g = el('g', { class: 'pkt iol ' + (p.id === 'tower' ? 'out' : 'in') }, svg);
    el('rect', { x: -40, y: -11, width: 80, height: 22, stroke: '#fff', 'stroke-width': 1.5 }, g);
    const t = el('text', { x: 0, y: 5, 'text-anchor': 'middle' }, g, '');
    return { g, t, len: cablePath[i].getTotalLength() };
  });
  el('rect', { x: 300, y: 14, width: 16, height: 16, rx: 3, fill: '#2f9bff' }, svg);
  el('text', { x: 322, y: 27, class: 'ttl', style: 'font-size:14px;font-weight:normal' }, svg, 'Ut: PLC → enheterna');
  el('rect', { x: 520, y: 14, width: 16, height: 16, rx: 3, fill: '#22a447' }, svg);
  el('text', { x: 542, y: 27, class: 'ttl', style: 'font-size:14px;font-weight:normal' }, svg, 'In: givarna → PLC');
  el('text', { x: 720, y: 27, class: 'ttl', style: 'font-size:14px;font-weight:normal;fill:#c9b3ff' }, svg, 'Liten ruta = IO-Link');

  const iolLabel = (id) => ({
    level: `${Math.round(S.lvl)} mm`,
    temp: `${sv(S.T, 1)} °C`,
    flow: `${sv(flow(), 1)} l/m`,
    tower: `${S.out.bar} %${S.out.alarm ? ' !' : ''}`,
  })[id];
  upd.push(() => {
    const slow = S.tele ? 1 : 0;
    // Profinet
    const cyc = slow ? 4000 : 1400;
    const f = (S.animT % cyc) / cyc;
    const A = 258, B = 448, BRK = (A + B) / 2;
    if (f < 0.5) {
      const x = A + (f / 0.5) * (B - A);
      pnOut.g.setAttribute('display', S.link || x < BRK ? '' : 'none');
      pnOut.g.setAttribute('transform', `translate(${x} 0)`);
      pnOut.t[0].textContent = `QW68 stapel ${P.bar} %`;
      pnOut.t[1].textContent = `Pump ${P.pump ? 'PÅ' : 'av'} Värme ${P.heat ? 'PÅ' : 'av'}`;
      pnIn.g.setAttribute('display', 'none');
    } else {
      const x = B - ((f - 0.5) / 0.5) * (B - A);
      pnIn.g.setAttribute('display', S.link ? '' : 'none');
      pnIn.g.setAttribute('transform', `translate(${x} 0)`);
      pnIn.t[0].textContent = `${P.niva} mm  ${sv(P.tmp / 10, 1)} °C`;
      pnIn.t[1].textContent = `${sv(P.flode / 10, 1)} l/min  PQI ${(P.pqi & 0xb4) === 0xb4 ? 'ok' : 'fel'}`;
      pnOut.g.setAttribute('display', 'none');
    }
    // IO-Link: givarna skickar uppåt, ljuspelaren får sitt värde nedåt
    const icyc = slow ? 3000 : 1000;
    iolPk.forEach((pk, i) => {
      if (!pk) return;
      const id = PORTS[i].id;
      const fi = ((S.animT / icyc) + i * 0.3) % 1;
      const vis = iolOk(i) && (id !== 'tower' || S.out.bar !== null) && fi < 0.85;
      pk.g.setAttribute('display', vis ? '' : 'none');
      if (!vis) return;
      const d = (fi / 0.85) * pk.len;
      const pt = cablePath[i].getPointAtLength(id === 'tower' ? d : pk.len - d);
      pk.g.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
      pk.t.textContent = iolLabel(id);
    });
  });

  // ------------------------------------------------------------------
  // Sidopanelen
  // ------------------------------------------------------------------
  function renderTele() {
    const t = $('tele');
    t.textContent = '';
    const line = (cls, txt) => { html('div', cls, t).innerHTML = txt; };
    if (S.link) {
      line('', `PLC → master: <b>%QW68</b> = ${P.bar} %${P.alarm ? ' + larm' : ''} (till X8) · <b>%QB70</b> = ${bits8(qb70())} (pump, värme)`);
      line('in', `master → PLC: <b>%IW68</b> = ${P.niva} · <b>%IW70</b> = ${P.tmp} · <b>%IW72</b> = ${P.flode} · <b>%IB74</b> = ${bits8(P.ib74)} · <b>%IB75</b> PQI = ${bits8(P.pqi)}`);
    } else line('lost', 'iolm-tank: inget svar. PLC:n får 0 som ersättningsvärden, och mastern stänger av pumpen och värmen.');
    const part = (i, txt) => (!S.plug[i] ? `${PORTS[i].port}: ingen enhet` : S.boot[i] > 0 ? `${PORTS[i].port}: startar` : txt);
    line('iol', `IO-Link: ${part(2, `X3 → ${Math.round(S.lvl)} mm`)} · ${part(4, `X5 → ${sv(S.T, 1)} °C`)} · ${part(5, `X6 → ${sv(flow(), 1)} l/min`)} · ` +
      part(7, S.out.bar === null ? 'X8: ingen data' : `X8 ← ${S.out.bar} %${S.out.alarm ? ' + larm' : ''}`));
  }

  // Programmet med levande värden. {namn} byts mot taggen: grön när den är
  // TRUE. {namn:v} visar också värdet. [start], [stop] och [temp] är rutor
  // där läraren ändrar inställningarna och laddar ner dem.
  const ST = [
    '// Inställningar: ändra och tryck Ladda ner till PLC.',
    '{Start_niva} := [start] %;   // pumpen startar under',
    '{Stopp_niva} := [stop] %;   // pumpen stannar över',
    '{Bor_temp} := [temp] °C;   // temperaturen i tanken',
    '',
    '// Värdena kommer färdiga från IO-Link-givarna, som hela tal.',
    '{Niva_proc:v} := {Niva_mm:v} / 6;   // 600 mm = 100 %',
    '{Temp:v} := {Temp_raw:v} / 10;   // 412 = 41,2 °C',
    '// PQI från mastern: givarens data är giltig.',
    '{Givare_OK} := {PQI_X3} AND {PQI_X5};',
    '',
    '// Pumpen: startar under Start_niva, stannar över Stopp_niva',
    'IF {S1_Auto} AND {Givare_OK} AND {Niva_proc} < {Start_niva}',
    '   THEN {Pump} := TRUE; END_IF;',
    'IF NOT {S1_Auto} OR NOT {Givare_OK} OR {Niva_proc} > {Stopp_niva}',
    '   OR {Nivavakt} THEN {Pump} := FALSE; END_IF;',
    '',
    '// Värmen: håller Bor_temp ±1 °C, men aldrig i en nästan tom tank',
    'IF {Temp} < {Bor_temp} - 1 THEN {Varme} := TRUE; END_IF;',
    'IF {Temp} > {Bor_temp} + 1 THEN {Varme} := FALSE; END_IF;',
    'IF NOT {S1_Auto} OR NOT {Givare_OK} OR {Niva_proc} < 20',
    '   THEN {Varme} := FALSE; END_IF;',
    '',
    '// Ljuspelaren är också IO-Link: stapel med nivån, rött vid larm',
    '{Ljus_stapel:v} := {Niva_proc};',
    '{Ljus_larm} := NOT {Givare_OK} OR {Nivavakt};',
  ];
  const VALS = {
    Start_niva: () => `${P.start} %`, Stopp_niva: () => `${P.stop} %`, Bor_temp: () => `${P.temp} °C`,
    Niva_proc: () => `${sv(P.niva / 6, 1)} %`, Niva_mm: () => String(P.niva),
    Temp: () => `${sv(P.tmp / 10, 1)} °C`, Temp_raw: () => String(P.tmp),
    PQI_X3: () => bit(P.pqi, 2), PQI_X5: () => bit(P.pqi, 4),
    Givare_OK: () => bit(P.pqi, 2) && bit(P.pqi, 4),
    S1_Auto: () => bit(P.ib74, 1), Nivavakt: () => bit(P.ib74, 0),
    Pump: () => P.pump, Varme: () => P.heat,
    Ljus_stapel: () => `${P.bar} %`, Ljus_larm: () => P.alarm,
  };
  // Inställningarna: i PLC-programmet (plc) eller i givaren (dev).
  const SET = {
    start: { g: 'plc', min: 5, max: 85, step: 5, aria: 'Startnivå i procent', get: () => P.start, set: (v) => { P.start = v; } },
    stop: { g: 'plc', min: 15, max: 90, step: 5, aria: 'Stoppnivå i procent', get: () => P.stop, set: (v) => { P.stop = v; } },
    temp: { g: 'plc', min: 15, max: 60, step: 1, aria: 'Börtemperatur i grader', get: () => P.temp, set: (v) => { P.temp = v; } },
    damp: { g: 'dev', min: 0, max: 5, step: 0.5, aria: 'Dämpning i sekunder', get: () => DS.damp, set: (v) => { dev.damp = v; DS.damp = v; } },
  };
  const GROUP = { plc: { btn: 'btnDl', note: 'dlNote' }, dev: { btn: 'btnPar', note: 'parNote' } };
  const inputs = {};
  const keysOf = (g) => Object.keys(inputs).filter((k) => SET[k].g === g);
  function showPending() {
    for (const g in GROUP) {
      const p = keysOf(g).some((k) => +inputs[k].value !== SET[k].get());
      $(GROUP[g].btn).classList.toggle('pending', p);
      $(GROUP[g].note).textContent = p ? 'Ändrat, inte nedladdat' : '';
    }
  }
  function download(g) {
    const note = $(GROUP[g].note);
    if (g === 'dev' && !(S.link && iolOk(2))) {
      note.textContent = 'Går inte: givaren nås inte.';
      return;
    }
    const v = {};
    for (const k of keysOf(g)) {
      const s = SET[k];
      v[k] = clamp(+inputs[k].value || 0, s.min, s.max);
    }
    if (g === 'plc' && v.start > v.stop - 5) v.start = v.stop - 5;   // annars går pumpen av och på hela tiden
    for (const k in v) { inputs[k].value = v[k]; SET[k].set(v[k]); }
    $(GROUP[g].btn).classList.remove('pending');
    if (g === 'dev') {
      log(`PLC → master → X3: dämpning ${sv(v.damp, 1)} s (acyklisk skrivning). Givaren använder den, och mastern sparar en kopia i data storage.`, 'ok');
      note.textContent = 'Skrivet till givaren.';
    } else {
      note.textContent = S.tele === 2 ? 'Nedladdat. Tryck ▶ för att köra vidare.' : 'Nedladdat. PLC:n kör vidare med de nya värdena.';
    }
  }
  function makeInput(key, parent) {
    const s = SET[key];
    const inp = html('input', 'tin', parent);
    Object.assign(inp, { type: 'number', min: s.min, max: s.max, step: s.step, value: s.get() });
    inp.setAttribute('aria-label', s.aria);
    inp.addEventListener('input', showPending);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') download(s.g); });
    inputs[key] = inp;
  }

  const stUpd = [];
  const pre = $('st');
  for (const line of ST) {
    // Kommentaren i slutet av raden blir grön.
    const ci = line.indexOf('//');
    let cm = null, pos = 0;
    const parent = (i) => (ci >= 0 && i >= ci ? cm : pre);
    for (const p of line.split(/(\{\w+(?::v)?\}|\[\w+\])/)) {
      if (ci >= 0 && !cm && pos + p.length > ci) {
        const head = p.slice(0, ci - pos);
        if (head) pre.append(head);
        cm = html('span', 'cm', pre);
        if (!/^\{(\w+)(:v)?\}$/.test(p)) { cm.append(p.slice(ci - pos)); pos += p.length; continue; }
      }
      const box = /^\[(\w+)\]$/.exec(p);
      if (box) { makeInput(box[1], parent(pos)); pos += p.length; continue; }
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

  // Parametern i givaren
  {
    const par = $('par');
    par.append('Nivågivare B1 på X3: dämpning ');
    makeInput('damp', par);
    par.append(' s');
    html('span', 'muted', par, 'Dämpningen filtrerar bort vågorna på ytan. Prova 0 s och se hur nivån hoppar när pumpen går.');
  }

  // Portarna och adresserna
  const valid = (i, f) => () => (!S.link ? 'ingen data' : bit(P.pqi, i) ? f() : 'ogiltig');
  const ROWS = [
    [0, () => (P.pump ? 1 : 0)],
    [1, () => (P.heat ? 1 : 0)],
    [2, valid(2, () => `${P.niva} = ${P.niva} mm`)],
    [3, () => (bit(P.ib74, 0) ? 1 : 0)],
    [4, valid(4, () => `${P.tmp} = ${sv(P.tmp / 10, 1)} °C`)],
    [5, valid(5, () => `${P.flode} = ${sv(P.flode / 10, 1)} l/min`)],
    [6, () => (bit(P.ib74, 1) ? 1 : 0)],
    [7, () => `${P.bar} %${P.alarm ? ' + larm' : ''}`],
  ].map(([i, f]) => [PORTS[i].port, MODE_TXT[PORTS[i].mode], PORTS[i].text, PORTS[i].addr, f]);
  ROWS.push(['–', 'Status', 'PQI: data giltig, en bit per port', '%IB75', () => bits8(P.pqi)]);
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
  const TELE_TXT = ['🐢 Slow motion', '⏸ Paus', '▶ Normal fart'];
  function setTele(m) {
    S.tele = m;
    $('btnSlow').textContent = TELE_TXT[m];
    $('btnSlow').setAttribute('aria-pressed', m > 0);
  }
  $('btnSlow').addEventListener('click', () => setTele((S.tele + 1) % 3));
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'p' || e.key === 'P') setTele(S.tele === 2 ? 1 : 2);
  });
  $('btnDl').addEventListener('click', () => download('plc'));
  $('btnPar').addEventListener('click', () => download('dev'));
  $('btnReset').addEventListener('click', () => {
    Object.assign(S, { V: 15, T: 16, tap: 1, total: 0, auto: true, link: true, lvl: 180 });
    S.plug.fill(true);
    S.boot.fill(0);
    dev.damp = DS.damp;
    Object.assign(P, { pump: false, heat: false });
    logEl.textContent = '';
    log('Återställd: tanken på 30 % med kallt vatten.');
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
  log('Demon startar. PLC:n fyller tanken till stoppnivån och värmer vattnet till Bor_temp.');
  requestAnimationFrame(frame);
})();
