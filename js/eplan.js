// EPLAN-sidan: två blad ur robotcellens schema ea090511, förenklade och
// omritade. Siffrorna på bladet går att klicka på, och förklaringen visas bredvid.
//   Blad 618: IO-Link-hubben KE10300 med givarna vid Inmatning 1 (ingångar)
//   Blad 615: ventilterminalen KE10200 med ventilerna (utgångar)
(function () {
  'use strict';
  const { el } = window.LAR;
  const $ = (id) => document.getElementById(id);
  const W = 1000, H = 650, KOL0 = 18, KOLW = 96.4;

  const t = (g, x, y, s, cls, extra) => el('text', Object.assign({ x, y, class: cls || 'et' }, extra || {}), g, s);
  const ln = (g, x1, y1, x2, y2, cls) => el('line', { x1, y1, x2, y2, class: cls || 'el' }, g);
  const pin = (g, x, y, nr) => {
    el('circle', { cx: x, cy: y - 5, r: 2.6, class: 'epin' }, g);
    el('rect', { x: x - 2, y: y - 2, width: 4, height: 5, fill: '#111' }, g);
    if (nr !== undefined) t(g, x + 4, y + 3, String(nr), 'es');
  };

  // Ramen: kolumnerna 0–9 överst och ritningshuvudet nederst.
  function ram(g, b) {
    el('rect', { x: 0, y: 0, width: W, height: H, fill: '#fff' }, g);
    el('rect', { x: KOL0, y: 8, width: W - 2 * KOL0, height: H - 16, class: 'eram' }, g);
    ln(g, KOL0, 24, W - KOL0, 24);
    for (let i = 0; i < 10; i++) {
      if (i) ln(g, KOL0 + i * KOLW, 8, KOL0 + i * KOLW, 24);
      t(g, KOL0 + (i + 0.5) * KOLW, 20, String(i), 'es', { 'text-anchor': 'middle' });
    }
    t(g, KOL0 + 3, 588, String(b.blad - 1), 'es');
    t(g, W - KOL0 - 3, 588, String(b.blad + 1), 'es', { 'text-anchor': 'end' });
    // Ritningshuvudet
    const y = 592;
    ln(g, KOL0, y, W - KOL0, y);
    for (const x of [150, 250, 440, 570, 740, 868]) ln(g, x, y, x, H - 8);
    for (const yy of [y + 12.5, y + 25, y + 37.5]) ln(g, KOL0, yy, 250, yy);
    t(g, 154, y + 10, 'Datum', 'es'); t(g, 200, y + 10, b.datum, 'es');
    t(g, 154, y + 22, 'Redigerad av', 'es'); t(g, 215, y + 22, 'aka', 'es');
    t(g, 154, y + 35, 'Kontrollerad', 'es');
    t(g, 22, y + 47, 'Ändring', 'es'); t(g, 70, y + 47, 'Datum', 'es'); t(g, 112, y + 47, 'Namn', 'es'); t(g, 154, y + 47, 'Ursprung', 'es');
    t(g, 255, y + 16, 'GTC (Göteborgs tekniska college)', 'et');
    t(g, 255, y + 36, 'Robotcell utbildningscentrum batteri', 'et');
    t(g, 505, y + 30, 'elektroautomatik', 'elogo', { 'text-anchor': 'middle' });
    t(g, 575, y + 16, b.titel, 'ea');
    t(g, 744, y + 10, 'Ritn.nr.', 'es'); t(g, 744, y + 34, 'Totalt antal blad', 'es'); t(g, 830, y + 44, '258', 'et');
    t(g, 872, y + 10, 'Anl.', 'es'); t(g, 944, y + 10, 'Placering', 'es');
    t(g, 872, y + 25, '=ea090511', 'et'); t(g, 977, y + 25, '+TRP1', 'et', { 'text-anchor': 'end' });
    t(g, 940, y + 36, 'Blad nr', 'es'); t(g, 976, y + 48, String(b.blad), 'eb', { 'text-anchor': 'end' });
  }

  // Delar en funktionstext på rader om högst n tecken, som på originalbladen.
  function rader(s, n) {
    const ut = [];
    for (const ord of s.split(' ')) {
      if (ut.length && (ut[ut.length - 1] + ' ' + ord).length <= n) ut[ut.length - 1] += ' ' + ord;
      else ut.push(ord);
    }
    return ut;
  }

  // ---- Blad 618: givarna ----
  const GIVARE = [
    ['BG10320', 'TRP1 BUFFERT 1 PLATS 1', 'BELAGD', '22.0', 7, 'BG10330', 'TRP1 BUFFERT 1 PLATS 2', 'BELAGD', '22.0', 7],
    ['BG10321', 'TRP1 INMATNING 1 STOPP 1', 'FRAMRIKTNING GIVARE 1', '22.0', 7, 'BG10331', 'TRP1 INMATNING 1 STOPP 1', 'FRAMRIKTNING GIVARE 2', '22.0', 7],
    ['BG10322', 'TRP1 INMATNING 1 STOPP 2', 'FRAMRIKTNING GIVARE 1', '22.2', 7, 'BG10332', 'TRP1 INMATNING 1 STOPP 2', 'FRAMRIKTNING GIVARE 2', '22.2', 7],
    ['BG10323', 'TRP1 INMATNING 1', 'INDEXERING GIVARE 1', '22.1', 4, 'BG10333', 'TRP1 INMATNING 1', 'INDEXERING GIVARE 2', '22.1', 4],
  ];
  const PX = (i) => 142 + i * 216;                       // portens vänsterkant

  function givarsymbol(g, x, y) {
    el('rect', { x: x - 14, y, width: 44, height: 24, class: 'ebox' }, g);
    el('path', { d: `M ${x - 9} ${y + 12} l 6 -6 l 6 6 l -6 6 Z`, class: 'el' }, g);
    ln(g, x - 3, y + 6, x - 3, y + 18);
    ln(g, x + 8, y + 14, x + 22, y + 8);
  }

  function blad618(g) {
    // Modulen
    // Namnet med hänvisningarna till andra blad, som i kolumn 0 på originalet
    t(g, 22, 41, '-KE10300', 'eb'); t(g, 84, 34, '/619.0', 'es'); t(g, 84, 43, '&Dok+/20.2', 'es');
    el('rect', { x: 56, y: 48, width: 922, height: 104, class: 'edash' }, g);
    t(g, 166, 68, 'IO-Link ingångs/utgångs-modul', 'et'); t(g, 520, 68, 'IFM.AL2321', 'et');
    ln(g, 126, 78, 978, 78, 'edashl');
    // Matningen X1: ledarna fortsätter på blad 613, kolumn 4 (pilarna)
    t(g, 61, 136, 'X1', 'es', { 'text-anchor': 'end' });
    [['+24 V DC (US)', 'KE10300_24V'], ['n.c.', 'KE10300_IN'], ['GND (US)', 'KE10300_0V'], ['IOL', 'KE10300_IOL']].forEach(([stift, namn], k) => {
      const px = 66 + k * 12;
      pin(g, px, 136, k + 1);
      t(g, px + 2, 126, stift, 'ex', { transform: `rotate(-90 ${px + 2} 126)` });
      ln(g, px, 139, px, 196);
      el('path', { d: `M ${px - 3.5} 196 L ${px} 186 L ${px + 3.5} 196 Z`, fill: '#111' }, g);
      t(g, px + 3, 292, `613.4 / ${namn}`, 'es', { transform: `rotate(-90 ${px + 3} 292)` });
    });
    GIVARE.forEach((d, i) => {
      const x = PX(i), xa = x + 34, xb = x + 128;
      if (i) ln(g, x - 16, 78, x - 16, 152, 'edashl');
      // Portens stift och adresser
      t(g, x + 2, 112, `I1032.${i}`, 'ea'); t(g, x + 86, 112, `I1033.${i}`, 'ea');
      t(g, x - 8, 136, `X1.${i}`, 'es', { 'text-anchor': 'end' });
      const stift = [[x + 10, 4], [x + 44, 3], [x + 62, 1], [x + 100, 2]];
      for (const [px, nr] of stift) { pin(g, px, 136, nr); ln(g, px, 139, px, 296); }
      t(g, x + 36, 124, 'GND', 'ex'); t(g, x + 56, 124, '+24 V', 'ex');
      // Kabeln från modulen till Y-fördelaren
      ln(g, x + 2, 215, x + 112, 215);
      [['BK', 12], ['BU', 46], ['BN', 64], ['WH', 102]].forEach(([c, dx]) => t(g, x + dx, 212, c, 'es'));
      t(g, x - 3, 250, `-WXG1032${i}`, 'es', { transform: `rotate(-90 ${x - 3} 250)` });
      t(g, x + 6, 250, 'PUR 4x0,34 mm²', 'ex', { transform: `rotate(-90 ${x + 6} 250)` });
      // Y-fördelaren
      el('rect', { x: x - 12, y: 296, width: 196, height: 52, class: 'edash' }, g);
      t(g, x - 16, 340, `-XG1032${i}`, 'et', { transform: `rotate(-90 ${x - 16} 340)` });
      t(g, x + 178, 308, 'EBF006', 'es', { 'text-anchor': 'end' });
      el('polyline', { points: `${x + 10},296 ${x + 10},326 ${xa - 10},326 ${xa - 10},348`, class: 'el' }, g);
      el('polyline', { points: `${x + 100},296 ${x + 100},326 ${xb - 10},326 ${xb - 10},348`, class: 'el' }, g);
      el('polyline', { points: `${x + 44},296 ${x + 44},312 ${xb + 6},312 ${xb + 6},348`, class: 'el' }, g);
      ln(g, xa + 6, 312, xa + 6, 348);
      el('polyline', { points: `${x + 62},296 ${x + 62},319 ${xb + 22},319 ${xb + 22},348`, class: 'el' }, g);
      ln(g, xa + 22, 319, xa + 22, 348);
      for (const [dx, dy] of [[xa + 6, 312], [x + 44, 312], [xa + 22, 319], [x + 62, 319]]) el('circle', { cx: dx, cy: dy, r: 2, fill: '#111' }, g);
      // De två givarna
      [[xa, 0], [xb, 5]].forEach(([xs, k]) => {
        for (const dx of [-10, 6, 22]) ln(g, xs + dx, 348, xs + dx, 452);
        ln(g, xs - 16, 400, xs + 30, 400);
        [['BK', -8], ['BU', 8], ['BN', 24]].forEach(([c, dx]) => t(g, xs + dx, 397, c, 'es'));
        t(g, xs - 14, 440, `-W${d[k]}`, 'es', { transform: `rotate(-90 ${xs - 14} 440)` });
        givarsymbol(g, xs, 452);
        t(g, xs - 14, 494, '-' + d[k], 'eb');
        t(g, xs - 14, 505, `&Dok+/${d[k + 3]}`, 'es');
        t(g, xs - 14, 515, `Sn=${d[k + 4]}mm`, 'es');
        rader(`${d[k + 1]} ${d[k + 2]}`, 20).forEach((r, j) => t(g, xs - 14, 540 + j * 9.5, r, 'ex'));
      });
    });
  }

  // ---- Blad 615: ventilerna ----
  const VENTILER = [
    ['MB10200', '21.2', 'TRP1 INMATNING 1 STOPP', '1 FRAMRIKTNING FRÅN'],
    ['MB10201', '21.3', 'TRP1 INMATNING 1 STOPP', '2 FRAMRIKTNING FRÅN'],
    ['MB10202', '21.5', 'TRP1 INMATNING 1', 'INDEXERING FRÅN'],
    ['MB10203', '21.7', 'TRP1 INMATNING 1', 'INDEXERING TILL'],
    ['MB10204', '22.2', 'TRP1 INMATNING 1 STOPP', 'BAKRIKTNING FRÅN'],
    ['MB10205', '22.3', 'TRP1 SIMULERING 2 LIMNING', 'STOPP FRAMRIKTNING FRÅN'],
    ['MB10206', '22.5', 'TRP1 MONTERING 1 STOPP 1', 'FRAMRIKTNING FRÅN'],
    ['MB10207', '22.6', 'TRP1 MONTERING 1 STOPP 2', 'FRAMRIKTNING FRÅN'],
  ];
  const VX = (i) => 150 + i * 103;

  function blad615(g) {
    t(g, 92, 132, '-KE10200', 'eb', { 'text-anchor': 'end' }); t(g, 92, 142, '/614.0', 'es', { 'text-anchor': 'end' });
    el('rect', { x: 98, y: 122, width: 826, height: 346, class: 'ebox' }, g);
    ln(g, 98, 140, 924, 140); ln(g, 98, 186, 924, 186); ln(g, 98, 228, 924, 228);
    t(g, 140, 135, 'VTUX', 'et'); t(g, 520, 135, 'Ventilterminal', 'et'); t(g, 900, 135, 'FESTO', 'et', { 'text-anchor': 'end' });
    VENTILER.forEach((d, i) => {
      const x = VX(i);
      t(g, x, 180, `Q1020.${i}`, 'ea', { 'text-anchor': 'middle' });
      pin(g, x, 206, i + 1);
      ln(g, x, 209, x, 408);
      if (i % 2 === 0) {
        if (i) ln(g, x - 52, 228, x - 52, 468);
        t(g, x - 49, 256, `-QM1020${i}`, 'ea'); t(g, x - 49, 266, `#PN/${d[1]}`, 'es');
      }
      // Ventilspolen: en rektangel, med ventilsymbolen bredvid
      el('rect', { x: x - 9, y: 408, width: 18, height: 9, class: 'ebox' }, g);
      ln(g, x + 9, 412, x + 18, 412, 'edashl');
      el('path', { d: `M ${x + 19} ${405} h 8 l -8 14 h 8 Z`, class: 'el' }, g);
      ln(g, x, 417, x, 424);
      t(g, x + 2, 406, '1', 'ex'); t(g, x + 2, 424, '2', 'ex');
      t(g, x, 436, '-' + d[0], 'et', { 'text-anchor': 'middle' });
      t(g, x, 446, `#PN/${d[1]}`, 'es', { 'text-anchor': 'middle' });
      rader(`${d[2]} ${d[3]}`, 22).forEach((r, j) => t(g, x - 44, 540 + j * 9.5, r, 'ex'));
    });
  }

  // ---- Bladen och deras förklaringar ----
  const BLAD = {
    618: {
      blad: 618, datum: '2024-10-24', titel: 'IO-Link Hub KE10300 Port X1.0-X1.3', rita: blad618,
      knapp: 'Blad 618 · givare (ingångar)',
      punkter: [
        { x: 500, y: 16, ruta: [18, 8, 964, 16], rub: 'Kolumnerna 0 till 9',
          txt: 'Varje blad är indelat i tio kolumner. De fungerar som rutorna på en karta. En hänvisning som <code>618.3</code> betyder blad 618, kolumn 3. Där står givaren BG10321.' },
        { x: 146, y: 64, ruta: [54, 46, 926, 108], rub: 'Apparaten -KE10300',
          txt: 'Den streckade ramen är en apparat: IO-Link-modulen <code>-KE10300</code> av typen IFM AL2321. Den sitter ute vid banan och samlar in givarnas signaler.' },
        { x: 150, y: 37, ruta: [20, 27, 116, 19], rub: 'Hänvisningarna vid namnet',
          txt: 'Vid apparatens namn står var den finns mer. <code>/619.0</code> betyder blad 619, kolumn 0: där fortsätter samma modul med portarna X1.4 till X1.7. <code>&amp;Dok+/20.2</code> betyder blad 20, kolumn 2, i dokumentdelen <code>&amp;Dok</code>. Det är bladet Layout noder &amp; HMI, som visar var modulen sitter. Bläddra dit, leta i rätt kolumn och sök efter samma namn.' },
        { x: 128, y: 172, ruta: [59, 182, 52, 116], rub: 'Pilarna: ledaren fortsätter på ett annat blad',
          txt: 'En pil betyder att ledaren inte slutar här, utan kommer från ett annat blad. <code>613.4 / KE10300_24V</code> läser du så här: gå till blad 613, kolumn 4, och leta efter samma namn, KE10300_24V. Där står en likadan pil med hänvisningen <code>618.0</code>, alltså tillbaka hit. Så följer du matningen bakåt, blad för blad.' },
        { x: 344, y: 100, ruta: [354, 100, 150, 16], rub: 'Adressen i PLC:n',
          txt: '<code>I1032.1</code> är ingångens adress i PLC:n. I programmet och i IO-listan skrivs den <code>%I1032.1</code>. Det är här ritningen och programmet möts.' },
        { x: 490, y: 138, ruta: [356, 124, 116, 22], rub: 'Stiften i kontakten',
          txt: 'Varje port är en M12-kontakt med numrerade stift. Stift 1 är +24 V, stift 3 är 0 V (GND), stift 4 är den första signalen och stift 2 den andra. En port tar alltså emot två givare.' },
        { x: 486, y: 222, ruta: [348, 200, 126, 62], rub: 'Kabeln och ledarnas färger',
          txt: 'Kabeln heter <code>-WXG10321</code>. PUR 4x0,34 mm² betyder fyra ledare med 0,34 mm² area. Färgerna står vid varje ledare: BK svart, BU blå, BN brun, WH vit. Med dem hittar du rätt ledare i verkligheten.' },
        { x: 553, y: 364, ruta: [344, 294, 200, 56], rub: 'Y-fördelaren -XG10321',
          txt: 'En Y-fördelare delar en port på två givare. Båda får samma matning. Den vänstra givarens signal går till stift 4 och den högras till stift 2.' },
        { x: 440, y: 464, ruta: [376, 448, 52, 32], rub: 'Symbolen för en givare',
          txt: 'Rutan med en romb är en induktiv givare, en som känner av metall utan att röra den. Sn=7mm är avkänningsavståndet: paletten måste komma inom 7 mm.' },
        { x: 361, y: 498, ruta: [374, 484, 72, 34], rub: 'Namnet och korsreferensen',
          txt: '<code>-BG10321</code> är givarens namn, samma som i programmet: <code>"+TRP1-BG10321"</code>. Raden <code>&amp;Dok+/22.0</code> är en korsreferens. Den säger att givaren också finns på blad 22, kolumn 0. Det är layouten som visar var på banan den sitter.' },
        { x: 361, y: 548, ruta: [374, 531, 186, 34], rub: 'Funktionstexten',
          txt: 'Texten längst ned säger vad givaren gör, på vanlig svenska: TRP1 INMATNING 1 STOPP 1 FRAMRIKTNING GIVARE 1. Samma text står som kommentar i IO-listan.' },
        { x: 870, y: 584, ruta: [18, 590, 964, 52], rub: 'Ritningshuvudet',
          txt: 'Här står vad bladet visar, vilket projekt det hör till (<code>=ea090511</code>), var i anläggningen (<code>+TRP1</code>, Transportör 1) och bladets nummer: 618 av 258 blad. Bladnumren är inte löpande, utan grupperade efter innehåll. Siffrorna 617 och 619 i hörnen är bladet före och bladet efter.' },
      ],
    },
    615: {
      blad: 615, datum: '2024-12-06', titel: 'IO-Link Ventilterminal KE10200 Ventil 1-4', rita: blad615,
      knapp: 'Blad 615 · ventiler (utgångar)',
      punkter: [
        { x: 60, y: 110, ruta: [44, 118, 884, 112], rub: 'Ventilterminalen -KE10200',
          txt: 'Ventilterminalen är en rad ventiler med gemensam tryckluft och gemensam kommunikation. Den styrs av PLC:n över IO-Link.' },
        { x: 200, y: 164, ruta: [124, 168, 54, 16], rub: 'Adressen i PLC:n',
          txt: '<code>Q1020.0</code> är en utgång. I programmet skrivs den <code>%Q1020.0</code>. När programmet sätter den till 1 får ventilspolen ström.' },
        { x: 122, y: 410, ruta: [136, 400, 50, 50], rub: 'Ventilspolen -MB10200',
          txt: 'Den lilla rektangeln är spolen i en magnetventil. Symbolen bredvid visar att den styr en ventil. Namnet är samma som i programmet: <code>"+TRP1-MB10200"</code>.' },
        { x: 215, y: 448, ruta: [130, 438, 46, 12], rub: 'Hänvisning till pneumatikschemat',
          txt: '<code>#PN/21.2</code> pekar till pneumatikschemat (#PN), blad 21 kolumn 2. Där ser du vilken cylinder ventilen driver och hur slangarna går. El och luft ritas på olika blad.' },
        { x: 396, y: 290, ruta: [304, 244, 54, 26], rub: 'Ventilen -QM10202 har två spolar',
          txt: 'Indexeringen har en ventil med två spolar: <code>-MB10202</code> kör den FRÅN (ner) och <code>-MB10203</code> kör den TILL (upp). Programmet ska inte sätta båda till 1 samtidigt.' },
        { x: 92, y: 548, ruta: [104, 531, 100, 34], rub: 'Funktionstexten',
          txt: 'TRP1 INMATNING 1 STOPP 1 FRAMRIKTNING FRÅN. Ordet FRÅN betyder att stoppet går undan när utgången är 1, så att paletten släpps förbi.' },
      ],
    },
  };

  // ---- Visa ett blad ----
  const svg = $('blad');
  let aktuellt = null, vald = 0;

  function visa(nr) {
    aktuellt = BLAD[nr]; vald = 0;
    svg.textContent = '';
    ram(svg, aktuellt);
    aktuellt.rita(svg);
    aktuellt.mark = el('rect', { class: 'emark', rx: 4 }, svg);
    aktuellt.punkter.forEach((p, i) => {
      const g = el('g', { class: 'epunkt', tabindex: 0, role: 'button', 'aria-label': `${i + 1}. ${p.rub}` }, svg);
      el('circle', { cx: p.x, cy: p.y, r: 11 }, g);
      el('text', { x: p.x, y: p.y + 4.5, 'text-anchor': 'middle' }, g, String(i + 1));
      g.addEventListener('click', () => välj(i));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); välj(i); } });
      p.g = g;
    });
    $('punkter').innerHTML = aktuellt.punkter.map((p, i) => `<button type="button" class="pbtn" data-i="${i}"><b>${i + 1}</b>${p.rub}</button>`).join('');
    for (const b of document.querySelectorAll('.bladval .tab')) b.classList.toggle('active', Number(b.dataset.blad) === nr);
    välj(0);
  }

  function välj(i) {
    vald = i;
    const p = aktuellt.punkter[i];
    const [x, y, w, h] = p.ruta;
    for (const [k, v] of [['x', x], ['y', y], ['width', w], ['height', h]]) aktuellt.mark.setAttribute(k, v);
    aktuellt.punkter.forEach((q, j) => q.g.classList.toggle('vald', j === i));
    for (const b of document.querySelectorAll('.pbtn')) b.classList.toggle('vald', Number(b.dataset.i) === i);
    $('forklaring').innerHTML = `<h3><b class="nr">${i + 1}</b>${p.rub}</h3><p>${p.txt}</p>`;
  }

  $('punkter').addEventListener('click', (e) => { const b = e.target.closest('.pbtn'); if (b) välj(Number(b.dataset.i)); });
  $('bladval').innerHTML = [BLAD[618], BLAD[615]].map((b) => `<button type="button" class="tab" data-blad="${b.blad}">${b.knapp}</button>`).join('');
  $('bladval').addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (b) visa(Number(b.dataset.blad)); });
  $('btnNasta').addEventListener('click', () => välj((vald + 1) % aktuellt.punkter.length));
  $('btnForra').addEventListener('click', () => välj((vald + aktuellt.punkter.length - 1) % aktuellt.punkter.length));
  visa(618);
})();
