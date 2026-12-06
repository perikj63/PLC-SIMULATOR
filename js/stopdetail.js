// Detaljbild av ett stopp, sett från sidan: stoppet (Bosch Rexroth VE 2/L),
// de två givarna och paletten (WT 2). Linjerna kommer från CAD-modellen av
// cellen (js/stopcad.js). Bilden rör sig med simuleringen: spärren går ner
// när ventilen får luft, paletten åker fram och givarna tänds.
//
// Öppnas med "detalj" i ett stopps namnruta, eller med ett klick på stoppet
// eller på texten vid stoppet när ritningen är inzoomad.
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const LATCH_TRAVEL = 9;      // mm som spärren går ner (den sticker upp 7,4 mm över palettens undersida)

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

  class StopDetail {
    // view: PlantView. host: elementet som rutan läggs i (ritningens ram).
    constructor(view, host) {
      this.view = view;
      this.cad = root.STOP_CAD;
      this.stop = null;
      this.box = html('div', 'stop-detail', host);
      this.box.hidden = true;
      view.svg.addEventListener('click', (e) => {
        const t = e.target.closest('[data-detail]');
        if (!t || (view.svg.zoomer && view.svg.zoomer.justDragged)) return;
        const [kind, i] = t.dataset.detail.split(':');
        this.open(kind, +i);
      });
    }

    close() {
      this.box.hidden = true;
      this.stop = null;
    }

    // kind: 'fwd' (framriktning) eller 'back' (bakriktning). i: stoppets nummer.
    open(kind, i) {
      const L = root.PLANT_LAYOUT, C = this.cad, v = this.view;
      const s = (kind === 'back' ? L.STOPS_BACK : L.STOPS)[i];
      this.stop = s;
      this.kind = kind;
      this.index = i;
      // I bakriktningen är allt spegelvänt: paletten kommer från höger.
      const dir = kind === 'back' ? -1 : 1;
      this.dir = dir;
      const box = this.box;
      box.innerHTML = '';
      box.classList.toggle('right', v.px(s.x) < 800);
      const head = html('div', 'sd-head', box);
      html('b', '', head, s.name);
      html('span', '', head, ` · ${C.stop.name} · sett från sidan`);
      const x = html('button', 'sd-close', head, '✕');
      x.title = 'Stäng detaljbilden';
      x.setAttribute('aria-label', 'Stäng detaljbilden');
      x.addEventListener('click', () => this.close());

      const svg = el('svg', { viewBox: dir > 0 ? '-370 -58 590 160' : '-220 -58 590 160', class: 'sd-svg', role: 'img', 'aria-label': `${s.name} sett från sidan, med palett och givare` }, box);
      const flip = el('g', { transform: `scale(${dir},1)` }, svg);
      // Bandet som paletten åker på. Det ligger framför stoppet i verkligheten.
      el('line', { x1: -400, y1: 0.6, x2: 160, y2: 0.6, class: 'sd-belt' }, flip);
      // Spärren ritas först. Stoppets hus ligger över den när den går ner.
      this.latch = el('g', { class: 'sd-latch' }, flip);
      el('rect', { x: C.stop.x[0] + 4, y: C.latchTop, width: 42, height: 26, class: 'sd-latch-fill' }, this.latch);
      el('path', { d: C.latch, class: 'sd-line' }, this.latch);
      el('rect', { x: C.stop.x[0] + 2, y: 2, width: 56.5, height: C.stop.y[1] - 2, rx: 2, class: 'sd-fill' }, flip);
      for (const b of C.brackets) el('rect', { x: b.x[0], y: b.y[0], width: b.x[1] - b.x[0], height: b.y[1] - b.y[0], class: 'sd-fill sensor' }, flip);
      el('path', { d: C.body, class: 'sd-line' }, flip);
      // Givarnas lampor sitter på fästena: givare 1 före stoppet, givare 2 efter.
      this.leds = C.brackets.map((b) => el('circle', { cx: (b.x[0] + b.x[1]) / 2, cy: b.y[0] + 9, r: 5, class: 'sd-led' }, flip));
      this.palletLayer = el('g', {}, flip);
      this.palletEls = new Map();

      // Texterna speglas inte.
      const X = (mm) => dir * mm;
      const label = (mm, y, text, addr, anchor) => {
        const t = el('text', { x: X(mm), y, class: 'sd-text', 'text-anchor': anchor || 'middle', 'data-xref': `"${v.tagName(addr)}"` }, svg, text);
        el('title', {}, t, `${v.tagName(addr)}  %${addr}\n${v.tags.get(addr).comment}`);
        return t;
      };
      const short = (addr) => v.tagName(addr).replace(/^\+\w+/, '');
      const [b1, b2] = C.brackets;
      const mid = (b) => (b.x[0] + b.x[1]) / 2;
      const before = dir > 0 ? 'end' : 'start', after = dir > 0 ? 'start' : 'end';
      label(b1.x[0] - 7, 17, short(s.g1), s.g1, before);
      el('text', { x: X(b1.x[0] - 7), y: 27, class: 'sd-small', 'text-anchor': before }, svg, 'givare 1: palett framme');
      label(b2.x[1] + 7, 17, short(s.g2), s.g2, after);
      el('text', { x: X(b2.x[1] + 7), y: 27, class: 'sd-small', 'text-anchor': after }, svg, 'givare 2: palett passerat');
      label(C.stop.x[0] + 30, 92, short(s.valve), s.valve);
      this.state = el('text', { x: X(C.stop.x[0] + 30), y: -44, class: 'sd-state', 'text-anchor': 'middle' }, svg, '');
      // Pil för palettens riktning.
      const ax = X(-330), ay = -44;
      el('path', { d: `M${ax},${ay} h${dir * 46} m${-dir * 9},-5 l${dir * 9},5 l${-dir * 9},5`, class: 'sd-arrow' }, svg);
      el('text', { x: ax + dir * 54, y: ay + 3.5, class: 'sd-small', 'text-anchor': dir > 0 ? 'start' : 'end' }, svg, dir > 0 ? 'framriktning' : 'bakriktning');

      // Signalerna i klartext under bilden. Högerklick ger korsreferensen.
      const rows = html('div', 'sd-rows', box);
      this.rows = [[s.valve, 'ventil'], [s.g1, 'givare 1'], [s.g2, 'givare 2']].map(([addr, what]) => {
        const r = html('div', 'sd-row', rows);
        r.dataset.xref = `"${v.tagName(addr)}"`;
        r.title = v.tags.get(addr).comment;
        const led = html('span', 'sd-dot', r);
        html('code', '', r, `"${v.tagName(addr)}" %${addr}`);
        const txt = html('span', '', r, '');
        return { addr, what, led, txt, last: null };
      });
      html('div', 'sd-note', box, `Ritad från CAD-modellen av cellen. Utan luft trycker fjädern upp spärren, och paletten stannar mot den. När ventilen får luft går spärren ner och bandet tar med sig paletten. Paletten är ${Math.round(C.pallet.len)} mm lång i verkligheten.`);
      box.hidden = false;
      this.lastUp = null;
    }

    // Var palettens framkant är i bilden (mm från läget där den ligger an).
    // d: simulatorns avstånd förbi stoppet, negativt innan paletten är framme.
    // Simulatorn räknar med kortare paletter, och givarnas lägen är omräknade
    // på samma sätt (plant.js), så sträckan skalas bara upp till verkliga mm.
    mapFront(d) {
      return d * (this.cad.pallet.len / root.PLANT_GEO.palletLen);
    }

    render(p, inp, out) {
      const s = this.stop;
      if (!s || this.box.hidden) return;
      const C = this.cad, G = root.PLANT_GEO, P = G.palletLen;
      const pos = (this.kind === 'back' ? p.stopsBack : p.stops)[this.index];   // 1 = uppe
      this.latch.setAttribute('transform', `translate(0,${((1 - pos) * LATCH_TRAVEL).toFixed(1)})`);
      const up = pos > 0.5;
      if (up !== this.lastUp) {
        this.lastUp = up;
        this.state.textContent = up ? 'spärren uppe: paletten stoppas' : 'spärren nere: paletten släpps';
        this.state.classList.toggle('down', !up);
      }
      this.leds[0].classList.toggle('on', !!inp[s.g1]);
      this.leds[1].classList.toggle('on', !!inp[s.g2]);

      // Paletterna i närheten av stoppet.
      const seen = new Set();
      for (const pal of p.pallets) {
        const d = this.kind === 'back' ? s.x - pal.x : pal.x + P - s.x;
        const front = this.mapFront(d);
        if (front < -60 || front > C.pallet.len + 170) continue;
        seen.add(pal.id);
        let e = this.palletEls.get(pal.id);
        if (!e) {
          e = el('g', { class: 'sd-pallet' }, this.palletLayer);
          el('rect', { x: -C.pallet.len + 1, y: -C.pallet.h + 1, width: C.pallet.len - 2, height: C.pallet.h - 9, rx: 3, class: 'sd-pallet-fill' }, e);
          el('path', { d: C.palletPath, class: 'sd-line' }, e);
          // Numret speglas tillbaka i bakriktningen.
          const n = el('g', { transform: `translate(${-C.pallet.len / 2},${-C.pallet.h / 2 - 3}) scale(${this.dir},1)` }, e);
          el('circle', { r: 9, class: 'sd-id-ring' }, n);
          el('text', { y: 4.5, class: 'sd-id', 'text-anchor': 'middle' }, n, String(pal.id));
          this.palletEls.set(pal.id, e);
        }
        e.setAttribute('transform', `translate(${front.toFixed(1)},0)`);
      }
      for (const [id, e] of this.palletEls) if (!seen.has(id)) { e.remove(); this.palletEls.delete(id); }

      for (const r of this.rows) {
        const on = r.addr[0] === 'I' ? !!inp[r.addr] : !!out[r.addr];
        if (on === r.last) continue;
        r.last = on;
        r.led.classList.toggle('on', on);
        r.txt.textContent = r.what === 'ventil'
          ? (on ? ' = 1 · luft, spärren går ner' : ' = 0 · ingen luft, fjädern håller spärren uppe')
          : r.what === 'givare 1' ? (on ? ' = 1 · en palett står vid stoppet' : ' = 0 · ingen palett vid stoppet')
            : (on ? ' = 1 · en palett är på väg förbi' : ' = 0 · ingen palett efter stoppet');
      }
    }
  }

  root.StopDetail = StopDetail;
})(window);
