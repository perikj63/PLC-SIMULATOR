// Liten tolk för Structured Text (IEC 61131-3), i samma stil som SCL i TIA Portal.
//
// Det som stöds:
//   VAR ... END_VAR      lokala variabler: BOOL, INT, DINT, REAL, TIME
//                        och funktionsblock: TON, TOF, TP, R_TRIG, F_TRIG, CTU, CTD
//   x := uttryck;        tilldelning
//   IF / ELSIF / ELSE / END_IF;   CASE x OF 10: ... ELSE ... END_CASE;   RETURN;
//   t1(IN := ..., PT := T#2s);    anrop av funktionsblock, utgångar t1.Q, t1.ET
//   NOT AND & OR XOR  = <> < > <= >=  + - * / MOD   ABS MIN MAX LIMIT
//   Taggar: "+TRP1-BG10321" eller MP_StartCykel. Adresser: %I1032.1, %Q1020.0, %M0.0.
//   Lokala: #steg eller steg.
//   Kommentarer: // ... och (* ... *)
//
// compile(text, taggar) kontrollerar programmet och ger fel med radnummer.
// Runtime kör en PLC-cykel i taget: scan(io, tid_ms).
(function (root) {
  'use strict';

  class StError extends Error {
    constructor(message, line) {
      super(message);
      this.line = line || 0;
    }
  }

  const KEYWORDS = new Set([
    'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'OF', 'END_CASE', 'VAR', 'END_VAR',
    'NOT', 'AND', 'OR', 'XOR', 'MOD', 'TRUE', 'FALSE', 'RETURN',
  ]);

  // Grundtyper med startvärde.
  const BASIC_TYPES = { BOOL: false, INT: 0, DINT: 0, REAL: 0, TIME: 0 };

  // Funktionsblock: ingångar och utgångar med typ.
  const TIMER = { in: { IN: 'BOOL', PT: 'TIME' }, out: { Q: 'BOOL', ET: 'TIME' } };
  const TRIG = { in: { CLK: 'BOOL' }, out: { Q: 'BOOL' } };
  const FB_TYPES = {
    TON: TIMER, TOF: TIMER, TP: TIMER,
    R_TRIG: TRIG, F_TRIG: TRIG,
    CTU: { in: { CU: 'BOOL', R: 'BOOL', PV: 'INT' }, out: { Q: 'BOOL', CV: 'INT' } },
    CTD: { in: { CD: 'BOOL', LD: 'BOOL', PV: 'INT' }, out: { Q: 'BOOL', CV: 'INT' } },
  };

  const FUNCTIONS = { ABS: 1, MIN: 2, MAX: 2, LIMIT: 3 };

  const isNum = (t) => t === 'INT' || t === 'DINT' || t === 'REAL' || t === 'TIME';

  // ------------------------------------------------------------------
  // Funktionsblockens beteende (samma som IEC 61131-3)
  // ------------------------------------------------------------------

  function newFb(type) {
    const def = FB_TYPES[type];
    const fb = { _type: type, _prev: false, _start: null };
    for (const k in def.in) fb[k] = BASIC_TYPES[def.in[k]];
    for (const k in def.out) fb[k] = BASIC_TYPES[def.out[k]];
    return fb;
  }

  function runFb(fb, now) {
    switch (fb._type) {
      case 'TON': // tillslagsfördröjning: Q blir 1 när IN varit 1 i PT
        if (!fb.IN) {
          fb._start = null; fb.ET = 0; fb.Q = false;
        } else {
          if (fb._start === null) fb._start = now;
          fb.ET = Math.min(now - fb._start, fb.PT);
          fb.Q = fb.ET >= fb.PT;
        }
        break;
      case 'TOF': // frånslagsfördröjning: Q är kvar 1 i PT efter att IN blivit 0
        if (fb.IN) {
          fb._start = null; fb.ET = 0; fb.Q = true;
        } else if (fb.Q) {
          if (fb._start === null) fb._start = now;
          fb.ET = Math.min(now - fb._start, fb.PT);
          if (fb.ET >= fb.PT) fb.Q = false;
        }
        break;
      case 'TP': // puls: Q är 1 i exakt PT efter positiv flank på IN
        if (fb._start === null && fb.IN && !fb._prev) fb._start = now;
        if (fb._start !== null) {
          fb.ET = Math.min(now - fb._start, fb.PT);
          fb.Q = fb.ET < fb.PT;
          if (!fb.Q && !fb.IN) { fb._start = null; fb.ET = 0; }
        } else {
          fb.Q = false; fb.ET = 0;
        }
        fb._prev = fb.IN;
        break;
      case 'R_TRIG': // positiv flank: Q är 1 i en cykel
        fb.Q = fb.CLK && !fb._prev; fb._prev = fb.CLK;
        break;
      case 'F_TRIG': // negativ flank
        fb.Q = !fb.CLK && fb._prev; fb._prev = fb.CLK;
        break;
      case 'CTU': // räknare upp
        if (fb.R) fb.CV = 0;
        else if (fb.CU && !fb._prev) fb.CV = Math.min(fb.CV + 1, 32767);
        fb._prev = fb.CU; fb.Q = fb.CV >= fb.PV;
        break;
      case 'CTD': // räknare ner
        if (fb.LD) fb.CV = fb.PV;
        else if (fb.CD && !fb._prev) fb.CV = Math.max(fb.CV - 1, -32768);
        fb._prev = fb.CD; fb.Q = fb.CV <= 0;
        break;
    }
  }

  // ------------------------------------------------------------------
  // Lexer: text -> tokens
  // ------------------------------------------------------------------

  const RE = {
    ws: /[ \t\r]+/y,
    time: /(?:TIME|T)#(-?[0-9][0-9a-zA-Z_.]*)/iy,
    addr: /%([IQM])([0-9]+)\.([0-9]+)/iy,
    num: /[0-9][0-9_]*(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y,
    quoted: /"([^"\n]*)"/y,
    eplan: /\+[A-Z]+[0-9]*-[A-Z]{2}[0-9.]+/iy,
    ident: /(#?)([A-Za-z_][A-Za-z0-9_]*)/y,
    op: /:=|<>|<=|>=|\.\.|[=<>+\-*\/(),;:.&]/y,
  };

  const TIME_UNITS = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };

  function parseTime(text, line) {
    const s = text.replace(/_/g, '');
    const re = /(\d+(?:\.\d+)?)(ms|d|h|m|s)/iy;
    let i = 0, ms = 0;
    while (i < s.length) {
      re.lastIndex = i;
      const m = re.exec(s);
      if (!m) throw new StError(`Ogiltig tid T#${text} (exempel: T#2s, T#500ms, T#1m30s)`, line);
      ms += parseFloat(m[1]) * TIME_UNITS[m[2].toLowerCase()];
      i = re.lastIndex;
    }
    if (!s) throw new StError('Tiden saknar värde (exempel: T#2s)', line);
    return Math.round(ms);
  }

  function lex(src) {
    const toks = [];
    let i = 0, line = 1;
    const at = (re) => {
      re.lastIndex = i;
      const m = re.exec(src);
      if (m) i = re.lastIndex;
      return m;
    };
    while (i < src.length) {
      const c = src[i];
      if (c === '\n') { line++; i++; continue; }
      if (at(RE.ws)) continue;
      if (src.startsWith('//', i)) {
        const e = src.indexOf('\n', i);
        i = e < 0 ? src.length : e;
        continue;
      }
      if (src.startsWith('(*', i)) {
        const e = src.indexOf('*)', i + 2);
        if (e < 0) throw new StError('Kommentaren (* saknar avslutande *)', line);
        for (let j = i; j < e; j++) if (src[j] === '\n') line++;
        i = e + 2;
        continue;
      }
      let m;
      if ((m = at(RE.time))) { toks.push({ t: 'time', v: parseTime(m[1], line), text: m[0], line }); continue; }
      if ((m = at(RE.addr))) {
        toks.push({ t: 'addr', area: m[1].toUpperCase(), byte: +m[2], bit: +m[3], text: m[0], line });
        continue;
      }
      if ((m = at(RE.num))) {
        const txt = m[0].replace(/_/g, '');
        toks.push({ t: 'num', v: Number(txt), real: /[.eE]/.test(txt), text: m[0], line });
        continue;
      }
      if ((m = at(RE.quoted))) { toks.push({ t: 'id', v: m[1], text: m[0], line }); continue; }
      // Plus- och minustecknen i ett EPLAN-namn skulle annars läsas som räknesätt.
      if ((m = at(RE.eplan))) throw new StError(`EPLAN-namn skrivs inom citattecken: "${m[0]}"`, line);
      if ((m = at(RE.ident))) {
        const up = m[2].toUpperCase();
        if (!m[1] && KEYWORDS.has(up)) toks.push({ t: 'kw', v: up, text: m[0], line });
        else toks.push({ t: 'id', v: m[2], text: m[0], line });
        continue;
      }
      if ((m = at(RE.op))) { toks.push({ t: 'op', v: m[0], text: m[0], line }); continue; }
      throw new StError(`Okänt tecken '${c}'`, line);
    }
    toks.push({ t: 'eof', text: '', line });
    return toks;
  }

  // ------------------------------------------------------------------
  // Parser: tokens -> syntaxträd
  // ------------------------------------------------------------------

  function parse(src) {
    const toks = lex(src);
    let p = 0;
    const peek = (o = 0) => toks[Math.min(p + o, toks.length - 1)];
    const next = () => toks[Math.min(p++, toks.length - 1)];
    const isOp = (v, o = 0) => peek(o).t === 'op' && peek(o).v === v;
    const isKw = (v, o = 0) => peek(o).t === 'kw' && peek(o).v === v;
    const desc = (t) => (t.t === 'eof' ? 'slutet av programmet' : `'${t.text}'`);

    function fail(msg, tok = peek()) {
      throw new StError(`${msg}, hittade ${desc(tok)}`, tok.line);
    }
    function expectOp(v) {
      if (!isOp(v)) fail(`Förväntade '${v}'`);
      return next();
    }
    function expectKw(v) {
      if (!isKw(v)) fail(`Förväntade ${v}`);
      return next();
    }
    // Saknat semikolon syns på raden före, så felet anges där.
    function expectSemi() {
      if (isOp(';')) return next();
      const prev = toks[Math.max(p - 1, 0)];
      throw new StError(`Semikolon ';' saknas efter ${desc(prev)}`, prev.line);
    }

    function parseDecls() {
      const decls = [];
      while (isKw('VAR')) {
        next();
        while (!isKw('END_VAR')) {
          if (peek().t === 'eof') fail('VAR saknar END_VAR');
          const names = [];
          for (;;) {
            const t = next();
            if (t.t !== 'id') fail('Förväntade ett variabelnamn', t);
            names.push(t);
            if (!isOp(',')) break;
            next();
          }
          expectOp(':');
          const tt = next();
          if (tt.t !== 'id') fail('Förväntade en datatyp', tt);
          const type = tt.v.toUpperCase();
          if (!(type in BASIC_TYPES) && !(type in FB_TYPES)) {
            throw new StError(`Okänd datatyp '${tt.v}' (finns: ${Object.keys(BASIC_TYPES).concat(Object.keys(FB_TYPES)).join(', ')})`, tt.line);
          }
          let init = null;
          if (isOp(':=')) { next(); init = parseExpr(); }
          expectSemi();
          for (const n of names) decls.push({ name: n.v, type, init, line: n.line });
        }
        next();
        if (isOp(';')) next();
      }
      return decls;
    }

    function parseBlock(atEnd, endWord) {
      const body = [];
      while (!atEnd()) {
        if (peek().t === 'eof') fail(`${endWord} saknas`);
        const s = parseStmt();
        if (s) body.push(s);
      }
      return body;
    }

    function parseStmt() {
      const t = peek();
      if (isOp(';')) { next(); return null; }
      if (isKw('IF')) return parseIf();
      if (isKw('CASE')) return parseCase();
      if (isKw('RETURN')) { next(); expectSemi(); return { k: 'return', line: t.line }; }
      if (t.t === 'id' || t.t === 'addr') {
        const target = parseDesignator();
        if (isOp('(')) {
          if (target.k !== 'ref') fail('Bara funktionsblock kan anropas');
          const args = parseCallArgs();
          expectSemi();
          return { k: 'call', target, args, line: t.line };
        }
        if (isOp(':=')) {
          next();
          const expr = parseExpr();
          expectSemi();
          return { k: 'assign', target, expr, line: t.line };
        }
        if (isOp('=')) fail("Tilldelning skrivs ':=' (inte '=')");
        fail("Förväntade ':=' eller '('");
      }
      fail('Förväntade en instruktion');
    }

    function parseIf() {
      const line = next().line;
      const branches = [];
      const atBranchEnd = () => isKw('ELSIF') || isKw('ELSE') || isKw('END_IF');
      const cond = parseExpr();
      expectKw('THEN');
      branches.push({ cond, body: parseBlock(atBranchEnd, 'END_IF') });
      while (isKw('ELSIF')) {
        next();
        const c = parseExpr();
        expectKw('THEN');
        branches.push({ cond: c, body: parseBlock(atBranchEnd, 'END_IF') });
      }
      let els = null;
      if (isKw('ELSE')) {
        next();
        els = parseBlock(() => isKw('END_IF'), 'END_IF');
      }
      expectKw('END_IF');
      expectSemi();
      return { k: 'if', branches, els, line };
    }

    function parseCaseNumber() {
      let sign = 1;
      if (isOp('-')) { next(); sign = -1; }
      const t = next();
      if (t.t !== 'num' || t.real) fail('Förväntade ett heltal', t);
      return sign * t.v;
    }

    function parseCase() {
      const line = next().line;
      const expr = parseExpr();
      expectKw('OF');
      const atLabel = () => {
        const o = isOp('-') ? 1 : 0;
        return peek(o).t === 'num' && (isOp(':', o + 1) || isOp(',', o + 1) || isOp('..', o + 1));
      };
      const arms = [];
      while (!isKw('END_CASE') && !isKw('ELSE')) {
        if (!atLabel()) fail('Förväntade ett stegnummer, t.ex. 10:');
        const labels = [];
        for (;;) {
          const lo = parseCaseNumber();
          let hi = lo;
          if (isOp('..')) { next(); hi = parseCaseNumber(); }
          labels.push([lo, hi]);
          if (!isOp(',')) break;
          next();
        }
        expectOp(':');
        arms.push({ labels, body: parseBlock(() => atLabel() || isKw('ELSE') || isKw('END_CASE'), 'END_CASE') });
      }
      let els = null;
      if (isKw('ELSE')) {
        next();
        els = parseBlock(() => isKw('END_CASE'), 'END_CASE');
      }
      expectKw('END_CASE');
      expectSemi();
      return { k: 'case', expr, arms, els, line };
    }

    function parseDesignator() {
      const t = next();
      let node = t.t === 'addr'
        ? { k: 'addr', area: t.area, byte: t.byte, bit: t.bit, text: t.text, line: t.line }
        : { k: 'ref', name: t.v, line: t.line };
      if (node.k === 'ref' && isOp('.')) {
        next();
        const f = next();
        if (f.t !== 'id') fail('Förväntade ett namn efter punkten', f);
        node = { k: 'member', obj: node, field: f.v.toUpperCase(), line: t.line };
      }
      return node;
    }

    function parseCallArgs() {
      expectOp('(');
      const args = [];
      if (!isOp(')')) {
        for (;;) {
          const n = next();
          if (n.t !== 'id') fail('Förväntade ett parameternamn, t.ex. IN', n);
          expectOp(':=');
          args.push({ name: n.v.toUpperCase(), expr: parseExpr(), line: n.line });
          if (!isOp(',')) break;
          next();
        }
      }
      expectOp(')');
      return args;
    }

    // Uttryck, lägst prioritet först: OR, XOR, AND, jämförelse, + -, * / MOD, NOT -
    function parseExpr() { return parseBinary(0); }

    const LEVELS = [
      (t) => t.t === 'kw' && t.v === 'OR' && 'OR',
      (t) => t.t === 'kw' && t.v === 'XOR' && 'XOR',
      (t) => ((t.t === 'kw' && t.v === 'AND') || (t.t === 'op' && t.v === '&')) && 'AND',
      (t) => t.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(t.v) && t.v,
      (t) => t.t === 'op' && (t.v === '+' || t.v === '-') && t.v,
      (t) => ((t.t === 'op' && (t.v === '*' || t.v === '/')) || (t.t === 'kw' && t.v === 'MOD')) && (t.v === 'MOD' ? 'MOD' : t.v),
    ];

    function parseBinary(level) {
      if (level === LEVELS.length) return parseUnary();
      let a = parseBinary(level + 1);
      for (;;) {
        const op = LEVELS[level](peek());
        if (!op) return a;
        const line = next().line;
        a = { k: 'bin', op, a, b: parseBinary(level + 1), line };
      }
    }

    function parseUnary() {
      const t = peek();
      if (isKw('NOT')) { next(); return { k: 'un', op: 'NOT', a: parseUnary(), line: t.line }; }
      if (isOp('-')) { next(); return { k: 'un', op: '-', a: parseUnary(), line: t.line }; }
      return parsePrimary();
    }

    function parsePrimary() {
      const t = peek();
      if (t.t === 'num') { next(); return { k: 'num', v: t.v, real: t.real, line: t.line }; }
      if (t.t === 'time') { next(); return { k: 'time', v: t.v, line: t.line }; }
      if (isKw('TRUE') || isKw('FALSE')) { next(); return { k: 'bool', v: t.v === 'TRUE', line: t.line }; }
      if (isOp('(')) {
        next();
        const e = parseExpr();
        expectOp(')');
        return e;
      }
      if (t.t === 'id' && isOp('(', 1) && FUNCTIONS[t.v.toUpperCase()]) {
        next(); next();
        const args = [];
        if (!isOp(')')) {
          for (;;) {
            args.push(parseExpr());
            if (!isOp(',')) break;
            next();
          }
        }
        expectOp(')');
        return { k: 'fn', name: t.v.toUpperCase(), args, line: t.line };
      }
      if (t.t === 'id' || t.t === 'addr') return parseDesignator();
      fail('Förväntade ett värde, en variabel eller (');
    }

    const decls = parseDecls();
    const body = parseBlock(() => peek().t === 'eof', 'slutet');
    return { decls, body };
  }

  // ------------------------------------------------------------------
  // Kontroll: namn, adresser och typer. Lägger till "slot" på varje
  // variabel så att körningen slipper leta upp namn.
  // ------------------------------------------------------------------

  // hw: de byte som finns per område, t.ex. { I: [[1032, 1033]], Q: [[1020, 1022]], M: [[0, 99]] }.
  function compile(src, ioTags, hw) {
    hw = hw || { I: [[0, 1]], Q: [[0, 1]], M: [[0, 99]] };
    const ast = parse(src);
    const tagsByName = new Map();
    const tagsByAddr = new Map();
    for (const t of ioTags) {
      tagsByName.set(t.name.toUpperCase(), t);
      tagsByAddr.set(t.addr, t);
    }

    const locals = new Map();
    for (const d of ast.decls) {
      const up = d.name.toUpperCase();
      if (locals.has(up)) throw new StError(`'${d.name}' är deklarerad två gånger`, d.line);
      if (tagsByName.has(up)) throw new StError(`'${d.name}' finns redan som tagg (%${tagsByName.get(up).addr})`, d.line);
      if (d.init) {
        if (d.type in FB_TYPES) throw new StError('Ett funktionsblock kan inte ha startvärde', d.line);
        const it = resolveExpr(d.init, true);
        checkAssign(d.type, it, d.name, d.line);
        d.round = d.type === 'INT' || d.type === 'DINT';
      }
      locals.set(up, { name: d.name, type: d.type, decl: d });
    }

    function checkAddr(n) {
      const ranges = hw[n.area];
      if (n.bit > 7) throw new StError(`${n.text}: bitnumret måste vara 0-7`, n.line);
      if (!ranges.some(([lo, hi]) => n.byte >= lo && n.byte <= hi)) {
        const list = ranges.map(([lo, hi]) => (lo === hi ? `${lo}` : `${lo}-${hi}`)).join(', ');
        throw new StError(`${n.text} finns inte i hårdvaran. Byte som finns för %${n.area}: ${list}`, n.line);
      }
      return `${n.area}${n.byte}.${n.bit}`;
    }

    // Förslag när ett namn nästan stämmer, t.ex. "BG10321" i stället för "+TRP1-BG10321".
    function suggest(name) {
      const up = name.toUpperCase().replace(/^-/, '');
      const tag = ioTags.find((t) => t.name.toUpperCase().endsWith('-' + up));
      return tag ? `. Menar du "${tag.name}"?` : '';
    }

    function checkAssign(target, type, name, line) {
      if (target === 'BOOL' && type !== 'BOOL') throw new StError(`'${name}' är BOOL och kan inte få ett ${type}-värde`, line);
      if (target !== 'BOOL' && type === 'BOOL') throw new StError(`'${name}' är ${target} och kan inte få ett BOOL-värde`, line);
    }

    // Returnerar uttryckets typ. constOnly: bara konstanter (startvärden).
    function resolveExpr(n, constOnly) {
      switch (n.k) {
        case 'num': return n.real ? 'REAL' : 'INT';
        case 'time': return 'TIME';
        case 'bool': return 'BOOL';
        case 'ref': case 'addr': case 'member': {
          if (constOnly) throw new StError('Startvärdet måste vara ett tal, TRUE/FALSE eller en tid', n.line);
          n.type = resolveVar(n).type;   // typen behövs när programmet ritas som FBD/LAD
          return n.type;
        }
        case 'un': {
          const t = resolveExpr(n.a, constOnly);
          if (n.op === 'NOT') {
            if (t !== 'BOOL') throw new StError('NOT fungerar bara på BOOL', n.line);
            return 'BOOL';
          }
          if (!isNum(t)) throw new StError('Minustecken fungerar bara på tal', n.line);
          return t;
        }
        case 'bin': {
          const a = resolveExpr(n.a, constOnly), b = resolveExpr(n.b, constOnly);
          if (n.op === 'AND' || n.op === 'OR' || n.op === 'XOR') {
            if (a !== 'BOOL' || b !== 'BOOL') throw new StError(`${n.op} fungerar bara på BOOL`, n.line);
            return 'BOOL';
          }
          if (['=', '<>', '<', '>', '<=', '>='].includes(n.op)) {
            const ok = (a === 'BOOL' && b === 'BOOL' && (n.op === '=' || n.op === '<>')) || (isNum(a) && isNum(b));
            if (!ok) throw new StError(`Kan inte jämföra ${a} med ${b} med '${n.op}'`, n.line);
            return 'BOOL';
          }
          if (!isNum(a) || !isNum(b)) throw new StError(`'${n.op}' fungerar bara på tal`, n.line);
          const t = a === 'REAL' || b === 'REAL' ? 'REAL' : a === 'TIME' || b === 'TIME' ? 'TIME' : 'INT';
          n.intDiv = n.op === '/' && t !== 'REAL';
          return t;
        }
        case 'fn': {
          if (n.args.length !== FUNCTIONS[n.name]) throw new StError(`${n.name} ska ha ${FUNCTIONS[n.name]} argument`, n.line);
          const types = n.args.map((a) => resolveExpr(a, constOnly));
          if (!types.every(isNum)) throw new StError(`${n.name} fungerar bara på tal`, n.line);
          return types.includes('REAL') ? 'REAL' : types.includes('TIME') ? 'TIME' : 'INT';
        }
      }
      throw new StError('Okänt uttryck', n.line);
    }

    // Variabel: lokal, tagg, adress eller fält i ett funktionsblock.
    function resolveVar(n) {
      if (n.k === 'addr') {
        const key = checkAddr(n);
        n.slot = { kind: 'io', addr: key, area: n.area };
        n.label = tagsByAddr.has(key) ? `"${tagsByAddr.get(key).name}"` : `%${key}`;
        return { type: 'BOOL' };
      }
      if (n.k === 'member') {
        const loc = locals.get(n.obj.name.toUpperCase());
        if (!loc || !(loc.type in FB_TYPES)) throw new StError(`'${n.obj.name}' är inget funktionsblock (deklarera t.ex. ${n.obj.name} : TON;)`, n.line);
        const def = FB_TYPES[loc.type];
        const type = def.in[n.field] || def.out[n.field];
        if (!type) throw new StError(`${loc.type} har inget '${n.field}' (finns: ${Object.keys(def.in).concat(Object.keys(def.out)).join(', ')})`, n.line);
        n.slot = { kind: 'fb', key: n.obj.name.toUpperCase(), field: n.field, isOut: n.field in def.out };
        n.label = `${loc.name}.${n.field}`;
        return { type };
      }
      const up = n.name.toUpperCase();
      const loc = locals.get(up);
      if (loc) {
        if (loc.type in FB_TYPES) throw new StError(`'${loc.name}' är ett funktionsblock: anropa det med ${loc.name}(...) och läs t.ex. ${loc.name}.Q`, n.line);
        n.slot = { kind: 'local', key: up };
        n.label = loc.name;
        return { type: loc.type };
      }
      const tag = tagsByName.get(up);
      if (tag) {
        n.slot = { kind: 'io', addr: tag.addr, area: tag.addr[0] };
        n.label = `"${tag.name}"`;
        return { type: 'BOOL' };
      }
      const hint = suggest(n.name);
      if (hint) throw new StError(`Okänd tagg '${n.name}'${hint}`, n.line);
      throw new StError(`Okänd variabel '${n.name}'. Deklarera den under VAR eller använd en tagg från tagglistan`, n.line);
    }

    function resolveBlock(list) {
      for (const s of list) resolveStmt(s);
    }

    function resolveStmt(s) {
      switch (s.k) {
        case 'assign': {
          const v = resolveVar(s.target);
          s.target.type = v.type;
          const sl = s.target.slot;
          if (sl.kind === 'io' && sl.area === 'I') {
            throw new StError(`${s.target.label} är en ingång (%${sl.addr}). Ingångar kommer från anläggningen och kan inte skrivas`, s.line);
          }
          if (sl.kind === 'fb' && sl.isOut) {
            throw new StError(`${s.target.label} är en utgång från funktionsblocket och kan bara läsas`, s.line);
          }
          const et = resolveExpr(s.expr);
          checkAssign(v.type, et, s.target.label, s.line);
          s.round = (v.type === 'INT' || v.type === 'DINT') && et === 'REAL';
          break;
        }
        case 'if':
          for (const b of s.branches) {
            if (resolveExpr(b.cond) !== 'BOOL') throw new StError('Villkoret i IF/ELSIF måste vara BOOL', b.cond.line);
            resolveBlock(b.body);
          }
          if (s.els) resolveBlock(s.els);
          break;
        case 'case': {
          const t = resolveExpr(s.expr);
          if (t !== 'INT' && t !== 'DINT') throw new StError('CASE behöver ett heltal (INT), t.ex. ett stegnummer', s.line);
          for (const a of s.arms) resolveBlock(a.body);
          if (s.els) resolveBlock(s.els);
          break;
        }
        case 'call': {
          const up = s.target.name.toUpperCase();
          const loc = locals.get(up);
          if (!loc || !(loc.type in FB_TYPES)) throw new StError(`'${s.target.name}' är inget funktionsblock (deklarera t.ex. ${s.target.name} : TON;)`, s.line);
          const def = FB_TYPES[loc.type];
          s.key = up;
          s.fbType = loc.type;
          s.fbName = loc.name;
          for (const a of s.args) {
            const type = def.in[a.name];
            if (!type) throw new StError(`${loc.type} har ingen ingång '${a.name}' (finns: ${Object.keys(def.in).join(', ')})`, a.line);
            checkAssign(type, resolveExpr(a.expr), `${loc.name}.${a.name}`, a.line);
            a.type = type;
          }
          break;
        }
        case 'return':
          break;
      }
    }

    resolveBlock(ast.body);
    return { decls: ast.decls, body: ast.body, lines: src.split('\n').length };
  }

  // ------------------------------------------------------------------
  // Körning: en PLC-cykel i taget
  // ------------------------------------------------------------------

  class Runtime {
    constructor(compiled) {
      this.c = compiled;
      this.reset();
    }

    // Startvärden för alla lokala variabler (som vid nedladdning till PLC:n).
    reset() {
      this.locals = {};
      for (const d of this.c.decls) {
        const key = d.name.toUpperCase();
        if (d.type in FB_TYPES) this.locals[key] = newFb(d.type);
        else if (d.init) this.locals[key] = d.round ? Math.round(this.eval(d.init)) : this.eval(d.init);
        else this.locals[key] = BASIC_TYPES[d.type];
      }
    }

    // io: { read(addr) -> värde, write(addr, värde) }, now: PLC-tid i ms.
    scan(io, now) {
      this.io = io;
      this.now = now;
      this.ret = false;
      this.execBlock(this.c.body);
    }

    execBlock(list) {
      for (const s of list) {
        if (this.ret) return;
        this.exec(s);
      }
    }

    exec(s) {
      switch (s.k) {
        case 'assign': {
          let v = this.eval(s.expr);
          if (s.round) v = Math.round(v);
          this.write(s.target.slot, v);
          break;
        }
        case 'if':
          for (const b of s.branches) {
            if (this.eval(b.cond)) { this.execBlock(b.body); return; }
          }
          if (s.els) this.execBlock(s.els);
          break;
        case 'case': {
          const v = Math.trunc(this.eval(s.expr));
          for (const a of s.arms) {
            if (a.labels.some(([lo, hi]) => v >= lo && v <= hi)) { this.execBlock(a.body); return; }
          }
          if (s.els) this.execBlock(s.els);
          break;
        }
        case 'call': {
          const fb = this.locals[s.key];
          for (const a of s.args) fb[a.name] = this.eval(a.expr);
          runFb(fb, this.now);
          break;
        }
        case 'return':
          this.ret = true;
          break;
      }
    }

    read(sl) {
      if (sl.kind === 'local') return this.locals[sl.key];
      if (sl.kind === 'io') return this.io.read(sl.addr);
      return this.locals[sl.key][sl.field];
    }

    write(sl, v) {
      if (sl.kind === 'local') this.locals[sl.key] = v;
      else if (sl.kind === 'io') this.io.write(sl.addr, v);
      else this.locals[sl.key][sl.field] = v;
    }

    eval(n) {
      switch (n.k) {
        case 'num': case 'time': case 'bool':
          return n.v;
        case 'ref': case 'addr': case 'member':
          return this.read(n.slot);
        case 'un': {
          const a = this.eval(n.a);
          return n.op === 'NOT' ? !a : -a;
        }
        case 'bin': {
          const a = this.eval(n.a), b = this.eval(n.b);
          switch (n.op) {
            case 'AND': return a && b;
            case 'OR': return a || b;
            case 'XOR': return a !== b;
            case '=': return a === b;
            case '<>': return a !== b;
            case '<': return a < b;
            case '>': return a > b;
            case '<=': return a <= b;
            case '>=': return a >= b;
            case '+': return a + b;
            case '-': return a - b;
            case '*': return a * b;
            case '/':
              if (b === 0) throw new StError('Division med noll', n.line);
              return n.intDiv ? Math.trunc(a / b) : a / b;
            case 'MOD':
              if (b === 0) throw new StError('MOD med noll', n.line);
              return a % b;
          }
          break;
        }
        case 'fn': {
          const v = n.args.map((a) => this.eval(a));
          switch (n.name) {
            case 'ABS': return Math.abs(v[0]);
            case 'MIN': return Math.min(v[0], v[1]);
            case 'MAX': return Math.max(v[0], v[1]);
            case 'LIMIT': return Math.min(Math.max(v[1], v[0]), v[2]);
          }
        }
      }
      throw new StError('Okänt uttryck', n.line);
    }

    // Lokala variabler för bevakningstabellen. Funktionsblock visas fält för fält.
    watch() {
      const rows = [];
      for (const d of this.c.decls) {
        const key = d.name.toUpperCase();
        if (d.type in FB_TYPES) {
          const def = FB_TYPES[d.type];
          for (const f of Object.keys(def.in).concat(Object.keys(def.out))) {
            rows.push({ name: `${d.name}.${f}`, type: def.in[f] || def.out[f], fbType: d.type, value: this.locals[key][f] });
          }
        } else {
          rows.push({ name: d.name, type: d.type, value: this.locals[key] });
        }
      }
      return rows;
    }
  }

  function formatTime(ms) {
    if (ms === 0) return 'T#0ms';
    let s = 'T#';
    let r = Math.round(ms);
    if (r < 0) { s += '-'; r = -r; }
    const parts = [['h', 3600000], ['m', 60000], ['s', 1000], ['ms', 1]];
    for (const [u, f] of parts) {
      if (r >= f) { s += Math.floor(r / f) + u; r %= f; }
    }
    return s;
  }

  function formatValue(type, v) {
    if (type === 'BOOL') return v ? 'TRUE' : 'FALSE';
    if (type === 'TIME') return formatTime(v);
    if (type === 'REAL') return Number(v).toFixed(3);
    return String(v);
  }

  const ST = { compile, Runtime, StError, formatTime, formatValue, FB_TYPES };
  root.ST = ST;
  if (typeof module !== 'undefined') module.exports = ST;
})(typeof window !== 'undefined' ? window : globalThis);
