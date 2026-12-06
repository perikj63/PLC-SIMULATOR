// Visar programmet som funktionsplan (FBD) eller ladder (LAD), som i
// TIA Portal. Ritningen görs från ST-koden: varje tilldelning, varje anrop av
// ett funktionsblock och varje RETURN blir ett nätverk. Villkoren från IF och
// CASE ritas som kontakter (LAD) eller grindar (FBD) före. Programmet skrivs
// fortfarande i ST, ritningen är bara för att titta.
//
// Hur en rad i ST blir ett nätverk:
//   x := villkor;                    villkor -> spole ( )
//   IF v THEN x := TRUE; END_IF;     v -> sätt-spole (S)
//   IF v THEN x := FALSE; END_IF;    v -> nollställ-spole (R)
//   IF v THEN x := uttryck; END_IF;  v -> MOVE (EN), uttryck -> x
//   steg := steg + 1;                CALCULATE
//   t1(IN := v, PT := T#2s);         v -> TON
(function (root) {
  'use strict';

  // ------------------------------------------------------------------
  // ST -> nätverk
  // ------------------------------------------------------------------

  const CMP_NEG = { '=': '<>', '<>': '=', '<': '>=', '>=': '<', '>': '<=', '<=': '>' };
  const isCmp = (e) => e.k === 'bin' && e.op in CMP_NEG;
  const isLeaf = (e) => e.k === 'ref' || e.k === 'addr' || e.k === 'member';

  function and(a, b) { return !a ? b : !b ? a : { k: 'bin', op: 'AND', a, b }; }
  function or(a, b) { return !a ? b : !b ? a : { k: 'bin', op: 'OR', a, b }; }

  // Negation som ritar snyggt: NOT x blir en brytande kontakt, NOT (a = b)
  // blir (a <> b), och NOT (a AND b) blir (NOT a OR NOT b).
  function neg(e) {
    if (e.k === 'un' && e.op === 'NOT') return e.a;
    if (e.k === 'bool') return { k: 'bool', v: !e.v };
    if (isCmp(e)) return { k: 'bin', op: CMP_NEG[e.op], a: e.a, b: e.b };
    if (e.k === 'bin' && e.op === 'AND') return or(neg(e.a), neg(e.b));
    if (e.k === 'bin' && e.op === 'OR') return and(neg(e.a), neg(e.b));
    return { k: 'un', op: 'NOT', a: e };
  }

  function caseCond(expr, labels) {
    let c = null;
    for (const [lo, hi] of labels) {
      const one = lo === hi
        ? { k: 'bin', op: '=', a: expr, b: { k: 'num', v: lo } }
        : and({ k: 'bin', op: '>=', a: expr, b: { k: 'num', v: lo } }, { k: 'bin', op: '<=', a: expr, b: { k: 'num', v: hi } });
      c = or(c, one);
    }
    return c;
  }

  // Programmet som en lista av nätverk. guard = villkoret från IF/CASE.
  function networks(compiled) {
    const out = [];
    function walk(list, guard) {
      for (const s of list) {
        if (s.k === 'assign' || s.k === 'call' || s.k === 'return') {
          out.push({ s, guard, line: s.line });
        } else if (s.k === 'if') {
          let notPrev = null;
          for (const b of s.branches) {
            walk(b.body, and(guard, and(notPrev, b.cond)));
            notPrev = and(notPrev, neg(b.cond));
          }
          if (s.els) walk(s.els, and(guard, notPrev));
        } else if (s.k === 'case') {
          let none = null;
          for (const a of s.arms) {
            const c = caseCond(s.expr, a.labels);
            walk(a.body, and(guard, c));
            none = and(none, neg(c));
          }
          if (s.els) walk(s.els, and(guard, none));
        }
      }
    }
    walk(compiled.body, null);
    return out;
  }

  // Uttrycket som text, till rutor och etiketter.
  const PREC = { OR: 1, XOR: 2, AND: 3, '=': 4, '<>': 4, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, MOD: 6 };
  function text(e, outer = 0) {
    switch (e.k) {
      case 'num': return String(e.v);
      case 'time': return root.ST.formatTime(e.v);
      case 'bool': return e.v ? 'TRUE' : 'FALSE';
      case 'ref': case 'addr': case 'member': return e.label;
      case 'un': return e.op === 'NOT' ? `NOT ${text(e.a, 7)}` : `-${text(e.a, 7)}`;
      case 'fn': return `${e.name}(${e.args.map((a) => text(a)).join(', ')})`;
      case 'bin': {
        const p = PREC[e.op];
        const s = `${text(e.a, p)} ${e.op} ${text(e.b, p + 1)}`;
        return p < outer ? `(${s})` : s;
      }
    }
    return '?';
  }

  // Vad nätverket slutar med: spole, sätt/nollställ, ruta eller RET.
  function ending(n) {
    const s = n.s;
    if (s.k === 'return') return { kind: 'ret' };
    if (s.k === 'call') return { kind: 'fb' };
    const t = s.target;
    if (t.type === 'BOOL') {
      if (s.expr.k === 'bool') return { kind: s.expr.v ? 'set' : 'reset' };
      if (!n.guard) return { kind: 'coil' };
    }
    const simple = isLeaf(s.expr) || ['num', 'time', 'bool'].includes(s.expr.k);
    return { kind: simple ? 'move' : 'calc' };
  }

  // ------------------------------------------------------------------
  // Ritning (SVG)
  // ------------------------------------------------------------------

  const NS = 'http://www.w3.org/2000/svg';
  const CH = 6.6;            // teckenbredd, 11 px monospace
  const tw = (s) => s.length * CH;

  function el(tag, attrs, parent, txt) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (txt !== undefined) e.textContent = txt;
    if (parent) parent.appendChild(e);
    return e;
  }
  const line = (g, x1, y1, x2, y2) => el('line', { x1, y1, x2, y2, class: 'wire' }, g);

  // Texten när musen är över en operand: taggens adress och kommentar.
  function hint(label) {
    const t = (root.IO_TAGS || []).find((x) => `"${x.name}"` === label);
    return t ? `"${t.name}"  %${t.addr}
${t.comment}` : label;
  }

  function flatten(e, op) {
    return e.k === 'bin' && e.op === op ? flatten(e.a, op).concat(flatten(e.b, op)) : [e];
  }

  class Renderer {
    constructor(lang) {
      this.lang = lang;     // 'LAD' eller 'FBD'
      this.live = [];       // element som färgas efter värdet när PLC:n kör
    }

    watch(elm, node, neg) {
      if (node && node.slot && node.type === 'BOOL') this.live.push({ el: elm, slot: node.slot, neg });
    }

    // ---------- LAD: kontakter i serie (AND) och parallellt (OR) ----------

    lad(e) {
      if (e.k === 'bool' && e.v) return this.ladWire();
      if (isLeaf(e)) return this.ladContact(e, false);
      if (e.k === 'un' && e.op === 'NOT' && isLeaf(e.a)) return this.ladContact(e.a, true);
      if (e.k === 'un' && e.op === 'NOT') return this.ladSeries([this.lad(e.a), this.ladNot()]);
      if (e.k === 'bin' && e.op === 'AND') return this.ladSeries(flatten(e, 'AND').map((x) => this.lad(x)));
      if (e.k === 'bin' && e.op === 'OR') return this.ladParallel(flatten(e, 'OR').map((x) => this.lad(x)));
      if (e.k === 'bin' && e.op === 'XOR') {
        return this.lad(or(and(e.a, neg(e.b)), and(neg(e.a), e.b)));
      }
      if (isCmp(e)) return this.ladCompare(e);
      return this.ladContact({ label: text(e) }, false);
    }

    ladWire() {
      return { w: 24, h: 46, cy: 32, draw: (g, x, y) => line(g, x, y + 32, x + 24, y + 32) };
    }

    ladContact(node, nc) {
      const w = Math.max(70, tw(node.label) + 14);
      return {
        w, h: 46, cy: 32,
        draw: (g, x, y) => {
          const c = x + w / 2, r = y + 32;
          const grp = el('g', { class: 'contact' }, g);
          el('text', { x: c, y: y + 14, class: 'op', 'text-anchor': 'middle' }, grp, node.label);
          line(grp, x, r, c - 7, r);
          line(grp, c + 7, r, x + w, r);
          el('line', { x1: c - 7, y1: r - 11, x2: c - 7, y2: r + 11, class: 'sym' }, grp);
          el('line', { x1: c + 7, y1: r - 11, x2: c + 7, y2: r + 11, class: 'sym' }, grp);
          if (nc) el('line', { x1: c - 10, y1: r + 10, x2: c + 10, y2: r - 10, class: 'sym' }, grp);
          el('title', {}, grp, hint(node.label));
          this.watch(grp, node, nc);
        },
      };
    }

    ladNot() {
      return {
        w: 50, h: 46, cy: 32,
        draw: (g, x, y) => {
          const c = x + 25, r = y + 32;
          line(g, x, r, c - 12, r);
          line(g, c + 12, r, x + 50, r);
          el('rect', { x: c - 12, y: r - 10, width: 24, height: 20, class: 'sym-box' }, g);
          el('text', { x: c, y: r + 4, class: 'box-small', 'text-anchor': 'middle' }, g, 'NOT');
        },
      };
    }

    ladCompare(e) {
      const top = text(e.a), bot = text(e.b);
      const w = Math.max(80, tw(top) + 14, tw(bot) + 14);
      return {
        w, h: 84, cy: 42,
        draw: (g, x, y) => {
          const c = x + w / 2, r = y + 42;
          line(g, x, r, c - 22, r);
          line(g, c + 22, r, x + w, r);
          el('rect', { x: c - 22, y: r - 20, width: 44, height: 40, class: 'sym-box' }, g);
          el('text', { x: c, y: r - 6, class: 'box-small', 'text-anchor': 'middle' }, g, 'CMP');
          el('text', { x: c, y: r + 10, class: 'box-op', 'text-anchor': 'middle' }, g, e.op === '=' ? '==' : e.op);
          el('text', { x: c, y: y + 14, class: 'op', 'text-anchor': 'middle' }, g, top);
          el('text', { x: c, y: y + 80, class: 'op', 'text-anchor': 'middle' }, g, bot);
        },
      };
    }

    ladSeries(parts) {
      const cy = Math.max(...parts.map((p) => p.cy));
      const w = parts.reduce((s, p) => s + p.w, 0);
      const h = Math.max(...parts.map((p) => p.h + cy - p.cy));
      return {
        w, h, cy,
        draw: (g, x, y) => {
          let px = x;
          for (const p of parts) { p.draw(g, px, y + cy - p.cy); px += p.w; }
        },
      };
    }

    ladParallel(parts) {
      const m = 10, gap = 4;
      const inner = Math.max(...parts.map((p) => p.w));
      const w = inner + 2 * m;
      const h = parts.reduce((s, p) => s + p.h, 0) + gap * (parts.length - 1);
      return {
        w, h, cy: parts[0].cy,
        draw: (g, x, y) => {
          let py = y;
          const rows = [];
          for (const p of parts) {
            const r = py + p.cy;
            line(g, x, r, x + m, r);
            p.draw(g, x + m, py);
            line(g, x + m + p.w, r, x + w, r);
            rows.push(r);
            py += p.h + gap;
          }
          line(g, x, rows[0], x, rows[rows.length - 1]);
          line(g, x + w, rows[0], x + w, rows[rows.length - 1]);
        },
      };
    }

    // ---------- FBD: grindar (&, >=1) med ingångar till vänster ----------

    fbd(e) {
      if (e.k === 'un' && e.op === 'NOT') {
        const c = this.fbd(e.a);
        return Object.assign({}, c, { neg: !c.neg });
      }
      if (e.k === 'bin' && (e.op === 'AND' || e.op === 'OR' || e.op === 'XOR')) {
        const title = { AND: '&', OR: '>=1', XOR: 'X' }[e.op];
        return this.fbdBox(title, flatten(e, e.op).map((x) => ({ name: '', child: this.fbd(x) })), []);
      }
      if (isCmp(e)) {
        return this.fbdBox(`CMP ${e.op === '=' ? '==' : e.op}`, [
          { name: 'IN1', child: this.fbdText(text(e.a)) },
          { name: 'IN2', child: this.fbdText(text(e.b)) },
        ], []);
      }
      return this.fbdText(text(e), isLeaf(e) ? e : null);
    }

    fbdText(s, node) {
      const w = tw(s) + 10;
      return {
        w, h: 26, oy: 13, neg: false,
        draw: (g, x, y) => {
          const t = el('text', { x: x + w - 4, y: y + 17, class: 'op', 'text-anchor': 'end' }, g, s);
          if (node) el('title', {}, t, hint(s));
          this.watch(t, node, false);
        },
      };
    }

    // En ruta med ingångar (barn till vänster) och utgångar (text till höger).
    // above: text ovanför rutan (operand eller instansnamn).
    fbdBox(title, inputs, outputs, above) {
      const gap = 6, lead = 22;
      const kids = inputs.map((p) => p.child || this.fbdText(''));
      const kidsW = Math.max(0, ...kids.map((k) => k.w));
      const pinW = Math.max(0, ...inputs.map((p) => tw(p.name)), ...outputs.map((o) => tw(o.name)));
      const bw = Math.max(48, tw(title) + 20, pinW * 2 + 24);
      const outW = Math.max(0, ...outputs.map((o) => tw(o.text || '') + 10));
      let y = 0;
      const pins = kids.map((k) => { const top = y; y += k.h + gap; return { top, py: top + k.oy }; });
      const boxTop = pins.length ? pins[0].py - 22 : 0;
      const boxBot = Math.max(pins.length ? pins[pins.length - 1].py + 14 : 0, boxTop + 44, boxTop + 30 + outputs.length * 18);
      // Flytta ner allt så att rutan (och texten ovanför den) får plats.
      const off = Math.max(0, (above ? 18 : 2) - boxTop);
      const w = Math.max(kidsW + lead + bw + outW, kidsW + lead + bw / 2 + tw(above || '') / 2 + 4);
      const h = Math.max(y - gap, boxBot) + off;
      const oy = outputs.length ? (pins.length ? pins[0].py : boxTop + 30) + off : (boxTop + boxBot) / 2 + off;
      return {
        w, h, oy, neg: false,
        draw: (g, x, yy) => {
          const bx = x + kidsW + lead, by = yy + boxTop + off;
          el('rect', { x: bx, y: by, width: bw, height: boxBot - boxTop, class: 'fb-box' }, g);
          el('text', { x: bx + bw / 2, y: by + 14, class: 'box-title', 'text-anchor': 'middle' }, g, title);
          if (above) el('text', { x: bx + bw / 2, y: by - 5, class: 'op', 'text-anchor': 'middle' }, g, above);
          kids.forEach((k, i) => {
            const ty = yy + pins[i].top + off, py = yy + pins[i].py + off;
            k.draw(g, x + kidsW - k.w, ty);
            line(g, x + kidsW, py, bx - (k.neg ? 8 : 0), py);
            if (k.neg) el('circle', { cx: bx - 4, cy: py, r: 4, class: 'neg' }, g);
            if (inputs[i].name) el('text', { x: bx + 4, y: py + 4, class: 'pin' }, g, inputs[i].name);
          });
          outputs.forEach((o, i) => {
            const py = (pins.length ? yy + pins[0].py + off : by + 30) + i * 18;
            el('text', { x: bx + bw - 4, y: py + 4, class: 'pin', 'text-anchor': 'end' }, g, o.name);
            if (o.text) {
              line(g, bx + bw, py, bx + bw + 8, py);
              el('text', { x: bx + bw + 10, y: py + 4, class: 'op' }, g, o.text);
            }
          });
        },
      };
    }

    // ---------- Ett helt nätverk ----------

    network(n) {
      const s = n.s;
      const end = ending(n);
      return this.lang === 'LAD' ? this.ladNetwork(n, s, end) : this.fbdNetwork(n, s, end);
    }

    ladNetwork(n, s, end) {
      if (end.kind === 'coil' || end.kind === 'set' || end.kind === 'reset' || end.kind === 'ret') {
        const cond = end.kind === 'coil' ? s.expr : n.guard || { k: 'bool', v: true };
        const rung = this.lad(cond);
        const letter = { coil: '', set: 'S', reset: 'R', ret: '' }[end.kind];
        const label = end.kind === 'ret' ? 'RET' : s.target.label;
        const cw = Math.max(60, tw(label) + 10);
        return {
          w: rung.w + 30 + cw, h: rung.h,
          draw: (g, x, y) => {
            rung.draw(g, x, y);
            const r = y + rung.cy, cx = x + rung.w + 30 + cw / 2;
            line(g, x + rung.w, r, cx - 10, r);
            const grp = el('g', { class: 'coil' }, g);
            el('path', { d: `M${cx - 6},${r - 11} Q${cx - 13},${r} ${cx - 6},${r + 11} M${cx + 6},${r - 11} Q${cx + 13},${r} ${cx + 6},${r + 11}`, class: 'sym' }, grp);
            if (letter) el('text', { x: cx, y: r + 4, class: 'box-op', 'text-anchor': 'middle' }, grp, letter);
            el('text', { x: cx, y: r - 18, class: 'op', 'text-anchor': 'middle' }, grp, label);
            if (end.kind !== 'ret') { this.watch(grp, s.target, false); el('title', {}, grp, hint(s.target.label)); }
          },
        };
      }
      // Rutor: MOVE, CALCULATE och funktionsblock. Strömbanan går in i första ingången.
      const box = this.boxSpec(n, s, end);
      const rung = this.lad(box.rung || { k: 'bool', v: true });
      const pinW = Math.max(...box.inputs.map((p) => tw(p.name)), ...box.outputs.map((o) => tw(o.name)));
      const bw = Math.max(70, tw(box.title) + 20, pinW * 2 + 24);
      const leftW = Math.max(0, ...box.inputs.slice(1).map((p) => tw(p.text) + 12));
      const bh = 28 + Math.max(box.inputs.length, box.outputs.length) * 18;
      const top = Math.max(rung.cy - 34, box.above ? 18 : 4);
      return {
        w: rung.w + 20 + leftW + bw + 12 + Math.max(0, ...box.outputs.map((o) => tw(o.text || ''))),
        h: Math.max(rung.h + (top - (rung.cy - 34)), top + bh + 6),
        draw: (g, x, y) => {
          const ry = y + top + 34 - rung.cy;
          rung.draw(g, x, ry);
          const bx = x + rung.w + 20 + leftW, by = y + top;
          line(g, x + rung.w, ry + rung.cy, bx, ry + rung.cy);
          el('rect', { x: bx, y: by, width: bw, height: bh, class: 'fb-box' }, g);
          el('text', { x: bx + bw / 2, y: by + 14, class: 'box-title', 'text-anchor': 'middle' }, g, box.title);
          if (box.above) el('text', { x: bx + bw / 2, y: by - 5, class: 'op', 'text-anchor': 'middle' }, g, box.above);
          box.inputs.forEach((p, i) => {
            const py = by + 34 + i * 18;
            el('text', { x: bx + 4, y: py + 4, class: 'pin' }, g, p.name);
            if (i > 0) {
              line(g, bx - 8, py, bx, py);
              el('text', { x: bx - 10, y: py + 4, class: 'op', 'text-anchor': 'end' }, g, p.text);
            }
          });
          box.outputs.forEach((o, i) => {
            const py = by + 34 + i * 18;
            el('text', { x: bx + bw - 4, y: py + 4, class: 'pin', 'text-anchor': 'end' }, g, o.name);
            if (o.text) {
              line(g, bx + bw, py, bx + bw + 8, py);
              el('text', { x: bx + bw + 10, y: py + 4, class: 'op' }, g, o.text);
            }
          });
        },
      };
    }

    fbdNetwork(n, s, end) {
      if (end.kind === 'coil' || end.kind === 'set' || end.kind === 'reset' || end.kind === 'ret') {
        const cond = end.kind === 'coil' ? s.expr : n.guard || { k: 'bool', v: true };
        const title = { coil: '=', set: 'S', reset: 'R', ret: 'RET' }[end.kind];
        const b = this.fbdBox(title, [{ name: '', child: this.fbd(cond) }], [], end.kind === 'ret' ? '' : s.target.label);
        return {
          w: b.w, h: b.h,
          draw: (g, x, y) => {
            const grp = el('g', { class: 'coil' }, g);
            b.draw(grp, x, y);
            if (end.kind !== 'ret') { this.watch(grp, s.target, false); el('title', {}, grp, hint(s.target.label)); }
          },
        };
      }
      const box = this.boxSpec(n, s, end);
      const inputs = box.inputs
        .map((p, i) => ({
          name: p.name,
          child: i === 0 && box.rung ? this.fbd(box.rung) : p.expr && p.expr.type === 'BOOL' ? this.fbd(p.expr) : this.fbdText(p.text || ''),
        }))
        .filter((p, i) => !(i === 0 && p.name === 'EN' && !box.rung));   // EN utan villkor ritas inte
      return this.fbdBox(box.title, inputs, box.outputs, box.above);
    }

    // Innehållet i en ruta. rung = det som ritas som strömbana in i första ingången.
    boxSpec(n, s, end) {
      if (end.kind === 'fb') {
        const def = root.ST.FB_TYPES[s.fbType];
        const args = s.args.map((a) => ({ name: a.name, text: text(a.expr), expr: a.expr }));
        const first = !n.guard && args.length && def.in[args[0].name] === 'BOOL';
        const inputs = n.guard ? [{ name: 'EN', text: '' }].concat(args) : args;
        return {
          title: s.fbType, above: s.fbName,
          rung: n.guard || (first ? args[0].expr : null),
          inputs: inputs.length ? inputs : [{ name: 'EN', text: '' }],
          outputs: Object.keys(def.out).map((o) => ({ name: o })),
        };
      }
      if (end.kind === 'move') {
        return {
          title: 'MOVE', rung: n.guard,
          inputs: [{ name: 'EN', text: '' }, { name: 'IN', text: text(s.expr), expr: s.expr }],
          outputs: [{ name: 'OUT1', text: s.target.label }],
        };
      }
      return {
        title: 'CALCULATE', rung: n.guard,
        inputs: [{ name: 'EN', text: '' }, { name: 'IN', text: text(s.expr), expr: s.expr }],
        outputs: [{ name: 'OUT', text: s.target.label }],
      };
    }
  }

  // Ritar hela programmet i container. Returnerar en funktion som färgar
  // kontakter och spolar efter värdena i den körande PLC:n.
  function render(container, compiled, lang, src) {
    container.innerHTML = '';
    const r = new Renderer(lang);
    const lines = src.split('\n');
    const nets = networks(compiled);
    if (!nets.length) {
      container.textContent = 'Programmet har inga instruktioner att rita.';
      return () => {};
    }
    nets.forEach((n, i) => {
      const net = r.network(n);
      const head = document.createElement('div');
      head.className = 'net-head';
      head.innerHTML = '<b></b> <span></span>';
      head.firstChild.textContent = `Nätverk ${i + 1}`;
      head.lastChild.textContent = `rad ${n.line}: ${(lines[n.line - 1] || '').trim()}`;
      container.appendChild(head);
      const w = net.w + 40, h = net.h + 16;
      const svg = el('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}`, class: `net ${lang.toLowerCase()}` }, container);
      if (lang === 'LAD') el('line', { x1: 12, y1: 4, x2: 12, y2: h - 4, class: 'rail' }, svg);
      net.draw(svg, lang === 'LAD' ? 12 : 8, 8);
    });
    return (rt) => {
      for (const l of r.live) {
        let on = false;
        if (rt) { const v = !!rt.read(l.slot); on = l.neg ? !v : v; }
        l.el.classList.toggle('on', on);
      }
    };
  }

  const Diagram = { networks, text, ending, render };
  root.Diagram = Diagram;
  if (typeof module !== 'undefined') module.exports = Diagram;
})(typeof window !== 'undefined' ? window : globalThis);
