// Givare: interaktiva exempel på digitala givare (induktiv, kapacitiv, optisk)
// och analoga givare (tryck 4–20 mA, PT100). Varje exempel ritas om när eleven
// ändrar ett reglage. Ingen PLC-cykel behövs: givaren svarar direkt.
(function () {
  'use strict';
  const { el, st } = window.LAR;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d) => v.toFixed(d).replace('.', ',').replace('-', '−');

  // PLC-ingången bredvid exemplet: lampan lyser och värdet står i rutan.
  function ingång(span, på) {
    span.classList.toggle('on', på);
    span.querySelector('b').textContent = på ? '1' : '0';
  }
  // Ändrar sig ett reglage ritas exemplet om.
  function lyssna(ids, rita) {
    for (const id of ids) $(id).addEventListener('input', rita);
    rita();
  }

  // ---- Induktiv givare ----
  const IND = {
    stal: { namn: 'Stål', f: 1 },
    rostfritt: { namn: 'Rostfritt stål', f: 0.7 },
    massing: { namn: 'Mässing', f: 0.45 },
    alu: { namn: 'Aluminium', f: 0.4 },
    plast: { namn: 'Plast', f: 0 },
    tra: { namn: 'Trä', f: 0 },
  };
  function induktiv() {
    const svg = $('indSvg'), m = IND[$('indMat').value], d = +$('indAvst').value;
    const SN = 7, PX = 14, X0 = 210;                    // 1 mm = 14 px, aktiva ytan vid X0
    const räck = SN * m.f, på = m.f > 0 && d <= räck;
    $('indAvstV').textContent = fmt(d, 1) + ' mm';
    svg.textContent = '';
    // Magnetfältet framför den aktiva ytan
    for (let i = 1; i <= 3; i++) {
      const rx = (i * SN * PX) / 3, ry = 26 + i * 12;
      el('path', { d: `M ${X0} ${100 - ry} A ${rx} ${ry} 0 0 1 ${X0} ${100 + ry}`, class: 'falt' + (på ? ' on' : '') }, svg);
    }
    // Givaren: kabel, gängad kropp, aktiv yta och lysdiod
    el('path', { d: 'M 10 100 H 60', class: 'kabel' }, svg);
    el('rect', { x: 60, y: 74, width: 140, height: 52, rx: 6, class: 'kropp' }, svg);
    for (let x = 96; x < 198; x += 8) el('line', { x1: x, y1: 74, x2: x, y2: 126, class: 'ganga' }, svg);
    el('rect', { x: 200, y: 76, width: 10, height: 48, rx: 2, class: 'yta' }, svg);
    el('circle', { cx: 78, cy: 74, r: 7, class: 'lampa' + (på ? ' on' : '') }, svg);
    el('text', { x: 66, y: 146, class: 'gt' }, svg, 'Lysdiod');
    el('text', { x: 206, y: 146, class: 'gt', 'text-anchor': 'end' }, svg, 'Aktiv yta →');
    // Avkänningsavståndet
    const xs = X0 + SN * PX;
    el('line', { x1: xs, y1: 28, x2: xs, y2: 172, class: 'grans' }, svg);
    el('text', { x: xs + 4, y: 24, class: 'gt b' }, svg, 'Sn = 7 mm');
    if (m.f > 0 && m.f < 1) {
      const xm = X0 + räck * PX;
      el('line', { x1: xm, y1: 40, x2: xm, y2: 172, class: 'grans mat' }, svg);
      el('text', { x: xm - 4, y: 38, class: 'gt b', 'text-anchor': 'end' }, svg, `${m.namn} ≈ ${fmt(räck, 1)} mm`);
    }
    // Föremålet och måttet fram till det
    const ox = X0 + d * PX;
    el('rect', { x: ox, y: 55, width: 50, height: 90, rx: 3, class: 'obj ' + $('indMat').value }, svg);
    if (d > 0) {
      el('line', { x1: X0, y1: 164, x2: ox, y2: 164, class: 'matt' }, svg);
      el('text', { x: (X0 + ox) / 2, y: 182, class: 'gt', 'text-anchor': 'middle' }, svg, fmt(d, 1) + ' mm');
    }
    ingång($('indUt'), på);
    $('indSay').innerHTML = på
      ? `<b>${m.namn} är inom ${fmt(räck, 1)} mm.</b> Magnetfältet ändras, givaren slår till och ingången blir 1.`
      : m.f === 0
        ? `<b>${m.namn} påverkar inte magnetfältet.</b> Givaren ser inte föremålet, hur nära det än kommer.`
        : `<b>För långt bort.</b> ${m.namn} måste komma inom ${fmt(räck, 1)} mm innan givaren slår till.`;
  }
  lyssna(['indMat', 'indAvst'], induktiv);

  // ---- Kapacitiv givare ----
  // Hur hög känslighet varje material behöver. Från 9 och uppåt ser givaren tankens vägg.
  const KAP = {
    vatten: { namn: 'Vatten', krav: 2 },
    granulat: { namn: 'Plastgranulat', krav: 5 },
    olja: { namn: 'Olja', krav: 6 },
  };
  const VÄGG = 9, HÖJD = 60;                            // givaren sitter vid 60 % av tankens höjd
  function kapacitiv() {
    const svg = $('kapSvg'), mat = $('kapMat').value, m = KAP[mat];
    const niva = +$('kapNiva').value, k = +$('kapKansl').value;
    const täckt = niva >= HÖJD, väggen = k >= VÄGG, nog = k >= m.krav;
    const på = (täckt && nog) || väggen;
    $('kapNivaV').textContent = niva + ' %';
    $('kapKanslV').textContent = k + ' / 10';
    svg.textContent = '';
    const top = 17, botten = 207, inner = botten - top, S = botten - (HÖJD / 100) * inner;
    // Tanken med innehåll
    // Först tankens insida, sedan vätskan, sist väggen ovanpå, så att vätskan syns.
    const h = (niva / 100) * inner;
    el('rect', { x: 260, y: 14, width: 180, height: 196, rx: 4, class: 'tank-in' }, svg);
    el('rect', { x: 263, y: botten - h, width: 174, height: h, class: 'vatska ' + mat }, svg);
    el('rect', { x: 260, y: 14, width: 180, height: 196, rx: 4, class: 'tank' }, svg);
    el('line', { x1: 440, y1: S, x2: 456, y2: S, class: 'matt' }, svg);
    el('text', { x: 460, y: S + 4, class: 'gt' }, svg, HÖJD + ' %');
    el('text', { x: 350, y: 34, class: 'gt b', 'text-anchor': 'middle' }, svg, 'Plasttank');
    // Det elektriska fältet in genom väggen. Större med högre känslighet.
    for (let i = 1; i <= 3; i++) {
      const rx = ((10 + k * 6) * i) / 3, ry = 14 + i * 9;
      el('path', { d: `M 257 ${S - ry} A ${rx} ${ry} 0 0 1 257 ${S + ry}`, class: 'falt' + (på ? ' on' : '') }, svg);
    }
    // Givaren utanpå väggen
    el('path', { d: `M 20 ${S} H 120`, class: 'kabel' }, svg);
    el('rect', { x: 120, y: S - 24, width: 127, height: 48, rx: 6, class: 'kropp' }, svg);
    el('rect', { x: 247, y: S - 22, width: 10, height: 44, rx: 2, class: 'yta' }, svg);
    el('circle', { cx: 140, cy: S - 24, r: 7, class: 'lampa' + (på ? ' on' : '') }, svg);
    el('circle', { cx: 222, cy: S - 24, r: 5, class: 'lins' }, svg);
    el('text', { x: 232, y: S - 34, class: 'gt', 'text-anchor': 'end' }, svg, 'Potentiometer');
    ingång($('kapUt'), på);
    $('kapSay').innerHTML = väggen
      ? '<b>Känsligheten är för hög.</b> Givaren ser tankens plastvägg och slår till fast nivån inte har kommit upp. Vrid ner potentiometern.'
      : på
        ? `<b>${m.namn} är i höjd med givaren.</b> Givaren känner av det genom plastväggen, och ingången blir 1.`
        : täckt
          ? `<b>${m.namn} är svårare att känna av än vatten.</b> Vrid upp känsligheten tills givaren slår till.`
          : '<b>Nivån är under givaren.</b> Ingången är 0. Fyll på tanken.';
  }
  lyssna(['kapMat', 'kapNiva', 'kapKansl'], kapacitiv);

  // ---- Optisk givare ----
  const OPT_NOT = {
    envags: '<b>Envägs:</b> sändaren och mottagaren sitter på var sin sida. Bryts strålen blir ingången 1. Längst räckvidd och säkrast, men två delar ska kopplas och riktas in mot varandra.',
    reflex: '<b>Reflex:</b> givaren skickar ljuset till en reflektor och tar emot det igen. Bryts strålen blir ingången 1. Bara en del att koppla, och reflektorn behöver ingen ström.',
    diffus: '<b>Diffus:</b> givaren tar emot ljuset som studsar tillbaka från föremålet självt. Ingen reflektor behövs, men räckvidden är kort och beror på färgen och ytan.',
  };
  const OPT_NAMN = { kartong: 'Kartongen', svart: 'Den svarta plasten', blank: 'Den blanka plåten', glas: 'Glasflaskan' };
  function optisk() {
    const svg = $('optSvg'), typ = $('optTyp').value, mat = $('optMat').value;
    const bx = 20 + (+$('optPos').value / 100) * 450, BX = 280;
    const täcker = bx < BX + 4 && bx + 70 > BX - 4;
    const genom = mat === 'glas';
    let på;
    if (typ === 'envags') på = täcker && !genom;
    else if (typ === 'reflex') på = täcker && !genom && mat !== 'blank';
    else på = täcker && (mat === 'kartong' || mat === 'blank');
    svg.textContent = '';
    // Bandet uppifrån
    el('rect', { x: 0, y: 80, width: 560, height: 90, class: 'band' }, svg);
    for (let x = 20; x < 560; x += 40) el('line', { x1: x, y1: 82, x2: x, y2: 168, class: 'rulle' }, svg);
    el('text', { x: 8, y: 74, class: 'gt' }, svg, 'Transportband →');
    // Föremålet
    el('rect', { x: bx, y: 94, width: 70, height: 62, rx: genom ? 18 : 4, class: 'obj ' + mat }, svg);
    // Strålen: ned från givaren, och tillbaka upp när ljuset kommer tillbaka till den
    const ned = (y1, y2, svag) => el('line', { x1: BX - 5, y1, x2: BX - 5, y2, class: 'strale' + (svag ? ' svag' : '') }, svg);
    const upp = (y1, y2) => el('line', { x1: BX + 5, y1, x2: BX + 5, y2, class: 'strale' }, svg);
    const stopp = täcker && !genom;
    if (typ === 'envags') {
      if (stopp) ned(63, 94);
      else if (täcker) { ned(63, 94); ned(94, 194, true); }
      else ned(63, 194);
    } else if (typ === 'reflex') {
      if (stopp) { ned(63, 94); if (mat === 'blank') upp(94, 63); }
      else if (täcker) { ned(63, 94); ned(94, 198, true); upp(198, 63); }
      else { ned(63, 198); upp(198, 63); }
    } else if (täcker) {
      ned(63, 94);
      if (mat === 'kartong' || mat === 'blank') upp(94, 63);
      if (genom) ned(94, 172, true);
    } else ned(63, 172, true);
    // Givaren överst, och mottagare eller reflektor nederst
    const givare = (y, lins, lampa, text, tx) => {
      el('rect', { x: 252, y, width: 56, height: 42, rx: 5, class: 'kropp' }, svg);
      el('circle', { cx: BX, cy: lins, r: 7, class: 'lins' }, svg);
      if (lampa !== null) el('circle', { cx: 297, cy: y + 10, r: 5, class: 'lampa' + (lampa ? ' on' : '') }, svg);
      el('text', { x: 318, y: tx, class: 'gt b' }, svg, text);
    };
    if (typ === 'envags') {
      givare(14, 56, null, 'Sändare', 40);
      givare(194, 194, på, 'Mottagare', 220);
    } else {
      givare(14, 56, på, 'Givare', 40);
      if (typ === 'reflex') {
        el('rect', { x: 256, y: 198, width: 48, height: 24, rx: 3, class: 'reflektor' }, svg);
        el('text', { x: 318, y: 215, class: 'gt b' }, svg, 'Reflektor');
      } else {
        el('text', { x: 318, y: 190, class: 'gt' }, svg, 'Räckvidden slutar här');
      }
    }
    ingång($('optUt'), på);
    $('optNote').innerHTML = OPT_NOT[typ] + ' Många optiska givare kan ställas om, så att ingången i stället är 1 när ljuset kommer fram.';
    let say;
    if (!täcker) say = '<b>Inget föremål i strålen.</b> Flytta föremålet på bandet med reglaget.';
    else if (genom && typ !== 'diffus') say = '<b>Glaset släpper igenom ljuset.</b> Givaren tror att strålen är hel. Genomskinliga föremål kräver en givare som är gjord för dem, eller en ultraljudsgivare.';
    else if (genom) say = '<b>Glaset släpper igenom ljuset.</b> För lite studsar tillbaka, och givaren ser inte flaskan.';
    else if (typ === 'reflex' && mat === 'blank') say = '<b>Den blanka plåten speglar ljuset tillbaka</b>, så givaren tror att den ser reflektorn. En reflexgivare med polarisationsfilter löser det: den känner igen ljuset från reflektorn.';
    else if (typ === 'diffus' && mat === 'svart') say = '<b>Svart yta tar upp ljuset.</b> För lite studsar tillbaka, så givaren ser inte föremålet. Flytta givaren närmare eller använd en reflexgivare.';
    else say = `<b>${OPT_NAMN[mat]} ${typ === 'diffus' ? 'kastar tillbaka ljuset' : 'bryter strålen'}.</b> Givaren slår till och ingången blir 1.`;
    $('optSay').innerHTML = say;
  }
  lyssna(['optTyp', 'optMat', 'optPos'], optisk);

  // ---- Magnetisk cylindergivare ----
  // Kolvens läge 0 (inne) till 1 (ute). Magneten sitter mitt på kolven.
  const CYL = { läge: 0, mål: 0, B1: 78, FÖNSTER: 10 };
  // Röret går från x 60 till 300. Kolven (22 px bred) rör sig från x 62 till 276.
  const SLAG = 214, magnetX = (läge) => 62 + läge * SLAG + 11;
  function cylinder() {
    const svg = $('cylSvg'), b2 = +$('cylB2').value, mx = magnetX(CYL.läge);
    const på1 = Math.abs(mx - CYL.B1) <= CYL.FÖNSTER, på2 = Math.abs(mx - b2) <= CYL.FÖNSTER;
    $('cylB2V').textContent = b2 > magnetX(1) + CYL.FÖNSTER ? 'för långt ut' : b2 < magnetX(1) - CYL.FÖNSTER ? 'för långt in' : 'rätt';
    svg.textContent = '';
    const defs = el('defs', {}, svg);
    const mk = el('marker', { id: 'pilspets', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }, defs);
    el('path', { d: 'M0 0 L10 5 L0 10 z', fill: '#1f6fd0' }, mk);
    const px = 62 + CYL.läge * SLAG, rör = CYL.läge !== CYL.mål;
    // Röret, luften på den sida som trycks och kolven med magnetring
    el('rect', { x: 60, y: 80, width: 240, height: 60, class: 'cyl' }, svg);
    if (CYL.mål === 1) el('rect', { x: 62, y: 82, width: Math.max(0, px - 62), height: 56, class: 'luft' }, svg);
    else el('rect', { x: px + 22, y: 82, width: Math.max(0, 298 - px - 22), height: 56, class: 'luft' }, svg);
    el('rect', { x: px + 22, y: 102, width: 250, height: 16, class: 'stang' }, svg);
    el('rect', { x: px + 266, y: 94, width: 16, height: 32, rx: 2, class: 'lock' }, svg);
    el('rect', { x: px, y: 82, width: 22, height: 56, class: 'kolv' }, svg);
    el('rect', { x: px + 4, y: 82, width: 7, height: 56, class: 'magnet' }, svg);
    el('rect', { x: px + 11, y: 82, width: 7, height: 56, class: 'magnet s' }, svg);
    el('ellipse', { cx: mx, cy: 80, rx: 16, ry: 22, class: 'falt' + (på1 || på2 ? ' on' : '') }, svg);
    el('rect', { x: 46, y: 76, width: 14, height: 68, rx: 2, class: 'lock' }, svg);
    el('rect', { x: 300, y: 76, width: 14, height: 68, rx: 2, class: 'lock' }, svg);
    el('text', { x: Math.max(96, mx), y: 158, class: 'gt', 'text-anchor': 'middle' }, svg, '↑ Magnet');
    // Luftanslutningarna
    for (const [x, aktiv] of [[52, CYL.mål === 1], [306, CYL.mål === 0]]) {
      el('rect', { x: x - 5, y: 144, width: 10, height: 18, class: 'lock' }, svg);
      if (aktiv && rör) el('path', { d: `M ${x} 196 V 166`, class: 'pil' }, svg);
    }
    el('text', { x: 180, y: 196, class: 'gt', 'text-anchor': 'middle' }, svg, rör ? (CYL.mål ? 'Luft in bakifrån: kolven går ut' : 'Luft in framifrån: kolven går in') : '');
    // Spåret och givarna
    el('rect', { x: 66, y: 72, width: 244, height: 8, class: 'spar' }, svg);
    for (const [namn, x, på] of [['B1', CYL.B1, på1], ['B2', b2, på2]]) {
      el('line', { x1: x, y1: 60, x2: x, y2: 30, class: 'kabel' }, svg).style.strokeWidth = 3;
      el('rect', { x: x - 9, y: 60, width: 18, height: 14, rx: 3, class: 'cgivare' }, svg);
      el('circle', { cx: x, cy: 54, r: 4.5, class: 'lampa' + (på ? ' on' : '') }, svg);
      el('text', { x: x + 12, y: 40, class: 'gt b' }, svg, namn);
    }
    ingång($('cylB1Ut'), på1);
    ingång($('cylB2Ut'), på2);
    const ute = magnetX(1);
    $('cylSay').innerHTML = rör
      ? '<b>Kolven är på väg.</b> Givarna är 0 tills magneten kommer fram till dem.'
      : CYL.läge === 0
        ? '<b>Kolven är inne.</b> Magneten är vid B1, och ingången %I0.3 är 1. Tryck på Kör ut.'
        : på2
          ? '<b>Kolven är ute.</b> Magneten är vid B2, och ingången %I0.4 är 1. Nu kan programmet gå vidare.'
          : b2 > ute
            ? '<b>B2 sitter för långt ut.</b> Kolven är ute, men magneten når aldrig fram till givaren. B2 blir aldrig 1, och ett program som väntar på B2 fastnar. Flytta givaren mot B1.'
            : '<b>B2 sitter för långt in.</b> Givaren slog till en kort stund när kolven passerade, men nu är magneten förbi. Flytta givaren mot änden.';
  }
  // Kolven flyttas var 20:e ms tills den är framme. Hela slaget tar drygt en sekund.
  let cylTimer = null;
  function kör(mål) {
    CYL.mål = mål;
    if (cylTimer) return;
    cylTimer = setInterval(() => {
      const steg = 0.9 * 0.02;
      CYL.läge = CYL.mål > CYL.läge ? Math.min(CYL.mål, CYL.läge + steg) : Math.max(CYL.mål, CYL.läge - steg);
      if (CYL.läge === CYL.mål) { clearInterval(cylTimer); cylTimer = null; }
      cylinder();
    }, 20);
  }
  $('cylUt').addEventListener('click', () => kör(1));
  $('cylIn').addEventListener('click', () => kör(0));
  lyssna(['cylB2'], cylinder);

  // ---- Ljusridå ----
  // En hand sedd ovanifrån, med handflatan nedåt och fingrarna åt höger.
  // Ritas i egna enheter och skalas så att det som bryter strålarna fyller bandet top–top+band.
  //   hand:   öppen hand. Bredden (0–100 enheter) är handens 80 mm.
  //   finger: pekande hand. Bara pekfingret (0–20 enheter, 14 mm) sticker in i ridån.
  const SPETS = 372;                                     // fingertoppen hamnar här i bilden
  function finger(g, x0, y0, x1, y1, nagel) {
    const h = y1 - y0, r = h / 2;
    el('path', { d: `M ${x0} ${y0} H ${x1 - r} A ${r} ${r} 0 0 1 ${x1 - r} ${y1} H ${x0} Z`, class: 'hud', 'vector-effect': 'non-scaling-stroke' }, g);
    // Knogvecken och nageln
    for (const k of [0.38, 0.68]) {
      const x = x0 + (x1 - x0) * k;
      el('path', { d: `M ${x} ${y0 + h * 0.2} q 2 ${h * 0.3} 0 ${h * 0.6}`, class: 'veck', 'vector-effect': 'non-scaling-stroke' }, g);
    }
    if (nagel) el('rect', { x: x1 - h * 0.95, y: y0 + h * 0.2, width: h * 0.62, height: h * 0.6, rx: h * 0.25, class: 'nagel', 'vector-effect': 'non-scaling-stroke' }, g);
  }
  function ritaHand(svg, typ, top, band, inne) {
    const defs = el('defs', {}, svg);
    const gr = el('linearGradient', { id: 'hudton', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: '0', 'stop-color': '#f7d6bd' }, gr);
    el('stop', { offset: '0.55', 'stop-color': '#eebf9c' }, gr);
    el('stop', { offset: '1', 'stop-color': '#d9a07c' }, gr);
    const s = band / (typ === 'hand' ? 100 : 20);
    const tip = typ === 'hand' ? 186 : 196;
    const g = el('g', { transform: `translate(${SPETS - tip * s} ${top}) scale(${s})`, class: 'handbild' + (inne ? '' : ' ute') }, svg);
    if (typ === 'hand') {
      el('path', { d: 'M -170 22 C -100 18 -40 14 0 10 L 0 92 C -40 88 -100 84 -170 80 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, g);   // underarm
      finger(g, 70, 79, 160, 95, true);                  // lillfinger
      finger(g, 74, 58, 180, 77, true);                  // ringfinger
      finger(g, 76, 36, 186, 56, true);                  // långfinger
      finger(g, 74, 15, 178, 34, true);                  // pekfinger
      el('path', { d: 'M -6 8 C 20 2 60 4 92 12 L 92 96 C 60 100 20 98 -6 94 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, g);   // handflata
      el('path', { d: 'M 30 14 C 50 2 90 -2 118 2 C 126 4 126 13 118 14 C 96 16 70 18 52 24 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, g);   // tumme
      el('path', { d: 'M 84 22 q 4 30 0 68', class: 'veck', 'vector-effect': 'non-scaling-stroke' }, g);
    } else {
      // Knytnäven och armen är utanför ridån. Bara pekfingret går in.
      const utanför = el('g', { class: inne ? 'framfor' : '' }, g);
      el('path', { d: 'M -260 4 C -150 0 -60 2 0 0 L 0 58 C -60 60 -150 62 -260 60 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, utanför);
      el('path', { d: 'M -8 -14 C 30 -22 70 -16 86 -4 C 98 6 98 64 82 72 C 60 82 10 80 -8 70 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, utanför);
      for (const y of [24, 40, 56]) el('path', { d: `M 60 ${y - 8} C 96 ${y - 10} 96 ${y + 8} 60 ${y + 8}`, class: 'hud', 'vector-effect': 'non-scaling-stroke' }, utanför);   // böjda fingrar
      el('path', { d: 'M 6 30 C 30 26 52 30 64 38 C 68 44 60 48 50 46 C 34 42 18 42 6 44 Z', class: 'hud', 'vector-effect': 'non-scaling-stroke' }, utanför);   // tumme
      finger(g, 70, 0, 196, 20, true);                   // pekfingret
    }
    return g;
  }
  const LJ = { inne: false, låst: false };
  const LJ_OBJ = { finger: { namn: 'Fingret', h: 14 }, hand: { namn: 'Handen', h: 80 } };
  function ljusrida() {
    const svg = $('ljSvg'), p = +$('ljUppl').value, o = LJ_OBJ[$('ljObj').value];
    const höjd = Math.min(+$('ljHojd').value, 300 - o.h);
    const y = (mm) => 282 - mm * 0.86;                   // 0–300 mm uppifrån och ned i bilden
    $('ljHojdV').textContent = höjd + ' mm';
    // Strålarna sitter mitt i varje steg om p mm
    const strålar = [];
    for (let mm = p / 2; mm < 300; mm += p) strålar.push({ mm, bruten: LJ.inne && mm >= höjd && mm <= höjd + o.h });
    const antal = strålar.filter((s) => s.bruten).length, hel = antal === 0;
    if (!hel) LJ.låst = true;
    const kör = hel && !LJ.låst;
    svg.textContent = '';
    for (const s of strålar) {
      el('line', { x1: 92, y1: y(s.mm), x2: 468, y2: y(s.mm), class: 'ridastrale' + (s.bruten ? ' bruten' : '') }, svg);
      el('circle', { cx: 92, cy: y(s.mm), r: 3, fill: '#8a1c1c' }, svg);
      el('circle', { cx: 468, cy: y(s.mm), r: 3, fill: '#8a1c1c' }, svg);
    }
    // Handen eller fingret, från betraktarens sida
    const top = y(höjd + o.h), bot = y(höjd);
    ritaHand(svg, $('ljObj').value, top, bot - top, LJ.inne);
    const etikett = !LJ.inne ? o.namn + ' utanför öppningen' : o === LJ_OBJ.finger ? 'Bara fingret når in i ridån' : '';
    if (etikett) el('text', { x: 300, y: Math.max(14, top - (o === LJ_OBJ.finger ? 22 : 8)), class: 'gt b etikett', 'text-anchor': 'middle' }, svg, etikett);
    // Sändaren och mottagaren
    for (const [x, namn] of [[60, 'Sändare'], [468, 'Mottagare']]) {
      el('rect', { x, y: 12, width: 32, height: 280, rx: 4, class: 'pelare' }, svg);
      el('text', { x: x + 21, y: 150, class: 'gt b', 'text-anchor': 'middle', transform: `rotate(-90 ${x + 21} 150)` }, svg, namn);
    }
    el('circle', { cx: 484, cy: 22, r: 6, fill: hel ? '#22a447' : '#d23b3b', stroke: '#1d2733' }, svg);
    ingång($('ljO1'), hel);
    ingång($('ljO2'), hel);
    const r = $('ljRobot');
    r.classList.toggle('on', kör);
    r.querySelector('b').textContent = kör ? 'kör' : 'STOPP';
    $('ljIn').setAttribute('aria-pressed', String(LJ.inne));
    $('ljIn').textContent = LJ.inne ? '✋ Ta bort handen' : '✋ Sträck in handen';
    $('ljSay').innerHTML = !hel
      ? `<b>${antal} ${antal === 1 ? 'stråle bryts' : 'strålar bryts'}.</b> OSSD1 och OSSD2 blir 0, och roboten stannar direkt.`
      : LJ.inne
        ? `<b>${o.namn} går in mellan två strålar utan att bryta någon!</b> Med ${p} mm upplösning är det inte säkert att ett ${o.h} mm tjockt föremål upptäcks. Där fingrar kan nå in behövs 14 mm.`
        : LJ.låst
          ? '<b>Strålarna är hela igen, men roboten står still.</b> Någon måste titta in i cellen och trycka på Återställ först.'
          : '<b>Alla strålar är hela.</b> OSSD1 och OSSD2 är 1, och roboten får köra. Sträck in handen.';
  }
  $('ljIn').addEventListener('click', () => { LJ.inne = !LJ.inne; ljusrida(); });
  $('ljAterst').addEventListener('click', () => { LJ.låst = false; ljusrida(); });
  lyssna(['ljUppl', 'ljObj', 'ljHojd'], ljusrida);

  // ---- Tryckgivare 4–20 mA ----
  const visaKod = (pre, rader) => { pre.innerHTML = rader.map((r) => st(r, {})).join('\n'); };
  visaKod($('trKod'), [
    'raw := "Tryck_AI";          // %IW64: 0 = 4 mA, 27648 = 20 mA',
    'kabelFel := raw > 32511;    // felvärde från analogkortet',
    'IF NOT kabelFel THEN',
    '    tryck := INT_TO_REAL(raw) * 10.0 / 27648.0;   // bar',
    'END_IF;',
  ]);
  let kabelAv = false;
  function tryck() {
    const p = +$('trTryck').value;
    const mA = kabelAv ? 0 : 4 + p * 1.6;
    const raw = kabelAv ? 32767 : Math.round(((mA - 4) / 16) * 27648);
    $('trTryckV').textContent = fmt(p, 1) + ' bar';
    $('trK1').textContent = fmt(p, 1) + ' bar';
    $('trK2').textContent = fmt(mA, 1) + ' mA';
    $('trK2').classList.toggle('fel', kabelAv);
    $('trBar').style.width = (mA / 20) * 100 + '%';
    $('trK3').textContent = '%IW64 = ' + raw;
    $('trK3').classList.toggle('fel', kabelAv);
    $('trK4').textContent = kabelAv ? 'kabelFel' : fmt((raw * 10) / 27648, 2) + ' bar';
    $('trK4').classList.toggle('fel', kabelAv);
    $('trSay').innerHTML = kabelAv
      ? `<b>Kabeln är av.</b> Strömmen är 0 mA, under 4 mA, och analogkortet larmar med ett felvärde. Hos Siemens är det oftast 32767. Utan raden med kabelFel skulle programmet räkna ut ${fmt((32767 * 10) / 27648, 2)} bar, ett tryck som inte finns.`
      : `Läs så här: <b>${fmt(p, 1)} bar är ${fmt(p * 10, 0)} % av mätområdet.</b> Strömmen blir 4 mA + ${fmt(p * 10, 0)} % av 16 mA = ${fmt(mA, 1)} mA, och talet ${fmt(p * 10, 0)} % av 27648 = ${raw}.`;
  }
  $('trKabel').addEventListener('click', () => {
    kabelAv = !kabelAv;
    $('trKabel').setAttribute('aria-pressed', String(kabelAv));
    $('trKabel').textContent = kabelAv ? '🔌 Sätt i kabeln' : '✂ Dra ur kabeln';
    tryck();
  });
  lyssna(['trTryck'], tryck);

  // ---- PT100 ----
  visaKod($('ptKod'), [
    'raw  := "Temp_AI";               // %IW96, i tiondels grader',
    'temp := INT_TO_REAL(raw) / 10.0; // °C',
  ]);
  function pt100() {
    const t = +$('ptTemp').value, r = 100 * (1 + 0.00385 * t), raw = Math.round(t * 10);
    $('ptTempV').textContent = fmt(t, 1) + ' °C';
    $('ptK1').textContent = fmt(t, 1) + ' °C';
    $('ptK2').textContent = fmt(r, 2) + ' Ω';
    $('ptK3').textContent = '%IW96 = ' + raw;
    $('ptK4').textContent = fmt(raw / 10, 1) + ' °C';
  }
  lyssna(['ptTemp'], pt100);

  // ---- Givarval ----
  // Bara en givartyp syns åt gången, så att de andra exemplen inte stör.
  // Valet står i adressen (givare.html#optisk), så att läraren kan länka
  // direkt till en givare och så att valet finns kvar när sidan laddas om.
  const avsnitt = [...document.querySelectorAll('section[data-givare]')];
  const flikar = avsnitt.map((s) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gflik'; b.textContent = s.dataset.givare;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', s.id);
    b.addEventListener('click', () => { visa(s.id); history.replaceState(null, '', '#' + s.id); });
    document.querySelector(`.gflikar[data-grupp="${s.dataset.grupp}"]`).appendChild(b);
    return b;
  });
  function visa(id) {
    if (!avsnitt.some((s) => s.id === id)) id = avsnitt[0].id;
    avsnitt.forEach((s, i) => {
      const vald = s.id === id;
      s.hidden = !vald;
      flikar[i].classList.toggle('vald', vald);
      flikar[i].setAttribute('aria-selected', String(vald));
    });
  }
  visa(location.hash.slice(1));
  window.addEventListener('hashchange', () => visa(location.hash.slice(1)));
})();
