// Ritar Transportör 2 uppifrån som HMI-bilden "Givarlayout Transportör 2" i
// cellen (och EPLAN-blad 26): den raka biten från Inmatning 2 (höger) åt
// vänster, kurvan och biten ner till Utmatning 2 vid Robot 2. Som på HMI:n
// visas bara givarna: en lampa och namnet, med en blå pil till givaren.
// Lampan lyser grön när givaren är 1. Håll musen över namnet för adress och text.
//
// På Översikt cell (full) ritas också cellerna som rör sig, Magasin 3 och 4,
// och Robot 4 och 5 med en arm som hämtar cellerna i magasinet och lägger
// dem vid Inmatning 2. Där körs produktionen.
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
    // svg: en svg eller en g. opts.full: med magasinen och robotarmarna.
    // opts.labelAt: andra lägen för namnen, { nyckel: [x, y] } i ritningens
    // pixlar. Nyckeln är "cylinder:del" (del 0 = båda sidor) eller givarens namn.
    constructor(svg, plant, opts = {}) {
      this.svg = svg;
      this.plant = plant;
      this.full = !!opts.full;
      this.labelAt = opts.labelAt || {};
      this.magAt = opts.magAt || {};        // { magasin: { x, y, cols } } första platsen
      this.robotAt = opts.robotAt || null;  // [Robot 4, Robot 5] { x, y }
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

      // Robot 4 och 5 vid Inmatning 2, bara på Översikt cell. Robot 4 under
      // bandet och Robot 5 ovanför, på var sin sida om Inmatning 2. Robot 2
      // står på Transportör 1.
      if (this.full) {
        const rp = this.robotAt || [{ x: 1262, y: 372 }, { x: 1262, y: 232 }];
        this.robotEls = L.ROBOTS2.map((r, i) => this.robotIcon(rp[i], '+ROB' + r.id,
          `Robot ${r.id} hämtar celler i Magasin ${r.mag}. Kör ${this.tagName(r.enable)} %${r.enable}, Klar %${r.done}`));
        this.buildMagazines(rp);
      }

      this.markers = [];
      this.dots = [];
      this.labels = el('g', { class: 'labels' }, svg);
      this.labelGroups = new Map();
      this.buildLabels();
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
      let arm, tool;
      if (this.full) {
        arm = el('line', { x1: p.x, y1: p.y, x2: p.x, y2: p.y, class: 't2-arm' }, g);
        tool = el('circle', { cx: p.x, cy: p.y, r: 6, class: 't2-tool' }, g);
      }
      const held = el('rect', { x: p.x - 10, y: p.y - 6, width: 20, height: 12, rx: 2, class: 'cell' }, g);
      el('title', {}, g, title);
      return { g, held, arm, tool, base: p, cur: p };
    }

    // Magasin 3 under Robot 4 och Magasin 4 ovanför Robot 5, med 13 platser
    // var. En blå ruta = platsen har en cell.
    buildMagazines(rp) {
      const L = root.TRP2_LAYOUT;
      this.slotXY = {};
      this.slotEls = {};
      L.ROBOTS2.forEach((r, i) => {
        const m = this.magAt[r.mag], cols = m ? m.cols : 7, rows = Math.ceil(13 / cols);
        const x0 = m ? m.x : rp[i].x - 40, y0 = m ? m.y : i === 0 ? rp[i].y + 110 : rp[i].y - 170;
        const g = el('g', { class: 't2-mag' }, this.svg);
        el('rect', { x: x0 - 14, y: y0 - 14, width: (cols - 1) * 22 + 28, height: (rows - 1) * 22 + 28, rx: 4, class: 't2-mag-frame' }, g);
        el('text', { x: x0 - 14, y: y0 - 20, class: 'robot-name' }, g, `Magasin ${r.mag}`);
        el('title', {}, g, `Magasin ${r.mag}: 13 platser. Fyll på på bilden Givarlayout Magasin ${r.mag}`);
        this.slotXY[r.mag] = Array.from({ length: 13 }, (_, k) => ({ x: x0 + (k % cols) * 22, y: y0 + Math.floor(k / cols) * 22 }));
        this.slotEls[r.mag] = this.slotXY[r.mag].map((q) => el('rect', { x: q.x - 8, y: q.y - 8, width: 16, height: 16, rx: 2, class: 't2-slot' }, g));
      });
    }

    // Robot 4 och 5 följer sina faser: hämta på platsen i magasinet, vänta
    // vid Inmatning 2, tillbaka. Bakåt (ret): från Inmatning 2 till magasinet.
    renderArms(t2) {
      const p = this.plant, L = root.TRP2_LAYOUT, half = root.TRP2_GEO.robotStep / 2;
      for (const id in this.slotEls) this.slotEls[id].forEach((e, k) => e.classList.toggle('full', !!p.mags[id][k]));
      const inm = this.pt(L.CELL / 2);
      const lerp = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
      t2.robots.forEach((st, i) => {
        const re = this.robotEls[i], mag = L.ROBOTS2[i].mag, u = Math.min(1, st.t / half);
        const slot = (k) => this.slotXY[mag][Math.max(0, Math.min(12, k))];
        let to = re.base, hold = false;
        if (st.phase === 'pick') {
          to = u < 0.5 ? lerp(re.base, slot(st.place), u * 2) : lerp(slot(st.place), inm, (u - 0.5) * 2);
          hold = u >= 0.5;
        } else if (st.phase === 'wait') { to = inm; hold = true; }
        else if (st.phase === 'ret') { to = lerp(inm, slot(p.mags[mag].lastIndexOf(false)), u); hold = true; }
        else if (st.phase === 'back') to = lerp(t2.lastDir < 0 ? slot(st.place) : inm, re.base, u);
        re.cur = lerp(re.cur, to, 0.5);
        const x = re.cur.x.toFixed(1), y = re.cur.y.toFixed(1);
        re.arm.setAttribute('x2', x); re.arm.setAttribute('y2', y);
        re.tool.setAttribute('cx', x); re.tool.setAttribute('cy', y);
        re.held.setAttribute('x', (re.cur.x - 10).toFixed(1)); re.held.setAttribute('y', (re.cur.y - 6).toFixed(1));
        re.held.setAttribute('visibility', hold ? 'visible' : 'hidden');
      });
    }

    // Namnen med lampor och pilar, som på HMI-bilden.
    buildLabels() {
      const L = root.TRP2_LAYOUT;
      const ROW = 37 * IMG;
      for (const lb of LABELS) {
        const key = lb.cyl ? `${lb.cyl}:${lb.part || 0}` : lb.sens;
        const [x, y] = this.labelAt[key] || [lb.at[0] * IMG, lb.at[1] * IMG];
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
      // Givarlayouten visar bara givarna, som HMI:n i cellen.
      for (const m of this.markers) m.el.classList.toggle('on', !!inp[m.addr]);
      for (const d of this.dots) d.el.classList.toggle('on', !!inp[d.addr]);
      if (!this.full) return;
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
        re.held.setAttribute('visibility', r.phase === 'pick' || r.phase === 'wait' || r.phase === 'ret' ? 'visible' : 'hidden');
      });
      this.renderArms(t2);
    }
  }

  // Namnrutorna per station väljs i Inställningar, som på Transportör 1.
  for (const k of ['labelGroup', 'labelStations', 'showLabels']) Trp2View.prototype[k] = root.PlantView.prototype[k];

  root.Trp2View = Trp2View;
})(window);
