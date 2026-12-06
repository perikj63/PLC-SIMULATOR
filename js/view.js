// Ritar Transportör 1 uppifrån i en SVG, med samma upplägg som EPLAN-blad 22
// "Layout Transportör 1" och HMI-bilden "Givarlayout Transportör 1": banan i
// mitten och givarnas namn ovanför och under, med blå pilar till platsen där
// givaren sitter. Varje signal har en lampa som lyser grön när den är 1.
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const X0 = 40;            // banans vänstra ände i SVG
  const X1 = 1560;          // banans högra ände
  const TOP = 334;          // övre bandet (överkant)
  const BOT = 414;          // undre bandet (överkant)
  const STRAND = 12;        // bandets bredd
  const MID = (TOP + BOT + STRAND) / 2;
  const LINE = 13;          // radavstånd i namnrutorna
  const CHAR = 6.0;         // teckenbredd i namnrutorna (10 px monospace)
  const HEAD = 17;          // rubrikens höjd i namnrutorna
  const SEP = 4;          // extra avstånd vid strecket mellan två signalgrupper

  // Varje station har en egen färg. Den syns i zonen på banan, i rubriken på
  // namnrutorna och i pilarna, så att det syns vad som hör ihop.
  const COLORS = {
    'Buffert 1': '#64748b', 'Inmatning 1': '#0f766e', 'Simulering 1': '#b91c1c', 'Motor MA21000': '#a16207',
    'Simulering 2': '#0369a1', 'Montering 1': '#7c3aed', 'Montering 2': '#c2410c', 'Simulering 3': '#be185d',
    'Utmatning 1': '#1d4ed8',
    // Transportör 2 (används på Manuell).
    'Inmatning 2': '#047857', 'Simulering 4': '#b45309', 'Utmatning 2': '#4338ca',
  };
  const COLOR_KEYS = Object.keys(COLORS);
  root.STATION_COLORS = COLORS;

  // Stationernas zoner på banan (mm från vänster) med namnet under banan.
  // Simulering 1 är laserlådan, som har en egen skylt.
  const STATIONS = [
    ['Buffert 1', 'Buffert 1', 0, 470], ['Inmatning 1', 'Inmatning 1', 480, 905],
    ['Simulering 2', 'Simulering 2 TIM (limning)', 1290, 1560], ['Montering 1', 'Montering 1 celler', 1890, 2400],
    ['Montering 2', 'Montering 2 busbar', 3010, 3500], ['Simulering 3', 'Simulering 3 kontroll', 3560, 3905],
    ['Utmatning 1', 'Utmatning 1', 3990, 4715],
  ];

  // Var stationens mitt ligger, som andel av ritningens bredd. Manuell lägger
  // stationernas kort under rätt ställe på linen med hjälp av den.
  root.STATION_POS = Object.fromEntries(STATIONS.map(([k, , a, b]) =>
    [k, (X0 + ((a + b) / 2) * (X1 - X0) / root.PLANT_GEO.beltLen) / 1600]));

  // Stationen som en signal eller ruta hör till: "Montering 1 stopp 2" ger "Montering 1".
  const stationKey = (title) => (title.match(/^\S+ \d+/) || [title])[0];

  // Robotarna, sedda uppifrån som på översiktsbilden i HMI:n.
  //   +ROB1 IRB 5710     sexaxlig robot på golvet bakom banan
  //   +ROB2 IRB 910INV   hängande SCARA i stativet över Montering 1
  //   +ROB3 IRB 365      deltarobot (FlexPicker) i stativet över Montering 2
  // base: foten relativt mitten av indexeringen (px). arms: armarnas längd.
  // pick: var roboten hämtar delar (magasin, transportör 2 och 3), relativt foten.
  // home: verktygets viloläge, relativt foten.
  const ROBOTS = [
    { name: '+ROB1', model: 'IRB 5710', kind: 'arm', index: 0, base: [100, -150], arms: [110, 100], pick: [-80, -40], home: [25, 55], item: 'box', ov: 'small' },
    // Robot 1 på Översikt cell: större och där den står på HMI-bilden, så att
    // den når Magasin 1 med modullådorna. at: foten i ritningens pixlar.
    // six: ritad som en sexaxlig robot uppifrån (fläns, vridbar överdel,
    // överarm och underarm i samma lodräta plan, handled och verktyg).
    // Värdet är skalan på roboten.
    { name: '+ROB1', model: 'IRB 5710', kind: 'arm', index: 0, at: [400, -60], arms: [420, 380], pick: [13, -395], home: [70, 250], item: 'box', ov: 'big', size: 2.2, six: 1.4 },
    // Robot 2 hämtar cellerna till vänster om sig, där Transportör 2 kommer in:
    // den cell som står närmast Transportör 1 (främst på bandet).
    { name: '+ROB2', model: 'IRB 910INV', kind: 'scara', index: 1, base: [0, -135], arms: [80, 70], pick: [-95, 62], home: [30, 40], item: 'cell' },
    { name: '+ROB3', model: 'IRB 365', kind: 'delta', index: 2, base: [0, -100], pick: [22, -55], home: [0, 40], item: 'busbar' },
  ];
  const PORTAL = [1900, 3570];    // stativet för Robot 2 och 3 (mm längs banan)

  // Punkten en andel u (0-1) längs en bruten linje.
  function alongPolyline(pts, u) {
    const seg = [];
    let total = 0;
    for (let i = 1; i < pts.length; i++) {
      const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      seg.push(l);
      total += l;
    }
    let left = Math.min(Math.max(u, 0), 1) * total;
    for (let i = 0; i < seg.length; i++) {
      if (left <= seg[i] || i === seg.length - 1) {
        const f = seg[i] ? Math.min(left / seg[i], 1) : 0;
        return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
      }
      left -= seg[i];
    }
    return pts[pts.length - 1];
  }

  const lerp = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  const ease = (u) => u * u * (3 - 2 * u);

  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  class PlantView {
    constructor(svg, plant) {
      this.svg = svg;
      this.plant = plant;
      this.palletEls = new Map();
      this.tags = new Map(root.IO_TAGS.map((t) => [t.addr, t]));
      this.build();
    }

    px(mm) {
      return X0 + (mm * (X1 - X0)) / root.PLANT_GEO.beltLen;
    }

    // Hela taggnamnet, som på HMI:n: "+TRP1-BG10321".
    tagName(addr) {
      return this.tags.get(addr).name;
    }

    build() {
      const g = root.PLANT_GEO;
      const L = root.PLANT_LAYOUT;
      const svg = this.svg;
      const px = (mm) => this.px(mm);
      svg.innerHTML = '';
      el('defs', {}, svg).innerHTML =
        '<marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
        '<path d="M0,0 L10,5 L0,10 z" class="arrow-head"/></marker>' +
        // Mjukt sken där lasern texturerar modulens botten.
        '<filter id="laserBlur" x="-2" y="-0.2" width="5" height="1.4"><feGaussianBlur stdDeviation="3"/></filter>' +
        // En pilspets i varje stationsfärg.
        COLOR_KEYS.map((k, i) => `<marker id="arrow-s${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">` +
          `<path d="M0,0 L10,5 L0,10 z" fill="${COLORS[k]}"/></marker>`).join('');

      el('text', { x: X0, y: 22, class: 'title trp1-head' }, svg, 'Layout Transportör 1');
      el('text', { x: X0 + 186, y: 22, class: 'subtitle trp1-head' }, svg, '+TRP1 · EPLAN ea090511 blad 22 · framriktning → · stoppen för framriktning (→) i övre raden, för bakriktning (←) i undre');

      // Simulering 1 laser: en låda av rökfärgat glas över banan med skylten
      // "Laser (texturering)", och en lång röd lysdiodlist (-EA10/-EA10.1)
      // som tänds när PLC:n sätter -KF10.
      const lx0 = px(g.laser[0]), lx1 = px(g.laser[1]);
      el('rect', { x: lx0, y: TOP - 30, width: lx1 - lx0, height: BOT - TOP + STRAND + 48, rx: 4, class: 'laser-zone' }, svg);
      // Skylten sitter på lådans framsida, under banan i ritningen.
      el('rect', { x: (lx0 + lx1) / 2 - 58, y: BOT + STRAND + 22, width: 116, height: 18, rx: 2, class: 'laser-plate', style: `stroke: ${COLORS['Simulering 1']}; stroke-width: 2` }, svg);
      const plate = el('text', { x: (lx0 + lx1) / 2, y: BOT + STRAND + 35, class: 'laser-name', 'text-anchor': 'middle' }, svg, 'Laser (texturering)');
      el('title', {}, plate, 'Lasern texturerar botten i modullådan där limmet (TIM) ska ligga');
      this.laserLed = el('rect', { x: lx0 + 8, y: TOP - 24, width: lx1 - lx0 - 16, height: 9, rx: 4, class: 'laser-led' }, svg);
      this.laserLed2 = el('rect', { x: lx0 + 8, y: BOT + STRAND + 6, width: lx1 - lx0 - 16, height: 9, rx: 4, class: 'laser-led' }, svg);

      // Ramen och de två banden
      const frame = el('rect', { x: X0 - 6, y: TOP - 2, width: X1 - X0 + 12, height: BOT - TOP + STRAND + 4, class: 'frame' }, svg);
      this.strands = [TOP, BOT].map((y) => {
        el('rect', { x: X0, y, width: X1 - X0, height: STRAND, class: 'strand' }, svg);
        return el('line', { x1: X0, y1: y + STRAND / 2, x2: X1, y2: y + STRAND / 2, class: 'strand-marks' }, svg);
      });
      el('rect', { x: X0 - 8, y: TOP - 4, width: 8, height: BOT - TOP + STRAND + 8, class: 'endcap' }, svg);
      el('rect', { x: X1, y: TOP - 4, width: 8, height: BOT - TOP + STRAND + 8, class: 'endcap' }, svg);

      // Stationernas zoner: en svag färg mellan banden och en färgad list
      // under banan med stationens namn. Namnen läggs överst (i slutet av
      // build), så att pilarna inte går över dem.
      this.stationTags = el('g', {});
      for (const [key, name, a, b] of STATIONS) {
        const c = COLORS[key], x = px(a) + 2, w = px(b) - px(a) - 4;
        el('rect', { x, y: TOP + STRAND, width: w, height: BOT - TOP - STRAND, fill: c, class: 'zone' }, svg);
        el('rect', { x, y: BOT + STRAND + 3, width: w, height: 3, rx: 1.5, fill: c }, this.stationTags);
        const tw = name.length * 6.4 + 14;
        el('rect', { x: (px(a) + px(b)) / 2 - tw / 2, y: BOT + STRAND + 9, width: tw, height: 17, rx: 8.5, fill: c }, this.stationTags);
        el('text', { x: (px(a) + px(b)) / 2, y: BOT + STRAND + 21.5, class: 'station', 'text-anchor': 'middle' }, this.stationTags, name);
      }

      // Motorn MA21000 med drivaxeln tvärs över banan
      const mx = px(L.DRIVE.x);
      el('line', { x1: mx, y1: TOP - 10, x2: mx, y2: BOT + STRAND + 4, class: 'shaft' }, svg);
      this.motor = el('rect', { x: mx - 16, y: TOP - 44, width: 32, height: 32, rx: 6, class: 'motor' }, svg);
      el('text', { x: mx, y: TOP - 23, class: 'motor-m', 'text-anchor': 'middle' }, svg, 'M');

      // Indexeringarna PE 2 med lyftplattan, ritade uppifrån från CAD-modellen
      // (indexcad.js), som på blad 22. De ligger under banden och under
      // paletterna. Plattans färg visar läget: grå = nere, blå = uppe, gul =
      // roboten arbetar. Givarna för nere och uppe sitter i lägesavkänningen.
      const P = g.palletLen, IS = L.INDEX_SHAPE, mm = (v) => (v * (X1 - X0)) / g.beltLen;
      const IC = root.INDEX_CAD, k = mm(P) / 331;   // px per verklig mm (paletten är 331 mm i CAD)
      this.indexSense = [];
      const underBelts = frame.nextSibling;   // första bandet: indexeringen läggs mellan ramen och banden
      this.indexEls = L.INDEXES.map((d) => {
        const grp = el('g', { class: 'index-unit' });
        svg.insertBefore(grp, underBelts);
        let plate;
        if (IC) {
          const u = el('g', { transform: `translate(${px(d.x).toFixed(2)},${MID}) scale(${k.toFixed(4)})` }, grp);
          // Lyftplattans kontur, avläst från CAD-bilden: färgen visar läget.
          plate = el('path', { d: 'M-148,-120H129V80H157V120H-119V-80H-148Z', class: 'index' }, u);
          el('path', { d: IC.unitPath, class: 'index-cad', 'vector-effect': 'non-scaling-stroke' }, u);
          el('path', { d: IC.sensePath, class: 'index-cad sense', 'vector-effect': 'non-scaling-stroke' }, u);
        } else {
          plate = el('rect', { x: px(d.x - P / 2 + 25), y: TOP + STRAND + 6, width: mm(P - 50), height: BOT - TOP - STRAND - 12, rx: 4, class: 'index' }, grp);
        }
        el('title', {}, grp, `${d.name} (Bosch Rexroth PE 2)\nLyftplattan lyfter paletten från bandet så att ${d.robot} kan arbeta.\nNere: ${this.tagName(d.sDown)} %${d.sDown}, uppe: ${this.tagName(d.sUp)} %${d.sUp}`);
        this.indexSense.push({ y: MID + mm(IS.down[1]), down: d.x + IS.down[0], up: d.x + IS.up[0] });
        return plate;
      });

      // Stativet med kryssförband som Robot 2 och 3 hänger i (under paletterna)
      const fx0 = px(PORTAL[0]), fx1 = px(PORTAL[1]), fy0 = MID - 200, fy1 = BOT + STRAND + 8;
      const portal = el('g', { class: 'portal' }, svg);
      el('rect', { x: fx0, y: fy0, width: fx1 - fx0, height: fy1 - fy0 }, portal);
      const fxm = (fx0 + fx1) / 2;
      for (const [a, b] of [[fx0, fxm], [fxm, fx1]]) {
        el('line', { x1: a, y1: fy0, x2: b, y2: fy1 }, portal);
        el('line', { x1: b, y1: fy0, x2: a, y2: fy1 }, portal);
      }

      // Stoppen sitter under paletterna, som i CAD-modellen: i två rader
      // 102 mm från banans mitt. Stoppen för framriktning i övre raden, de
      // för bakriktning i undre. Ett stopp är en kropp med spärren vid
      // anläggningsytan (svart när den är uppe) och en pil åt det håll
      // paletterna stoppas. Kroppen ligger efter ytan, sett i stoppets riktning.
      const S = L.STOP_SHAPE, mmPx = (mm) => (mm * (X1 - X0)) / g.beltLen;
      this.rowFwd = MID - mmPx(S.row);
      this.rowBack = MID + mmPx(S.row);
      const sh = mmPx(S.width);
      const drawStop = (s, back, i) => {
        const y = back ? this.rowBack : this.rowFwd;
        const x0 = back ? px(s.x - S.to) : px(s.x + S.from), w = mmPx(S.to - S.from);
        const grp = el('g', { class: 'stop' + (back ? ' back' : ''), 'data-detail': (back ? 'back:' : 'fwd:') + i }, svg);
        el('rect', { x: x0, y: y - sh / 2, width: w, height: sh, rx: 2, class: 'stop-body' }, grp);
        el('rect', { x: px(s.x) - 1.5, y: y - sh / 2 - 1, width: 3, height: sh + 2, rx: 1, class: 'stop-latch' }, grp);
        // Pilen: åt höger för framriktning, åt vänster för bakriktning.
        const ax = x0 + w / 2 + (back ? -1 : 1), d = back ? -1 : 1;
        el('path', { d: `M${ax - 4 * d},${y - 4} L${ax + 4 * d},${y} L${ax - 4 * d},${y + 4} Z`, class: 'stop-dir' }, grp);
        el('title', {}, grp, `${s.name} (${back ? 'bakriktning ←' : 'framriktning →'})\nKlicka för en detaljbild från sidan.`);
        return grp;
      };
      this.stopEls = L.STOPS.map((s, i) => drawStop(s, false, i));
      this.stopBackEls = L.STOPS_BACK.map((s, i) => drawStop(s, true, i));
      // Givarna vid stoppen sitter också under paletterna. Punkterna läggs
      // här, under paletterna, av placeBlocks.
      this.underLayer = el('g', { class: 'under-pallets' }, svg);
      // När man har zoomat in: ventilens namn och stoppets läge vid stoppet.
      // Framriktningens stopp har texten ovanför raden, bakriktningens under.
      this.noteLayer = el('g', {});   // läggs överst i slutet av build
      const stopNote = (s, back, i) => {
        const g2 = el('g', { class: 'zoom-only stop-note', 'data-xref': `"${this.tagName(s.valve)}"`, 'data-detail': (back ? 'back:' : 'fwd:') + i }, this.noteLayer);
        const x = px(s.x) + (back ? -1 : 1), a = back ? 'end' : 'start';
        const y = back ? this.rowBack + sh / 2 + 5 : this.rowFwd - sh / 2 - 7;
        el('text', { x, y, 'text-anchor': a, class: 'zn-name' }, g2, this.tagName(s.valve).replace(/^\+\w+/, ''));
        const st = el('text', { x, y: y + 5, 'text-anchor': a, class: 'zn-state' }, g2, '');
        el('title', {}, g2, `${s.name}: ${this.tagName(s.valve)} %${s.valve}\n${this.tags.get(s.valve).comment}\nUtan luft trycker fjädern upp stoppet. Utgången 1 = luft = stoppet nere.\nKlicka för en detaljbild från sidan.`);
        return st;
      };
      this.stopNotes = L.STOPS.map((s, i) => stopNote(s, false, i));
      this.stopBackNotes = L.STOPS_BACK.map((s, i) => stopNote(s, true, i));

      this.palletLayer = el('g', { class: 'pallet-layer' }, svg);
      // Rött sken över modulen när lasern lyser
      this.laserGlow = el('rect', { x: lx0, y: TOP, width: lx1 - lx0, height: BOT - TOP + STRAND, class: 'laser-glow' }, svg);
      // Lådans tak av rökfärgat glas: paletterna syns igenom.
      el('rect', { x: lx0, y: TOP - 6, width: lx1 - lx0, height: BOT - TOP + STRAND + 12, rx: 3, class: 'laser-glass' }, svg);

      // Slutet av Transportör 2 till vänster om Robot 2, med celler som Robot 4
      // och 5 har plockat ur Magasin 3 och 4.
      const m1 = this.px(L.INDEXES[1].x);
      const t2 = el('g', { class: 'trp2' }, svg);
      el('title', {}, t2, '+TRP2 Transportör 2: celler till Robot 2 (se Givarlayout Transportör 2 på HMI:n)');
      // Bandet slutar strax ovanför Transportör 1. Cellerna står på längden.
      el('rect', { x: m1 - 114, y: MID - 164, width: 38, height: 104, rx: 3, class: 'trp2-belt' }, t2);
      // Cellerna på bandet: plats 0 är längst fram, närmast Transportör 1, där
      // Robot 2 plockar. När roboten tar en cell glider de andra fram en plats.
      this.trp2Row = el('g', { class: 'trp2-cells' }, t2);
      this.trp2Cells = [0, 1, 2, 3].map((i) => el('rect', { x: m1 - 102, y: MID - 84 - i * 25, width: 14, height: 22, rx: 2, class: 'cell' }, this.trp2Row));
      this.trp2Shown = 4;
      el('text', { x: m1 - 118, y: MID - 150, class: 'robot-model', 'text-anchor': 'end' }, t2, '+TRP2');

      // Transportör 3: ett blått band bredvid Montering 2 med 3 rader om 14
      // busbars. Kameran sitter över bandets vänstra ände, där rad 1 står från
      // början. Bandet matar raderna åt vänster mot kameran. Cognex-kameran
      // sitter i taket där Robot 3 är infäst och ser raden där roboten plockar.
      const m2 = this.px(L.INDEXES[2].x);
      const T3 = L.TRP3;
      this.trp3Cam = m2 + 22;                     // samma ställe som Robot 3 plockar
      this.trp3Scale = 0.433;                     // px per mm på bandet
      const t3 = el('g', { class: 'trp3' }, svg);
      el('title', {}, t3, '+TRP3 Transportör 3: busbars till Robot 3. Bandet matas fram med "+TRP3-TA23000 Fram" %Q2300.0');
      const beltEnd = this.trp3Cam + (T3.rows - 1) * T3.pitch * this.trp3Scale + 14;
      el('rect', { x: m2 + 8, y: MID - 182, width: beltEnd - m2 - 8, height: 56, rx: 3, class: 'trp3-belt' }, t3);
      el('text', { x: beltEnd, y: MID - 186, class: 'robot-model', 'text-anchor': 'end' }, t3, '+TRP3');
      this.trp3Rows = el('g', {}, t3);
      // Cognex-kameran: gul, med synfältet ner mot raden. Lyser grönt när den ser busbars.
      const cam = el('g', { class: 'cognex' }, svg);
      el('title', {}, cam, '"+TRP3 Cognex Busbar" %I3010.0 · Cognex-kameran i taket ser busbars under sig');
      this.trp3Fov = el('polygon', { points: `${this.trp3Cam - 4},${MID - 196} ${this.trp3Cam + 4},${MID - 196} ${this.trp3Cam + 10},${MID - 128} ${this.trp3Cam - 10},${MID - 128}`, class: 'cognex-fov' }, cam);
      el('rect', { x: this.trp3Cam - 9, y: MID - 206, width: 18, height: 14, rx: 2, class: 'cognex-body' }, cam);
      el('circle', { cx: this.trp3Cam, cy: MID - 199, r: 3.5, class: 'cognex-lens' }, cam);
      el('text', { x: this.trp3Cam + 13, y: MID - 196, class: 'robot-model' }, cam, 'Cognex');

      this.markers = [];
      this.dots = [];
      this.buildBlocks();
      this.buildCellSensors();
      this.buildRobots();
      svg.appendChild(this.stationTags);
      svg.appendChild(this.noteLayer);

      this.count = el('text', { x: X1, y: 44, class: 'count', 'text-anchor': 'end' }, svg, '');
    }

    // Bågen med 8 lasergivare vid Montering 1, en per cellplats. Den går
    // tvärs över banan strax efter Montering 1 stopp 2 och ser in i
    // modullådan från sidan. När en givare ser en cell lyser den grönt och en
    // laserstråle går till cellen.
    buildCellSensors() {
      const L = root.PLANT_LAYOUT;
      const d = L.INDEXES.find((x) => x.cellSensors);
      const stop = L.STOPS.find((s) => Math.abs(s.x - root.PLANT_GEO.palletLen / 2 - d.x) < 1);
      // Bågen står efter stoppen och deras givare i båda raderna, så att den
      // inte döljer dem: stopp 2 i framriktning och stoppet i bakriktning
      // strax efter (Montering 1 stopp 1 bak, med givare 1 till höger).
      const back = L.STOPS_BACK.filter((b) => b.x > stop.x && b.x - stop.x < 150);
      const clear = Math.max(stop.x + L.STOP_SHAPE.to, stop.x + L.SENSOR_AFTER,
        ...back.map((b) => Math.max(b.x - L.STOP_SHAPE.from, b.x + L.SENSOR_BEFORE)));
      const x0 = this.px(clear) + 8;
      const g = el('g', { class: 'cell-arc' }, this.svg);
      const heads = d.cellSensors.map((a, k) => {
        const u = (k - 3.5) / 3.5;
        return { a, k, x: x0 + 5 * (1 - u * u), y: MID + (k - 3.5) * 9.5 };
      });
      const legs = [[x0 - 1, TOP - 8], ...heads.map((h) => [h.x + 4, h.y]), [x0 - 1, BOT + STRAND + 8]];
      el('polyline', { points: legs.map((p) => p.join(',')).join(' '), class: 'arc-stand' }, g);
      this.cellHeads = heads.map((h) => {
        const beam = el('line', { class: 'cell-beam' }, g);
        const hg = el('g', {}, g);
        el('rect', { x: h.x - 3.5, y: h.y - 3.5, width: 7, height: 7, rx: 1.5, class: 'arc-head' }, hg);
        const led = el('circle', { cx: h.x, cy: h.y, r: 1.8, class: 'arc-led' }, hg);
        el('title', {}, hg, `${this.tagName(h.a)}  %${h.a}
${this.tags.get(h.a).comment}`);
        return Object.assign(h, { beam, led });
      });
      this.cellIndex = d;
    }

    // Biten av Transportör 2 vid Robot 2: så många celler som finns kvar att
    // lägga i modulerna (högst 4), minus den som Robot 2 har i gripdonet.
    // Bakåt blir det ingen kö: cellen som Robot 2 lägger tillbaka åker
    // direkt iväg på bandet, så där syns högst en cell, och bara en stund.
    renderTrp2Stub(p) {
      const G = root.PLANT_GEO, d = root.PLANT_LAYOUT.INDEXES[1], st = p.indexes[1];
      const g = this.trp2Row;
      if (p.cellFeed === 'trp2') {
        // Cellerna kommer på Transportör 2: visa de som står närmast änden.
        const L2 = root.TRP2_LAYOUT;
        const has = (k) => p.trp2.covered(L2.END - k * L2.CELL - L2.CELL / 2);
        g.style.transition = 'none';
        g.style.transform = 'translateY(0)';
        g.style.opacity = '1';
        this.trp2Cells.forEach((c, k) => c.setAttribute('visibility', has(k) ? 'visible' : 'hidden'));
        this.trp2Shown = -1;
        this.trp2Back = false;
        return;
      }
      if (p.lastDir < 0) {
        // Robot 2 bär cellen tillbaka under andra halvan av rörelsen.
        const carry = st.busy && st.undo && (st.work % d.step) / d.step >= 0.5;
        if (!this.trp2Back) {
          this.trp2Back = true;
          this.trp2Cells.forEach((c) => c.setAttribute('visibility', 'hidden'));
        }
        if (this.trp2Carry && !carry) {
          // Cellen är släppt på bandet: den syns och glider bort från Transportör 1.
          this.trp2Cells.forEach((c, i) => c.setAttribute('visibility', i === 0 ? 'visible' : 'hidden'));
          g.style.transition = 'none';
          g.style.transform = 'translateY(0)';
          g.style.opacity = '1';
          g.getBoundingClientRect();
          g.style.transition = 'transform 0.9s ease-in, opacity 0.9s ease-in';
          g.style.transform = 'translateY(-75px)';
          g.style.opacity = '0';
        }
        this.trp2Carry = carry;
        this.trp2Shown = -1;   // framåt igen: räkna om
        return;
      }
      if (this.trp2Back) {
        this.trp2Back = false;
        this.trp2Carry = false;
        g.style.transition = 'none';
        g.style.transform = 'translateY(0)';
        g.style.opacity = '1';
      }
      const placed = p.pallets.reduce((n, q) => n + q.cells, 0);
      const holding = st.busy && !st.undo && (st.work % d.step) / d.step < 0.5 ? 1 : 0;
      const n = Math.max(0, Math.min(4, p.pallets.length * G.cells - placed, p.left([3, 4])) - holding);
      if (n === this.trp2Shown) return;
      this.trp2Cells.forEach((c, i) => c.setAttribute('visibility', i < n ? 'visible' : 'hidden'));
      if (n < this.trp2Shown && n > 0) {
        // Den främsta cellen är tagen: resten börjar en plats längre bak och glider fram.
        g.style.transition = 'none';
        g.style.transform = 'translateY(-25px)';
        g.getBoundingClientRect();
        g.style.transition = 'transform 0.4s ease-out';
        g.style.transform = 'translateY(0)';
      }
      this.trp2Shown = n;
    }

    // Busbarsraderna på Transportör 3 där de står just nu.
    renderTrp3(p, inp) {
      const key = p.trp3.map((r) => `${r.pos.toFixed(1)}:${r.n}`).join(' ');
      this.trp3Fov.classList.toggle('on', !!inp[root.PLANT_LAYOUT.TRP3.camera]);
      if (key === this.trp3Key) return;
      this.trp3Key = key;
      this.trp3Rows.innerHTML = '';
      for (const r of p.trp3) {
        const x = this.trp3Cam + r.pos * this.trp3Scale;
        // 14 i raden: två kolumner om 7.
        for (let k = 0; k < r.n; k++) {
          el('rect', { x: x - 13 + (k >= 7 ? 14 : 0), y: MID - 177 + (k % 7) * 6.6, width: 12, height: 4, rx: 2, class: 'busbar' }, this.trp3Rows);
        }
      }
    }

    renderCellSensors(p, inp) {
      const g = root.PLANT_GEO, P = g.palletLen;
      const pal = p.pallets.find((q) => Math.abs(q.x + P / 2 - this.cellIndex.x) <= g.alignTol);
      const w = this.px(P) - X0;
      for (const h of this.cellHeads) {
        const on = !!inp[h.a];
        h.led.classList.toggle('on', on);
        h.beam.setAttribute('visibility', on && pal ? 'visible' : 'hidden');
        if (on && pal) {
          // Samma mått som i drawPallet: cellrad k i lådan.
          const by = MID - w * 0.38, bh = w * 0.76, ch = (bh - 8) / g.cells;
          h.beam.setAttribute('x1', h.x - 3.5); h.beam.setAttribute('y1', h.y);
          h.beam.setAttribute('x2', this.px(pal.x) + w * 0.5); h.beam.setAttribute('y2', by + 4 + (h.k + 0.5) * ch);
        }
      }
    }

    buildRobots() {
      const L = root.PLANT_LAYOUT;
      const P = root.PLANT_GEO.palletLen;
      const svg = this.svg;

      // Visionkameran vid Simulering 3. Ljuskäglan syns medan den fotograferar.
      const vs = L.STOPS.find((s) => s.vision);
      const vx = this.px(vs.x - P / 2);
      const cam = el('g', { class: 'camera' }, svg);
      this.cone = el('polygon', { points: `${vx - 6},${TOP - 30} ${vx + 6},${TOP - 30} ${vx + 32},${MID + 30} ${vx - 32},${MID + 30}`, class: 'cone' }, cam);
      el('rect', { x: vx - 13, y: TOP - 52, width: 26, height: 22, rx: 3, class: 'cam-body' }, cam);
      el('circle', { cx: vx, cy: TOP - 41, r: 6, class: 'cam-lens' }, cam);
      el('text', { x: vx, y: TOP - 58, class: 'robot-name', 'text-anchor': 'middle' }, cam, 'IFM Vision');

      this.robots = ROBOTS.map((r) => {
        const d = L.INDEXES[r.index];
        const bx = r.at ? r.at[0] : this.px(d.x) + r.base[0], by = r.at ? r.at[1] : MID + r.base[1];
        // ov: small syns inte på Översikt cell, big bara där.
        const g = el('g', { class: `robot ${r.kind}` + (r.ov ? ' ov-' + r.ov : '') }, svg);
        const parts = r.kind === 'delta' ? this.buildDelta(g, bx, by) : this.buildArm(g, r, bx, by);
        const tool = el('g', {}, g);
        el('rect', { x: -7, y: -7, width: 14, height: 14, rx: r.kind === 'delta' ? 7 : 3, class: 'gripper' }, tool);
        // Det roboten håller i: modullåda, en cell eller en busbar.
        const cell = el('g', {}, tool);
        el('rect', { x: -22, y: -4, width: 44, height: 8, class: 'cell' }, cell);
        el('rect', { x: -20, y: -4, width: 40, height: 5, class: 'cell-top' }, cell);
        const bar = el('g', {}, tool);
        el('rect', { x: -14, y: -3, width: 28, height: 6, rx: 1.5, class: 'busbar' }, bar);
        for (const sx of [-9, -3, 3, 9]) el('circle', { cx: sx, cy: 0, r: 1.4, class: 'stud' }, bar);
        const items = {
          box: el('rect', { x: -18, y: -18, width: 36, height: 36, rx: 2, class: 'module' }, tool),
          cell,
          busbar: bar,
          glue: el('circle', { r: 5, class: 'glue' }, tool),
        };
        if (r.kind === 'delta') g.appendChild(parts.body);   // deltarobotens kropp syns ovanför armarna
        // Namnet ovanför Robot 1 och 2 (Transportör 2 står till vänster om Robot 2),
        // till vänster om deltaroboten.
        const side = r.kind === 'arm' ? { x: bx, y: by - 40 * (r.size || 1), a: 'middle' }
          : r.kind === 'scara' ? { x: bx, y: by - 30, a: 'middle' } : { x: bx - 38, y: by + 4, a: 'end' };
        el('text', { x: side.x, y: side.y - 11, class: 'robot-name', 'text-anchor': side.a }, g, r.name);
        el('text', { x: side.x, y: side.y, class: 'robot-model', 'text-anchor': side.a }, g, r.model);
        const home = { x: bx + r.home[0], y: by + r.home[1] };
        return Object.assign({}, r, parts, { bx, by, home, cur: home, g, tool, items });
      });
    }

    // Sexaxlig robot (golv) och SCARA (hängande): två armar i planet sett uppifrån.
    buildArm(g, r, bx, by) {
      if (r.six) return this.buildSix(g, bx, by, r.six);
      const big = r.kind === 'arm', k = r.size || 1;
      if (big) el('rect', { x: bx - 34 * k, y: by - 34 * k, width: 68 * k, height: 68 * k, rx: 6 * k, class: 'robot-plate' }, g);
      else el('rect', { x: bx - 28, y: by - 20, width: 56, height: 40, rx: 4, class: 'robot-plate' }, g);
      el('circle', { cx: bx, cy: by, r: (big ? 26 : 18) * k, class: 'robot-base' }, g);
      const w1 = (big ? 24 : 20) * k, w2 = (big ? 18 : 15) * k;
      const l1o = el('line', { class: 'robot-link-o', 'stroke-width': w1 }, g);
      const l1 = el('line', { class: 'robot-link', 'stroke-width': w1 - 6 }, g);
      const l2o = el('line', { class: 'robot-link-o', 'stroke-width': w2 }, g);
      const l2 = el('line', { class: 'robot-link', 'stroke-width': w2 - 6 }, g);
      el('circle', { cx: bx, cy: by, r: (big ? 11 : 9) * k, class: 'robot-joint' }, g);
      const elbow = el('circle', { r: (big ? 9 : 8) * k, class: 'robot-joint' }, g);
      return { l1o, l1, l2o, l2, elbow };
    }

    // Sexaxlig robot sedd uppifrån, som en ABB IRB 5710: fläns med bultar,
    // överdelen (axel 1) som vrider sig mot målet med motorn på sidan, och
    // armen i en grupp som vrids med den. Överarmen och underarmen ligger i
    // samma lodräta plan, så uppifrån ligger de på en rad. renderRobots sätter
    // armarnas längd sedda uppifrån.
    buildSix(g, bx, by, k) {
      el('circle', { cx: bx, cy: by, r: 50 * k, class: 'r6-flange' }, g);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        el('circle', { cx: bx + 42 * k * Math.cos(a), cy: by + 42 * k * Math.sin(a), r: 3 * k, class: 'r6-bolt' }, g);
      }
      const arm = el('g', {}, g);
      const box = (x, y, w, h, rx, cls) => el('rect', { x: x * k, y: y * k, width: w * k, height: h * k, rx: rx * k, class: cls }, arm);
      box(-38, -40, 92, 80, 24, 'r6-body');
      box(-22, -56, 40, 18, 4, 'r6-dark');   // motor axel 1/2
      const upper = el('path', { class: 'r6-body' }, arm);
      const cable = el('line', { y1: 10 * k, y2: 10 * k, class: 'r6-cable' }, arm);
      el('circle', { cx: 0, cy: 0, r: 20 * k, class: 'r6-joint' }, arm);
      const elbow = el('g', {}, arm);
      el('rect', { x: -16 * k, y: 24 * k, width: 32 * k, height: 16 * k, rx: 4 * k, class: 'r6-dark' }, elbow);   // motor axel 3
      el('circle', { cx: 0, cy: 0, r: 28 * k, class: 'r6-body' }, elbow);
      el('circle', { cx: 0, cy: 0, r: 12 * k, class: 'r6-joint' }, elbow);
      const fore = el('path', { class: 'r6-body' }, arm);
      const wrist = el('circle', { r: 14 * k, class: 'r6-dark' }, arm);
      return { six: { arm, upper, cable, elbow, fore, wrist, k } };
    }

    // Deltarobot: kropp med tre motorer, tre armar ner till en liten verktygsplatta.
    buildDelta(g, bx, by) {
      const rods = [];
      for (let i = 0; i < 3; i++) {
        const a = ((-90 + i * 120) * Math.PI) / 180;
        const ux = bx + 46 * Math.cos(a), uy = by + 46 * Math.sin(a);   // överarmens yttre ände
        el('line', { x1: bx + 22 * Math.cos(a), y1: by + 22 * Math.sin(a), x2: ux, y2: uy, class: 'delta-upper' }, g);
        rods.push({ a, ux, uy, l1: el('line', { class: 'delta-rod' }, g), l2: el('line', { class: 'delta-rod' }, g) });
      }
      const body = el('g', {});
      for (let i = 0; i < 3; i++) {
        const a = ((-90 + i * 120) * Math.PI) / 180;
        el('circle', { cx: bx + 17 * Math.cos(a), cy: by + 17 * Math.sin(a), r: 15, class: 'robot-base' }, body);
      }
      el('circle', { cx: bx, cy: by, r: 16, class: 'robot-base' }, body);
      return { rods, body };
    }

    // Var ska robotens verktyg vara just nu, och vad håller den i?
    robotTarget(r, p) {
      const L = root.PLANT_LAYOUT;
      const P = root.PLANT_GEO.palletLen;
      const st = p.indexes[r.index], d = L.INDEXES[r.index];
      const place = { x: this.px(d.x), y: MID };
      const pick = { x: r.bx + r.pick[0], y: r.by + r.pick[1] };
      if (st.busy && r.six) {
        // Den stora Robot 1: från viloläget till magasinet, stanna och ta
        // lådan, till paletten och släpp den, tillbaka hem. Bakåt tvärtom:
        // hämta lådan på paletten och lägg den i magasinet.
        const f = (st.work % d.step) / d.step;
        const from = st.undo ? place : pick, to = st.undo ? pick : place;
        const seg = (u0, u1) => ease(Math.min(Math.max((f - u0) / (u1 - u0), 0), 1));
        if (f < 0.25) return { pos: lerp(r.home, from, seg(0, 0.25)), item: null };
        if (f < 0.35) return { pos: from, item: f >= 0.3 ? r.item : null };
        if (f < 0.65) return { pos: lerp(from, to, seg(0.35, 0.65)), item: r.item };
        if (f < 0.75) return { pos: to, item: f < 0.7 ? r.item : null };
        return { pos: lerp(to, r.home, seg(0.75, 1)), item: null };
      }
      if (st.busy) {
        // En rörelse: hämta, ut till paletten med delen, tillbaka tomhänt.
        // Bakåt tvärtom: tomhänt ut till paletten, tillbaka med delen.
        const f = (st.work % d.step) / d.step;
        return f < 0.5
          ? { pos: lerp(pick, place, ease(f * 2)), item: st.undo ? null : r.item }
          : { pos: lerp(place, pick, ease((f - 0.5) * 2)), item: st.undo ? r.item : null };
      }
      if (r.index === 0 && p.gluing) {
        // Robot 1 limmar: limpistolen följer den slingrande strängen.
        const lim = L.STOPS.find((s) => s.glue);
        const pal = p.pallets.find((q) => q.box && Math.abs(q.x + P - lim.x) < 1);
        const e = pal && this.palletEls.get(pal.id);
        if (e) {
          const pt = alongPolyline(e.gluePts, pal.glue);
          return { pos: { x: this.px(pal.x) + pt[0], y: pt[1] }, item: 'glue' };
        }
      }
      // Stoppad mitt i en rörelse: roboten står kvar vid paletten tills
      // TILL UTGÅNGSLÄGE kör den hem.
      if (p.robotAway[r.index]) return { pos: place, item: null };
      return { pos: r.home, item: null };
    }

    renderRobots(p) {
      for (const r of this.robots) {
        const t = this.robotTarget(r, p);
        r.cur = lerp(r.cur, t.pos, 0.35);
        const setLine = (ln, x1, y1, x2, y2) => {
          ln.setAttribute('x1', x1); ln.setAttribute('y1', y1); ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
        };
        if (r.kind === 'delta') {
          // Två parallella stänger från varje överarm ner till verktygsplattan.
          const tx = r.cur.x, ty = r.cur.y;
          for (const rod of r.rods) {
            const px2 = tx + 9 * Math.cos(rod.a), py2 = ty + 9 * Math.sin(rod.a);
            const nx = -Math.sin(rod.a) * 4, ny = Math.cos(rod.a) * 4;
            setLine(rod.l1, rod.ux + nx, rod.uy + ny, px2 + nx, py2 + ny);
            setLine(rod.l2, rod.ux - nx, rod.uy - ny, px2 - nx, py2 - ny);
          }
          r.tool.setAttribute('transform', `translate(${tx},${ty})`);
        } else if (r.six) {
          // Uppifrån: hela armen pekar mot verktyget. Armbågen står uppe, så
          // överarmen syns kortare ju närmare verktyget är foten.
          const [A1, A2] = r.arms, S = r.six;
          const dx = r.cur.x - r.bx, dy = r.cur.y - r.by;
          const d = Math.min(Math.max(Math.hypot(dx, dy), 80 * S.k), A1 + A2 - 1);
          const a = Math.atan2(dy, dx), deg = (a * 180) / Math.PI;
          const p1 = (A1 * A1 + d * d - A2 * A2) / (2 * d);   // armbågen uppifrån
          const taper = (x0, x1, w0, w1) => {
            const f = x1 >= x0 ? 1 : 0;
            return `M${x0},${-w0 / 2} L${x1},${-w1 / 2} A${w1 / 2},${w1 / 2} 0 0 ${f} ${x1},${w1 / 2} L${x0},${w0 / 2} A${w0 / 2},${w0 / 2} 0 0 ${f} ${x0},${-w0 / 2} Z`;
          };
          S.arm.setAttribute('transform', `translate(${r.bx},${r.by}) rotate(${deg.toFixed(1)})`);
          S.upper.setAttribute('d', taper(0, p1, 48 * S.k, 38 * S.k));
          S.cable.setAttribute('x2', p1.toFixed(1));
          S.elbow.setAttribute('transform', `translate(${p1.toFixed(1)},0)`);
          S.fore.setAttribute('d', taper(p1, d, 32 * S.k, 22 * S.k));
          S.wrist.setAttribute('cx', d.toFixed(1));
          const tx = r.bx + d * Math.cos(a), ty = r.by + d * Math.sin(a);
          r.tool.setAttribute('transform', `translate(${tx},${ty}) rotate(${deg})`);
        } else {
          // Två armar: räkna ut armbågen så att verktyget hamnar på r.cur.
          const [A1, A2] = r.arms;
          const dx = r.cur.x - r.bx, dy = r.cur.y - r.by;
          const dist = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(A1 - A2) + 10), A1 + A2 - 1);
          const a = Math.atan2(dy, dx);
          const bend = Math.acos((A1 * A1 + dist * dist - A2 * A2) / (2 * A1 * dist));
          const ex = r.bx + A1 * Math.cos(a - bend), ey = r.by + A1 * Math.sin(a - bend);
          const tx = r.bx + dist * Math.cos(a), ty = r.by + dist * Math.sin(a);
          setLine(r.l1o, r.bx, r.by, ex, ey); setLine(r.l1, r.bx, r.by, ex, ey);
          setLine(r.l2o, ex, ey, tx, ty); setLine(r.l2, ex, ey, tx, ty);
          r.elbow.setAttribute('cx', ex);
          r.elbow.setAttribute('cy', ey);
          const deg = (Math.atan2(ty - ey, tx - ex) * 180) / Math.PI;
          r.tool.setAttribute('transform', `translate(${tx},${ty}) rotate(${deg})`);
        }
        for (const k in r.items) r.items[k].setAttribute('visibility', t.item === k ? 'visible' : 'hidden');
        r.g.classList.toggle('busy', t.item !== null);
      }
      const vs = root.PLANT_LAYOUT.STOPS.find((s) => s.vision);
      const P = root.PLANT_GEO.palletLen;
      const flash = p.power && p.pallets.some((q) => Math.abs(q.x + P - vs.x) < 1 && !q.check);
      this.cone.classList.toggle('on', flash);
    }

    // Namnrutor med pilar, som på ritningen. Stopp och motor ovanför banan,
    // indexering och övriga givare under.
    buildBlocks() {
      const L = root.PLANT_LAYOUT;
      const g = root.PLANT_GEO;
      const P = g.palletLen;
      const B = L.SENSOR_BEFORE, A = L.SENSOR_AFTER;
      const top = [], bot = [];
      // Signalgrupper i samma ruta, med ett streck emellan (null). Tomma grupper hoppas över.
      const parts = (...groups) => groups.filter((x) => x.length).flatMap((x, i) => (i ? [null, ...x] : x));

      L.STOPS.forEach((s, i) => {
        // Tredje värdet: givaren sitter i stoppens rad, inte vid bandet.
        top.push({ title: s.name, addrs: [s.g1, s.g2, s.valve], targets: [[s.x - B, s.g1, this.rowFwd], [s.x + A, s.g2, this.rowFwd]], detail: 'fwd:' + i });
      });
      top.push({ title: 'Motor MA21000', addrs: [L.DRIVE.fwd, L.DRIVE.running, L.DRIVE.fault], targets: [], motor: true });

      // Stoppen i bakriktning sitter på andra sidan banan, som på blad 22.
      // De hamnar i samma ruta som stationens indexering eller givare.
      const backs = L.STOPS_BACK.slice();
      const backSig = (list) => ({
        addrs: list.flatMap((s) => [s.g1, s.g2, s.valve]),
        targets: list.flatMap((s) => [[s.x + B, s.g1, this.rowBack], [s.x - A, s.g2, this.rowBack]]),
      });

      const rest = L.SENSORS.slice();
      for (const [di, d] of L.INDEXES.entries()) {
        const ix = this.indexSense[di];
        const inZone = rest.filter((s) => Math.abs(s.x - d.x) < P / 2);
        for (const s of inZone) rest.splice(rest.indexOf(s), 1);
        const bs = backSig(backs.filter((s) => Math.abs(s.x - d.x) < P));
        for (const s of L.STOPS_BACK) if (Math.abs(s.x - d.x) < P) backs.splice(backs.indexOf(s), 1);
        bot.push({
          title: `${d.name} · ${d.robot}`,
          addrs: parts([d.sDown, d.sUp, d.down, d.up], [d.enable], inZone.map((s) => s.addr), bs.addrs),
          // Givarna för nere och uppe sitter i lägesavkänningen, under paletten.
          targets: [[ix.down, d.sDown, ix.y], [ix.up, d.sUp, ix.y], ...inZone.map((s) => [s.x, s.addr]), ...bs.targets],
        });
      }
      // Bågen med cellgivarna vid Montering 1 (ritas av buildCellSensors).
      const mc = L.INDEXES.find((d) => d.cellSensors);
      bot.push({ title: 'Montering 1 cellgivare (båge)', addrs: mc.cellSensors, targets: [], wantMm: mc.x + 300 });
      // Givare på samma station (buffert, utmatning) i samma ruta.
      const groups = new Map();
      for (const s of rest) {
        const key = s.name.replace(/ plats \d$/, '');
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(s);
      }
      for (const [key, list] of groups) {
        const b = { title: key, addrs: list.map((s) => s.addr), targets: list.map((s) => [s.x, s.addr]) };
        // Laserlampan i samma ruta som laserns startgivare.
        if (key === 'Simulering 1 laser start') { b.title = 'Simulering 1 laser'; b.addrs = parts(b.addrs, [L.LASER]); }
        // Utmatningens stopp bak i samma ruta som platsgivarna.
        const bs = backSig(backs.filter((s) => s.name.startsWith(key + ' ')));
        b.addrs = parts(bs.addrs, b.addrs);
        b.targets.unshift(...bs.targets);
        bot.push(b);
      }

      // Namnrutorna och pilarna i en egen grupp per station, så att de kan
      // väljas i Inställningar. Givarpunkterna på banan syns alltid.
      this.labels = el('g', { class: 'labels' }, this.svg);
      this.labelGroups = new Map();
      this.placeBlocks(top, 'top');
      this.placeBlocks(bot, 'bot');
    }

    // Gruppen för en stations namnrutor, till exempel "Montering 1".
    // pos ger ordningen längs banan i Inställningar.
    labelGroup(title, pos) {
      const key = stationKey(title);
      if (!this.labelGroups.has(key)) this.labelGroups.set(key, { g: el('g', {}, this.labels), pos });
      const lg = this.labelGroups.get(key);
      lg.pos = Math.min(lg.pos, pos);
      return lg.g;
    }

    // Stationerna i ordning längs banan.
    labelStations() {
      return [...this.labelGroups].sort((a, b) => a[1].pos - b[1].pos).map(([k]) => k);
    }

    // Dölj namnrutorna för stationerna i hidden (en Set).
    showLabels(hidden) {
      for (const [k, lg] of this.labelGroups) lg.g.style.display = hidden.has(k) ? 'none' : '';
    }

    placeBlocks(blocks, side) {
      const L = root.PLANT_LAYOUT;
      const px = (mm) => this.px(mm);
      // Namnen som syns vid givarna när man har zoomat in: alla givare på
      // den här sidan av banan i ordning, i rader så att namnen inte hamnar
      // på varandra.
      const along = blocks.flatMap((b) => b.targets).sort((a, c) => a[0] - c[0]);
      const notePos = new Map();   // adress -> { x, y, anchor }
      const rowEnd = [];           // högerkanten på sista namnet i varje rad
      along.forEach(([mm, addr], i) => {
        const close = (t) => t !== undefined && Math.abs(px(t[0]) - px(mm)) < 24;
        const left = close(along[i - 1]), right = close(along[i + 1]);
        // Två givare tätt ihop (givare 1 och 2 vid ett stopp): namnen åt var sitt håll.
        const anchor = left === right ? 'middle' : right ? 'end' : 'start';
        const w = (this.tagName(addr).replace(/^\+\w+/, '').length) * 2.55;
        const x = px(mm) + (anchor === 'middle' ? 0 : anchor === 'end' ? -1 : 1);
        const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
        let row = 0;
        while (rowEnd[row] !== undefined && x0 < rowEnd[row] + 1.5) row++;
        rowEnd[row] = x0 + w;
        // Ovanför banan står namnen utanför bandet. Under banan står de
        // innanför, eftersom stationernas namn ligger utanför där.
        notePos.set(addr, { x, anchor, y: (side === 'top' ? TOP - 3 : BOT - 2.5) - row * 5.5 });
      });
      for (const b of blocks) {
        // Raderna under rubriken. null i addrs ger ett streck mellan två grupper.
        b.lines = [];
        b.seps = [];
        let ly = HEAD;
        for (const a of b.addrs) {
          if (a === null) { b.seps.push(ly + 3); ly += SEP; continue; }
          ly += LINE;
          b.lines.push({ addr: a, y: ly, text: `${this.tagName(a)} %${a}` });
        }
        b.w = Math.max(b.title.length * 6.6 + 16, ...b.lines.map((l) => l.text.length * CHAR + 22));
        b.h = ly + 6;
        b.want = b.motor ? px(L.DRIVE.x) : b.wantMm !== undefined ? px(b.wantMm)
          : b.targets.reduce((s, t) => s + px(t[0]), 0) / b.targets.length;
      }
      // Lägg rutorna i ordning och skjut isär dem lika mycket åt båda håll
      // tills de inte överlappar, så att varje ruta hamnar nära sin givare.
      blocks.sort((a, b) => a.want - b.want);
      const gap = 8;
      for (const b of blocks) b.cx = b.want;
      for (let n = 0; n < 300; n++) {
        let moved = false;
        for (let i = 0; i + 1 < blocks.length; i++) {
          const a = blocks[i], b = blocks[i + 1];
          const over = a.cx + a.w / 2 + gap - (b.cx - b.w / 2);
          if (over > 0.5) { a.cx -= over / 2; b.cx += over / 2; moved = true; }
        }
        for (const b of blocks) b.cx = Math.min(Math.max(b.cx, 4 + b.w / 2), 1596 - b.w / 2);
        if (!moved) break;
      }

      for (const b of blocks) {
        const y = side === 'top' ? 150 - b.h : BOT + STRAND + 46;
        const x = b.cx - b.w / 2;
        const lg = this.labelGroup(b.title, b.want);
        const key = stationKey(b.title), color = COLORS[key] || '#1f4fd8';
        const arrow = COLORS[key] ? `url(#arrow-s${COLOR_KEYS.indexOf(key)})` : 'url(#arrow)';
        // Pilar till givarna (och till motorn) i stationens färg
        const from = side === 'top' ? y + b.h : y;
        const railY = side === 'top' ? TOP - 1 : BOT + STRAND + 1;
        if (b.motor) {
          el('line', { x1: b.cx, y1: from, x2: px(L.DRIVE.x), y2: TOP - 46, class: 'leader', stroke: color, 'marker-end': arrow }, lg);
        }
        for (const [mm, addr, rowY] of b.targets) {
          // Givarna vid stoppen sitter i stoppens rad under paletterna. Pilen
          // går fram till punkten. Övriga givare sitter vid bandet.
          const y2 = rowY === undefined ? railY + (side === 'top' ? -4 : 4) : rowY + (side === 'top' ? -6 : 6);
          el('line', { x1: b.cx, y1: from, x2: px(mm), y2, class: 'leader', stroke: color, 'marker-end': arrow }, lg);
          const m = rowY === undefined
            ? el('circle', { cx: px(mm), cy: side === 'top' ? TOP + STRAND / 2 : BOT + STRAND / 2, r: 4, class: 'sensor' }, this.svg)
            : el('circle', { cx: px(mm), cy: rowY, r: 3.5, class: 'sensor' }, this.underLayer);
          // Namnet syns när man håller musen över punkten, också utan namnrutor.
          el('title', {}, m, `${this.tagName(addr)}  %${addr}
${this.tags.get(addr).comment}`);
          this.markers.push({ el: m, addr });
          // När man har zoomat in står givarens namn vid punkten. Sitter två
          // givare tätt ihop (givare 1 och 2 vid ett stopp) står namnen åt
          // var sitt håll.
          const np = notePos.get(addr);
          el('text', {
            x: np.x, y: np.y, 'text-anchor': np.anchor,
            class: 'zoom-only zn-name', 'data-xref': `"${this.tagName(addr)}"`,
          }, this.svg, this.tagName(addr).replace(/^\+\w+/, ''));
        }
        // Rutan med en rubrik i stationens färg.
        const grp = el('g', { transform: `translate(${x},${y})` }, lg);
        el('rect', { x: 0, y: 0, width: b.w, height: b.h, rx: 4, class: 'block', stroke: color }, grp);
        // Klick på rubriken zoomar in på stället på banan (zoom.js).
        const zx = b.motor ? px(L.DRIVE.x) : b.targets.length ? b.targets.reduce((s2, t) => s2 + px(t[0]), 0) / b.targets.length : b.want;
        const head = el('g', { class: 'block-head', 'data-zx': zx.toFixed(1), 'data-zy': MID }, grp);
        el('path', { d: `M0,${HEAD} V4 a4,4 0 0 1 4,-4 H${b.w - 4} a4,4 0 0 1 4,4 V${HEAD} Z`, fill: color }, head);
        el('text', { x: 8, y: HEAD - 5, class: 'block-title' }, head, b.title);
        el('title', {}, head, 'Klicka för att zooma in här på banan. Klicka en gång till för hela bilden.');
        if (b.detail && root.STOP_CAD) {
          const dt = el('g', { class: 'block-detail', 'data-detail': b.detail }, grp);
          el('rect', { x: b.w - 50, y: -13, width: 46, height: 13, rx: 3, fill: color }, dt);
          el('text', { x: b.w - 27, y: -3.5, 'text-anchor': 'middle' }, dt, 'detalj ▸');
          el('title', {}, dt, 'Visa stoppet från sidan, med palett och givare');
        }
        for (const ys of b.seps) el('line', { x1: 6, y1: ys, x2: b.w - 6, y2: ys, class: 'block-sep' }, grp);
        b.lines.forEach((l) => {
          const ly = l.y;
          const dot = el('circle', { cx: 11, cy: ly - 4, r: 4, class: 'dot', 'data-xref': `"${this.tagName(l.addr)}"` }, grp);
          const t = el('text', { x: 20, y: ly, class: 'sig' }, grp);
          el('tspan', { class: 'sig-name' }, t, this.tagName(l.addr) + ' ');
          el('tspan', { class: 'sig-addr' }, t, '%' + l.addr);
          el('title', {}, t, this.tags.get(l.addr).comment);
          this.dots.push({ el: dot, addr: l.addr });
        });
      }
    }

    // Paletten uppifrån med det som robotarna har lagt på: modullåda,
    // celler (två rader om fyra), busbars och resultatet från vision.
    drawPallet(p) {
      const g = root.PLANT_GEO;
      const w = this.px(g.palletLen) - X0;
      const grp = el('g', { class: 'pal' }, this.palletLayer);
      el('rect', { x: 0, y: MID - w / 2, width: w, height: w, rx: 3, class: 'pallet' }, grp);
      // Konturen syns bara när paletterna är dolda (knappen Paletter), så att
      // stoppen och givarna under dem syns men det går att se var paletten är.
      el('rect', { x: 0, y: MID - w / 2, width: w, height: w, rx: 3, class: 'pallet-outline' }, grp);
      // Palettnumret i en vit ring i övre vänstra hörnet, så att det syns över modulen.
      el('circle', { cx: 10, cy: MID - w / 2 + 10, r: 9, class: 'pallet-id-ring' }, grp);
      el('text', { x: 10, y: MID - w / 2 + 15, class: 'pallet-id', 'text-anchor': 'middle' }, grp, `${p.id}`);
      // Modullådan: en svart låda med öppen ovansida.
      const bx = w * 0.1, by = MID - w * 0.38, bw = w * 0.8, bh = w * 0.76;
      const box = el('g', {}, grp);
      el('rect', { x: bx, y: by, width: bw, height: bh, rx: 2, class: 'module' }, box);
      el('rect', { x: bx + 3, y: by + 3, width: bw - 6, height: bh - 6, class: 'module-inside' }, box);
      // Botten som lasern har texturerat: svartgrå, bara där limmet ska
      // ligga, och från framkanten (höger) och bakåt.
      const textured = el('rect', { x: bx + bw - 6, y: by + 6, width: 0, height: bh - 12, rx: 2, class: 'module-textured' }, box);
      // Ljusskenet där laserstrålarna träffar metallen just nu: ett orange
      // sken, en vitgul linje och gnistor. Det flyttas och flimrar i updatePallet.
      const spark = el('g', { visibility: 'hidden' }, box);
      el('rect', { x: -7, y: by + 6, width: 14, height: bh - 12, class: 'laser-spark-glow', filter: 'url(#laserBlur)' }, spark);
      el('rect', { x: -1, y: by + 6, width: 2, height: bh - 12, class: 'laser-spark-core' }, spark);
      spark.dots = Array.from({ length: 7 }, () => el('circle', { r: 1.3, class: 'laser-spark-dot' }, spark));
      spark.y0 = by + 6;
      spark.h = bh - 12;
      // Limmet i lådans botten: en slingrande turkos sträng. Den ritas fram
      // allteftersom Robot 1 limmar (pathLength 1 och dashoffset).
      const gluePts = [];
      const rows = 6, gx0 = bx + 9, gx1 = bx + bw - 9;
      for (let k = 0; k < rows; k++) {
        const gy = by + 9 + (k * (bh - 18)) / (rows - 1);
        if (k % 2) gluePts.push([gx1, gy], [gx0, gy]); else gluePts.push([gx0, gy], [gx1, gy]);
      }
      const glue = el('polyline', {
        points: gluePts.map((q) => q.join(',')).join(' '), pathLength: 1, class: 'glue-bead',
      }, box);
      // Cellerna: platta, avlånga celler (blå med vit ovansida) bredvid
      // varandra, längs med banan, med en pol i varje ände. Polerna får färg
      // (+ röd, - svart) när det är bestämt hur modulen kopplas.
      const cells = [];
      const ch = (bh - 8) / g.cells, cx0 = bx + 6, cw = bw - 12;
      const poleX = [cx0 + cw * 0.12, cx0 + cw * 0.88];   // vänster och höger pol
      const rowY = (i) => by + 4 + (i + 0.5) * ch;         // mitten av cell i
      for (let i = 0; i < g.cells; i++) {
        const cy = by + 4 + i * ch;
        const c = el('g', {}, grp);
        el('rect', { x: cx0, y: cy, width: cw, height: ch - 0.8, class: 'cell' }, c);
        el('rect', { x: cx0 + 2, y: cy, width: cw - 4, height: (ch - 0.8) * 0.65, class: 'cell-top' }, c);
        c.poles = poleX.map((px) => el('rect', { x: px - 2, y: cy + 0.6, width: 4, height: ch * 0.45, class: 'cell-pole' }, c));
        cells.push(c);
      }
      // Busbars: korta kopparskenor med två bultar som kopplar ihop polerna
      // på två celler bredvid varandra. Var de hamnar beror på kopplingen och
      // räknas ut i updatePallet.
      const bars = [];
      for (let i = 0; i < 2 * (g.cells - 1); i++) {
        const b = el('g', {}, grp);
        b.rect = el('rect', { width: 6, height: ch + 3, rx: 1.5, class: 'busbar' }, b);
        b.studs = [0, 1].map(() => el('circle', { r: 1.4, class: 'stud' }, b));
        bars.push(b);
      }
      grp.geo = { poleX, rowY, ch };
      const badge = el('g', {}, grp);
      el('circle', { cx: w - 8, cy: MID - w / 2 + 8, r: 7 }, badge);
      const mark = el('text', { x: w - 8, y: MID - w / 2 + 12, 'text-anchor': 'middle' }, badge);
      grp.parts = { box, glue, cells, bars, badge, mark, textured, spark };
      grp.inside = { x0: bx + 6, x1: bx + bw - 6, w };   // limmets område (strängen går 9 px in)
      grp.gluePts = gluePts;
      return grp;
    }

    // Polernas färg och busbarsens lägen för en koppling.
    //   Serie: varannan cell vänd, + till vänster på cell 1, 3, 5, 7. Busbar k
    //   kopplar - på cell k till + på cell k+1, växelvis höger och vänster.
    //   Parallellt: alla + till vänster. 7 busbars på + sidan, sedan 7 på - sidan.
    placeBusbars(e, mode) {
      const { poleX, rowY, ch } = e.geo;
      e.parts.cells.forEach((c, i) => {
        const plusLeft = mode === 'parallell' || i % 2 === 0;
        c.poles.forEach((pole, side) => {
          const plus = (side === 0) === plusLeft;
          pole.setAttribute('class', 'cell-pole' + (mode ? (plus ? ' plus' : ' minus') : ''));
        });
      });
      const n = root.PLANT_GEO.cells - 1;
      e.parts.bars.forEach((b, i) => {
        const k = i % n;                                     // mellan cell k och k+1
        const side = mode === 'parallell' ? (i < n ? 0 : 1) : (k % 2 === 0 ? 1 : 0);
        const x = poleX[side];
        b.rect.setAttribute('x', x - 3);
        b.rect.setAttribute('y', rowY(k) - 1.5);
        b.rect.setAttribute('height', ch + 3);
        b.studs.forEach((s, j) => { s.setAttribute('cx', x); s.setAttribute('cy', rowY(k + j)); });
      });
    }

    updatePallet(e, p) {
      const show = (node, on) => node.setAttribute('visibility', on ? 'visible' : 'hidden');
      const k = e.parts;
      show(k.box, p.box);
      // Den texturerade delen: palettens främre laserMm mm, inom lådans botten.
      const tx = Math.max(e.inside.x0, e.inside.w * (1 - (p.laserMm || 0) / root.PLANT_GEO.palletLen));
      k.textured.setAttribute('x', Math.min(tx, e.inside.x1));
      k.textured.setAttribute('width', Math.max(0, e.inside.x1 - tx));
      // Skenet sitter där laserzonen börjar, så länge den linjen ligger över
      // limmets område och lasern lyser medan bandet går framåt.
      const sx = this.px(root.PLANT_GEO.laser[0]) - this.px(p.x);
      const lit = p.box && this.plant.laserOn && this.plant.speed > 0 && sx > e.inside.x0 && sx < e.inside.x1;
      show(k.spark, lit);
      if (lit) {
        const s = k.spark;
        s.setAttribute('transform', `translate(${sx},0)`);
        s.setAttribute('opacity', (0.75 + Math.random() * 0.25).toFixed(2));
        for (const d of s.dots) {
          d.setAttribute('cx', ((Math.random() - 0.3) * 10).toFixed(1));
          d.setAttribute('cy', (s.y0 + Math.random() * s.h).toFixed(1));
        }
      }
      k.glue.setAttribute('stroke-dashoffset', 1 - (p.glue || 0));
      show(k.glue, p.glue > 0);
      if (p.mode !== e.mode) { e.mode = p.mode; this.placeBusbars(e, p.mode); }
      k.cells.forEach((c, i) => show(c, i < p.cells));
      k.bars.forEach((b, i) => show(b, i < p.busbars));
      show(k.badge, !!p.check);
      k.badge.setAttribute('class', 'badge ' + (p.check || ''));
      k.mark.textContent = p.check === 'ok' ? '✓' : '✗';
      e.classList.toggle('lifted', p.lifted);
    }

    render() {
      const p = this.plant;
      const inp = p.inputs();
      const out = p.outputs;

      const off = -(p.beltPos * (X1 - X0)) / root.PLANT_GEO.beltLen;
      for (const s of this.strands) s.setAttribute('stroke-dashoffset', off);
      this.svg.classList.toggle('running', Math.abs(p.speed) > 1);
      for (const e of [this.laserLed, this.laserLed2, this.laserGlow]) e.classList.toggle('on', p.laserOn);
      this.renderRobots(p);
      this.motor.classList.toggle('on', p.motorOn);

      this.renderTrp2Stub(p);
      p.stops.forEach((v, i) => this.stopEls[i].classList.toggle('up', v > 0.5));
      p.stopsBack.forEach((v, i) => this.stopBackEls[i].classList.toggle('up', v > 0.5));
      // Texten vid stoppen syns bara inzoomat. Skriv bara när läget ändras.
      const note = (v, n) => {
        const t = v > 0.5 ? 'stopp uppe' : 'stopp nere';
        if (n.textContent !== t) { n.textContent = t; n.classList.toggle('up', v > 0.5); }
      };
      p.stops.forEach((v, i) => note(v, this.stopNotes[i]));
      p.stopsBack.forEach((v, i) => note(v, this.stopBackNotes[i]));
      p.indexes.forEach((st, i) => {
        this.indexEls[i].classList.toggle('up', st.pos > 0.5);
        this.indexEls[i].classList.toggle('busy', st.busy);
      });

      const seen = new Set();
      for (const pal of p.pallets) {
        seen.add(pal.id);
        let e = this.palletEls.get(pal.id);
        if (!e) { e = this.drawPallet(pal); this.palletEls.set(pal.id, e); }
        e.setAttribute('transform', `translate(${this.px(pal.x)},0)`);
        this.updatePallet(e, pal);
        // Gul kant när en robot arbetar på paletten.
        const P = root.PLANT_GEO.palletLen;
        const i = root.PLANT_LAYOUT.INDEXES.findIndex((d) => Math.abs(pal.x + P / 2 - d.x) < 1);
        e.classList.toggle('robot', pal.lifted && i >= 0 && p.indexes[i].busy);
      }
      for (const [id, e] of this.palletEls) {
        if (!seen.has(id)) { e.remove(); this.palletEls.delete(id); }
      }

      for (const m of this.markers) m.el.classList.toggle('on', !!inp[m.addr]);
      this.renderCellSensors(p, inp);
      this.renderTrp3(p, inp);
      for (const d of this.dots) {
        const on = d.addr[0] === 'I' ? !!inp[d.addr] : !!out[d.addr];
        d.el.classList.toggle('on', on);
      }
      this.count.textContent = `Godkända moduler: ${p.finished} av 3`;
      if (this.detail) this.detail.render(p, inp, out);
    }
  }

  // Änden av Transportör 2 vid Robot 2 (mitt på bandets övre kant). Där
  // ansluter Transportör 2 på Översikt cell. top: överkanten på namnrutorna
  // ovanför banan (de är högst 3 rader, se placeBlocks). pick: strax under
  // stället där Robot 2 hämtar cellen (+ROB2: base och pick i ROBOTS).
  PlantView.trp2End = () => ({ x: X0 + (root.PLANT_LAYOUT.INDEXES[1].x * (X1 - X0)) / root.PLANT_GEO.beltLen - 95, y: MID - 164,
    top: 150 - (HEAD + 3 * LINE + 6), pick: MID - 135 + 62 + 12 });
  root.PlantView = PlantView;
})(window);
