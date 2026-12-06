// Ritar Transportör 2 uppifrån som HMI-bilden "Givarlayout Transportör 2" i
// cellen (och EPLAN-blad 26): den raka biten från Inmatning 2 (höger) åt
// vänster, kurvan och biten ner till Utmatning 2 vid Robot 2. Som på HMI:n
// visas bara givarna: en lampa och namnet, med en blå pil till givaren.
// Lampan lyser grön när givaren är 1. Håll musen över namnet för adress och text.
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const K = 0.25;              // px per mm
  const X0 = 1204;             // Inmatning 2 (s = 0)
  const Y0 = 301;              // den raka bitens mittlinje
  const BELT = 30;             // bandets bredd i px
  const IMG = 0.848;           // HMI-bildens pixlar till ritningens

  // Namnen som på HMI-bilden: [x, y] för lampan i HMI-bildens pixlar, givarna
  // (en eller två under varandra) och vart pilen går: en cylinder (cyl, part
  // 1 eller 2 för cylinder 1 eller 2) eller en belagd-givare (sens).
  const LABELS = [
    { at: [500, 178], addrs: ['I1512.3', 'I1513.3'], cyl: 's4Index', part: 1 },
    { at: [664, 177], addrs: ['I1540.0'], sens: 'Simulering 4 separering belagd' },
    { at: [754, 214], addrs: ['I1532.1', 'I1533.1'], cyl: 's4Sep', part: 1 },
    { at: [432, 259], addrs: ['I1520.0'], sens: 'Simulering 4 stopp belagd' },
    { at: [303, 288], addrs: ['I1560.0'], sens: 'Simulering 5 plasma belagd' },
    { at: [927, 251], addrs: ['I1412.6', 'I1413.6'], cyl: 'inmSep', part: 1 },
    { at: [1093, 165], addrs: ['I1440.0'], sens: 'Inmatning 2 stopp bak belagd' },
    { at: [1048, 207], addrs: ['I1450.0'], sens: 'Inmatning 2 separering bak belagd' },
    { at: [1280, 165], addrs: ['I1412.4', 'I1413.4'], cyl: 'inmStop' },
    { at: [1540, 202], addrs: ['I1420.0'], sens: 'Inmatning 2 indexering bak belagd' },
    { at: [1540, 255], addrs: ['I1412.1', 'I1413.1'], cyl: 'inmIndex', part: 1 },
    { at: [1504, 343], addrs: ['I1430.0'], sens: 'Inmatning 2 belagd' },
    { at: [867, 412], addrs: ['I1532.2', 'I1533.2'], cyl: 's4Sep', part: 2 },
    { at: [432, 450], addrs: ['I1512.1', 'I1513.1'], cyl: 's4Stop' },
    { at: [542, 523], addrs: ['I1512.4', 'I1513.4'], cyl: 's4Index', part: 2 },
    { at: [737, 523], addrs: ['I1512.6', 'I1513.6'], cyl: 's4Pin' },
    { at: [1093, 510], addrs: ['I1412.7', 'I1413.7'], cyl: 'inmSep', part: 2 },
    { at: [1280, 510], addrs: ['I1412.2', 'I1413.2'], cyl: 'inmIndex', part: 2 },
    { at: [498, 621], addrs: ['I1612.7', 'I1613.7'], cyl: 'utSep', part: 2 },
    { at: [500, 698], addrs: ['I1650.0'], sens: 'Utmatning 2 separering belagd' },
    { at: [502, 742], addrs: ['I1612.4', 'I1613.4'], cyl: 'utStop' },
    { at: [502, 827], addrs: ['I1612.2', 'I1613.2'], cyl: 'utIndex', part: 2 },
    { at: [502, 914], addrs: ['I1620.0'], sens: 'Utmatning 2 indexering fram belagd' },
    { at: [40, 645], addrs: ['I1612.6', 'I1613.6'], cyl: 'utSep', part: 1 },
    { at: [40, 761], addrs: ['I1640.0'], sens: 'Utmatning 2 stopp belagd' },
    { at: [40, 798], addrs: ['I1630.0'], sens: 'Utmatning 2 indexering belagd' },
    { at: [40, 836], addrs: ['I1612.1', 'I1613.1'], cyl: 'utIndex', part: 1 },
  ];

  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  class Trp2View {
    constructor(svg, plant) {
      this.svg = svg;
      this.plant = plant;
      this.tags = new Map(root.IO_TAGS.map((t) => [t.addr, t]));
      this.cellEls = new Map();
      this.build();
    }

    // Läget s (mm längs banan) som punkt i ritningen, med färdriktningen i grader.
    pt(s) {
      const G = root.TRP2_GEO;
      const R = G.radius * K, xc = X0 - G.horiz * K;
      if (s <= G.horiz) return { x: X0 - s * K, y: Y0, ang: 180 };
      const arc = (Math.PI / 2) * G.radius;
      if (s <= G.horiz + arc) {
        const th = (s - G.horiz) / G.radius;
        return { x: xc - R * Math.sin(th), y: Y0 + R - R * Math.cos(th), ang: 180 - (th * 180) / Math.PI };
      }
      return { x: xc - R, y: Y0 + R + (s - G.horiz - arc) * K, ang: 90 };
    }

    // En punkt vid sidan av banan. d < 0: ovanför den raka biten och till
    // vänster om biten ner. d > 0: under respektive till höger.
    side(s, d) {
      const p = this.pt(s), a = (p.ang * Math.PI) / 180;
      return { x: p.x + Math.sin(a) * d, y: p.y - Math.cos(a) * d, ang: p.ang };
    }

    tagName(a) {
      const t = this.tags.get(a);
      return t ? t.name : a;
    }

    build() {
      const G = root.TRP2_GEO, L = root.TRP2_LAYOUT, svg = this.svg;
      svg.innerHTML = '';
      el('defs', {}, svg).innerHTML =
        '<marker id="arrow2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,0 L10,5 L0,10 z" class="t2-arrow-head"/></marker>' +
        '<marker id="arrow2c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
        '<path d="M0,0 L10,5 L0,10 z" class="t2-callout-head"/></marker>';
      el('text', { x: 30, y: 30, class: 'title' }, svg, 'Layout Transportör 2');
      el('text', { x: 30, y: 50, class: 'subtitle' }, svg, '+TRP2 · EPLAN ea090511 blad 26 · framriktning: Inmatning 2 → Utmatning 2');

      // Bandet, med streck som rör sig.
      const pts = [];
      for (let s = 0; s <= G.len; s += 40) pts.push(this.pt(s));
      pts.push(this.pt(G.len));
      const d = 'M' + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L');
      el('path', { d, class: 't2-frame' }, svg);
      el('path', { d, class: 't2-belt' }, svg);
      this.marks = el('path', { d, class: 't2-marks' }, svg);
      for (const s of [0, G.len]) {
        const p = this.pt(s), a = (p.ang * Math.PI) / 180;
        el('line', { x1: p.x + Math.sin(a) * 20, y1: p.y - Math.cos(a) * 20, x2: p.x - Math.sin(a) * 20, y2: p.y + Math.cos(a) * 20, class: 't2-end' }, svg);
      }

      // Motorn TA22000.
      const mp = this.side(1100, 40);
      this.motor = el('rect', { x: mp.x - 13, y: mp.y - 13, width: 26, height: 26, rx: 5, class: 'motor' }, svg);
      el('text', { x: mp.x, y: mp.y + 5, class: 'motor-m', 'text-anchor': 'middle' }, svg, 'M');
      el('title', {}, this.motor, '+TRP2-TA22000: Fram %Q2200.0, Back %Q2200.1');

      // Simulering 5: plasmalampor längs banan.
      const p0 = this.pt(G.plasma[0]), p1 = this.pt(G.plasma[1]);
      this.plasma = [-1, 1].map((sg) => el('line', {
        x1: p0.x, y1: p0.y + sg * 22, x2: p1.x, y2: p1.y + sg * 22, class: 't2-plasma',
      }, svg));

      // Simulering 4: ljustornet för testresultatet.
      const tp = this.side(G.s4 + 200, -42);
      const tower = el('g', {}, svg);
      el('rect', { x: tp.x - 6, y: tp.y - 17, width: 12, height: 26, rx: 3, class: 't2-tower' }, tower);
      this.lampOk = el('circle', { cx: tp.x, cy: tp.y - 10, r: 4, class: 't2-lamp ok' }, tower);
      this.lampFel = el('circle', { cx: tp.x, cy: tp.y + 2, r: 4, class: 't2-lamp fel' }, tower);
      el('title', {}, tower, 'Ljustornet PF15500 vid Simulering 4: grön %Q1550.0, röd %Q1550.1');

      // Processerna vid de två simuleringsstationerna, som skyltar.
      this.callout('OCV Measurement', 450, 62, 205, this.side(G.s4 - 75, -24));
      this.callout('Plasma Cleaning', 130, 262, 190, this.side((G.plasma[0] + G.plasma[1]) / 2, 0));

      this.cellLayer = el('g', {}, svg);

      // Cylindrarna: stopp, separering, indexering och spänningspiggar.
      this.cylEls = L.CYLS.map((c) => {
        const g = el('g', { class: 't2-cyl ' + c.kind }, svg);
        const p = this.pt(this.cylS(c));
        if (c.kind === 'stop') {
          el('rect', { x: -3, y: -BELT / 2 - 4, width: 6, height: BELT / 2 + 8, rx: 2 }, g);
        } else if (c.kind === 'sep') {
          for (const sg of [-1, 1]) el('rect', { x: -4, y: sg > 0 ? BELT / 2 + 1 : -BELT / 2 - 8, width: 8, height: 7, rx: 1 }, g);
        } else if (c.kind === 'index') {
          for (const sg of [-1, 1]) el('rect', { x: -15, y: sg > 0 ? BELT / 2 + 2 : -BELT / 2 - 7, width: 30, height: 5, rx: 2 }, g);
        } else {
          el('circle', { cx: 0, cy: 0, r: 6 }, g);
          el('circle', { cx: 0, cy: 0, r: 2, class: 'pin-dot' }, g);
        }
        g.setAttribute('transform', `translate(${p.x},${p.y}) rotate(${c.kind === 'pin' ? 0 : p.ang - 180})`);
        el('title', {}, g, `${c.name}: FRÅN ${this.tagName(c.from)} %${c.from}, TILL ${this.tagName(c.to)} %${c.to}`);
        return g;
      });

      // Robot 4 och 5 vid Inmatning 2, Robot 2 vid Utmatning 2.
      // Robot 4 under bandet och Robot 5 ovanför, på var sin sida om Inmatning 2.
      const rp = [{ x: 1262, y: 372 }, { x: 1262, y: 232 }];
      this.robotEls = L.ROBOTS2.map((r, i) => this.robotIcon(rp[i], '+ROB' + r.id,
        `Robot ${r.id} hämtar celler i Magasin ${r.mag}. Kör ${this.tagName(r.enable)} %${r.enable}, Klar %${r.done}`));
      const end = this.pt(G.len);
      this.robot2El = this.robotIcon({ x: end.x + 80, y: end.y + 40 }, '+ROB2', 'Robot 2 plockar cellen vid Utmatning 2 (%Q3000.1)');

      this.markers = [];
      this.dots = [];
      this.labels = el('g', { class: 'labels' }, svg);
      this.labelGroups = new Map();
      this.buildLabels();
      this.count = el('text', { x: 1570, y: 30, class: 'count', 'text-anchor': 'end' }, svg, '');
    }

    // En gul skylt med pil till stationen.
    callout(text, x, y, w, to) {
      const g = el('g', { class: 't2-callout' }, this.svg);
      el('line', { x1: x + w / 2, y1: y + 44, x2: to.x, y2: to.y, class: 't2-callout-line', 'marker-end': 'url(#arrow2c)' }, g);
      el('rect', { x, y, width: w, height: 44, rx: 8 }, g);
      el('text', { x: x + w / 2, y: y + 28, 'text-anchor': 'middle' }, g, text);
    }

    // Var längs banan cylindern ritas.
    cylS(c) {
      const C = root.TRP2_LAYOUT.CELL;
      if (c.kind === 'index') return c.dir === 'fram' ? c.x - C / 2 : c.x + C / 2;
      if (c.kind === 'pin') return c.x - C / 2;
      return c.x;
    }

    robotIcon(p, name, title) {
      const g = el('g', { class: 't2-robot' }, this.svg);
      el('circle', { cx: p.x, cy: p.y, r: 24, class: 'robot-base' }, g);
      el('circle', { cx: p.x, cy: p.y, r: 8, class: 'robot-joint' }, g);
      el('text', { x: p.x, y: p.y - 30, class: 'robot-name', 'text-anchor': 'middle' }, g, name);
      const held = el('rect', { x: p.x - 10, y: p.y - 6, width: 20, height: 12, rx: 2, class: 'cell' }, g);
      el('title', {}, g, title);
      return { g, held };
    }

    // Namnen med lampor och pilar, som på HMI-bilden.
    buildLabels() {
      const L = root.TRP2_LAYOUT;
      const ROW = 37 * IMG;
      for (const lb of LABELS) {
        const x = lb.at[0] * IMG, y = lb.at[1] * IMG;
        const w = Math.max(...lb.addrs.map((a) => this.tagName(a).length)) * 8.6 + 14;
        const h = (lb.addrs.length - 1) * ROW;
        // Målet: cylindern (cylinder 1 eller 2 på var sin sida) eller givaren,
        // på den kant av banan som är närmast namnet.
        let s, sides = [-1, 1];
        if (lb.cyl) {
          const c = L.CYLS.find((q) => q.id === lb.cyl);
          s = this.cylS(c);
          if (lb.part) sides = [lb.part === 1 ? -1 : 1];
        } else {
          s = L.SENS2.find((q) => q.name === lb.sens).x;
        }
        const lg = this.labelGroup(lb.cyl ? L.CYLS.find((q) => q.id === lb.cyl).name : lb.sens, s);
        const cx = x + w / 2, cy = y + h / 2;
        const tgt = sides.map((sg) => Object.assign(this.side(s, sg * (BELT / 2 + 9)), { sg }))
          .sort((u, v) => Math.hypot(u.x - cx, u.y - cy) - Math.hypot(v.x - cx, v.y - cy))[0];
        // Pilen går från den närmaste kanten av namnet.
        const fx = Math.min(Math.max(tgt.x, x - 10), x + w + 4);
        const fy = Math.min(Math.max(tgt.y, y - 8), y + h + 8);
        el('line', { x1: fx, y1: fy, x2: tgt.x, y2: tgt.y, class: 't2-leader', 'marker-end': 'url(#arrow2)' }, lg);
        lb.addrs.forEach((a, i) => {
          const ly = y + i * ROW;
          const g = el('g', { class: 't2-label' }, lg);
          const dot = el('circle', { cx: x, cy: ly, r: 6.5, class: 't2-dot' }, g);
          el('text', { x: x + 9, y: ly + 5, class: 't2-name' }, g, this.tagName(a));
          el('title', {}, g, `${this.tagName(a)}  %${a}\n${(this.tags.get(a) || {}).comment || ''}`);
          this.dots.push({ el: dot, addr: a });
        });
        if (lb.sens) {
          // Belagd-givaren som en punkt på bandet, som på Transportör 1.
          const sp = this.side(s, tgt.sg * (BELT / 2 - 4));
          const m = el('circle', { cx: sp.x, cy: sp.y, r: 3.5, class: 'sensor' }, this.svg);
          el('title', {}, m, `${this.tagName(lb.addrs[0])}  %${lb.addrs[0]}`);
          this.markers.push({ el: m, addr: lb.addrs[0] });
        }
      }
    }

    // En cell uppifrån: blå med vit ovansida, som på Transportör 1. Lila rand
    // efter plasman, grön punkt när spänningskontrollen är gjord.
    drawCell() {
      const C = root.TRP2_LAYOUT.CELL * K;
      const g = el('g', {}, this.cellLayer);
      el('rect', { x: -C / 2 + 1, y: -10, width: C - 2, height: 20, rx: 2, class: 'cell' }, g);
      el('rect', { x: -C / 2 + 3, y: -10, width: C - 6, height: 12, class: 'cell-top' }, g);
      g.plasma = el('rect', { x: -C / 2 + 3, y: 5, width: C - 6, height: 3, class: 't2-plasma-mark' }, g);
      g.test = el('circle', { cx: C / 2 - 6, cy: -5, r: 2.5, class: 't2-test' }, g);
      return g;
    }

    render() {
      const t2 = this.plant.trp2, L = root.TRP2_LAYOUT;
      const inp = this.plant.inputs(), out = t2.outputs, power = this.plant.power;
      this.marks.setAttribute('stroke-dashoffset', -t2.beltPos * K);
      this.motor.classList.toggle('on', t2.motorOn);
      for (const p of this.plasma) p.classList.toggle('on', !!out[L.PLASMA_LAMP] && power);
      this.lampOk.classList.toggle('on', !!out[L.TEST_OK] && power);
      this.lampFel.classList.toggle('on', !!out[L.TEST_FEL] && power);
      t2.cyl.forEach((c, i) => this.cylEls[i].classList.toggle('till', c.pos > 0.5));

      const seen = new Set();
      for (const c of t2.cells) {
        seen.add(c.id);
        let e = this.cellEls.get(c.id);
        if (!e) { e = this.drawCell(); this.cellEls.set(c.id, e); }
        const p = this.pt(c.a + L.CELL / 2);
        e.setAttribute('transform', `translate(${p.x.toFixed(1)},${p.y.toFixed(1)}) rotate(${p.ang - 180})`);
        e.plasma.setAttribute('visibility', c.plasma ? 'visible' : 'hidden');
        e.test.setAttribute('visibility', c.tested ? 'visible' : 'hidden');
      }
      for (const [id, e] of this.cellEls) if (!seen.has(id)) { e.remove(); this.cellEls.delete(id); }

      t2.robots.forEach((r, i) => {
        const re = this.robotEls[i];
        re.g.classList.toggle('busy', r.phase !== 'idle');
        re.held.setAttribute('visibility', r.phase === 'pick' || r.phase === 'wait' ? 'visible' : 'hidden');
      });
      this.robot2El.g.classList.toggle('busy', t2.robot2.busy);
      this.robot2El.held.setAttribute('visibility', 'hidden');

      for (const m of this.markers) m.el.classList.toggle('on', !!inp[m.addr]);
      for (const d of this.dots) d.el.classList.toggle('on', !!inp[d.addr]);
      this.count.textContent = `Celler till Robot 2: ${t2.toRobot2}`;
    }
  }

  // Namnrutorna per station väljs i Inställningar, som på Transportör 1.
  for (const k of ['labelGroup', 'labelStations', 'showLabels']) Trp2View.prototype[k] = root.PlantView.prototype[k];

  root.Trp2View = Trp2View;
})(window);
