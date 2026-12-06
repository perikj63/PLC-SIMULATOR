// Zoom i en SVG-ritning: förstora en del av banan, till exempel ett stopp,
// och dra runt bilden. Zoomen ändrar bara ritningens viewBox, så allt som
// rör sig på ritningen fortsätter att fungera.
//
//   Knapparna + och − uppe till höger, och "Hela bilden"
//   Ctrl + mushjulet       zooma där musen står
//   Dubbelklick            zooma in (Skift + dubbelklick zoomar ut)
//   Dra med musen          flytta bilden när den är förstorad
//   Klick på en rubrik med data-zx/data-zy   zooma in på det stället
(function (root) {
  'use strict';

  class SvgZoom {
    constructor(svg, opts = {}) {
      this.svg = svg;
      this.max = opts.max || 8;          // största förstoringen
      this.focusLevel = opts.focus || 4; // förstoringen vid klick på en rubrik
      svg.zoomer = this;
      this.buildBar();
      this.reset();

      svg.addEventListener('wheel', (e) => {
        if (!e.ctrlKey) return;          // vanlig rullning ska rulla sidan
        e.preventDefault();
        this.zoomAt(Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
      }, { passive: false });
      svg.addEventListener('dblclick', (e) => {
        if (e.target.closest('[data-zx]')) return;
        e.preventDefault();
        this.zoomAt(e.shiftKey ? 0.5 : 2, e.clientX, e.clientY);
      });
      // Dra bilden. Börjar först när musen har rört sig lite, så att ett
      // vanligt klick fortfarande är ett klick.
      let drag = null;
      svg.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !this.zoomed()) return;
        drag = { x: e.clientX, y: e.clientY, bx: this.box.x, by: this.box.y, moved: false, id: e.pointerId };
      });
      svg.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 5) return;
        if (!drag.moved) {
          drag.moved = true;
          try { svg.setPointerCapture(drag.id); } catch (err) { /* pekaren är redan släppt */ }
          svg.classList.add('dragging');
        }
        const k = this.scale();
        this.set({ x: drag.bx - dx / k, y: drag.by - dy / k, w: this.box.w, h: this.box.h });
      });
      const end = () => {
        if (drag && drag.moved) {
          svg.classList.remove('dragging');
          this.justDragged = true;       // klicket som följer på ett drag ska inte räknas
          setTimeout(() => { this.justDragged = false; }, 0);
        }
        drag = null;
      };
      svg.addEventListener('pointerup', end);
      svg.addEventListener('pointercancel', end);
      svg.addEventListener('click', (e) => {
        if (this.justDragged) return;
        const t = e.target.closest('[data-zx]');
        if (!t) return;
        const cx = +t.dataset.zx, cy = +t.dataset.zy;
        // Ett klick till på samma rubrik går tillbaka till hela bilden.
        if (this.focused === t) this.reset(true); else { this.focus(cx, cy); this.focused = t; }
      });
    }

    buildBar() {
      const doc = this.svg.ownerDocument;
      const bar = doc.createElement('div');
      bar.className = 'zoom-bar';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Zooma ritningen');
      const btn = (text, title, fn) => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.title = title;
        b.setAttribute('aria-label', title);
        b.addEventListener('click', fn);
        bar.appendChild(b);
        return b;
      };
      this.btnOut = btn('−', 'Zooma ut', () => this.zoomCenter(1 / 1.6));
      this.level = doc.createElement('span');
      this.level.title = 'Förstoring. Ctrl + mushjulet zoomar där musen står. Dubbelklicka för att zooma in. Dra för att flytta bilden. Klicka på en rubrik i en namnruta för att zooma in på den stationen.';
      bar.appendChild(this.level);
      this.btnIn = btn('+', 'Zooma in', () => this.zoomCenter(1.6));
      this.btnAll = btn('Hela bilden', 'Visa hela ritningen igen', () => this.reset(true));
      this.btnAll.className = 'zoom-all';
      const host = this.svg.parentNode;
      host.classList.add('zoom-host');
      host.insertBefore(bar, this.svg);
      this.bar = bar;
    }

    // Läs ritningens viewBox som utgångsläge. Anropas när HMI:n byter bild.
    // keep: behåll utgångsläget och gå bara tillbaka till det.
    reset(keep) {
      if (!keep || !this.base) {
        const [x, y, w, h] = this.svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);
        this.base = { x, y, w, h };
      }
      this.focused = null;
      this.set(Object.assign({}, this.base));
    }

    zoomed() { return this.box.w < this.base.w - 0.5; }

    // Skärmpunkter per ritningsenhet just nu.
    scale() {
      const m = this.svg.getScreenCTM();
      return m ? m.a : 1;
    }

    toSvg(clientX, clientY) {
      const m = this.svg.getScreenCTM();
      if (!m) return { x: this.box.x + this.box.w / 2, y: this.box.y + this.box.h / 2 };
      const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
      return { x: p.x, y: p.y };
    }

    // Håll rutan inom ritningen och med samma proportioner.
    set(box) {
      const b = this.base;
      const w = Math.min(Math.max(box.w, b.w / this.max), b.w);
      const h = (w * b.h) / b.w;
      const x = Math.min(Math.max(box.x, b.x), b.x + b.w - w);
      const y = Math.min(Math.max(box.y, b.y), b.y + b.h - h);
      this.box = { x, y, w, h };
      this.svg.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
      const f = b.w / w;
      this.svg.classList.toggle('zoomed', f > 1.01);
      this.svg.classList.toggle('zoomed-detail', f >= 2.5);   // då visas namnen vid givarna
      this.level.textContent = Math.round(f * 100) + ' %';
      this.btnOut.disabled = f <= 1.01;
      this.btnAll.disabled = f <= 1.01;
      this.btnIn.disabled = f >= this.max - 0.01;
    }

    // Zooma med faktorn f så att punkten under musen står kvar.
    zoomAt(f, clientX, clientY) {
      const p = this.toSvg(clientX, clientY);
      const w = Math.min(Math.max(this.box.w / f, this.base.w / this.max), this.base.w);
      const k = w / this.box.w;
      this.focused = null;
      this.set({ x: p.x - (p.x - this.box.x) * k, y: p.y - (p.y - this.box.y) * k, w });
    }

    zoomCenter(f) {
      const w = Math.min(Math.max(this.box.w / f, this.base.w / this.max), this.base.w);
      const cx = this.box.x + this.box.w / 2, cy = this.box.y + this.box.h / 2;
      this.focused = null;
      this.set({ x: cx - w / 2, y: cy - (w * this.base.h) / this.base.w / 2, w });
    }

    // Zooma in med punkten (cx, cy) i mitten.
    focus(cx, cy, level) {
      const w = this.base.w / (level || this.focusLevel);
      const h = (w * this.base.h) / this.base.w;
      this.set({ x: cx - w / 2, y: cy - h / 2, w });
    }
  }

  root.SvgZoom = SvgZoom;
})(window);
