// Quiz: tio frågor per grundområde, en i taget. Frågorna finns i quizfragor.js.
// quiz.html#lad startar området LAD direkt, så att lärsidorna kan länka hit.
(function () {
  'use strict';
  const { st } = window.LAR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const blanda = (lista) => {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  // Bästa resultat per område, sparat i webbläsaren. Utan lagring fungerar quizen ändå.
  const läsBäst = (id) => { try { const v = localStorage.getItem('quiz.bast.' + id); return v === null ? null : +v; } catch (e) { return null; } };
  const sparaBäst = (id, p) => { try { const g = läsBäst(id); if (g === null || p > g) localStorage.setItem('quiz.bast.' + id, String(p)); } catch (e) { /* ingen lagring */ } };

  let omr = null, frågor = [], nr = 0, poäng = 0, fel = [], svarat = false, rättIndex = 0, knappar = [];

  function visa(sektion) {
    for (const id of ['valj', 'fraga', 'resultat']) $(id).hidden = id !== sektion;
    window.scrollTo(0, 0);
  }

  // ---- Välj område ----
  function ritaOmråden() {
    const box = $('omraden');
    box.textContent = '';
    for (const o of window.QUIZ) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'omrade';
      const bäst = läsBäst(o.id);
      b.innerHTML = `<b>${esc(o.namn)}</b><span>${o.fragor.length} frågor</span>` +
        `<small>${bäst === null ? 'Inte gjord än' : `Bästa: ${bäst} av ${o.fragor.length}`}</small>`;
      if (bäst !== null && bäst === o.fragor.length) b.classList.add('klar');
      b.addEventListener('click', () => { location.hash = o.id; });
      box.appendChild(b);
    }
  }

  function starta(id) {
    omr = window.QUIZ.find((o) => o.id === id);
    if (!omr) { ritaOmråden(); visa('valj'); return; }
    frågor = blanda(omr.fragor);
    nr = 0; poäng = 0; fel = [];
    $('qOmr').textContent = omr.namn;
    visa('fraga');
    visaFråga();
  }

  // ---- En fråga ----
  function visaFråga() {
    const q = frågor[nr];
    svarat = false;
    $('qNr').textContent = `Fråga ${nr + 1} av ${frågor.length}`;
    $('qPoang').textContent = `${poäng} rätt`;
    $('qProg').style.width = (nr / frågor.length) * 100 + '%';
    $('qText').textContent = q.f;
    // Illustrationen till frågan, om den har en (quizbilder.js)
    const bild = q.bild && window.QUIZBILD ? window.QUIZBILD(q.bild, q.bildtext || q.f) : '';
    $('qBild').innerHTML = bild;
    $('qBild').hidden = !bild;
    $('qKod').hidden = !q.kod;
    if (q.kod) $('qKod').innerHTML = q.kod.map((r) => st(r, {})).join('\n');
    $('qForkl').hidden = true;
    $('qNasta').hidden = true;
    // Svaren i slumpad ordning. Det rätta är svar[0] i frågelistan.
    const ordning = blanda(q.svar.map((text, i) => ({ text, rätt: i === 0 })));
    rättIndex = ordning.findIndex((s) => s.rätt);
    const box = $('qSvar');
    box.textContent = '';
    knappar = ordning.map((s, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'svar';
      b.innerHTML = `<span class="snr">${i + 1}</span><span>${esc(s.text)}</span>`;
      b.addEventListener('click', () => svara(i));
      box.appendChild(b);
      return b;
    });
    knappar[0].focus({ preventScroll: true });
  }

  function svara(i) {
    if (svarat) return;
    svarat = true;
    const q = frågor[nr], rätt = i === rättIndex;
    if (rätt) poäng++;
    else fel.push({ q, valt: knappar[i].textContent.slice(1) });
    knappar.forEach((b, j) => {
      b.disabled = true;
      if (j === rättIndex) b.classList.add('ratt');
      else if (j === i) b.classList.add('fel');
    });
    const f = $('qForkl');
    f.className = 'qforkl ' + (rätt ? 'ratt' : 'fel');
    f.innerHTML = `<b>${rätt ? 'Rätt!' : 'Inte riktigt.'}</b> ${rätt ? '' : `Rätt svar: <b>${esc(q.svar[0])}</b>. `}${esc(q.forkl)}`;
    f.hidden = false;
    $('qPoang').textContent = `${poäng} rätt`;
    $('qProg').style.width = ((nr + 1) / frågor.length) * 100 + '%';
    $('qNasta').textContent = nr + 1 < frågor.length ? 'Nästa fråga →' : 'Se resultatet →';
    $('qNasta').hidden = false;
    $('qNasta').focus({ preventScroll: true });
  }

  function nästa() {
    if (!svarat) return;
    nr++;
    if (nr < frågor.length) visaFråga();
    else visaResultat();
  }

  // ---- Resultat ----
  function visaResultat() {
    sparaBäst(omr.id, poäng);
    const n = frågor.length;
    $('rRubrik').textContent = `${omr.namn}: klart!`;
    $('rPoang').textContent = `${poäng} av ${n} rätt`;
    $('rText').textContent = poäng === n ? 'Alla rätt. Snyggt jobbat!'
      : poäng >= n * 0.7 ? 'Bra! Titta på frågorna du missade nedanför.'
        : `Läs om ${omr.namn} (sidan finns på startsidan) och försök igen. Frågorna du missade står nedanför.`;
    $('rFel').innerHTML = fel.length === 0 ? '' :
      '<h3>Frågorna du svarade fel på</h3>' + fel.map(({ q, valt }) =>
        `<div class="rfel"><b>${esc(q.f)}</b>` +
        (q.kod ? `<pre class="st kod">${q.kod.map((r) => st(r, {})).join('\n')}</pre>` : '') +
        `<p>Du svarade: <span class="dittsvar">${esc(valt)}</span></p>` +
        `<p>Rätt svar: <span class="rattsvar">${esc(q.svar[0])}</span></p>` +
        `<p class="muted">${esc(q.forkl)}</p></div>`).join('');
    visa('resultat');
  }

  $('qNasta').addEventListener('click', nästa);
  $('qAvbryt').addEventListener('click', () => { location.hash = ''; });
  $('rIgen').addEventListener('click', () => starta(omr.id));
  $('rValj').addEventListener('click', () => { location.hash = ''; });
  document.addEventListener('keydown', (e) => {
    if ($('fraga').hidden || e.ctrlKey || e.altKey || e.metaKey) return;
    const n = parseInt(e.key, 10);
    if (!svarat && n >= 1 && n <= knappar.length) { e.preventDefault(); svara(n - 1); }
    else if (svarat && e.key === 'Enter' && document.activeElement !== $('qNasta')) { e.preventDefault(); nästa(); }
  });

  // Området väljs med adressen: quiz.html#st startar ST-quizen.
  function frånAdress() {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id) starta(id);
    else { ritaOmråden(); visa('valj'); }
  }
  window.addEventListener('hashchange', frånAdress);
  frånAdress();
})();
