// Gemensamt för lärsidorna ST-grunder och Sekvens: SVG-hjälp och färgad ST-kod.
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';

  // Skapar ett SVG-element med attribut och lägger det i parent.
  function el(name, attrs, parent, text) {
    const e = document.createElementNS(NS, name);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== '') e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }

  const KW = new Set(['IF', 'THEN', 'ELSE', 'ELSIF', 'END_IF', 'CASE', 'OF', 'END_CASE',
    'AND', 'OR', 'NOT', 'TRUE', 'FALSE', 'VAR', 'END_VAR', 'BOOL', 'INT', 'TON', 'IN', 'PT']);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // Gör HTML av en ST-rad. Variabler som finns i env får en ruta, och rutan
  // blir grön när variabeln är TRUE, som i simulatorns editor när PLC:n kör.
  function st(line, env) {
    let out = '';
    const re = /(\/\/.*$)|(T#\w+)|([A-Za-z_][\w.]*)|([^A-Za-z_\/]+|\/)/g;
    let m;
    while ((m = re.exec(line))) {
      if (m[1]) out += `<span class="cm">${esc(m[1])}</span>`;
      else if (m[2]) out += `<span class="num">${esc(m[2])}</span>`;
      else if (m[3]) {
        const w = m[3];
        if (KW.has(w)) out += `<span class="kw">${w}</span>`;
        else if (env && Object.prototype.hasOwnProperty.call(env, w)) out += `<span class="tok${env[w] === true ? ' on' : ''}">${w}</span>`;
        else out += esc(w);
      } else out += esc(m[4]);
    }
    return out;
  }

  window.LAR = { el, st };
})();
