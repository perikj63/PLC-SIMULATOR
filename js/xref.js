// Korsreferens: var i programkoden används en tagg eller en variabel?
// Samma idé som korsreferenslistan i TIA Portal. Sökningen går rad för rad
// i ST-koden och hoppar över kommentarer.
//
//   Xref.resolve('"+TRP1-BG10321"', IO_TAGS)   vad ordet är: tagg, adress eller lokal variabel
//   Xref.find(kod, mål)                        raderna där målet används
(function (root) {
  'use strict';

  // Ord som inte är variabler.
  const RESERVED = new Set([
    'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'OF', 'END_CASE', 'VAR', 'END_VAR',
    'NOT', 'AND', 'OR', 'XOR', 'MOD', 'TRUE', 'FALSE', 'RETURN',
    'BOOL', 'INT', 'DINT', 'REAL', 'TIME', 'TON', 'TOF', 'TP', 'R_TRIG', 'F_TRIG', 'CTU', 'CTD',
    'ABS', 'MIN', 'MAX', 'LIMIT',
  ]);

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isIdent = (s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s);

  // Vad är ordet? Det kan vara en tagg inom citattecken ("+TRP1-BG10321"),
  // en adress (%I1032.1), eller ett namn (kor, #kor, tVanta.Q, MP_StartCykel).
  function resolve(token, tags) {
    if (!token) return null;
    const tok = token.trim();
    if (tok[0] === '"') {
      const name = tok.replace(/^"|"$/g, '');
      const tag = tags.find((t) => t.name.toUpperCase() === name.toUpperCase());
      return tag ? { kind: 'tag', tag } : { kind: 'unknown', name };
    }
    if (tok[0] === '%') {
      const addr = tok.slice(1).toUpperCase();
      const tag = tags.find((t) => t.addr === addr);
      return tag ? { kind: 'tag', tag } : { kind: 'addr', addr };
    }
    const name = tok.replace(/^#/, '').split('.')[0];
    if (!isIdent(name) || RESERVED.has(name.toUpperCase())) return null;
    const tag = tags.find((t) => t.name.toUpperCase() === name.toUpperCase());
    return tag ? { kind: 'tag', tag } : { kind: 'local', name };
  }

  // Raden utan kommentar. Blockkommentarer (* ... *) kan gå över flera rader,
  // därför följer state med från rad till rad. Texten byts mot blanksteg, så
  // att kolumnerna stämmer.
  function stripComments(line, state) {
    let out = '';
    let i = 0;
    let inStr = false;
    while (i < line.length) {
      if (state.block) {
        const end = line.indexOf('*)', i);
        if (end < 0) { out += ' '.repeat(line.length - i); i = line.length; break; }
        out += ' '.repeat(end + 2 - i);
        i = end + 2;
        state.block = false;
        continue;
      }
      const c = line[i];
      if (c === '"') { inStr = !inStr; out += c; i++; continue; }
      if (!inStr && c === '/' && line[i + 1] === '/') { out += ' '.repeat(line.length - i); break; }
      if (!inStr && c === '(' && line[i + 1] === '*') { state.block = true; continue; }
      out += c;
      i++;
    }
    return out;
  }

  // Mönstren som räknas som en träff på målet.
  function patterns(target) {
    if (target.kind === 'tag') {
      const t = target.tag;
      const res = [new RegExp('"' + esc(t.name) + '"', 'gi'), new RegExp('%' + esc(t.addr) + '(?![0-9])', 'gi')];
      // Taggar utan specialtecken får skrivas utan citattecken: MP_StartCykel.
      if (isIdent(t.name)) res.push(new RegExp('(?<![\\w"#.%])#?' + esc(t.name) + '(?![\\w"])', 'gi'));
      return res;
    }
    if (target.kind === 'addr') return [new RegExp('%' + esc(target.addr) + '(?![0-9])', 'gi')];
    if (target.kind === 'unknown') return [new RegExp('"' + esc(target.name) + '"', 'gi')];
    return [new RegExp('(?<![\\w"#.%])#?' + esc(target.name) + '(?![\\w"])', 'gi')];
  }

  // Ligger kolumnen inom citattecken? Då är det en tagg, inte en variabel.
  function inQuotes(text, col) {
    let n = 0;
    for (let i = 0; i < col; i++) if (text[i] === '"') n++;
    return n % 2 === 1;
  }

  // Alla rader där målet används. Varje rad kommer en gång, med hur den
  // används: 'dekl' (i VAR), 'skrivs', 'anropas' (funktionsblock) eller 'läses'.
  function find(src, target) {
    if (!target) return [];
    const res = patterns(target);
    const quoted = target.kind !== 'local';
    const rows = [];
    const state = { block: false };
    let inVar = false;
    (src || '').split('\n').forEach((raw, idx) => {
      const text = stripComments(raw, state);
      const up = text.toUpperCase();
      const startsVar = /(^|[^\w])VAR([^\w]|$)/.test(up);
      const endsVar = /(^|[^\w])END_VAR([^\w]|$)/.test(up);
      if (startsVar && !endsVar) inVar = true;
      const kinds = [];
      const seen = new Set();
      for (const re of res) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) {
          if (seen.has(m.index)) continue;
          // Ett namn utan citattecken får inte ligga inne i en tagg.
          if (m[0][0] !== '"' && m[0][0] !== '%' && inQuotes(text, m.index)) continue;
          seen.add(m.index);
          const before = text.slice(0, m.index);
          const after = text.slice(m.index + m[0].length);
          let kind = 'läses';
          if (inVar && !quoted && /^\s*$/.test(before.replace(/[\w\s,]/g, '')) && /^\s*[,:]/.test(after.replace(/^(\s*,\s*\w+)*/, ''))) kind = 'dekl';
          else if (/^\s*:=/.test(after) || /=>\s*$/.test(before)) kind = 'skrivs';
          else if (!quoted && /^\s*\(/.test(after)) kind = 'anropas';
          if (!kinds.includes(kind)) kinds.push(kind);
        }
      }
      if (endsVar) inVar = false;
      if (kinds.length) rows.push({ line: idx + 1, text: raw.trim(), kinds });
    });
    return rows;
  }

  const Xref = { resolve, find };
  root.Xref = Xref;
  if (typeof module !== 'undefined') module.exports = Xref;
})(typeof window !== 'undefined' ? window : globalThis);
