// PLC-grunder: en givare eller knapp ger en insignal, PLC:n läser den,
// programmet räknar ut svaret och utgången styr en lampa, motor eller
// cylinder. Ingen byggkedja, fungerar från file://.
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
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

  // ------------------------------------------------------------------
  // Taggar: namn och adress, som i TIA Portal.
  // ------------------------------------------------------------------
  const TAGS = {
    'I0.0': { name: 'Start', what: 'Tryckknapp Start, slutande (NO)' },
    'I0.1': { name: 'Stopp', what: 'Tryckknapp Stopp, brytande (NC)' },
    'I0.2': { name: 'Metall', what: 'Induktiv givare, känner av metall' },
    'I0.3': { name: 'Lada', what: 'Optisk givare, ser lådan' },
    'I0.4': { name: 'Cyl_inne', what: 'Givare: cylindern är inne' },
    'I0.5': { name: 'Cyl_ute', what: 'Givare: cylindern är ute' },
    'I0.6': { name: 'Mikrofon_1', what: 'Ljudgivare: mikrofon 1 hör ljud' },
    'I0.7': { name: 'Mikrofon_2', what: 'Ljudgivare: mikrofon 2 hör ljud' },
    'Q0.0': { name: 'Lampa_gron', what: 'Grön lampa' },
    'Q0.1': { name: 'Lampa_rod', what: 'Röd lampa' },
    'Q0.2': { name: 'Motor', what: 'Motor till transportbandet' },
    'Q0.3': { name: 'Ventil_ut', what: 'Magnetventil Y1: cylindern ut' },
  };
  // Tongivarens kopplingspunkter (Hz), se Ljudgivare längre ner.
  const TON_HOG = 500, TON_LAG = [70, 300];
  const IN = ['I0.0', 'I0.1', 'I0.2', 'I0.3', 'I0.4', 'I0.5', 'I0.6', 'I0.7'];
  const OUT = ['Q0.0', 'Q0.1', 'Q0.2', 'Q0.3', 'Q0.4', 'Q0.5', 'Q0.6', 'Q0.7'];

  // ------------------------------------------------------------------
  // Programmen. Ett nätverk (rung) är en rad villkor i serie (OCH) som
  // styr en utgång. P(...) är grenar parallellt (ELLER). C(adress, true)
  // är en brytande kontakt (INTE).
  // ------------------------------------------------------------------
  const C = (a, nc = false) => ({ a, nc });
  const P = (...branches) => ({ par: branches });
  const PROGRAMS = [
    { title: '1. Knapp tänder lampa',
      text: 'Den enklaste styrningen. Trycker du på Start (I0.0) tänds den gröna lampan (Q0.0). Släpper du knappen släcks den.',
      rungs: [{ elems: [C('I0.0')], out: 'Q0.0', comment: 'Grön lampa när Start trycks' }] },
    { title: '2. OCH: båda villkoren',
      text: 'Lampan tänds bara om du trycker på Start OCH metallbiten ligger framför den induktiva givaren. Båda villkoren måste vara uppfyllda.',
      rungs: [{ elems: [C('I0.0'), C('I0.2')], out: 'Q0.0', comment: 'Grön lampa: Start OCH metall' }] },
    { title: '3. ELLER: ett villkor räcker',
      text: 'Lampan tänds om du trycker på Start ELLER om lådan står framför den optiska givaren. Det räcker att ett av villkoren är uppfyllt.',
      rungs: [{ elems: [P([C('I0.0')], [C('I0.3')])], out: 'Q0.0', comment: 'Grön lampa: Start ELLER låda' }] },
    { title: '4. INTE: brytande kontakt',
      text: 'Den röda lampan lyser när det INTE står någon låda framför givaren. Klicka på givaren och lägg dit lådan, så släcks lampan.',
      rungs: [{ elems: [C('I0.3', true)], out: 'Q0.1', comment: 'Röd lampa när ingen låda' }] },
    { title: '5. Start och stopp av motor (självhållning)',
      text: 'Tryck Start så går motorn, och den fortsätter gå när du släpper. Det heter självhållning: motorns egen utgång (Q0.2) håller kvar sig själv. ' +
        'Stopp är en brytande knapp (NC). Den ger 1 hela tiden och 0 när du trycker. Då släpper självhållningen. ' +
        'Stoppknappar är brytande för att en trasig kabel ska stoppa maskinen i stället för att den inte går att stoppa.',
      rungs: [
        { elems: [P([C('I0.0')], [C('Q0.2')]), C('I0.1')], out: 'Q0.2', comment: 'Motorn: Start eller självhållning, och inte Stopp' },
        { elems: [C('Q0.2')], out: 'Q0.0', comment: 'Grön lampa när motorn går' },
        { elems: [C('Q0.2', true)], out: 'Q0.1', comment: 'Röd lampa när motorn står' },
      ] },
    { title: '6. Givare styr cylinder',
      text: 'Lägg dit lådan framför den optiska givaren. När cylindern är inne och lådan står där går cylindern ut. ' +
        'När givaren Cylinder ute ser att den är framme släpper ventilen och cylindern går in igen. Står lådan kvar börjar det om.',
      rungs: [{ elems: [P([C('I0.3'), C('I0.4')], [C('Q0.3')]), C('I0.5', true)], out: 'Q0.3', comment: 'Cylinder ut: låda och inne, håll kvar tills ute' }] },
    { title: '7. Ljudgivare: ropa i mikrofonen', mic: 'niva',
      text:'Klicka på ett mikrofonkort för att starta mikrofonerna (webbläsaren frågar om lov första gången). ' +
        'Ropa i mikrofon 1 så tänds den gröna lampan, i mikrofon 2 den röda. Ropar båda samtidigt går motorn: OCH. ' +
        'Strecket i stapeln är gränsen för hur högt man måste ropa. Klicka i stapeln för att flytta det.',
      rungs: [
        { elems: [C('I0.6')], out: 'Q0.0', comment: 'Grön lampa när mikrofon 1 hör ljud' },
        { elems: [C('I0.7')], out: 'Q0.1', comment: 'Röd lampa när mikrofon 2 hör ljud' },
        { elems: [C('I0.6'), C('I0.7')], out: 'Q0.2', comment: 'Motorn går när båda hör ljud samtidigt' },
      ] },
    { title: '8. Tonhöjd: sjung ljust eller mörkt', mic: 'ton',
      text: `Tongivaren mäter tonhöjden i hertz (Hz), ett analogt värde som kan vara vad som helst, ungefär som en givare för temperatur eller tryck. ` +
        `Givaren har två kopplingspunkter som gör om värdet till 0 eller 1: över ${TON_HOG} Hz är det en hög ton (visslande, ljus röst), mellan ${TON_LAG[0]} och ${TON_LAG[1]} Hz en låg ton (brummande, mörk röst). ` +
        'Sjung ljust så tänds den gröna lampan, mörkt så tänds den röda.',
      rungs: [
        { elems: [C('I0.6')], out: 'Q0.0', comment: 'Grön lampa vid hög ton' },
        { elems: [C('I0.7')], out: 'Q0.1', comment: 'Röd lampa vid låg ton' },
      ] },
    { title: '9. Klapp: starta och stoppa motorn', mic: 'klapp',
      text: 'Klappa en gång så startar motorn och går kvar (självhållning). Klappa två gånger snabbt så stannar den. ' +
        'Klappgivaren ger en kort puls för varje klapp, och en puls på Dubbelklapp när två klappar kommer inom 0,7 sekunder. ' +
        'Bara snabba smällar räknas, ett ljud som börjar mjukt gör det inte. Strecket i stapeln är gränsen. Klicka i stapeln för att flytta det.',
      rungs: [
        { elems: [P([C('I0.6')], [C('Q0.2')]), C('I0.7', true)], out: 'Q0.2', comment: 'Motorn: klapp eller självhållning, och inte dubbelklapp' },
        { elems: [C('Q0.2')], out: 'Q0.0', comment: 'Grön lampa när motorn går' },
        { elems: [C('Q0.2', true)], out: 'Q0.1', comment: 'Röd lampa när motorn står' },
      ] },
  ];

  const LANG_TEXT = {
    LAD: 'Ladder ritas som ett kopplingsschema. Strömmen går från skenan till vänster, genom kontakterna, till spolen. ' +
      '-| |- är en slutande kontakt: den släpper fram när signalen är 1. -|/|- är brytande: den släpper fram när signalen är 0. Grönt = signalen går fram.',
    FBD: 'FBD ritas med block. & betyder OCH: alla ingångar måste vara 1. >=1 betyder ELLER: minst en ingång måste vara 1. ' +
      'En ring vid ingången betyder INTE. = skriver svaret till utgången. Grönt = 1.',
    ST: 'ST skrivs som text. := betyder "blir". Taggen till vänster får värdet som räknas ut till höger. Grönt = taggen är 1 just nu.',
  };

  // ------------------------------------------------------------------
  // Anläggningen: det eleverna trycker på och det som rör sig.
  // ------------------------------------------------------------------
  const field = {
    start: false, startLatch: false, stop: false, stopLatch: false,
    metal: false, box: false,
    cyl: 0,          // 0 = inne, 1 = ute
    motor: 0,        // 0..1, motorn varvar upp och ner
    angle: 0, belt: 0,
  };
  let unplugged = new Set();   // givare som är dolda just nu
  // Spänning på ingången, som det elektriska: 24 V = 1.
  function input(a) {
    if (unplugged.has(a)) return false;   // dold i Visa: Övningen, som om den inte är inkopplad
    switch (a) {
      case 'I0.0': return field.start || field.startLatch;
      case 'I0.1': return !(field.stop || field.stopLatch);   // brytande
      case 'I0.2': return field.metal;
      case 'I0.3': return field.box;
      case 'I0.4': return field.cyl < 0.02;
      case 'I0.5': return field.cyl > 0.98;
      case 'I0.6': return mic.on[0];   // betyder olika i de olika lägena, se MIC_TAGS
      case 'I0.7': return mic.on[1];
      default: return false;
    }
  }


  // ------------------------------------------------------------------
  // Ljudgivare: mikrofonerna i datorn. SingStars trådlösa mottagare ger
  // de två mikrofonerna som vänster och höger kanal. Finns den används
  // den, annars datorns vanliga mikrofon (då hör båda givarna samma sak).
  // ------------------------------------------------------------------
  // Tre lägen, väljs med valknappen:
  //   niva:  mikrofon 1 och 2 var för sig, ingången är 1 när det låter över gränsen
  //   ton:   givaren mäter tonhöjden i Hz och har två kopplingspunkter: hög och låg ton
  //   klapp: en klapp ger en kort puls, två klappar tätt efter varandra en puls till
  const mic = {
    state: 'off',            // off, starting, on, error
    mode: 'niva',
    ctx: null, silentT: 0,
    msg: '', label: '', rate: 48000,
    an: [], bufs: [],
    raw: [0, 0],             // ljudnivån just nu, 0..1 (ungefär -70 dB till -20 dB)
    level: [0, 0],           // samma, men faller långsamt så att stapeln går att se
    thr: [0.5, 0.5],         // gränsen: över den är ingången 1
    on: [false, false], holdT: [0, 0],
    hz: 0, hzHist: [], frame: 0,
    clap: { armed: true, hist: [], last: -1e9, peak: 0, trig: -1e9 }, time: 0,
  };
  const MIC_TAGS = {
    niva: [{ name: 'Mikrofon_1', what: 'Ljudgivare: mikrofon 1 hör ljud' }, { name: 'Mikrofon_2', what: 'Ljudgivare: mikrofon 2 hör ljud' }],
    ton: [{ name: 'Hog_ton', what: `Tongivare: tonen är över ${TON_HOG} Hz` }, { name: 'Lag_ton', what: `Tongivare: tonen är ${TON_LAG[0]}–${TON_LAG[1]} Hz` }],
    klapp: [{ name: 'Klapp', what: 'Klappgivare: puls vid varje klapp' }, { name: 'Dubbelklapp', what: 'Klappgivare: puls vid två klappar inom 0,7 s' }],
  };

  // Tonhöjd: hur långt det är mellan två likadana vågor (autokorrelation).
  // Ger 0 om ljudet inte har någon tydlig ton, till exempel brus eller sus.
  function pitch(buf, sr) {
    const N = 1024;
    const minLag = Math.floor(sr / 2000), maxLag = Math.min(Math.floor(sr / 65), buf.length - N - 1);
    const nsdf = new Float32Array(maxLag + 1);
    const o = buf.length - N - maxLag;   // fönstret slutar vid det senaste ljudet
    let top = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let r = 0, m = 0;
      for (let i = o; i < o + N; i++) { const a = buf[i], b = buf[i + lag]; r += a * b; m += a * a + b * b; }
      nsdf[lag] = m > 0 ? (2 * r) / m : 0;
      if (nsdf[lag] > top) top = nsdf[lag];
    }
    if (top < 0.6) return 0;
    // Första toppen som är nästan lika hög som den högsta, så att tonen inte hamnar en oktav fel.
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (nsdf[lag] > 0.9 * top && nsdf[lag] >= nsdf[lag - 1] && nsdf[lag] >= nsdf[lag + 1]) return sr / lag;
    }
    return 0;
  }
  const MIC_RE = /wireless mic|usbmic|singstar/i;
  async function startMic() {
    if (mic.ctx && mic.ctx.state === 'suspended') mic.ctx.resume();   // ett klick väcker ljudmotorn
    if (mic.state === 'starting' || mic.state === 'on') return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !AC) {
      mic.state = 'error'; mic.msg = 'Webbläsaren saknar mikrofonstöd';
      return;
    }
    mic.state = 'starting';
    // Ljudmotorn skapas direkt i klicket. Efter frågan om lov räknar Firefox
    // inte längre klicket, och då skulle den starta pausad (tyst).
    if (!mic.ctx) mic.ctx = new AC();
    mic.ctx.resume();
    // Utan eko- och brusfilter (de fördröjer ljudet) och med så liten buffert som möjligt.
    const opts = (id) => ({ audio: Object.assign({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 }, latency: { ideal: 0.01 } }, id ? { deviceId: { exact: id } } : {}) });
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia(opts());
      // Namnen på enheterna syns först när man har gett lov. Byt till SingStar
      // om den finns och inte redan är vald. Går det inte behålls den första.
      if (!MIC_RE.test(stream.getAudioTracks()[0].label)) {
        const sing = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audioinput' && MIC_RE.test(d.label));
        if (sing) {
          try {
            const s2 = await navigator.mediaDevices.getUserMedia(opts(sing.deviceId));
            stream.getTracks().forEach((t) => t.stop());
            stream = s2;
          } catch (e) { /* behåll den första mikrofonen */ }
        }
      }
      const track = stream.getAudioTracks()[0];
      const ctx = mic.ctx;
      const src = ctx.createMediaStreamSource(stream);
      mic.an = [0, 1].map(() => { const a = ctx.createAnalyser(); a.fftSize = 2048; return a; });
      mic.rate = ctx.sampleRate;
      if (track.getSettings().channelCount === 2) {
        const split = ctx.createChannelSplitter(2);
        src.connect(split);
        mic.an.forEach((a, k) => split.connect(a, k));
      } else {
        mic.an.forEach((a) => src.connect(a));   // en kanal: båda givarna hör samma mikrofon
      }
      mic.bufs = [new Float32Array(2048), new Float32Array(2048)];
      mic.label = track.label;
      mic.silentT = 0;
      mic.state = 'on';
    } catch (e) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      mic.state = 'error';
      mic.msg = { NotAllowedError: 'Mikrofonen är blockerad', NotFoundError: 'Hittar ingen mikrofon', NotReadableError: 'Används av annat program', SecurityError: 'Blockerad av webbläsaren' }[e.name] || 'Fel: ' + e.name;
      console.warn('Mikrofonen startade inte:', e);
    }
  }
  // Har ljudmotorn pausats (Firefox, eller fliken var dold) vaknar den vid nästa klick.
  document.addEventListener('pointerdown', () => { if (mic.ctx && mic.ctx.state === 'suspended') mic.ctx.resume(); });
  // Varje bild. Som en riktig givare håller ingången kvar en kort stund
  // efter ljudet, så att den inte fladdrar mellan orden.
  function hold(k, v, ms, dt) {
    mic.holdT[k] = v ? ms : Math.max(0, mic.holdT[k] - dt);
    mic.on[k] = mic.holdT[k] > 0;
  }
  function micStep(dt) {
    if (mic.state !== 'on') { mic.on = [false, false]; return; }
    mic.time += dt;
    mic.an.forEach((a, k) => {
      const buf = mic.bufs[k];
      a.getFloatTimeDomainData(buf);
      // De senaste ~10 ms, så att givaren reagerar snabbt. Medelvärdet
      // (likspänning från mottagaren) räknas bort, annars ser en tyst
      // mottagare ut att höra något.
      const W = 512;
      let mean = 0, s = 0;
      for (let n = buf.length - W; n < buf.length; n++) mean += buf[n];
      mean /= W;
      for (let n = buf.length - W; n < buf.length; n++) s += (buf[n] - mean) * (buf[n] - mean);
      const db = 20 * Math.log10(Math.sqrt(s / W) + 1e-9);
      // SingStar-mikrofonerna ger en svag signal, så stapeln går från -70 till -20 dB.
      mic.raw[k] = Math.max(0, Math.min(1, (db + 70) / 50));
      mic.level[k] = Math.max(mic.raw[k], mic.level[k] - dt / 300);   // faller lite långsammare, lätt att se
    });
    // Helt tyst (inte ens brus) i 3 s: mikrofonen är troligen avstängd eller fel vald.
    mic.silentT = mic.raw[0] < 0.02 && mic.raw[1] < 0.02 ? mic.silentT + dt : 0;
    const k = mic.raw[1] > mic.raw[0] ? 1 : 0;   // den mikrofon som hörs mest
    if (mic.mode === 'niva') {
      for (const j of [0, 1]) hold(j, mic.raw[j] > mic.thr[j], 100, dt);
    } else if (mic.mode === 'ton') {
      // Tonhöjden räknas varannan bild. Medianen av de senaste tre tar bort enstaka fel.
      if (++mic.frame % 2 === 0) {
        const f = mic.raw[k] > 0.3 ? pitch(mic.bufs[k], mic.rate) : 0;
        mic.hzHist.push(f);
        if (mic.hzHist.length > 3) mic.hzHist.shift();
        mic.hz = mic.hzHist.slice().sort((x, y) => x - y)[1] || 0;
      }
      hold(0, mic.hz > TON_HOG, 100, dt);
      hold(1, mic.hz > TON_LAG[0] && mic.hz < TON_LAG[1], 100, dt);
    } else {
      const p = clapStep(mic.clap, mic.raw[k], mic.thr[0], mic.time);
      // Pulserna är 0,3 s, så att PLC:n hinner se dem.
      hold(0, p.klapp, 300, dt);
      hold(1, p.dubbel, 300, dt);
    }
  }

  // Klapp: ljudet går snabbt över gränsen, som en smäll (mer än 0,2 av
  // stapeln på ~50 ms). Pulsen kommer direkt, utan att vänta på att smällen
  // är över. Ett ljud som börjar mjukt räknas inte. Nästa klapp kan räknas
  // när ljudet har fallit en bit från toppen, så att två snabba klappar
  // hörs fast efterklangen och mottagarens brus inte hinner tystna helt.
  // Två klappar inom 0,7 s är en dubbelklapp.
  function clapStep(c, L, thr, time) {
    let klapp = false, dubbel = false;
    c.hist.push(L);
    if (c.hist.length > 3) c.hist.shift();
    if (c.armed && L > thr && L - Math.min(...c.hist) > 0.2) {
      c.armed = false;
      c.peak = L;
      c.trig = time;
      klapp = true;
      if (time - c.last < 700) { dubbel = true; c.last = -1e9; } else c.last = time;
    }
    if (!c.armed) {
      c.peak = Math.max(c.peak, L);
      if (time - c.trig > 100 && (L < c.peak - 0.2 || L < thr - 0.08)) c.armed = true;
    }
    return { klapp, dubbel };
  }

  // ------------------------------------------------------------------
  // PLC:n: läs ingångar till processavbilden (PII), kör programmet,
  // skriv processavbilden (PIQ) till utgångarna.
  // ------------------------------------------------------------------
  // paused: slow motion står still på steget, så att läraren hinner berätta.
  const plc = { run: true, slow: false, paused: false, pii: {}, piq: {}, out: {}, phase: -1, phaseT: 0, scanT: 0 };
  let prog = PROGRAMS[0];

  function evalSeries(elems, v) {
    return elems.every((e) => (e.par ? e.par.some((b) => evalSeries(b, v)) : v(e.a) !== e.nc));
  }
  const memVal = (a) => !!(a[0] === 'I' ? plc.pii[a] : plc.piq[a]);
  function readInputs() { for (const a of IN) plc.pii[a] = input(a); }
  function execute() { for (const r of prog.rungs) plc.piq[r.out] = evalSeries(r.elems, memVal); }
  function writeOutputs() { for (const a of OUT) plc.out[a] = plc.run && !!plc.piq[a]; }
  const PHASES = [readInputs, execute, writeOutputs];
  const SLOW_MS = 1200;   // tid per steg i slow motion

  function plcStep(dt) {
    if (!plc.run) {
      plc.phase = -1;
      for (const a of OUT) plc.out[a] = false;
      return;
    }
    if (plc.slow) {
      if (plc.paused && plc.phase >= 0) return;
      plc.phaseT += dt;
      if (plc.phase < 0 || plc.phaseT >= SLOW_MS) {
        plc.phaseT = 0;
        plc.phase = (plc.phase + 1) % 3;
        PHASES[plc.phase]();
      }
    } else {
      plc.phase = -1;
      plc.scanT += dt;
      if (plc.scanT >= 20) { plc.scanT = 0; readInputs(); execute(); writeOutputs(); }
    }
  }

  // ------------------------------------------------------------------
  // Scenen: ingångar till vänster, PLC:n i mitten, utgångar till höger.
  // ------------------------------------------------------------------
  const svg = $('scene');
  const ty = (i) => 110 + i * 72;               // ingångs- och utgångsterminalernas höjd
  const PLC_X0 = 470, PLC_X1 = 750;
  const upd = [];                                // uppdateras varje bild
  const on = (e, f) => upd.push(() => e.classList.toggle('on', !!f()));

  el('text', { x: 185, y: 30, class: 'colhead', 'text-anchor': 'middle' }, svg, 'INGÅNGAR');
  el('text', { x: 185, y: 47, class: 'colsub', 'text-anchor': 'middle' }, svg, 'givare och knappar: insignaler');
  el('text', { x: 610, y: 30, class: 'colhead', 'text-anchor': 'middle' }, svg, 'PLC');
  el('text', { x: 610, y: 47, class: 'colsub', 'text-anchor': 'middle' }, svg, 'styrsystemet: tänker');
  el('text', { x: 1010, y: 30, class: 'colhead', 'text-anchor': 'middle' }, svg, 'UTGÅNGAR');
  el('text', { x: 1010, y: 47, class: 'colsub', 'text-anchor': 'middle' }, svg, 'styrdon: gör något');

  // +24 V till givarna, 0 V från styrdonen.
  el('line', { x1: 18, y1: 72, x2: 18, y2: 645, class: 'wire supply' }, svg);
  el('text', { x: 10, y: 66, class: 'railtxt', fill: '#ff6b63' }, svg, '+24 V');
  el('line', { x1: 1185, y1: 92, x2: 1185, y2: 560, class: 'wire zero' }, svg);
  el('text', { x: 1192, y: 86, class: 'railtxt', fill: '#6aa8f0', 'text-anchor': 'end' }, svg, '0 V');

  // Ett kort per givare eller styrdon. Rubrik, typ och adress till vänster.
  function card(x0, x1, y0, y1, addr, title, sub, clickable) {
    const g = el('g', { class: 'dev' + (clickable ? '' : ' nocursor') }, svg);
    if (clickable) { g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); }
    el('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 8, class: 'devbg' }, g);
    el('text', { x: x0 + 12, y: y0 + 21, class: 'dname' }, g, title);
    el('text', { x: x0 + 12, y: y0 + 38, class: 'dsub' }, g, sub);
    el('text', { x: x0 + 12, y: y0 + 54, class: 'dadr' }, g, '%' + addr);
    return g;
  }

  // ---- Ingångar ----
  function inputWire(i) {
    const y = ty(i);
    el('line', { x1: 18, y1: y - 18, x2: 40, y2: y - 18, class: 'wire supply' }, svg);
    const w = el('line', { x1: 330, y1: y, x2: PLC_X0, y2: y, class: 'wire' }, svg);
    on(w, () => input(IN[i]));
  }

  function button(i, label, color, nc) {
    const y = ty(i);
    const key = nc ? 'stop' : 'start';
    const g = card(40, 330, y - 30, y + 30, IN[i], label, nc ? 'Tryckknapp, brytande (NC)' : 'Tryckknapp, slutande (NO)', true);
    g.setAttribute('aria-label', `${label}: håll inne för att trycka, dubbelklicka för att låsa`);
    el('title', {}, g, nc
      ? 'Stopp är brytande (NC): ingången är 1 när knappen INTE är intryckt och 0 när du trycker. Håll inne musknappen, eller dubbelklicka för att låsa den. I slow motion trycker ett klick in knappen och nästa klick släpper den.'
      : 'Start är slutande (NO): ingången blir 1 när du trycker. Håll inne musknappen, eller dubbelklicka för att låsa den. I slow motion trycker ett klick in knappen och nästa klick släpper den.');
    el('rect', { x: 238, y: y + 2, width: 64, height: 20, rx: 3, fill: '#3a4148', stroke: '#15191d' }, g);
    el('rect', { x: 246, y: y - 6, width: 48, height: 10, rx: 2, fill: '#c9ced3', stroke: '#6c7680' }, g);
    const m = el('g', { class: 'mush' }, g);
    el('rect', { x: 250, y: y - 22, width: 40, height: 18, rx: 8, fill: color, stroke: '#0f1820', 'stroke-width': 1.5 }, m);
    el('rect', { x: 256, y: y - 19, width: 16, height: 4, rx: 2, fill: '#fff', opacity: 0.45 }, m);
    const latch = el('text', { x: 270, y: y + 16, class: 'psub', 'text-anchor': 'middle', fill: '#ffd23f' }, g, '');
    // Kontaktsymbolen: öppen eller sluten.
    const sym = el('g', {}, g);
    el('line', { x1: 306, y1: y - 6, x2: 306, y2: y + 14, stroke: '#a9b8c7', 'stroke-width': 2 }, sym);
    const blade = el('line', { x1: 306, y1: y + 14, x2: nc ? 322 : 318, y2: y - 6, stroke: '#a9b8c7', 'stroke-width': 2 }, sym);
    el('line', { x1: 320, y1: y - 6, x2: 320, y2: y + 14, stroke: '#a9b8c7', 'stroke-width': 2 }, sym);

    // I slow motion går det inte att hålla inne knappen och samtidigt pausa,
    // så där trycker ett klick in knappen och nästa klick släpper den.
    const press = (v) => { field[key] = v; };
    const flip = () => { field[key + 'Latch'] = !field[key + 'Latch']; };
    g.addEventListener('pointerdown', (e) => {
      if (plc.slow) { flip(); return; }
      g.setPointerCapture(e.pointerId);
      press(true);
    });
    g.addEventListener('pointerup', () => press(false));
    g.addEventListener('pointercancel', () => press(false));
    g.addEventListener('dblclick', () => { if (!plc.slow) flip(); });
    g.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); if (plc.slow) flip(); else press(true); }
    });
    g.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') press(false); });
    upd.push(() => {
      const pressed = field[key] || field[key + 'Latch'];
      g.classList.toggle('pressed', pressed);
      latch.textContent = field[key + 'Latch'] ? (plc.slow ? 'INTRYCKT' : 'LÅST') : '';
      // Kontakten är sluten när den leder: NO intryckt, NC inte intryckt.
      const closed = nc ? !pressed : pressed;
      blade.setAttribute('x2', closed ? 320 : 316);
      blade.setAttribute('y2', closed ? y - 4 : y - 10);
    });
    inputWire(i);
  }

  function toggle(g, fn) {
    g.addEventListener('click', fn);
    g.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fn(); } });
  }

  function inductive(i) {
    const y = ty(i);
    const g = card(40, 330, y - 30, y + 30, IN[i], 'Metall', 'Induktiv givare', true);
    el('title', {}, g, 'Induktiv givare: känner av metall utan att röra den. Klicka för att lägga dit eller ta bort metallbiten.');
    const defs = el('defs', {}, g);
    const gr = el('linearGradient', { id: 'metal', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#e3e7ea' }, gr);
    el('stop', { offset: 0.5, 'stop-color': '#9aa3ab' }, gr);
    el('stop', { offset: 1, 'stop-color': '#6c757d' }, gr);
    for (const r of [8, 15]) {
      const f = el('path', { d: `M ${232 - r} ${y - 10 - r / 2} Q ${226 - r * 1.6} ${y} ${232 - r} ${y + 10 + r / 2}`, class: 'field' }, g);
      on(f, () => field.metal);
    }
    el('rect', { x: 230, y: y - 10, width: 9, height: 20, fill: '#f39200', stroke: '#8a5300' }, g);
    el('rect', { x: 239, y: y - 10, width: 66, height: 20, fill: 'url(#metal)', stroke: '#4a525a' }, g);
    for (let x = 248; x < 300; x += 6) el('line', { x1: x, y1: y - 10, x2: x, y2: y + 10, stroke: '#5d666e', 'stroke-width': 0.8 }, g);
    el('rect', { x: 305, y: y - 6, width: 18, height: 12, fill: '#2b2f33' }, g);
    const led = el('circle', { cx: 296, cy: y - 14, r: 4, class: 'sled' }, g);
    on(led, () => field.metal);
    // Skruven (metall) som läggs framför givaren.
    const screw = el('g', {}, g);
    el('rect', { x: 194, y: y - 15, width: 12, height: 8, rx: 1, fill: '#c9ced3', stroke: '#5d666e' }, screw);
    el('rect', { x: 197, y: y - 7, width: 6, height: 24, fill: '#b7bec4', stroke: '#5d666e' }, screw);
    for (let k = 0; k < 5; k++) el('line', { x1: 196, y1: y - 4 + k * 5, x2: 204, y2: y - 2 + k * 5, stroke: '#5d666e' }, screw);
    upd.push(() => {
      screw.setAttribute('transform', field.metal ? '' : 'translate(-22 0)');
      screw.setAttribute('opacity', field.metal ? 1 : 0.25);
    });
    toggle(g, () => { field.metal = !field.metal; });
    inputWire(i);
  }

  function optical(i) {
    const y = ty(i);
    const g = card(40, 330, y - 30, y + 30, IN[i], 'Låda', 'Optisk givare (reflex)', true);
    el('title', {}, g, 'Optisk givare: ett ljusstråle går till reflexen. Står lådan i vägen bryts strålen och ingången blir 1. Klicka för att ställa dit eller ta bort lådan.');
    el('rect', { x: 196, y: y - 12, width: 6, height: 24, fill: '#d33', stroke: '#fff', 'stroke-width': 1 }, g);
    const beam = el('line', { x1: 288, y1: y, x2: 202, y2: y, class: 'beam' }, g);
    const box = el('g', {}, g);
    el('rect', { x: 226, y: y - 18, width: 36, height: 34, rx: 2, fill: '#b5835a', stroke: '#6b4a2f', 'stroke-width': 1.5 }, box);
    el('line', { x1: 226, y1: y - 8, x2: 262, y2: y - 8, stroke: '#8a6040' }, box);
    el('rect', { x: 288, y: y - 15, width: 32, height: 30, rx: 3, fill: '#2b2f33', stroke: '#0f1214' }, g);
    el('circle', { cx: 291, cy: y, r: 6, fill: '#556', stroke: '#99a' }, g);
    const led = el('circle', { cx: 312, cy: y - 9, r: 3.5, class: 'sled' }, g);
    on(led, () => field.box);
    upd.push(() => {
      box.setAttribute('opacity', field.box ? 1 : 0.18);
      beam.setAttribute('x2', field.box ? 262 : 202);
    });
    toggle(g, () => { field.box = !field.box; });
    inputWire(i);
  }

  function reed(i, out) {
    const y = ty(i);
    const g = card(40, 330, y - 30, y + 30, IN[i], out ? 'Cylinder ute' : 'Cylinder inne', out ? 'Cylindergivare, ute' : 'Cylindergivare, inne', false);
    el('title', {}, g, `Magnetisk givare på cylindern. Den ser kolven när cylindern är ${out ? 'ute' : 'inne'}. Cylindern styrs av utgången Q0.3.`);
    el('rect', { x: 208, y: y - 8, width: 86, height: 18, rx: 3, fill: '#c9ced3', stroke: '#6c7680' }, g);
    const piston = el('rect', { y: y - 6, width: 7, height: 14, fill: '#4a525a' }, g);
    const rod = el('rect', { y: y - 1, height: 4, fill: '#9aa3ab' }, g);
    const sens = el('rect', { x: out ? 280 : 212, y: y - 15, width: 12, height: 6, rx: 2, class: 'sled' }, g);
    on(sens, () => input(IN[i]));
    upd.push(() => {
      const px = 211 + field.cyl * 72;
      piston.setAttribute('x', px);
      rod.setAttribute('x', px + 7);
      rod.setAttribute('width', 305 + field.cyl * 14 - (px + 7));   // stången sticker ut ur röret
    });
    inputWire(i);
  }

  // Rubrik och undertext på mikrofonkorten i de tre lägena.
  const MIC_CARD = {
    niva: [['Mikrofon 1', 'Ljudgivare'], ['Mikrofon 2', 'Ljudgivare']],
    ton: [['Hög ton', `över ${TON_HOG} Hz`], ['Låg ton', `${TON_LAG[0]}–${TON_LAG[1]} Hz`]],
    klapp: [['Klapp', 'en klapp = puls'], ['Dubbelklapp', 'två klappar = puls']],
  };
  // Tonstapeln är logaritmisk, 60–2000 Hz, som tangenterna på ett piano.
  const hzX = (f) => Math.log(Math.max(60, Math.min(2000, f)) / 60) / Math.log(2000 / 60);

  function micCard(i, k) {
    const y = ty(i);
    const g = card(40, 330, y - 30, y + 30, IN[i], '', '', true);
    const [tTitle, tSub] = g.querySelectorAll('text');
    const tip = el('title', {}, g, '');
    // Mikrofonen
    el('rect', { x: 170, y: y - 22, width: 12, height: 20, rx: 6, fill: '#9aa3ab', stroke: '#4a525a' }, g);
    el('path', { d: `M 166 ${y - 12} Q 166 ${y + 2} 176 ${y + 2} Q 186 ${y + 2} 186 ${y - 12} M 176 ${y + 2} L 176 ${y + 8}`, fill: 'none', stroke: '#9aa3ab', 'stroke-width': 2 }, g);
    const led = el('circle', { cx: 176, cy: y + 16, r: 4, class: 'sled' }, g);
    on(led, () => mic.on[k]);
    // Nivåstapeln och gränsen
    const BX = 196, BW = 124;
    el('rect', { x: BX, y: y - 4, width: BW, height: 14, rx: 3, fill: '#0f1820', stroke: '#4a5b6c' }, g);
    // Tonläget: det gula området är kortets kopplingspunkter, den vita nålen tonen just nu.
    const z = k === 0 ? [TON_HOG, 2000] : TON_LAG;
    const zone = el('rect', { x: BX + hzX(z[0]) * BW, y: y - 4, width: (hzX(z[1]) - hzX(z[0])) * BW, height: 14, fill: '#ffd23f', opacity: 0.35 }, g);
    const lvl = el('rect', { x: BX, y: y - 4, height: 14, rx: 3, fill: '#3ad04f' }, g);
    const needle = el('line', { y1: y - 8, y2: y + 14, stroke: '#fff', 'stroke-width': 3 }, g);
    const thr = el('line', { y1: y - 9, y2: y + 15, stroke: '#ffd23f', 'stroke-width': 3 }, g);
    const status = el('text', { x: BX, y: y - 12, class: 'psub' }, g, '');
    const hit = el('rect', { x: BX, y: y - 12, width: BW, height: 30, fill: 'transparent' }, g);
    // Gränsen för ljudnivån: egen per mikrofon, i klappläget gemensam.
    const ti = () => (mic.mode === 'klapp' ? 0 : k);
    const pt = svg.createSVGPoint();
    hit.addEventListener('click', (e) => {
      if (mic.state !== 'on' || mic.mode === 'ton') return;
      pt.x = e.clientX; pt.y = e.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      mic.thr[ti()] = Math.max(0.05, Math.min(0.95, (p.x - BX) / BW));
      e.stopPropagation();
    });
    toggle(g, () => startMic());
    let shown = '';
    upd.push(() => {
      const m = mic.mode, live = mic.state === 'on';
      if (shown !== m) {
        shown = m;
        [tTitle.textContent, tSub.textContent] = MIC_CARD[m][k];
      }
      const lv = m === 'niva' ? mic.level[k] : Math.max(mic.level[0], mic.level[1]);
      lvl.setAttribute('width', m === 'ton' ? 0 : Math.max(0, lv * BW));
      lvl.setAttribute('fill', mic.on[k] ? '#3ad04f' : '#5d8aa8');
      const tx = BX + mic.thr[ti()] * BW;
      thr.setAttribute('x1', tx);
      thr.setAttribute('x2', tx);
      thr.setAttribute('display', live && m !== 'ton' ? '' : 'none');
      zone.setAttribute('display', m === 'ton' ? '' : 'none');
      const nx = BX + hzX(mic.hz) * BW;
      needle.setAttribute('x1', nx);
      needle.setAttribute('x2', nx);
      needle.setAttribute('display', live && m === 'ton' && mic.hz > 0 ? '' : 'none');
      status.textContent = !live
        ? (mic.state === 'starting' ? 'Svara Tillåt i webbläsaren' : mic.state === 'error' ? mic.msg : 'Klicka för att starta')
        : mic.ctx.state === 'suspended' ? 'Pausad: klicka här'
        : mic.silentT > 3000 ? 'Inget ljud: är den på?'
        : m === 'ton' ? (mic.hz > 0 ? `${Math.round(mic.hz)} Hz` : 'Sjung!')
        : m === 'klapp' ? (mic.on[k] ? (k ? 'Dubbelklapp!' : 'Klapp!') : 'Klappa!') : 'Ropa!';
      tip.textContent = !live
        ? 'Klicka för att starta mikrofonen. Webbläsaren frågar om lov första gången.'
        : m === 'ton' ? `Tongivare (${mic.label}): mäter tonhöjden i Hz. Ingången är 1 när tonen ligger i det gula området.`
        : m === 'klapp' ? `Klappgivare (${mic.label}): ger en kort puls när ljudet snabbt går över strecket, som en smäll. Klicka i stapeln för att flytta strecket.`
        : `Ljudgivare (${mic.label}): ingången blir 1 när ljudet går över det gula strecket. Klicka i stapeln för att flytta strecket.`;
    });
    inputWire(i);
  }

  // Varje givare och styrdon, med sina ledare, läggs i en egen grupp så att
  // den kan döljas när den inte hör till övningen (Visa: Övningen).
  const devGroups = {};
  function grouped(addr, build) {
    const first = svg.childNodes.length;
    build();
    const g = el('g', { 'data-addr': addr }, svg);
    while (svg.childNodes[first] !== g) g.appendChild(svg.childNodes[first]);
    devGroups[addr] = g;
  }

  grouped('I0.0', () => button(0, 'Start', '#2fa84f', false));
  grouped('I0.1', () => button(1, 'Stopp', '#d6342b', true));
  grouped('I0.2', () => inductive(2));
  grouped('I0.3', () => optical(3));
  grouped('I0.4', () => reed(4, false));
  grouped('I0.5', () => reed(5, true));
  grouped('I0.6', () => micCard(6, 0));
  grouped('I0.7', () => micCard(7, 1));

  // ---- PLC ----
  el('rect', { x: PLC_X0, y: 58, width: PLC_X1 - PLC_X0, height: 596, rx: 8, class: 'plc' }, svg);
  el('rect', { x: 520, y: 70, width: 180, height: 572, rx: 4, class: 'plcface' }, svg);
  el('text', { x: 610, y: 92, class: 'ptxt', 'text-anchor': 'middle' }, svg, 'PLC');
  el('text', { x: 610, y: 108, class: 'psub', 'text-anchor': 'middle' }, svg, 'Programmerbart styrsystem');
  const runLed = el('circle', { cx: 572, cy: 126, r: 6, class: 'led' }, svg);
  const runTxt = el('text', { x: 584, y: 130, class: 'ltxt' }, svg, 'RUN');
  upd.push(() => {
    runLed.setAttribute('class', 'led ' + (plc.run ? 'run' : 'stop'));
    runTxt.textContent = plc.run ? 'RUN' : 'STOP';
  });
  el('text', { x: 494, y: 76, class: 'psub', 'text-anchor': 'middle' }, svg, 'IN');
  el('text', { x: 726, y: 76, class: 'psub', 'text-anchor': 'middle' }, svg, 'UT');

  IN.forEach((a, i) => {
    const y = ty(i);
    const t = el('circle', { cx: PLC_X0, cy: y, r: 7, class: 'term' }, svg);
    const l = el('circle', { cx: 494, cy: y, r: 6, class: 'led' }, svg);
    el('text', { x: 494, y: y + 20, class: 'ltxt', 'text-anchor': 'middle' }, svg, a);
    el('title', {}, l, `Ingång %${a}: lyser när det kommer 24 V in på plinten`);
    on(t, () => input(a));
    on(l, () => input(a));   // ingångens lysdiod sitter i hårdvaran och lyser direkt
  });
  OUT.forEach((a, i) => {
    const y = ty(i);
    const t = el('circle', { cx: PLC_X1, cy: y, r: 7, class: 'term' }, svg);
    const l = el('circle', { cx: 726, cy: y, r: 6, class: 'led' }, svg);
    el('text', { x: 726, y: y + 20, class: 'ltxt', 'text-anchor': 'middle' }, svg, a);
    el('title', {}, l, `Utgång %${a}: lyser när PLC:n skickar ut 24 V`);
    on(t, () => plc.out[a]);
    on(l, () => plc.out[a]);
  });

  // Cykeln: läs ingångar, kör programmet, skriv utgångar.
  const PH_TXT = ['1  Läs ingångar', '2  Kör programmet', '3  Skriv utgångar'];
  const phEls = PH_TXT.map((t, k) => {
    const y = 146 + k * 34;
    const r = el('rect', { x: 532, y, width: 140, height: 26, rx: 5, class: 'ph' }, svg);
    el('text', { x: 542, y: y + 17, class: 'phtxt' }, svg, t);
    return r;
  });
  el('path', { d: 'M 674 236 Q 696 236 696 200 Q 696 160 678 159', fill: 'none', stroke: '#8fa2b5', 'stroke-width': 2, 'marker-end': 'url(#arr)' }, svg);
  const mdefs = el('defs', {}, svg);
  const mk = el('marker', { id: 'arr', markerWidth: 8, markerHeight: 8, refX: 6, refY: 4, orient: 'auto' }, mdefs);
  el('path', { d: 'M 0 0 L 8 4 L 0 8 Z', fill: '#8fa2b5' }, mk);
  upd.push(() => phEls.forEach((r, k) => r.classList.toggle('active', plc.phase === k)));

  // Processavbilderna: det programmet ser och det programmet har räknat ut.
  // De är dolda från början, så att PLC:n inte blir rörig, och visas med en
  // knapp på PLC:n. Valet sparas i webbläsaren.
  const pbild = el('g', { class: 'pbild' }, svg);
  function bits(y, title, list, src, cls) {
    el('text', { x: 610, y, class: 'psub', 'text-anchor': 'middle' }, pbild, title);
    list.forEach((a, k) => {
      const x = 527 + k * 21;
      const r = el('rect', { x, y: y + 6, width: 18, height: 20, rx: 3, class: 'pbit ' + cls }, pbild);
      el('text', { x: x + 9, y: y + 21, class: 'pbtxt', 'text-anchor': 'middle' }, pbild, '.' + k);
      el('title', {}, r, `%${a} i processavbilden`);
      on(r, () => src()[a]);
    });
  }
  bits(316, 'Processavbild ingångar (PII)', IN, () => plc.pii, 'i');
  bits(376, 'Processavbild utgångar (PIQ)', OUT, () => plc.piq, 'q');

  const pKnapp = el('g', { class: 'pknapp', role: 'button', tabindex: 0 }, svg);
  el('rect', { x: 532, y: 262, width: 156, height: 28, rx: 14, class: 'ph' }, pKnapp);
  const pKnappTxt = el('text', { x: 610, y: 281, class: 'phtxt', 'text-anchor': 'middle' }, pKnapp);
  el('title', {}, pKnapp, 'Visa eller dölj processavbilden: kopian av ingångarna (PII) som programmet läser, och utgångarna (PIQ) som programmet räknar ut');
  function visaPbild(v) {
    pbild.setAttribute('display', v ? '' : 'none');
    pKnappTxt.textContent = v ? '▴ Dölj processavbild' : '▾ Visa processavbild';
    pKnapp.setAttribute('aria-pressed', String(v));
    try { localStorage.setItem('grunder.pbild', v ? '1' : '0'); } catch (e) { /* utan lagring fungerar sidan ändå */ }
  }
  const växlaPbild = () => visaPbild(pbild.getAttribute('display') === 'none');
  pKnapp.addEventListener('click', växlaPbild);
  pKnapp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); växlaPbild(); } });
  let pbildSparad = false;
  try { pbildSparad = localStorage.getItem('grunder.pbild') === '1'; } catch (e) { /* se ovan */ }
  visaPbild(pbildSparad);

  // Förklaringen till cykeln står längst ned på PLC:n. Sista raden ligger på
  // samma höjd oavsett hur många rader texten har.
  const INFO_BOTTEN = 628;
  const info = el('text', { x: 534, y: INFO_BOTTEN, class: 'psub' }, svg);
  const INFO = {
    stop: 'STOP: programmet körs\ninte. Alla utgångar\när 0.',
    run: 'Cykeln går runt ca 50\ngånger per sekund.\nSlå på Slow motion för\natt se varje steg.',
    0: 'Steg 1: PLC:n läser alla\ningångar och sparar\ndem i PII.',
    1: 'Steg 2: Programmet körs\nmed värdena i PII.\nSpolen i koden blir\ngrön och svaret sparas\ni PIQ. Men lampan är\nfortfarande släckt!',
    2: 'Steg 3: PIQ skrivs till\nutgångskortet. Först nu\ntänds utgångens lysdiod\noch lampan.',
  };
  let infoKey = '';
  upd.push(() => {
    const k = !plc.run ? 'stop' : plc.phase < 0 ? 'run' : plc.phase;
    if (k === infoKey) return;
    infoKey = k;
    info.textContent = '';
    const rader = INFO[k].split('\n');
    info.setAttribute('y', INFO_BOTTEN - (rader.length - 1) * 17);
    rader.forEach((line, n) => el('tspan', { x: 534, dy: n ? 17 : 0 }, info, line));
    info.setAttribute('style', 'font-size:13px');
  });

  // ---- Utgångar ----
  function outputWire(i, y, bend) {
    const w = el('polyline', { points: `${PLC_X1},${ty(i)} ${bend},${ty(i)} ${bend},${y} 860,${y}`, class: 'wire' }, svg);
    on(w, () => plc.out[OUT[i]]);
  }
  function zero(y) { el('line', { x1: 1165, y1: y, x2: 1185, y2: y, class: 'wire zero' }, svg); }

  function lamp(i, y, title, color) {
    outputWire(i, y, 790 + i * 10);
    const g = card(860, 1165, y - 30, y + 30, OUT[i], title, 'Signallampa', false);
    el('title', {}, g, `${title}: tänds när utgången %${OUT[i]} är 1`);
    const defs = el('defs', {}, g);
    const rg = el('radialGradient', { id: 'glow' + i }, defs);
    el('stop', { offset: 0, 'stop-color': color, 'stop-opacity': 0.9 }, rg);
    el('stop', { offset: 1, 'stop-color': color, 'stop-opacity': 0 }, rg);
    const glow = el('circle', { cx: 1105, cy: y, r: 38, fill: `url(#glow${i})`, class: 'glow' }, g);
    el('circle', { cx: 1105, cy: y, r: 22, fill: '#3a4148', class: 'lamp' }, g);
    const lens = el('circle', { cx: 1105, cy: y, r: 16, fill: color, opacity: 0.25 }, g);
    on(glow, () => plc.out[OUT[i]]);
    upd.push(() => lens.setAttribute('opacity', plc.out[OUT[i]] ? 1 : 0.22));
    zero(y);
  }

  function motor(i, y) {
    outputWire(i, y, 810);
    const g = card(860, 1165, y - 70, y + 70, OUT[i], 'Motor', 'Driver transportbandet', false);
    el('title', {}, g, 'Motorn går när utgången %Q0.2 är 1. I verkligheten styr utgången en kontaktor eller frekvensomriktare.');
    el('rect', { x: 1030, y: y - 52, width: 70, height: 52, rx: 6, fill: '#5b6b7b', stroke: '#1b2632', 'stroke-width': 2 }, g);
    for (let k = 0; k < 5; k++) el('line', { x1: 1036 + k * 13, y1: y - 52, x2: 1036 + k * 13, y2: y, stroke: '#3b4a5a', 'stroke-width': 2 }, g);
    el('circle', { cx: 1065, cy: y - 26, r: 18, fill: '#2b3742', stroke: '#1b2632', 'stroke-width': 2 }, g);
    const rotor = el('g', {}, g);
    for (let k = 0; k < 3; k++) el('line', { x1: 1065, y1: y - 26, x2: 1065, y2: y - 41, stroke: '#ffd23f', 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(${k * 120} 1065 ${y - 26})` }, rotor);
    el('text', { x: 1065, y: y - 22, class: 'ptxt', 'text-anchor': 'middle' }, g, 'M');
    // Transportbandet
    el('rect', { x: 880, y: y + 20, width: 270, height: 22, rx: 11, fill: '#2b2f33', stroke: '#0f1214' }, g);
    const belt = el('line', { x1: 892, y1: y + 31, x2: 1138, y2: y + 31, stroke: '#8a96a3', 'stroke-width': 3, 'stroke-dasharray': '12 10' }, g);
    upd.push(() => {
      rotor.setAttribute('transform', `rotate(${field.angle} 1065 ${y - 26})`);
      belt.setAttribute('stroke-dashoffset', -field.belt);
    });
    zero(y - 26);
  }

  function cylinder(i, y) {
    outputWire(i, y, 830);
    const g = card(860, 1165, y - 105, y + 105, OUT[i], 'Cylinder', 'Magnetventil Y1 + cylinder', false);
    el('title', {}, g, 'Utgången %Q0.3 styr magnetventilen Y1. Ventilen släpper in tryckluft som skjuter ut cylindern. Utan signal trycker fjädern tillbaka ventilen och cylindern går in.');
    const vy = y + 30;   // ventilens överkant
    // Magnetspolen Y1
    const sol = el('rect', { x: 862, y: vy + 6, width: 22, height: 28, fill: '#3a4148', stroke: '#c9ced3', 'stroke-width': 1.5 }, g);
    el('line', { x1: 864, y1: vy + 32, x2: 882, y2: vy + 8, stroke: '#c9ced3', 'stroke-width': 1.5 }, g);
    el('text', { x: 873, y: vy - 2, class: 'psub', 'text-anchor': 'middle' }, g, 'Y1');
    upd.push(() => sol.setAttribute('fill', plc.out[OUT[i]] ? '#e2231a' : '#3a4148'));
    // Ventilen 5/2: visar hur luften går just nu.
    el('rect', { x: 884, y: vy, width: 70, height: 40, fill: '#f4f6f8', stroke: '#1b2632', 'stroke-width': 2 }, g);
    el('path', { d: `M 954 ${vy + 20} l 4 -8 l 4 16 l 4 -16 l 4 16 l 4 -8`, fill: 'none', stroke: '#c9ced3', 'stroke-width': 1.5 }, g);
    const arrow = (x1, y1, x2, y2, p) => {
      el('line', { x1, y1, x2, y2, stroke: '#1b2632', 'stroke-width': 2 }, p);
      const a = Math.atan2(y2 - y1, x2 - x1);
      el('path', { d: `M ${x2} ${y2} L ${x2 - 8 * Math.cos(a - 0.4)} ${y2 - 8 * Math.sin(a - 0.4)} L ${x2 - 8 * Math.cos(a + 0.4)} ${y2 - 8 * Math.sin(a + 0.4)} Z`, fill: '#1b2632' }, p);
    };
    const vOn = el('g', {}, g), vOff = el('g', {}, g);
    arrow(919, vy + 38, 900, vy + 3, vOn);  arrow(938, vy + 3, 948, vy + 38, vOn);    // P→A, B→avlopp
    arrow(919, vy + 38, 938, vy + 3, vOff); arrow(900, vy + 3, 890, vy + 38, vOff);   // P→B, A→avlopp
    upd.push(() => {
      const o = plc.out[OUT[i]];
      vOn.setAttribute('display', o ? '' : 'none');
      vOff.setAttribute('display', o ? 'none' : '');
    });
    el('text', { x: 900, y: vy + 54, class: 'psub', 'text-anchor': 'middle' }, g, 'A');
    el('text', { x: 938, y: vy + 54, class: 'psub', 'text-anchor': 'middle' }, g, 'B');
    el('line', { x1: 919, y1: vy + 40, x2: 919, y2: vy + 62, stroke: '#2f9bff', 'stroke-width': 3 }, g);
    el('text', { x: 926, y: vy + 70, class: 'psub' }, g, 'P  tryckluft 6 bar');
    // Slangar till cylindern: blå när det är tryck i slangen.
    const cy = y - 30;   // cylinderns mitt
    const hoseA = el('polyline', { points: `900,${vy} 900,${cy + 30} 992,${cy + 30} 992,${cy + 16}`, fill: 'none', 'stroke-width': 3 }, g);
    const hoseB = el('polyline', { points: `938,${vy} 938,${cy + 40} 1072,${cy + 40} 1072,${cy + 16}`, fill: 'none', 'stroke-width': 3 }, g);
    upd.push(() => {
      const o = plc.out[OUT[i]];
      hoseA.setAttribute('stroke', o ? '#2f9bff' : '#6c7680');
      hoseB.setAttribute('stroke', o ? '#6c7680' : '#2f9bff');
    });
    // Cylindern
    el('rect', { x: 984, y: cy - 16, width: 96, height: 32, rx: 3, fill: '#c9ced3', stroke: '#4a525a', 'stroke-width': 2 }, g);
    const piston = el('rect', { y: cy - 14, width: 8, height: 28, fill: '#4a525a' }, g);
    const rod = el('rect', { y: cy - 4, width: 92, height: 8, fill: '#9aa3ab', stroke: '#4a525a' }, g);
    const plate = el('rect', { y: cy - 14, width: 6, height: 28, fill: '#4a525a' }, g);
    el('rect', { x: 990, y: cy - 22, width: 12, height: 6, rx: 2, fill: '#2b2f33' }, g);
    el('rect', { x: 1062, y: cy - 22, width: 12, height: 6, rx: 2, fill: '#2b2f33' }, g);
    el('text', { x: 996, y: cy - 26, class: 'psub', 'text-anchor': 'middle' }, g, 'I0.4');
    el('text', { x: 1068, y: cy - 26, class: 'psub', 'text-anchor': 'middle' }, g, 'I0.5');
    upd.push(() => {
      const px = 987 + field.cyl * 82;
      piston.setAttribute('x', px);
      rod.setAttribute('x', px + 8);
      plate.setAttribute('x', px + 100);
    });
    zero(vy + 20);
  }

  grouped('Q0.0', () => lamp(0, 110, 'Grön lampa', '#3ad04f'));
  grouped('Q0.1', () => lamp(1, 195, 'Röd lampa', '#ff4d4d'));
  grouped('Q0.2', () => motor(2, 320));
  grouped('Q0.3', () => cylinder(3, 545));

  // Gissa först: täcker utgångarna tills läraren visar svaret.
  const cover = el('g', { class: 'guesscover' }, svg);
  el('rect', { x: 712, y: 56, width: 484, height: 610, rx: 10, fill: '#0f2236', opacity: 0.96 }, cover);
  el('text', { x: 954, y: 300, class: 'gq', 'text-anchor': 'middle' }, cover, '?');
  el('text', { x: 954, y: 350, class: 'gtxt', 'text-anchor': 'middle' }, cover, 'Vad händer på utgångarna?');
  el('text', { x: 954, y: 380, class: 'colsub', 'text-anchor': 'middle', style: 'font-size:15px' }, cover, 'Gissa först. Klicka här för att visa svaret.');
  cover.addEventListener('click', () => setGuess(false));

  // ------------------------------------------------------------------
  // Koden: LAD, FBD och ST, med det PLC:n ser just nu.
  // ------------------------------------------------------------------
  const codeEl = $('code');
  let lang = 'LAD';
  let codeUpd = [];
  const con = (e, f) => codeUpd.push(() => e.classList.toggle('on', !!f()));
  const tagName = (a) => TAGS[a].name;

  // ---- LAD ----
  const CW = 120, RH = 84;
  function lw(elems) { return elems.reduce((s, e) => s + (e.par ? Math.max(...e.par.map(lw)) : CW), 0); }
  function lh(elems) { return Math.max(1, ...elems.map((e) => (e.par ? e.par.reduce((s, b) => s + lh(b), 0) : 1))); }

  function ladSeries(g, elems, x, y, pin) {
    let p = pin;
    for (const e of elems) {
      if (e.par) {
        const w = Math.max(...e.par.map(lw));
        let by = y;
        const outs = [];
        const pIn = p;
        const ys = [];
        for (const b of e.par) {
          ys.push(by);
          const r = ladSeries(g, b, x, by, pIn);
          if (r.x < x + w) con(el('line', { x1: r.x, y1: by, x2: x + w, y2: by, class: 'w' }, g), r.p);
          outs.push(r.p);
          by += lh(b) * RH;
        }
        const last = ys[ys.length - 1];
        con(el('line', { x1: x, y1: y, x2: x, y2: last, class: 'w' }, g), pIn);
        const pOut = () => outs.some((f) => f());
        con(el('line', { x1: x + w, y1: y, x2: x + w, y2: last, class: 'w' }, g), pOut);
        p = pOut;
        x += w;
      } else {
        const pIn = p;
        const cond = () => memVal(e.a) !== e.nc;
        con(el('line', { x1: x, y1: y, x2: x + 44, y2: y, class: 'w' }, g), pIn);
        const bg = el('rect', { x: x + 44, y: y - 14, width: 32, height: 28, class: 'cbg' }, g);
        con(bg, cond);
        const c1 = el('line', { x1: x + 44, y1: y - 16, x2: x + 44, y2: y + 16, class: 'ct' }, g);
        const c2 = el('line', { x1: x + 76, y1: y - 16, x2: x + 76, y2: y + 16, class: 'ct' }, g);
        con(c1, cond); con(c2, cond);
        if (e.nc) con(el('line', { x1: x + 40, y1: y + 16, x2: x + 80, y2: y - 16, class: 'ct' }, g), cond);
        el('text', { x: x + 60, y: y - 34, class: 'lbl', 'text-anchor': 'middle' }, g, `"${tagName(e.a)}"`);
        el('text', { x: x + 60, y: y - 21, class: 'adr', 'text-anchor': 'middle' }, g, '%' + e.a);
        const pOut = () => pIn() && cond();
        con(el('line', { x1: x + 76, y1: y, x2: x + CW, y2: y, class: 'w' }, g), pOut);
        el('title', {}, bg, `${tagName(e.a)} (%${e.a}) ${e.nc ? 'brytande: släpper fram när signalen är 0' : 'slutande: släpper fram när signalen är 1'}`);
        p = pOut;
        x += CW;
      }
    }
    return { x, p };
  }

  function renderLAD() {
    const W = 40 + Math.max(...prog.rungs.map((r) => lw(r.elems))) + 190;
    let H = 10;
    const heights = prog.rungs.map((r) => lh(r.elems) * RH + 34);
    H += heights.reduce((s, h) => s + h, 0);
    const s = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    let y0 = 10;
    prog.rungs.forEach((r, n) => {
      const g = el('g', {}, s);
      el('text', { x: 4, y: y0 + 12, class: 'adr' }, g, `Nätverk ${n + 1}: ${r.comment}`);
      const y = y0 + 64;
      el('line', { x1: 16, y1: y0 + 26, x2: 16, y2: y0 + heights[n] - 4, class: 'rail' }, g);
      const res = ladSeries(g, r.elems, 16, y, () => plc.run);
      const xc = W - 130;
      const wire = el('line', { x1: res.x, y1: y, x2: xc, y2: y, class: 'w out' }, g);
      con(wire, res.p);
      const coil = el('circle', { cx: xc + 22, cy: y, r: 17, class: 'coil', fill: '#fff' }, g);
      con(coil, () => memVal(r.out));
      el('path', { d: `M ${xc + 14} ${y - 15} Q ${xc + 6} ${y} ${xc + 14} ${y + 15} M ${xc + 30} ${y - 15} Q ${xc + 38} ${y} ${xc + 30} ${y + 15}`, fill: 'none', stroke: '#1d2733', 'stroke-width': 3 }, g);
      el('line', { x1: xc, y1: y, x2: xc + 8, y2: y, class: 'w out' }, g);
      el('text', { x: xc + 22, y: y - 34, class: 'lbl', 'text-anchor': 'middle' }, g, `"${tagName(r.out)}"`);
      el('text', { x: xc + 22, y: y - 21, class: 'adr', 'text-anchor': 'middle' }, g, '%' + r.out);
      el('title', {}, coil, `Spolen skriver svaret till ${tagName(r.out)} (%${r.out})`);
      y0 += heights[n];
    });
    codeEl.appendChild(s);
  }

  // ---- FBD ----
  function node(elems) {
    return elems.length === 1 ? leafOrPar(elems[0]) : { op: '&', kids: elems.map(leafOrPar) };
  }
  function leafOrPar(e) {
    return e.par ? (e.par.length === 1 ? node(e.par[0]) : { op: '>=1', kids: e.par.map(node) }) : { a: e.a, nc: e.nc };
  }
  const depth = (n) => (n.op ? 1 + Math.max(...n.kids.map(depth)) : 0);
  const value = (n) => (n.op === '&' ? n.kids.every(input1) : n.op ? n.kids.some(input1) : memVal(n.a));
  const input1 = (n) => value(n) !== !!n.nc;   // ingången på blocket, med negering

  function renderFBD() {
    const COLW = 110, LEAF = 44;
    const parts = prog.rungs.map((r) => ({ r, n: node(r.elems) }));
    const leaves = (n) => (n.op ? n.kids.reduce((s, k) => s + leaves(k), 0) : 1);
    const maxD = Math.max(...parts.map((p) => depth(p.n)));
    const W = 150 + maxD * COLW + 170;
    const H = parts.reduce((s, p) => s + leaves(p.n) * LEAF + 60, 10);
    const s = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    let y0 = 10;
    for (const [n, { r, n: root }] of parts.entries()) {
      const g = el('g', {}, s);
      el('text', { x: 4, y: y0 + 12, class: 'adr' }, g, `Nätverk ${n + 1}: ${r.comment}`);
      const D = depth(root);
      const colX = (d) => 150 + (d - 1) * COLW;   // block med djup d: de innersta längst till vänster
      let leafY = y0 + 58;
      const draw = (nd) => {
        if (!nd.op) {
          const y = leafY + 12;
          leafY += LEAF;
          el('text', { x: 8, y: y - 4, class: 'lbl' }, g, `"${tagName(nd.a)}"`);
          el('text', { x: 8, y: y + 11, class: 'adr' }, g, '%' + nd.a);
          return { y, x: 112, v: () => memVal(nd.a) };
        }
        const kids = nd.kids.map(draw);
        const bx = colX(depth(nd)) + 20;
        const top = kids[0].y - 18, bot = kids[kids.length - 1].y + 18;
        nd.kids.forEach((k, idx) => {
          const kr = kids[idx];
          const w = el('polyline', { points: `${kr.x},${kr.y} ${bx - (k.nc ? 10 : 0)},${kr.y}`, class: 'w' }, g);
          con(w, kr.v);
          if (k.nc) con(el('circle', { cx: bx - 5, cy: kr.y, r: 5, class: 'neg' }, g), kr.v);
        });
        const box = el('rect', { x: bx, y: top, width: 56, height: bot - top, rx: 3, class: 'fbox' }, g);
        con(box, () => value(nd));
        el('text', { x: bx + 28, y: top + 20, class: 'ftxt', 'text-anchor': 'middle' }, g, nd.op);
        el('title', {}, box, nd.op === '&' ? 'OCH: utgången är 1 när alla ingångar är 1' : 'ELLER: utgången är 1 när minst en ingång är 1');
        return { y: (top + bot) / 2, x: bx + 56, v: () => value(nd) };
      };
      const res = draw(root);
      const ax = 150 + D * COLW + 40;
      const w =el('line', { x1: res.x, y1: res.y, x2: ax - (root.nc ? 10 : 0), y2: res.y, class: 'w' }, g);
      con(w, res.v);
      if (root.nc) con(el('circle', { cx: ax - 5, cy: res.y, r: 5, class: 'neg' }, g), res.v);
      const box = el('rect', { x: ax, y: res.y - 20, width: 44, height: 40, rx: 3, class: 'fbox out' }, g);
      con(box, () => memVal(r.out));
      el('text', { x: ax + 22, y: res.y + 6, class: 'ftxt', 'text-anchor': 'middle' }, g, '=');
      el('text', { x: ax + 22, y: res.y - 38, class: 'lbl', 'text-anchor': 'middle' }, g, `"${tagName(r.out)}"`);
      el('text', { x: ax + 22, y: res.y - 25, class: 'adr', 'text-anchor': 'middle' }, g, '%' + r.out);
      el('title', {}, box, `Skriver svaret till ${tagName(r.out)} (%${r.out})`);
      y0 += leaves(root) * LEAF + 60;
    }
    codeEl.appendChild(s);
  }

  // ---- ST ----
  function stExpr(elems, parent, top) {
    elems.forEach((e, k) => {
      if (k) html('span', 'kw', parent, ' AND ');
      if (e.par) {
        const many = e.par.length > 1;
        if (many && !(top && elems.length === 1)) parent.append('(');
        e.par.forEach((b, j) => { if (j) html('span', 'kw', parent, ' OR '); stExpr(b, parent, false); });
        if (many && !(top && elems.length === 1)) parent.append(')');
      } else {
        if (e.nc) html('span', 'kw', parent, 'NOT ');
        const t = html('span', 'tok', parent, `"${tagName(e.a)}"`);
        t.title = `%${e.a}`;
        con(t, () => memVal(e.a));
      }
    });
  }
  function renderST() {
    const pre = html('pre', 'st', codeEl);
    prog.rungs.forEach((r, n) => {
      if (n) pre.append('\n');
      html('span', 'cm', pre, `// ${r.comment}\n`);
      const t = html('span', 'tok out', pre, `"${tagName(r.out)}"`);
      t.title = `%${r.out}`;
      con(t, () => memVal(r.out));
      pre.append(' := ');
      stExpr(r.elems, pre, true);
      pre.append(';');
      const v = html('span', 'val', pre);
      codeUpd.push(() => { const x = memVal(r.out); v.textContent = x ? 'TRUE' : 'FALSE'; v.classList.toggle('on', x); });
    });
  }

  function renderCode() {
    codeEl.textContent = '';
    codeUpd = [];
    ({ LAD: renderLAD, FBD: renderFBD, ST: renderST })[lang]();
    $('langText').textContent = LANG_TEXT[lang];
    for (const b of document.querySelectorAll('.tab')) {
      b.classList.toggle('active', b.dataset.lang === lang);
      b.setAttribute('aria-selected', b.dataset.lang === lang);
    }
  }

  // ---- Tagglista ----
  // Byggs om när ljudgivarens läge byts, eftersom I0.6 och I0.7 får nya namn.
  let tagRows = [];
  function buildTags() {
    $('tagBody').textContent = '';
    tagRows = Object.keys(TAGS).map((a) => {
      const tr = html('tr', a[0] === 'Q' ? 'out' : '', $('tagBody'));
      tr.dataset.addr = a;
      html('td', '', tr, `"${TAGS[a].name}"`);
      html('td', '', tr, '%' + a);
      html('td', '', tr, TAGS[a].what);
      const b = html('span', 'bit', html('td', '', tr), '0');
      return () => { const v = memVal(a); b.textContent = v ? '1' : '0'; b.classList.toggle('on', v); };
    });
  }

  // ---- Ljudgivarens läge: ljudnivå, tonhöjd eller klapp ----
  // Valknappen och programmen följs åt: läget väljer sitt program och
  // programmet sitt läge.
  function setMicMode(m) {
    mic.mode = m;
    mic.on = [false, false];
    mic.holdT = [0, 0];
    $('micMode').value = m;
    Object.assign(TAGS['I0.6'], MIC_TAGS[m][0]);
    Object.assign(TAGS['I0.7'], MIC_TAGS[m][1]);
    buildTags();
    applyView();
  }

  // ---- Visa: allt eller bara övningen ----
  // Övningen: bara givarna och styrdonen som programmet använder, och samma
  // rader i tagglistan. PLC:n syns alltid hel.
  let viewAll = true;
  function usedAddrs() {
    const s = new Set();
    const walk = (elems) => elems.forEach((e) => (e.par ? e.par.forEach(walk) : s.add(e.a)));
    for (const r of prog.rungs) { walk(r.elems); s.add(r.out); }
    return s;
  }
  function applyView() {
    const used = usedAddrs();
    for (const a in devGroups) devGroups[a].style.display = viewAll || used.has(a) ? '' : 'none';
    unplugged = new Set(viewAll ? [] : IN.filter((a) => !used.has(a)));
    for (const tr of $('tagBody').children) tr.hidden = !viewAll && !used.has(tr.dataset.addr);
    $('btnView').textContent = viewAll ? '👁 Visa: Allt' : '👁 Visa: Övningen';
    $('btnView').setAttribute('aria-pressed', !viewAll);
  }

  // ------------------------------------------------------------------
  // Knappar i toppfältet
  // ------------------------------------------------------------------
  const sel = $('prog');
  PROGRAMS.forEach((p, k) => { const o = html('option', '', sel, p.title); o.value = k; });
  function setProgram(k) {
    prog = PROGRAMS[k];
    sel.value = k;
    plc.piq = {};
    if (prog.mic && prog.mic !== mic.mode) setMicMode(prog.mic);
    $('progText').textContent = prog.text;
    renderCode();
    applyView();
  }
  sel.addEventListener('change', () => setProgram(+sel.value));
  $('micMode').addEventListener('change', () => {
    const m = $('micMode').value;
    setMicMode(m);
    if (prog.mic !== m) setProgram(PROGRAMS.findIndex((p) => p.mic === m));
    else renderCode();
  });
  for (const b of document.querySelectorAll('.tab')) b.addEventListener('click', () => { lang = b.dataset.lang; renderCode(); });

  const pressedBtn = (id, v) => $(id).setAttribute('aria-pressed', v);
  $('btnRun').addEventListener('click', () => {
    plc.run = !plc.run;
    $('btnRun').textContent = plc.run ? 'PLC: RUN' : 'PLC: STOP';
    pressedBtn('btnRun', plc.run);
  });
  $('btnSlow').addEventListener('click', () => {
    plc.slow = !plc.slow;
    plc.phase = -1;
    plc.phaseT = 0;
    pressedBtn('btnSlow', plc.slow);
    setPause(false);
    field.startLatch = field.stopLatch = false;   // knapparna släpps när läget byts
    $('btnPause').hidden = !plc.slow;
  });
  // Paus i slow motion: cykeln står kvar på steget. Tangenten P gör samma sak.
  function setPause(v) {
    plc.paused = v;
    pressedBtn('btnPause', v);
    $('btnPause').textContent = v ? '▶ Fortsätt' : '⏸ Paus';
  }
  $('btnPause').addEventListener('click', () => setPause(!plc.paused));
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'p' || e.key === 'P') && plc.slow && !e.target.closest('select, input, textarea')) setPause(!plc.paused);
  });
  function setGuess(v) {
    document.body.classList.toggle('guess', v);
    pressedBtn('btnGuess', v);
  }
  $('btnGuess').addEventListener('click', () => setGuess(!document.body.classList.contains('guess')));
  $('btnReset').addEventListener('click', () => {
    Object.assign(field, { start: false, startLatch: false, stop: false, stopLatch: false, metal: false, box: false, cyl: 0 });
    plc.piq = {};
  });

  // ------------------------------------------------------------------
  // Flytande kod: kodpanelen som ett fönster ovanpå scenen. Dra i listen
  // för att flytta, i hörnet för att ändra storlek. Läge och plats sparas.
  // ------------------------------------------------------------------
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* t.ex. privat fönster */ } },
  };
  const win = $('codeCard');
  function setFloat(v) {
    document.body.classList.toggle('float', v);
    pressedBtn('btnFloat', v);
    store.set('grunder.float', v ? '1' : '0');
    if (!v) win.removeAttribute('style');
    else placeWin(JSON.parse(store.get('grunder.win') || 'null'));
  }
  // Fönstret ska alltid gå att nå: listen hålls innanför skärmen.
  function placeWin(p) {
    if (!p) return;
    const w = p.w ? Math.min(p.w, innerWidth - 16) : win.offsetWidth;
    win.style.width = w + 'px';
    if (p.h) win.style.height = Math.min(p.h, innerHeight - 16) + 'px';
    win.style.left = Math.max(0, Math.min(p.x, innerWidth - 120)) + 'px';
    win.style.top = Math.max(0, Math.min(p.y, innerHeight - 40)) + 'px';
    win.style.right = 'auto';
  }
  const saveWin = () => store.set('grunder.win', JSON.stringify({ x: win.offsetLeft, y: win.offsetTop, w: win.offsetWidth, h: win.offsetHeight }));
  $('btnFloat').addEventListener('click', () => setFloat(!document.body.classList.contains('float')));
  $('btnDock').addEventListener('click', () => setFloat(false));
  const bar = $('winBar');
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    bar.setPointerCapture(e.pointerId);
    const dx = e.clientX - win.offsetLeft, dy = e.clientY - win.offsetTop;
    const move = (ev) => placeWin({ x: ev.clientX - dx, y: ev.clientY - dy });
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      saveWin();
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
  });
  // Storleken ändras med hörnet (CSS resize). Spara när musen släpps.
  win.addEventListener('pointerup', () => { if (document.body.classList.contains('float')) saveWin(); });
  setFloat(store.get('grunder.float') !== '0');

  viewAll = store.get('grunder.view') !== 'ovning';
  $('btnView').addEventListener('click', () => {
    viewAll = !viewAll;
    store.set('grunder.view', viewAll ? 'allt' : 'ovning');
    applyView();
  });

  // ------------------------------------------------------------------
  // Loopen
  // ------------------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(now - last, 100);
    last = now;
    micStep(dt);
    plcStep(dt);
    // Cylindern tar knappt en sekund ut eller in. Motorn varvar upp på 0,3 s.
    const target = plc.out['Q0.3'] ? 1 : 0;
    field.cyl += Math.sign(target - field.cyl) * Math.min(Math.abs(target - field.cyl), dt / 900);
    field.motor += ((plc.out['Q0.2'] ? 1 : 0) - field.motor) * Math.min(1, dt / 300);
    field.angle = (field.angle + field.motor * dt * 0.5) % 360;
    field.belt = (field.belt + field.motor * dt * 0.06) % 22;
    for (const f of upd) f();
    for (const f of codeUpd) f();
    for (const f of tagRows) f();
    requestAnimationFrame(frame);
  }

  setMicMode('niva');
  setProgram(0);
  requestAnimationFrame(frame);
})();
