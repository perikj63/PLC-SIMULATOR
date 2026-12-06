// Kopplar ihop allt: anläggningen, PLC:n (cykel med processavbild),
// programeditorn, manöverpanelen och bevakningstabellen.
(function () {
  'use strict';

  // Kort som visas i ett eget fönster (kortets id -> fönstret). Där letar $
  // också, så att koden hittar editorn och tabellen var de än är.
  const floats = new Map();
  const $ = (id) => {
    let e = document.getElementById(id);
    if (!e) for (const w of floats.values()) if ((e = w.document.getElementById(id))) break;
    return e;
  };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* t.ex. privat fönster */ } },
  };

  const plant = new Plant();
  // Som när maskinen slås på: säkerhetskretsen är bruten och måste återställas
  // med ÅTERSTÄLLNING SÄKERHET. Det går först när ett PLC-program är nedladdat.
  plant.safetyOk = false;
  const BASE_CODE = EXAMPLES.find((ex) => ex.base).code;
  const view = new PlantView($('plant'), plant);
  new SvgZoom($('plant'));   // zooma och dra i ritningen
  // Knappen Paletter: dölj paletterna, så att stoppen och givarna under dem syns.
  // Paletternas kontur och nummer syns fortfarande. Valet sparas i webbläsaren.
  {
    const tools = document.createElement('div');
    tools.className = 'plant-tools';
    const b = document.createElement('button');
    b.type = 'button';
    b.title = 'Dölj paletterna, så att stoppen och givarna under dem syns. Konturen visar var paletten är.';
    const set = (hide) => {
      $('plant').classList.toggle('pallets-hidden', hide);
      b.setAttribute('aria-pressed', String(hide));
      b.textContent = hide ? '▢ Visa paletterna' : '▣ Dölj paletterna';
      store.set('plant.palletsHidden', hide ? '1' : '0');
    };
    b.addEventListener('click', () => set(!$('plant').classList.contains('pallets-hidden')));
    tools.appendChild(b);
    $('plant').parentNode.appendChild(tools);
    set(store.get('plant.palletsHidden') === '1');
  }
  // Detaljbild av ett stopp från sidan, ritad från CAD-modellen.
  if (window.STOP_CAD) view.detail = new StopDetail(view, $('plant').parentNode);

  // ------------------------------------------------------------------
  // PLC:n. En cykel: läs ingångar till processavbilden (PII), kör
  // programmet, skriv utgångarna (PIQ) till anläggningen.
  // ------------------------------------------------------------------
  const plc = {
    run: false,
    rt: null,          // nedladdat program
    error: null,
    pii: {}, piq: {}, mem: {},
    cycles: 0,
    cycleMs: 20,
    lastScan: -Infinity,
  };
  plc.io = {
    read: (a) => !!(a[0] === 'I' ? plc.pii : a[0] === 'Q' ? plc.piq : plc.mem)[a],
    write: (a, v) => { (a[0] === 'Q' ? plc.piq : plc.mem)[a] = v; },
  };

  let simTime = 0;     // simulerad tid i ms
  let simSpeed = 1;

  // Manöverpanelen skriver knapparna till minnesbitar i PLC:n och läser
  // lamporna därifrån. ÅTERSTÄLLNING SÄKERHET och nödstoppet hör till
  // säkerhetskretsen och går direkt till anläggningen.
  // flowFwd, flowBack: pilarna i Val av flöde på HMI:n.
  const hmi = { start: false, stop: false, hold: false, home: false, ack: false, auto: true, bypass: false, flowFwd: false, flowBack: false };
  const HMI_IN = {
    start: 'M10.0', stop: 'M10.1', hold: 'M10.2', home: 'M10.3', ack: 'M10.4', auto: 'M10.5', bypass: 'M10.6',
    flowFwd: 'M11.0', flowBack: 'M11.1',
  };
  const LAMPS = {
    pbStart: 'M20.0', pbStop: 'M20.1', pbHome: 'M20.2', pbAck: 'M20.3', pbHold: 'M20.4',
    towerRed: 'M21.0', towerYellow: 'M21.1', towerGreen: 'M21.2',
  };

  // ------------------------------------------------------------------
  // Manuell körning, som HMI-sidan "Manuell" i cellen. I DRIFTMODE MAN styr
  // den här delen utgångarna till Transportör 1 i stället för elevens
  // program, med förreglingar. Det motsvarar standardprogrammet i cellen.
  // ------------------------------------------------------------------
  const LAY = PLANT_LAYOUT;
  const indexesDown = () => LAY.INDEXES.every((d) => plc.pii[d.sDown]);
  const beltStill = () => !plc.pii[LAY.DRIVE.running];
  // Transportör 2. Cylindrarna är dubbelverkande och står kvar där de är när
  // knappen släpps, så de behöver inte vara bistabila. Bandet går inte när en
  // indexering eller spänningspiggarna är TILL.
  const L2 = TRP2_LAYOUT;
  const trp2Free = () => L2.CYLS.filter((c) => c.kind === 'index' || c.kind === 'pin').every((c) => plc.pii[c.sFrom[0]]);
  // Varje rad hör till en station (station) och har ett kort namn (short)
  // inom stationen. Transportören själv har station null och ligger överst.
  const stationOf = (name) => (name.match(/^\S+ \d+/) || [name])[0];
  const shortOf = (name) => name.slice(stationOf(name).length).trim();
  const MANUAL_TRP2 = [
    { conveyor: 'Transportör 2', station: null, name: 'TRANSPORTÖR 2', left: { text: 'Back', q: L2.DRIVE2.back, done: L2.DRIVE2.running, doneText: 'Igång' },
      right: { text: 'Fram', q: L2.DRIVE2.fwd, done: L2.DRIVE2.running, doneText: 'Igång' },
      able: trp2Free, why: 'indexeringarna och piggarna måste vara FRÅN' },
  ].concat(L2.CYLS.map((c) => ({
    conveyor: 'Transportör 2', station: stationOf(c.name), short: shortOf(c.name),
    name: c.name.toUpperCase(),
    left: { text: 'Från', q: c.from, done: c.sFrom[0] },
    right: { text: 'Till', q: c.to, done: c.sTo[0] },
  }))).concat(L2.ROBOTS2.map((r) => ({
    // Robot 4 och 5 lägger cellerna på bandet vid Inmatning 2.
    conveyor: 'Transportör 2', station: 'Inmatning 2', short: r.name + ' arbeta',
    name: `${r.name.toUpperCase()} ARBETA`, right: { text: 'Kör', q: r.enable, doneText: 'Arbetar', latch: true },
  })));
  const MANUAL = [
    { conveyor: 'Transportör 1', station: null, name: 'TRANSPORTÖR 1', left: { text: 'Back', q: LAY.DRIVE.back, done: LAY.DRIVE.running, doneText: 'Igång' },
      right: { text: 'Fram', q: LAY.DRIVE.fwd, done: LAY.DRIVE.running, doneText: 'Igång' },
      able: indexesDown, why: 'indexeringarna måste vara nere' },
  // latch: bistabil. Ett klick slår till, nästa klick slår från. Det finns
  // inte i cellen, men med en mus går det bara att hålla in en knapp i taget,
  // och för att köra en palett förbi ett stopp måste stoppet vara nere
  // medan bandet går. Bandet och indexeringarna går bara medan knappen hålls in.
  ].concat(LAY.STOPS.map((s) => ({
    conveyor: 'Transportör 1', station: stationOf(s.name),
    short: (/stopp/.test(shortOf(s.name)) ? shortOf(s.name) : shortOf(s.name) + ' stopp') + ' fram',
    name: `${s.name.toUpperCase()} FRAM`, right: { text: 'Ner', q: s.valve, doneText: 'Nere', latch: true },
  }))).concat(LAY.STOPS_BACK.map((s) => ({
    conveyor: 'Transportör 1', station: stationOf(s.name), short: shortOf(s.name),
    name: s.name.toUpperCase(), left: { text: 'Ner', q: s.valve, doneText: 'Nere', latch: true },
  }))).concat(LAY.INDEXES.map((d) => ({
    conveyor: 'Transportör 1', station: stationOf(d.name), short: shortOf(d.name),
    name: d.name.toUpperCase(),
    left: { text: 'Från', q: d.down, done: d.sDown },
    right: { text: 'Till', q: d.up, done: d.sUp },
    able: beltStill, why: 'bandet måste stå still',
  }))).concat(LAY.INDEXES.map((d) => ({
    conveyor: 'Transportör 1', station: stationOf(d.name), short: d.robot + ' arbeta',
    name: `${d.robot.toUpperCase()} ARBETA`, right: { text: 'Kör', q: d.enable, doneText: 'Arbetar', latch: true },
  }))).concat(MANUAL_TRP2);
  const manualHeld = new Set();   // utgångar vars pilknapp hålls in
  const manualQ = new Set();      // alla utgångar som manuellsidan styr
  for (const m of MANUAL) for (const side of [m.left, m.right]) if (side) manualQ.add(side.q);

  function applyManual() {
    // Bara Admin1 får handköra. Loggar man ut släpps alla knappar.
    if (!hmiScreen.admin && manualHeld.size) releaseManual();
    for (const q of manualQ) plc.piq[q] = false;
    for (const m of MANUAL) {
      // Nyckelbrytaren MANUELL UTAN FÖRREGLING tar bort förreglingarna.
      const ok = hmi.bypass || !m.able || m.able();
      for (const side of [m.left, m.right]) if (side && ok && manualHeld.has(side.q)) plc.piq[side.q] = true;
    }
  }

  // ------------------------------------------------------------------
  // Standardprogrammet för Transportör 2 (steg B, js/trp2auto.js). Det kör
  // TRP2 när elevens program inte skriver till någon av TRP2:s utgångar.
  // Körs Transportör 1 och 2 tillsammans hämtar Robot 2 cellerna vid
  // Utmatning 2. Styr programmet bara TRP2 (exempel 6) tar Robot 2 cellen
  // där och den försvinner, och Transportör 1 tar cellerna ur magasinen.
  // ------------------------------------------------------------------
  const trp2Auto = new Trp2Auto(LAY.DRIVE);
  let trp2Builtin = true;
  function chooseTrp2(src) {
    const w = Trp2Auto.writes(src, IO_TAGS);
    trp2Builtin = !w.trp2;
    plant.cellFeed = w.trp2 && !w.trp1 ? 'mag' : 'trp2';
    trp2Auto.reset();
  }

  function scan() {
    for (const k in HMI_IN) plc.mem[HMI_IN[k]] = hmi[k];
    // Larmlistan på HMI:n (ProDiag i cellen): finns det larm, och är något okvitterat?
    const larm = hmiScreen.alarms.filter((a) => a.def.kind === 'Larm');
    plc.mem['M23.0'] = larm.length > 0;
    plc.mem['M23.1'] = larm.some((a) => !a.acked);
    plc.pii = plant.inputs();
    try {
      plc.rt.scan(plc.io, simTime);
      if (trp2Builtin && hmi.auto) trp2Auto.scan(plc.pii, plc.piq, { kor: hmiScreen.running, home: hmi.home, t: simTime });
      if (!hmi.auto) applyManual();
      plc.cycles++;
    } catch (e) {
      plcFault(e);
    }
    plc.lastScan = simTime;
  }

  function setRun(on) {
    if (on && !plc.rt) {
      showMsg('err', 'Ladda ner ett program till PLC:n först.');
      return;
    }
    plc.run = on;
    if (on) plc.error = null;
    if (!on) { plc.piq = {}; releaseManual(); }   // i STOP är alla utgångar 0
    updatePlcBar();
  }

  function plcFault(e) {
    plc.run = false;
    plc.piq = {};
    releaseManual();
    plc.error = e.message;
    showMsg('err', `PLC:n gick till STOP: ${e.message}${e.line ? ` (rad ${e.line})` : ''}`, e.line);
    updatePlcBar();
  }

  function updatePlcBar() {
    const led = $('plcLed');
    led.className = 'state-led ' + (plc.error ? 'fault' : plc.run ? 'run' : 'stop');
    $('plcState').textContent = plc.error ? 'FEL' : plc.run ? 'RUN' : 'STOP';
    $('btnRun').classList.toggle('active', plc.run);
    $('btnStop').classList.toggle('active', !plc.run);
    // Vilket program som finns i PLC:n. Är editorns program ett annat syns det.
    const ex = EXAMPLES.find((x) => x.code === downloadedCode);
    const name = !downloadedCode ? '' : ex ? (ex.base ? 'Grundprogram' : ex.title) : (fileName || 'eget program');
    const differs = !!downloadedCode && code.value !== downloadedCode;
    // Namnet står i brickan i sidhuvudet, här bara om editorn har ett annat.
    $('plcProg').textContent = differs ? 'Editorns program är inte nedladdat' : '';
    $('plcProg').classList.toggle('differs', differs);
    $('plcProg').title = differs ? 'Programmet i editorn är inte nedladdat. Tryck Ladda ner till PLC (Ctrl+Enter).' : '';
    // Kort namn i brickan ("4. Hela flödet"), hela namnet när musen är över.
    $('ovnProg').textContent = name ? name.split(':')[0] : 'Inget program i PLC:n';
    $('ovnProg').title = name ? 'I PLC:n: ' + name + (differs ? ' (editorns program är inte nedladdat)' : '') : '';
    $('ovnProg').classList.toggle('differs', differs);
  }

  // ------------------------------------------------------------------
  // Simuleringsloop: anläggningen i 10 ms-steg, PLC-cykel var 20 ms.
  // ------------------------------------------------------------------
  const DT = 10;
  let last = performance.now();
  let acc = 0;
  let lastWatch = 0;

  function frame(now) {
    acc += Math.min(now - last, 200) * simSpeed;
    last = now;
    while (acc >= DT) {
      acc -= DT;
      simTime += DT;
      if (plc.run && simTime - plc.lastScan >= plc.cycleMs) scan();
      plant.step(DT, plc.run ? plc.piq : {});
    }
    view.render();
    hmiScreen.update();
    sound.update(plant);
    // Lamporna är utgångar i cellen: i STOP (MASKIN FRÅN) är de släckta,
    // fast minnesbitarna står kvar. Lamptestet tänder dem ändå.
    for (const id in LAMPS) $(id).classList.toggle('lit', hmiScreen.lampTest || (plc.run && !!plc.mem[LAMPS[id]]));
    // ÅTERSTÄLLNING SÄKERHET blinkar blått när säkerhetskretsen behöver
    // återställas, men först när maskinen är till (PLC:n i RUN).
    // Också när en servicedörr är stängd men inte återställd.
    const doorReset = PLANT_GUARDS.some((g) => g.kind === 'door' && !plant.guards[g.id].ok && !plant.guards[g.id].open);
    $('pbSafety').classList.toggle('blink', (!plant.safetyOk || doorReset) && plc.run);
    if (now - lastWatch > 100) {
      lastWatch = now;
      updateWatch();
      if (liveDiagram) liveDiagram(plc.run && downloadedCode === diagramCode ? plc.rt : null);
      updateManual();
      if (tipToken && !tip.hidden) showTip();   // värdet i rutan följer med
      $('plcInfo').textContent = plc.run ? `cykel ${plc.cycleMs} ms · ${plc.cycles} cykler` : '';
    }
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------
  // Editor
  // ------------------------------------------------------------------
  const code = $('code');
  const gutter = $('gutter');
  let errorLine = 0;
  // Fönstret som editorn finns i just nu: huvudfönstret eller ett eget fönster.
  // Rutor och filväljare ska öppnas där eleven är.
  const codeWin = () => code.ownerDocument.defaultView;

  function updateGutter() {
    const n = code.value.split('\n').length;
    let s = '';
    for (let i = 1; i <= n; i++) s += (i === errorLine ? `<b>${i}</b>` : i) + '\n';
    gutter.innerHTML = s;
    gutter.scrollTop = code.scrollTop;
  }

  function showMsg(kind, text, line) {
    const m = $('msg');
    m.className = 'msg ' + kind;
    m.textContent = text;
    errorLine = kind === 'err' ? line || 0 : 0;
    m.onclick = errorLine ? () => gotoLine(errorLine) : null;
    m.style.cursor = errorLine ? 'pointer' : '';
    updateGutter();
  }

  function gotoLine(line) {
    const lines = code.value.split('\n');
    let pos = 0;
    for (let i = 0; i < line - 1; i++) pos += lines[i].length + 1;
    code.focus();
    code.setSelectionRange(pos, pos + (lines[line - 1] || '').length);
    const lh = parseFloat(codeWin().getComputedStyle(code).lineHeight) || 18;
    code.scrollTop = Math.max(0, (line - 4) * lh);
  }

  // Lägg ett program i PLC:n. Som en nedladdning i TIA (STOP, sedan RUN):
  // utgångar och merkers börjar från 0. Annars blir lampor och ventiler som
  // det förra programmet satte kvar, om det nya programmet inte skriver dem.
  function loadPlc(src) {
    const compiled = ST.compile(src, IO_TAGS, IO_HW);
    plc.rt = new ST.Runtime(compiled);
    plc.piq = {};
    plc.mem = {};
    releaseManual();
    downloadedCode = src;
    chooseTrp2(src);
    plc.error = null;
    buildWatch();
    return compiled;
  }

  // Rensa PLC: grundprogrammet tillbaka i PLC:n, som när simulatorn startar.
  // Programmet i editorn finns kvar. Maskinen står kvar till eller från.
  $('btnClearPlc').addEventListener('click', () => {
    if (!codeWin().confirm('Rensa PLC:n? Programmet i PLC:n ersätts med grundprogrammet, som bara styr lamporna. Programmet i editorn finns kvar.')) return;
    loadPlc(BASE_CODE);
    updatePlcBar();
    showMsg('info', 'PLC:n är rensad: grundprogrammet är inladdat. Välj ett program och tryck Ladda ner till PLC för att köra linen.');
  });

  function download() {
    try {
      const compiled = loadPlc(code.value);
      const wasRunning = plc.run;
      setRun(true);
      showMsg('ok', `Programmet är nedladdat (${compiled.lines} rader). PLC:n är i RUN${wasRunning ? '' : ' (startad)'}.`);
    } catch (e) {
      if (!(e instanceof ST.StError)) throw e;
      showMsg('err', `Rad ${e.line}: ${e.message}`, e.line);
    }
  }

  // ------------------------------------------------------------------
  // Visa programmet som ST, FBD eller LAD. FBD och LAD ritas från ST-koden.
  // ------------------------------------------------------------------
  let lang = 'ST';
  let downloadedCode = null;   // koden som finns i PLC:n
  let diagramCode = null;      // koden som ritningen är gjord från
  let liveDiagram = null;      // färgar ritningen efter värdena i PLC:n

  function drawDiagram() {
    liveDiagram = null;
    try {
      const compiled = ST.compile(code.value, IO_TAGS, IO_HW);
      liveDiagram = Diagram.render($('diagram'), compiled, lang, code.value);
      diagramCode = code.value;
    } catch (e) {
      if (!(e instanceof ST.StError)) throw e;
      $('diagram').textContent = 'Programmet går inte att rita förrän felet är rättat i ST.';
      showMsg('err', `Rad ${e.line}: ${e.message}`, e.line);
    }
  }

  function setLang(l) {
    lang = l;
    store.set('plcsim.lang', l);
    for (const b of $('codeCard').querySelectorAll('.lang button')) b.classList.toggle('active', b.dataset.lang === l);
    $('langName').textContent = { ST: 'Structured Text', FBD: 'Funktionsplan (FBD)', LAD: 'Ladder (LAD)' }[l];
    $('codeCard').querySelector('.editor').hidden = l !== 'ST';
    $('diagramWrap').hidden = l === 'ST';
    if (l === 'ST') liveDiagram = null;
    else drawDiagram();
  }
  for (const b of document.querySelectorAll('.lang button')) b.addEventListener('click', () => setLang(b.dataset.lang));

  // ------------------------------------------------------------------
  // Spara och öppna program som filer (.scl), t.ex. i elevens OneDrive.
  // Edge och Chrome låter eleven välja mapp och spara om till samma fil.
  // Andra webbläsare laddar ner filen i stället.
  // ------------------------------------------------------------------
  let fileHandle = null;    // filen som programmet senast sparades till eller öppnades från
  let fileName = '';
  let dirty = false;        // ändrat sedan det sparades
  const FILE_TYPES = [{ description: 'Structured Text (SCL)', accept: { 'text/plain': ['.scl', '.st', '.txt'] } }];

  function updateFileName() {
    $('fileName').textContent = fileName ? fileName + (dirty ? ' (inte sparat)' : '') : '';
  }

  function setFile(handle, name) {
    fileHandle = handle;
    fileName = name;
    updatePlcBar();
    dirty = false;
    store.set('plcsim.file', name);
    updateFileName();
  }

  async function saveFile() {
    try {
      if (codeWin().showSaveFilePicker) {
        const handle = fileHandle || await codeWin().showSaveFilePicker({ suggestedName: fileName || 'program.scl', types: FILE_TYPES });
        const w = await handle.createWritable();
        await w.write(code.value);
        await w.close();
        setFile(handle, handle.name);
      } else {
        const name = fileName || 'program.scl';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([code.value], { type: 'text/plain' }));
        a.download = name;
        a.click();
        URL.revokeObjectURL(a.href);
        setFile(null, name);
      }
      showMsg('ok', `Programmet är sparat i ${fileName}.`);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('err', `Kunde inte spara: ${e.message}`);
    }
  }

  function loadText(text, handle, name) {
    if (code.value.trim() && dirty && !codeWin().confirm('Programmet i editorn är inte sparat. Öppna ändå?')) return;
    code.value = text;
    store.set('plcsim.code.trp1', code.value);
    setFile(handle, name);
    setExample('');   // en egen fil, inget av de färdiga programmen
    updateGutter();
    showMsg('info', `${name} är öppnat. Tryck Ladda ner till PLC (Ctrl+Enter).`);
    if (lang !== 'ST') drawDiagram();
  }

  async function openFile() {
    if (!codeWin().showOpenFilePicker) { $('fileInput').click(); return; }
    try {
      const [handle] = await codeWin().showOpenFilePicker({ types: FILE_TYPES });
      loadText(await (await handle.getFile()).text(), handle, handle.name);
    } catch (e) {
      if (e.name !== 'AbortError') showMsg('err', `Kunde inte öppna: ${e.message}`);
    }
  }

  $('fileInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) loadText(await f.text(), null, f.name);
  });
  $('btnOpen').addEventListener('click', openFile);
  $('btnSave').addEventListener('click', saveFile);
  // Ctrl+S. Läggs också på de egna fönstren.
  const onSaveKey = (e) => {
    if (e.key.toLowerCase() === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveFile(); }
  };
  document.addEventListener('keydown', onSaveKey);

  code.addEventListener('input', () => {
    updateGutter();
    store.set('plcsim.code.trp1', code.value);
    if (!dirty) { dirty = true; updateFileName(); }
    updatePlcBar();
  });
  code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; hideTip(); });

  // ------------------------------------------------------------------
  // Musen över en variabel i editorn: visa vad den är och vilket värde den
  // har just nu. Editorn har fast teckenbredd, så ordet under musen kan
  // räknas ut från rad och kolumn.
  // ------------------------------------------------------------------
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  let tipToken = null;
  let charW = 0;
  let hoverCache = { src: null, compiled: null };

  const FB_HELP = {
    TON: 'Tillslagsfördröjning: Q blir 1 när IN har varit 1 i tiden PT',
    TOF: 'Frånslagsfördröjning: Q är kvar 1 i tiden PT efter att IN blivit 0',
    TP: 'Puls: Q är 1 i exakt tiden PT efter att IN blivit 1',
    R_TRIG: 'Positiv flank: Q är 1 i en enda cykel när CLK går från 0 till 1',
    F_TRIG: 'Negativ flank: Q är 1 i en enda cykel när CLK går från 1 till 0',
    CTU: 'Räknare upp: CV ökar med 1 vid varje flank på CU, Q = CV >= PV',
    CTD: 'Räknare ner: CV minskar med 1 vid varje flank på CD, Q = CV <= 0',
  };
  const FIELD_HELP = { Q: 'utgång', ET: 'tid som gått', IN: 'ingång', PT: 'inställd tid', CLK: 'ingång', CV: 'räknarvärde', PV: 'gränsvärde', CU: 'räkna upp', CD: 'räkna ner', R: 'nollställ', LD: 'ladda PV' };

  function measureChar() {
    const s = document.createElement('span');
    s.textContent = 'M'.repeat(40);
    s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font:' + codeWin().getComputedStyle(code).font;
    code.ownerDocument.body.appendChild(s);
    charW = s.getBoundingClientRect().width / 40;
    s.remove();
  }

  // Ordet i rad/kolumn: tagg inom citattecken, adress eller namn (med .fält).
  function tokenAt(lineText, col) {
    const cmt = lineText.replace(/"[^"]*"/g, (m) => ' '.repeat(m.length)).indexOf('//');
    if (cmt >= 0 && col >= cmt) return null;
    const res = [/"([^"\n]*)"/g, /%[IQM]\d+\.\d+/gi, /#?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?/g];
    for (const re of res) {
      let m;
      while ((m = re.exec(lineText))) {
        if (col >= m.index && col < m.index + m[0].length) return m[0];
      }
    }
    return null;
  }

  function compiledForHover() {
    if (hoverCache.src !== code.value) {
      hoverCache.src = code.value;
      try { hoverCache.compiled = ST.compile(code.value, IO_TAGS, IO_HW); } catch (e) { hoverCache.compiled = null; }
    }
    return hoverCache.compiled;
  }

  const live = () => plc.rt && plc.run && downloadedCode === code.value;
  const ioValue = (addr) => ST.formatValue('BOOL', !!(addr[0] === 'I' ? plc.pii : addr[0] === 'Q' ? plc.piq : plc.mem)[addr]);

  // Texten i rutan: [rubrik, rader...]
  function describe(tok) {
    const now = plc.rt ? (plc.run ? 'nu' : 'senast (PLC:n i STOP)') : null;
    const tagLines = (t) => {
      const kind = { I: 'Ingång', Q: 'Utgång', M: 'Minnesbit' }[t.addr[0]];
      const out = [[`"${t.name}"`, `%${t.addr} · Bool · ${kind}`], t.comment];
      if (now) out.push(`Värde ${now}: ${ioValue(t.addr)}`);
      return out;
    };
    if (tok[0] === '"') {
      const name = tok.slice(1, -1);
      const t = IO_TAGS.find((x) => x.name.toUpperCase() === name.toUpperCase());
      return t ? tagLines(t) : [[tok, 'Okänd tagg'], 'Finns inte i tagglistan.'];
    }
    if (tok[0] === '%') {
      const a = tok.slice(1).toUpperCase();
      const t = IO_TAGS.find((x) => x.addr === a);
      if (t) return tagLines(t);
      return [[tok, 'Adress utan tagg'], now ? `Värde ${now}: ${ioValue(a)}` : ''];
    }
    const name = tok.replace(/^#/, '');
    const up = name.toUpperCase();
    if (FB_HELP[up]) return [[up, 'Funktionsblock'], FB_HELP[up]];
    const t = IO_TAGS.find((x) => x.name.toUpperCase() === up);
    if (t) return tagLines(t);
    const c = compiledForHover();
    if (!c) return null;
    const [base, field] = up.split('.');
    const d = c.decls.find((x) => x.name.toUpperCase() === base);
    if (!d) return null;
    const srcLine = code.value.split('\n')[d.line - 1] || '';
    const note = (srcLine.split('//')[1] || '').trim();
    const val = live() ? plc.rt.locals[base] : undefined;
    if (d.type in ST.FB_TYPES) {
      const def = ST.FB_TYPES[d.type];
      if (field && (def.in[field] || def.out[field])) {
        const ty = def.in[field] || def.out[field];
        const out = [[`${d.name}.${field}`, `${ty} · ${FIELD_HELP[field] || ''} i ${d.type}`]];
        if (val) out.push(`Värde nu: ${ST.formatValue(ty, val[field])}`);
        return out;
      }
      const out = [[d.name, `Lokal · ${d.type}`], FB_HELP[d.type]];
      if (note) out.push(note);
      if (val) out.push(Object.keys(def.out).map((o) => `${o} = ${ST.formatValue(def.out[o], val[o])}`).join(' · '));
      return out;
    }
    const out = [[d.name, `Lokal variabel · ${d.type}`]];
    if (note) out.push(note);
    out.push(val !== undefined ? `Värde nu: ${ST.formatValue(d.type, val)}` : 'Värdet syns när programmet är nedladdat och PLC:n kör.');
    return out;
  }

  function showTip(x, y) {
    const lines = describe(tipToken);
    if (!lines) { hideTip(); return; }
    tip.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'tip-head';
    head.innerHTML = '<b></b> <span></span>';
    head.firstChild.textContent = lines[0][0];
    head.lastChild.textContent = lines[0][1];
    tip.appendChild(head);
    for (const l of lines.slice(1)) {
      if (!l) continue;
      const d = document.createElement('div');
      d.textContent = l;
      if (l.startsWith('Värde') || l.includes(' = ')) d.className = 'tip-val';
      tip.appendChild(d);
    }
    // Rutan ska ligga i samma fönster som editorn.
    if (tip.ownerDocument !== code.ownerDocument) code.ownerDocument.body.appendChild(tip);
    tip.hidden = false;
    if (x !== undefined) {
      tip.style.left = Math.min(x + 14, codeWin().innerWidth - tip.offsetWidth - 8) + 'px';
      tip.style.top = (y + 18) + 'px';
    }
  }

  function hideTip() { tip.hidden = true; tipToken = null; }

  // Ordet under en punkt i editorn (fönsterkoordinater).
  function tokenAtPoint(clientX, clientY) {
    if (!charW) measureChar();
    const r = code.getBoundingClientRect();
    const cs = codeWin().getComputedStyle(code);
    const lh = parseFloat(cs.lineHeight) || 18;
    const x = clientX - r.left - parseFloat(cs.paddingLeft) + code.scrollLeft;
    const y = clientY - r.top - parseFloat(cs.paddingTop) + code.scrollTop;
    const line = Math.floor(y / lh), col = Math.floor(x / charW);
    const text = code.value.split('\n')[line];
    return text !== undefined && x >= 0 ? tokenAt(text, col) : null;
  }

  code.addEventListener('mousemove', (e) => {
    const tok = tokenAtPoint(e.clientX, e.clientY);
    if (!tok) { hideTip(); return; }
    tipToken = tok;
    showTip(e.clientX, e.clientY);
  });
  code.addEventListener('mouseleave', hideTip);
  code.addEventListener('input', hideTip);
  window.addEventListener('resize', () => { charW = 0; });
  code.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = code.selectionStart;
      code.setRangeText('    ', s, code.selectionEnd, 'end');
      updateGutter();
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      download();
    }
  });

  const exSel = $('examples');
  exSel.innerHTML = '<option value="">Välj PLC-program…</option>' +
    EXAMPLES.map((ex, i) => `<option value="${i}">${ex.title}</option>`).join('');
  // Det valda programmet står kvar i rutan, så att man ser vilket det är.
  // Rutan töms (Välj PLC-program…) när man öppnar en fil, loggar in eller
  // slår till maskinen på nytt.
  let exChosen = '';
  const setExample = (v) => { exChosen = v; exSel.value = v; };
  // Väljer man samma program igen ändras inte rutan, och då kommer ingen
  // change-händelse. Därför står rutan på "Välj PLC-program…" medan den är
  // öppen, och visar det valda programmet igen när man lämnar den.
  exSel.addEventListener('focus', () => { exSel.value = ''; });
  exSel.addEventListener('blur', () => { if (exSel.value === '') exSel.value = exChosen; });
  exSel.addEventListener('change', () => {
    const ex = EXAMPLES[+exSel.value];
    exSel.blur();   // nästa gång rutan öppnas kommer focus igen
    if (!ex || exSel.value === '') { exSel.value = exChosen; return; }
    if (code.value.trim() && code.value !== ex.code && !codeWin().confirm(`Ersätta programmet i editorn med "${ex.title}"?`)) { exSel.value = exChosen; return; }
    setExample(exSel.value);
    code.value = ex.code;
    store.set('plcsim.code.trp1', code.value);
    setFile(null, '');   // nästa Spara frågar efter ett nytt filnamn
    showMsg('info', `"${ex.title}" är inläst. Tryck Ladda ner till PLC (Ctrl+Enter).`);
    if (lang !== 'ST') drawDiagram();
  });

  $('btnDownload').addEventListener('click', download);

  // Musen över Ladda ner: en bild som visar vad som händer, datorn som
  // skickar programmet via Ethernetkabeln till PLC:n.
  const dlTip = $('dlTip');
  const showDlTip = () => {
    const r = $('btnDownload').getBoundingClientRect();
    if (dlTip.ownerDocument !== code.ownerDocument) code.ownerDocument.body.appendChild(dlTip);
    dlTip.hidden = false;
    const w = dlTip.offsetWidth;
    dlTip.style.left = Math.max(8, Math.min(r.right - w, codeWin().innerWidth - w - 8)) + 'px';
    dlTip.style.top = (r.bottom + 8) + 'px';
  };
  $('btnDownload').addEventListener('mouseenter', showDlTip);
  $('btnDownload').addEventListener('focus', showDlTip);
  for (const ev of ['mouseleave', 'blur', 'click']) $('btnDownload').addEventListener(ev, () => { dlTip.hidden = true; });
  $('btnRun').addEventListener('click', () => setRun(true));
  $('btnStop').addEventListener('click', () => setRun(false));
  // Simuleringshastigheten gäller allt: band, robotar, timrar och PLC-cykeln.
  $('simSpeed').addEventListener('change', (e) => { simSpeed = +e.target.value; store.set('plcsim.speed', e.target.value); });
  const savedSpeed = store.get('plcsim.speed');
  if (savedSpeed && [...$('simSpeed').options].some((o) => o.value === savedSpeed)) {
    $('simSpeed').value = savedSpeed;
    simSpeed = +savedSpeed;
  }

  // Ljud: av från början. Webbläsaren spelar ljud först efter ett klick, så
  // har eleven slagit på det förut startar det vid första klicket på sidan.
  const sound = new Sound();
  const showSound = (on) => {
    $('btnSound').textContent = on ? '🔊 Ljud' : '🔇 Ljud';
    $('btnSound').setAttribute('aria-pressed', on);
    $('btnSound').classList.toggle('active', on);
  };
  $('btnSound').addEventListener('click', () => {
    const on = !sound.on;
    sound.enable(on);
    showSound(on);
    store.set('plcsim.sound', on ? '1' : '0');
  });
  if (store.get('plcsim.sound') === '1') {
    showSound(true);
    document.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#btnSound')) return;   // knappen slår av i stället
      if (sound.on && !sound.ctx) sound.enable(true);
    }, { once: true });
    sound.on = true;
  }
  // En gemensam ljudnivå för band och robotar. Sparas till nästa gång.
  {
    const s = $('soundVol');
    const saved = store.get('plcsim.volume');
    if (saved !== null && !isNaN(+saved)) s.value = saved;
    const apply = () => { sound.setVolume(s.value / 100); s.title = `Ljudnivå för band och robotar ${s.value} %`; };
    apply();
    s.addEventListener('input', () => { apply(); store.set('plcsim.volume', s.value); });
  }
  // Dold flik: simuleringen står, så ljudet ska inte heller låta.
  document.addEventListener('visibilitychange', () => {
    if (sound.on) sound.pause(document.hidden);
  });

  // ------------------------------------------------------------------
  // Bevakningstabell: alla taggar, minnesbitar som används och lokala variabler.
  // ------------------------------------------------------------------
  const watchBody = $('watchBody');
  let watchRows = [];
  let localsNow = [];

  // Vad bevakningstabellen visar väljs i Inställningar: vilka delar av
  // cellen, och om bara taggar som programmet i PLC:n använder ska synas.
  const WATCH_GROUPS = [
    ['trp1', 'Transportör 1 (+TRP1, +MNT1, +UC1)'], ['trp2', 'Transportör 2 (+TRP2)'], ['trp3', 'Transportör 3 (+TRP3)'],
    ['rob', 'Robotar (+ROB1–5)'], ['mag', 'Magasin 3 och 4'], ['panel', 'Manöverpanel, HMI och ljuspelare (%M)'],
    ['mem', 'Övriga minnesbitar (%M)'], ['locals', 'Lokala variabler (VAR)'],
  ];
  let watchCfg = { used: false, off: [] };
  try { watchCfg = Object.assign(watchCfg, JSON.parse(store.get('plcsim.watch') || '{}')); } catch (e) { /* standard */ }
  const watchGroup = (t) => {
    if (t.addr[0] === 'M') return 'panel';
    const p = (t.name.match(/^\+([A-Z]+\d*)/) || [])[1] || '';
    return p === 'TRP2' ? 'trp2' : p === 'TRP3' ? 'trp3' : p.startsWith('ROB') ? 'rob' : p.startsWith('MAG') ? 'mag' : 'trp1';
  };

  function buildWatch() {
    watchBody.innerHTML = '';
    watchRows = [];
    const on = (g) => !watchCfg.off.includes(g);
    const src = (downloadedCode || '').toUpperCase();
    const used = (t) => src.includes(`"${t.name.toUpperCase()}"`) || src.includes('%' + t.addr);
    const show = (t) => on(watchGroup(t)) && (!watchCfg.used || used(t));
    const section = (title) => {
      const tr = document.createElement('tr');
      tr.className = 'section';
      tr.innerHTML = `<td colspan="5">${title}</td>`;
      watchBody.appendChild(tr);
    };
    const row = (name, addr, type, comment, get) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td class="name"></td><td class="addr"></td><td class="type"></td><td class="val"></td><td class="comment"></td>`;
      tr.cells[0].textContent = name;
      tr.cells[1].textContent = addr;
      tr.cells[2].textContent = type;
      tr.cells[4].textContent = comment;
      tr.dataset.xref = name || addr;   // högerklick: korsreferens
      watchBody.appendChild(tr);
      watchRows.push({ cell: tr.cells[3], type, get, last: undefined });
    };
    // Processavbilderna och minnet byts ut (varje cykel och vid nedladdning), så läs dem varje gång.
    const get = { I: (a) => plc.pii[a], Q: (a) => plc.piq[a], M: (a) => plc.mem[a] };
    for (const [area, title] of [['I', 'Ingångar (%I)'], ['Q', 'Utgångar (%Q)'], ['M', 'Manöverpanel, HMI och ljuspelare (%M)']]) {
      const tags = IO_TAGS.filter((t) => t.addr[0] === area && show(t));
      if (!tags.length) continue;
      section(title);
      for (const t of tags) row(`"${t.name}"`, '%' + t.addr, 'Bool', t.comment, () => get[area](t.addr));
    }
    const tagged = new Set(IO_TAGS.map((t) => t.addr));
    const mBits = plc.rt && on('mem') ? [...new Set((code.value.match(/%M\d+\.[0-7]/gi) || []).map((s) => s.slice(1).toUpperCase()))].filter((a) => !tagged.has(a)) : [];
    if (mBits.length) {
      section('Minne (%M)');
      for (const a of mBits.sort()) row('', '%' + a, 'Bool', '', () => plc.mem[a]);
    }
    if (plc.rt && on('locals')) {
      const locals = plc.rt.watch();
      if (locals.length) {
        section('Lokala variabler (VAR)');
        locals.forEach((r, i) => {
          row('#' + r.name, '', r.fbType ? `${r.type} (${r.fbType})` : r.type, '', () => localsNow[i].value);
        });
      }
    }
    if (!watchRows.length) section('Inget att visa. Välj vad tabellen ska visa under ⚙ Inställningar.');
    updateWatch(true);
  }

  function updateWatch(force) {
    // Lokala variabler: läs alla på en gång i stället för en gång per rad.
    localsNow = plc.rt ? plc.rt.watch() : [];
    for (const r of watchRows) {
      let v = r.get();
      const type = r.type.split(' ')[0].toUpperCase();
      if (type === 'BOOL') v = !!v;
      if (!force && v === r.last) continue;
      r.last = v;
      r.cell.textContent = ST.formatValue(type, v);
      r.cell.className = 'val' + (type === 'BOOL' ? (v ? ' on' : ' off') : '');
    }
  }

  // ------------------------------------------------------------------
  // Korsreferens: högerklicka på en tagg eller variabel, så visas raderna
  // i programmet där den används. Klicka på en rad för att hoppa dit.
  // Fungerar i editorn, bevakningstabellen, FBD/LAD, HMI:n och manöverpanelen.
  // Listan gäller koden i editorn, alltså det eleven ser och kan ändra.
  // ------------------------------------------------------------------
  const xrefBox = document.createElement('div');
  xrefBox.className = 'xref';
  xrefBox.hidden = true;
  xrefBox.setAttribute('role', 'dialog');
  xrefBox.setAttribute('aria-label', 'Korsreferens');
  document.body.appendChild(xrefBox);
  const XREF_KIND = { dekl: 'deklareras', skrivs: 'skrivs', anropas: 'anropas', 'läses': 'läses' };

  function hideXref() {
    if (xrefBox.hidden) return;
    xrefBox.hidden = true;
    const d = xrefBox.ownerDocument;
    d.removeEventListener('pointerdown', xrefOutside, true);
    d.removeEventListener('keydown', xrefKey, true);
  }
  function xrefOutside(e) { if (!xrefBox.contains(e.target)) hideXref(); }
  function xrefKey(e) { if (e.key === 'Escape') { e.stopPropagation(); hideXref(); } }

  // Taggen som ett element visar. Elementet kan ha data-xref. Annars letas
  // ett taggnamn eller en adress i texten, först i elementet och sedan i
  // dem utanför. Står det flera taggar i samma text går det inte att veta
  // vilken som menas, och då visas ingenting.
  const TAGS_BY_LEN = IO_TAGS.slice().sort((a, b) => b.name.length - a.name.length);
  function tokenFromElement(target) {
    const marked = target.closest('[data-xref]');
    if (marked) return marked.dataset.xref;
    let e = target;
    for (let i = 0; e && i < 4 && e.nodeType === 1; i++, e = e.parentElement) {
      let text = e.textContent || '';
      if (typeof e.title === 'string' && e.title) text += ' ' + e.title;
      if (text.length > 400) break;
      const found = [];
      for (const t of TAGS_BY_LEN) {
        if (!text.includes(t.name)) continue;
        found.push(t);
        text = text.split(t.name).join(' ');   // "MP_Start" ska inte träffa i "MP_Start_Lampa"
      }
      for (const m of text.match(/%[IQM]\d+\.[0-7]/g) || []) {
        const t = IO_TAGS.find((x) => x.addr === m.slice(1));
        if (t && !found.includes(t)) found.push(t);
        else if (!t && !found.length) return m;
      }
      if (found.length === 1) return `"${found[0].name}"`;
      if (found.length > 1) return null;
    }
    return null;
  }

  function showXref(token, x, y, doc) {
    const target = Xref.resolve(token, IO_TAGS);
    if (!target) return false;
    const rows = Xref.find(code.value, target);
    xrefBox.innerHTML = '';
    const add = (tag, cls, parent, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text !== undefined) e.textContent = text;
      parent.appendChild(e);
      return e;
    };
    const head = add('div', 'xref-head', xrefBox);
    const title = add('div', 'xref-title', head);
    if (target.kind === 'tag') {
      const t = target.tag;
      add('b', '', title, `"${t.name}"`);
      add('span', '', title, ` %${t.addr} · ${{ I: 'ingång', Q: 'utgång', M: 'minnesbit' }[t.addr[0]]}`);
      add('div', 'xref-comment', head, t.comment);
    } else if (target.kind === 'addr') {
      add('b', '', title, '%' + target.addr);
      add('span', '', title, ' · adress utan tagg');
    } else if (target.kind === 'unknown') {
      add('b', '', title, `"${target.name}"`);
      add('span', '', title, ' · finns inte i tagglistan');
    } else {
      add('b', '', title, target.name);
      add('span', '', title, ' · lokal variabel');
    }
    const close = add('button', 'xref-close', head, '✕');
    close.title = 'Stäng (Esc)';
    close.setAttribute('aria-label', 'Stäng');
    close.addEventListener('click', hideXref);

    add('div', 'xref-sub', xrefBox, rows.length
      ? `Korsreferens: används på ${rows.length} ${rows.length === 1 ? 'rad' : 'rader'} i programmet. Klicka på en rad för att hoppa dit.`
      : 'Korsreferens: används inte i programmet i editorn.');
    const list = add('div', 'xref-list', xrefBox);
    for (const r of rows) {
      const b = add('button', 'xref-row', list);
      add('span', 'xref-line', b, 'Rad ' + r.line);
      add('span', 'xref-kind' + (r.kinds.includes('skrivs') ? ' w' : ''), b, r.kinds.map((k) => XREF_KIND[k]).join(', '));
      add('code', '', b, r.text);
      b.addEventListener('click', () => {
        for (const o of list.children) o.classList.toggle('active', o === b);
        if (lang !== 'ST') setLang('ST');
        gotoLine(r.line);
      });
    }
    if (target.kind === 'tag' && target.tag.addr[0] === 'I' && rows.some((r) => r.kinds.includes('skrivs'))) {
      add('div', 'xref-note', xrefBox, 'Obs: programmet skriver till en ingång. Ingångar läses från maskinen i början av varje cykel.');
    }
    if (downloadedCode !== null && downloadedCode !== code.value) {
      add('div', 'xref-note', xrefBox, 'Koden i editorn är ändrad sedan nedladdningen. Listan gäller koden i editorn, inte programmet i PLC:n.');
    }
    // Rutan ska ligga i fönstret där eleven klickade.
    hideXref();
    if (xrefBox.ownerDocument !== doc) doc.body.appendChild(xrefBox);
    xrefBox.hidden = false;
    const w = doc.defaultView;
    xrefBox.style.left = Math.max(8, Math.min(x, w.innerWidth - xrefBox.offsetWidth - 8)) + 'px';
    xrefBox.style.top = Math.max(8, Math.min(y, w.innerHeight - xrefBox.offsetHeight - 8)) + 'px';
    doc.addEventListener('pointerdown', xrefOutside, true);
    doc.addEventListener('keydown', xrefKey, true);
    return true;
  }

  // Högerklick. Skift + högerklick ger webbläsarens vanliga meny (kopiera,
  // klistra in), och den kommer också när man inte klickar på en tagg.
  function onXrefMenu(e) {
    if (e.shiftKey) return;
    let tok;
    const label = e.target.closest('#diagram') && e.target.closest('text');
    if (e.target === code) {
      // Från tangentbordet (menytangenten) finns ingen muspekare: ta ordet vid markören.
      if (e.clientX || e.clientY) tok = tokenAtPoint(e.clientX, e.clientY);
      else {
        const before = code.value.slice(0, code.selectionStart);
        const lineNo = before.split('\n').length - 1;
        tok = tokenAt(code.value.split('\n')[lineNo], before.length - before.lastIndexOf('\n') - 1);
      }
    } else if (label) {
      // FBD och LAD: texten vid en kontakt, spole eller ett ben.
      tok = (label.textContent.match(/"[^"]+"|%[IQM]\d+\.\d+|#?[A-Za-z_]\w*/) || [])[0];
    } else {
      tok = tokenFromElement(e.target);
    }
    if (!tok) return;
    let x = e.clientX, y = e.clientY;
    if (!x && !y) { const r = e.target.getBoundingClientRect(); x = r.left + 40; y = r.top + 40; }
    hideTip();
    if (showXref(tok, x + 4, y + 4, e.target.ownerDocument)) e.preventDefault();
  }
  for (const e of [$('codeCard'), $('watchCard'), document.querySelector('.plant-card')]) e.addEventListener('contextmenu', onXrefMenu);

  // ------------------------------------------------------------------
  // Manöverpanel och anläggningens knappar
  // ------------------------------------------------------------------
  // allowed: får knappen tryckas just nu? Annars händer inget.
  function momentary(id, key, allowed = () => true) {
    const b = $(id);
    const set = (v) => { hmi[key] = v; b.classList.toggle('pressed', v); };
    b.addEventListener('pointerdown', (e) => { if (!allowed()) return; b.setPointerCapture(e.pointerId); set(true); });
    b.addEventListener('pointerup', () => set(false));
    b.addEventListener('pointercancel', () => set(false));
    b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && allowed()) { e.preventDefault(); set(true); } });
    b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); });
  }
  momentary('pbStart', 'start');
  momentary('pbStop', 'stop');
  momentary('pbHold', 'hold');
  momentary('pbHome', 'home');
  // ÅTERSTÄLLNING LARM och ÅTERSTÄLLNING SÄKERHET kräver inloggning, som i cellen.
  momentary('pbAck', 'ack', () => hmiScreen.requireRealProgram('ÅTERSTÄLLNING LARM') && hmiScreen.requireLogin('ÅTERSTÄLLNING LARM'));

  $('pbEstop').addEventListener('click', () => {
    plant.setEstop(!plant.panel.estop);
    if (plant.panel.estop) releaseManual();
    $('pbEstop').classList.toggle('pressed', plant.panel.estop);
  });
  $('pbSafety').addEventListener('click', () => {
    if (!hmiScreen.requireRealProgram('ÅTERSTÄLLNING SÄKERHET') || !hmiScreen.requireLogin('ÅTERSTÄLLNING SÄKERHET')) return;
    if (!plant.resetSafety()) showMsg('info', 'Dra ut nödstoppet först. Sedan går säkerhetskretsen att återställa.');
    else if (PLANT_GUARDS.some((g) => g.kind === 'door' && plant.guards[g.id].open)) showMsg('info', 'En servicedörr är öppen. Stäng den på Översikt cell och tryck ÅTERSTÄLLNING SÄKERHET igen.');
  });
  $('selAuto').addEventListener('click', () => {
    hmi.auto = !hmi.auto;
    $('selAuto').className = 'selector ' + (hmi.auto ? 'auto' : 'man');
    releaseManual();
  });

  $('keyBypass').addEventListener('click', () => {
    hmi.bypass = !hmi.bypass;
    $('keyBypass').classList.toggle('on', hmi.bypass);
  });

  // Släpp alla knappar på manuellsidan, även de bistabila.
  function releaseManual() {
    manualHeld.clear();
    for (const b of document.querySelectorAll('.marrow')) b.classList.remove('pressed');
  }

  // Manuellsidan: transportören överst för sig, och under den ett kort per
  // station i bandets ordning, inramat i stationens färg (samma som på
  // Givarlayout). I kortet: stopp fram, indexering, robot och stopp bak.
  // En rad per rörelse. ◀ mot utgångsläget, ▶ från det.
  const rank = (m) => (!m.left ? (m.right.text === 'Ner' ? 0 : 2) : !m.right ? 3 : 1);
  const manualParent = new Map();
  for (const conv of new Set(MANUAL.map((m) => m.conveyor))) {
    const rows = MANUAL.filter((m) => m.conveyor === conv);
    const belt = html('div', 'mcard mbelt', $('manual'));
    html('div', 'mcard-head', belt, conv);
    manualParent.set(rows.find((m) => !m.station), belt);
    const grid = html('div', 'mgrid', $('manual'));
    const stations = [...new Set(rows.filter((m) => m.station).map((m) => m.station))];
    // Alla kort i en rad. På Transportör 1 går gränsen mellan två kort mitt
    // emellan stationerna på ritningen, så att kortet hamnar under sin station.
    const pos = stations.map((st) => (window.STATION_POS || {})[st]);
    if (pos.every((p) => p !== undefined)) {
      const cuts = [0, ...pos.slice(1).map((p, i) => (pos[i] + p) / 2), 1];
      grid.style.gridTemplateColumns = cuts.slice(1).map((c, i) => `minmax(0, ${((c - cuts[i]) * 100).toFixed(1)}fr)`).join(' ');
    } else grid.style.gridTemplateColumns = `repeat(${stations.length}, minmax(0, 1fr))`;
    for (const st of stations) {
      const card = html('div', 'mcard', grid);
      card.style.setProperty('--c', (window.STATION_COLORS || {})[st] || '#5c6773');
      html('div', 'mcard-head', card, st);
      rows.filter((m) => m.station === st).sort((a, b) => rank(a) - rank(b)).forEach((m) => manualParent.set(m, card));
    }
  }
  function html(tag, cls, parent, text) {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  const manualRows = [...manualParent.keys()].map((m) => {
    const row = document.createElement('div');
    row.className = 'mrow';
    const sideEl = (side, dir) => {
      const btn = document.createElement('button');
      btn.className = `marrow ${dir}`;
      btn.textContent = dir === 'left' ? '◀' : '▶';
      const box = document.createElement('div');
      box.className = 'mbox';
      if (!side) { btn.style.visibility = 'hidden'; box.style.visibility = 'hidden'; return { btn, box }; }
      btn.setAttribute('aria-label', `${m.name} ${side.text}`);
      btn.title = `${side.text}: ${tagName(side.q)} %${side.q}` + (side.latch ? '\nKlicka: till. Klicka igen: från.' : '\nHåll in knappen.');
      if (side.latch) btn.classList.add('latch');
      box.innerHTML = '<span></span><span class="mdone"></span>';
      box.firstChild.textContent = side.text;
      box.lastChild.textContent = side.doneText || side.text;
      const set = (v) => { if (v) manualHeld.add(side.q); else manualHeld.delete(side.q); btn.classList.toggle('pressed', v); };
      btn.addEventListener('pointerdown', (e) => {
        if (hmi.auto) { showMsg('info', 'Vrid DRIFTMODE till MAN för att handköra.'); return; }
        if (!plc.run) { showMsg('info', 'PLC:n måste vara i RUN för att handköra.'); return; }
        if (!hmiScreen.requireRealProgram('Handkörning')) return;
        if (!hmiScreen.admin) { showMsg('info', 'Bara Admin1 får handköra. Logga in på HMI:n eller håll fram kortet mot kortläsaren.'); return; }
        if (side.latch) { set(!manualHeld.has(side.q)); return; }
        btn.setPointerCapture(e.pointerId); set(true);
      });
      if (!side.latch) {
        btn.addEventListener('pointerup', () => set(false));
        btn.addEventListener('pointercancel', () => set(false));
      }
      return { btn, box };
    };
    const l = sideEl(m.left, 'left'), r = sideEl(m.right, 'right');
    const name = document.createElement('div');
    name.className = 'mname';
    name.textContent = m.station ? m.short.toUpperCase() : m.name;
    name.title = m.name;
    const why = document.createElement('small');
    name.appendChild(why);
    // Finns bara en pil får namnet den tomma sidans plats.
    if (!m.left) { name.style.gridColumn = '1 / 4'; row.append(name, r.box, r.btn); }
    else if (!m.right) { name.style.gridColumn = '3 / 6'; row.append(l.btn, l.box, name); }
    else row.append(l.btn, l.box, name, r.box, r.btn);
    manualParent.get(m).appendChild(row);
    return { m, l, r, why };
  });

  function tagName(addr) {
    const t = IO_TAGS.find((x) => x.addr === addr);
    return t ? t.name : '';
  }

  function updateManual() {
    const man = !hmi.auto;
    $('manual').classList.toggle('active', man && plc.run && hmiScreen.admin);
    $('manualState').textContent = !man ? 'DRIFTMODE AUTO: vrid till MAN för att handköra'
      : !plc.run ? 'DRIFTMODE MAN, men PLC:n är i STOP'
      : !hmiScreen.admin ? 'DRIFTMODE MAN: logga in som Admin1 för att handköra'
      : hmi.bypass ? 'DRIFTMODE MAN: handkörning UTAN FÖRREGLING' : 'DRIFTMODE MAN: handkörning';
    for (const row of manualRows) {
      const ok = hmi.bypass || !row.m.able || row.m.able();
      row.why.textContent = man && !ok ? `förreglad: ${row.m.why}` : man && hmi.bypass && row.m.able ? 'UTAN FÖRREGLING' : '';
      for (const [side, els] of [[row.m.left, row.l], [row.m.right, row.r]]) {
        if (!side) continue;
        const out = !!plc.piq[side.q] && plant.power;
        const done = side.done ? !!plc.pii[side.done] : out;
        els.box.classList.toggle('active', out);
        els.box.classList.toggle('done', done);
        els.btn.classList.toggle('blocked', man && !ok);
      }
    }
  }

  // Genväg förbi bakåtflödet (exempel 4, vänstra pilen): tre tomma paletter tillbaka i
  // början av banan.
  // Paletterna flyttas tillbaka till början. Programmets stegsekvenser skulle
  // annars stå kvar mitt i en palett som inte längre finns där, och linen
  // fastnar. Därför startar programmet i PLC:n om från början, som efter en
  // ny nedladdning av samma program.
  $('btnReset').addEventListener('click', () => {
    plant.reset();
    if (downloadedCode) loadPlc(downloadedCode);
    updatePlcBar();
    showMsg('info', 'Banan är återställd: tre tomma paletter i början. Programmet i PLC:n börjar om från steg 0. Tryck TILL UTGÅNGSLÄGE och START CYKEL.');
  });

  // Fel i givarna: trasig (ser aldrig något) eller skymd (något ligger
  // framför och den ser alltid något). Simulatorn larmar som ProDiag.
  // Hela taggnamnet och adressen, grupperat per plats (+TRP1, +TRP2, +MNT1 ...).
  const groups = new Map();
  for (const t of IO_TAGS.filter((x) => /-BG\d/.test(x.name))) {
    const place = t.name.split('-')[0];
    if (!groups.has(place)) groups.set(place, []);
    groups.get(place).push(`<option value="${t.addr}" title="${t.comment}">${t.name} %${t.addr}</option>`);
  }
  const sensorGroups = [...groups].map(([place, opts]) => `<optgroup label="${place}">${opts.join('')}</optgroup>`).join('');
  const sensorOptions = '<option value="">ingen</option>' + sensorGroups;
  const selDead = $('selDead'), selStuck = $('selStuck');
  selDead.innerHTML = selStuck.innerHTML = sensorOptions;
  // Felen i anläggningen är de som valts här, plus ett dolt fel från
  // lärarläget (felsökningsövningen). Det dolda felet syns inte i rutorna
  // och tas inte bort med Ta bort alla fel.
  const hiddenFaults = { deadSensor: '', stuckSensor: '', drive: false };
  function applyFaults() {
    plant.faults.deadSensor = hiddenFaults.deadSensor || selDead.value;
    plant.faults.stuckSensor = hiddenFaults.stuckSensor || selStuck.value;
    plant.faults.drive = hiddenFaults.drive || $('chkDrive').checked;
  }
  selDead.addEventListener('change', applyFaults);
  selStuck.addEventListener('change', applyFaults);
  $('chkDrive').addEventListener('change', applyFaults);
  $('btnNoFaults').addEventListener('click', () => {
    selDead.value = selStuck.value = '';
    $('chkDrive').checked = false;
    applyFaults();
  });

  // Inställningar: en ruta bakom knappen i sidhuvudet, så att felsimuleringen
  // inte syns hela tiden. Stäng med ✕, Esc eller klick utanför rutan.
  const settings = $('settings');
  $('btnSettings').addEventListener('click', () => settings.showModal());
  $('setClose').addEventListener('click', () => settings.close());
  settings.addEventListener('click', (e) => { if (e.target === settings) settings.close(); });

  // ------------------------------------------------------------------
  // HMI:n ovanför manöverpanelen, med bildbyte som i cellen.
  // ------------------------------------------------------------------
  const hmiScreen = new HmiScreen({
    plant, plc, hmi, store, setRun,
    // Finns ett riktigt program i PLC:n, inte bara grundprogrammet?
    realProgram: () => !!plc.rt && downloadedCode !== BASE_CODE,
    simTime: () => simTime,
    // Ny inloggning eller MASKIN TILL: programvalet visas inte längre.
    onNewStart: () => setExample(''),
    gotoCode: () => {
      if (floats.has('codeCard')) floats.get('codeCard').focus();
      else $('codeCard').scrollIntoView({ behavior: 'smooth' });
      if (lang === 'ST') code.focus({ preventScroll: true });
    },
  });

  // Inställningar: vilka stationers namnrutor som syns på ritningarna av
  // Transportör 1 och 2 (Översikt cell, Givarlayout och Manuell). Valet sparas.
  const lblViews = [[view, $('setLbl1'), '1'], [hmiScreen.trp2View, $('setLbl2'), '2']];
  let lblHidden;
  try { lblHidden = new Set(JSON.parse(store.get('plcsim.labelsHidden') || 'null')); } catch (e) { lblHidden = new Set(); }
  if (!store.get('plcsim.labelsHidden')) {
    // Tidigare fanns bara Visa/Dölj alla.
    lblHidden = new Set(store.get('plcsim.labels') === '0'
      ? lblViews.flatMap(([v, , n]) => v.labelStations().map((s) => n + ':' + s)) : []);
  }
  const lblBoxes = [];
  const applyLabels = () => {
    // Transportör 2 på Översikt cell följer valet för Transportör 2.
    for (const [v, , n] of lblViews.concat([[hmiScreen.ovTrp2, null, '2']])) {
      v.showLabels(new Set(v.labelStations().filter((s) => lblHidden.has(n + ':' + s))));
    }
    for (const b of lblBoxes) b.checked = !lblHidden.has(b.value);
    store.set('plcsim.labelsHidden', JSON.stringify([...lblHidden]));
  };
  for (const [v, list, n] of lblViews) {
    for (const s of v.labelStations()) {
      const lab = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = n + ':' + s;
      box.addEventListener('change', () => { lblHidden[box.checked ? 'delete' : 'add'](box.value); applyLabels(); });
      lab.append(box, ' ' + s);
      list.append(lab);
      lblBoxes.push(box);
    }
  }
  // Inställningar för bevakningstabellen.
  const saveWatch = () => { store.set('plcsim.watch', JSON.stringify(watchCfg)); buildWatch(); };
  $('setWatchUsed').checked = watchCfg.used;
  $('setWatchUsed').addEventListener('change', (e) => { watchCfg.used = e.target.checked; saveWatch(); });
  for (const [id, text] of WATCH_GROUPS) {
    const lab = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !watchCfg.off.includes(id);
    box.addEventListener('change', () => {
      watchCfg.off = watchCfg.off.filter((x) => x !== id).concat(box.checked ? [] : [id]);
      saveWatch();
    });
    lab.append(box, ' ' + text);
    $('setWatch').append(lab);
  }

  $('setLblAll').addEventListener('click', () => { lblHidden.clear(); applyLabels(); });
  $('setLblNone').addEventListener('click', () => { for (const b of lblBoxes) lblHidden.add(b.value); applyLabels(); });
  applyLabels();

  // ------------------------------------------------------------------
  // Eget fönster: PLC-programmet och bevakningstabellen kan flyttas till
  // ett eget fönster, till exempel på en annan skärm. Kortet flyttas dit
  // med knappar och allt, och tillbaka när fönstret stängs.
  // I Chrome och Edge blir det ett bild-i-bild-fönster som alltid ligger
  // ovanpå. En sida kan bara ha ett sådant, så båda korten hamnar i samma
  // fönster. Andra webbläsare får vanliga fönster, ett per kort. De är
  // tomma från början (about:blank) och hör därför till samma sida, också
  // när simulatorn öppnas från en fil.
  // ------------------------------------------------------------------
  const pip = window.documentPictureInPicture;
  let pipWin = null;
  const cardsBack = new Map();   // kortets id -> lägg tillbaka kortet

  // Sidans stilmallar och Ctrl+S i ett nytt fönster.
  function setupWin(w, title) {
    const d = w.document;
    d.title = title + ' · BCG PLC-simulator';
    d.documentElement.lang = 'sv';
    for (const l of document.querySelectorAll('link[rel=stylesheet]')) {
      const c = d.createElement('link');
      c.rel = 'stylesheet';
      c.href = l.href;
      d.head.appendChild(c);
    }
    d.body.className = 'float-body';
    d.addEventListener('keydown', onSaveKey);
  }

  async function openPip(key) {
    if (pipWin) return pipWin;
    let g = { w: 900, h: 700 };
    try { g = Object.assign(g, JSON.parse(store.get(key) || '{}')); } catch (e) { /* standard */ }
    const w = await pip.requestWindow({ width: g.w, height: g.h });
    setupWin(w, 'PLC-program och bevakningstabell');
    // Stängs fönstret kommer korten tillbaka. Storleken sparas.
    w.addEventListener('pagehide', () => {
      store.set(key, JSON.stringify({ w: w.innerWidth, h: w.innerHeight }));
      pipWin = null;
      for (const [id, back] of cardsBack) if (floats.get(id) === w) back();
    });
    pipWin = w;
    return w;
  }

  function floatCard(id, btnId, title) {
    const card = $(id);
    const btn = $(btnId);
    const place = document.createElement('div');
    place.className = 'card float-place';
    place.innerHTML = '<span class="muted"></span> <button class="btn">Hämta tillbaka</button>';
    place.firstChild.textContent = title + ' visas i ett eget fönster.';
    const key = 'plcsim.float.' + id;
    const TITLE_OFF = pip ? 'Visa i ett eget fönster som ligger ovanpå' : 'Visa i ett eget fönster, till exempel på en annan skärm';
    const moved = (w) => {
      card.replaceWith(place);
      // PLC-programmet först, bevakningstabellen efter.
      if (id === 'codeCard') w.document.body.prepend(card); else w.document.body.appendChild(card);
      floats.set(id, w);
      btn.textContent = '⧈ Tillbaka';
      btn.title = 'Lägg tillbaka i huvudfönstret';
    };
    const back = () => {
      floats.delete(id);
      place.replaceWith(card);
      btn.textContent = '⧉ Eget fönster';
      btn.title = TITLE_OFF;
      charW = 0;
      hideTip();
      dlTip.hidden = true;
      hideXref();
    };
    cardsBack.set(id, back);
    const open = async () => {
      if (pip) {
        try { moved(await openPip('plcsim.float.pip')); } catch (e) { showMsg('err', `Kunde inte öppna fönstret: ${e.message}`); }
        return;
      }
      let g = { w: 900, h: 700 };
      try { g = Object.assign(g, JSON.parse(store.get(key) || '{}')); } catch (e) { /* standard */ }
      const pos = g.x !== undefined ? `,left=${g.x},top=${g.y}` : '';
      const w = window.open('', 'plcsim-' + id, `popup,width=${g.w},height=${g.h}${pos}`);
      if (!w) { showMsg('err', 'Webbläsaren stoppade fönstret. Tillåt popup-fönster för simulatorn och försök igen.'); return; }
      try { w.resizeTo(g.w, g.h); } catch (e) { /* storleken från window.open får duga */ }
      // Med doctype, annars ritas fönstret i quirks-läge.
      w.document.open();
      w.document.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      w.document.close();
      setupWin(w, title);
      moved(w);
      // Stängs fönstret kommer kortet tillbaka. Storlek och plats sparas.
      w.addEventListener('pagehide', () => {
        store.set(key, JSON.stringify({ w: w.outerWidth, h: w.outerHeight, x: w.screenX, y: w.screenY }));
        back();
      });
    };
    // Tillbaka: ett vanligt fönster stängs. Bild-i-bild-fönstret stängs
    // först när inget kort är kvar i det.
    const close = () => {
      const w = floats.get(id);
      if (w !== pipWin) { w.close(); return; }
      back();
      if (![...floats.values()].includes(w)) w.close();
    };
    btn.title = TITLE_OFF;
    btn.addEventListener('click', () => { if (floats.has(id)) close(); else open(); });
    place.lastChild.addEventListener('click', () => { if (floats.has(id)) close(); });
  }
  floatCard('codeCard', 'btnFloatCode', 'PLC-program');
  floatCard('watchCard', 'btnFloatWatch', 'Bevakningstabell');
  // Laddas sidan om eller stängs, stängs de egna fönstren också.
  window.addEventListener('pagehide', () => { for (const w of floats.values()) w.close(); });

  // ------------------------------------------------------------------
  // Lärarläge: felsökningsövningen (uppgift 4 i övningshäftet). Läraren
  // väljer i hemlighet ett fel. Då finns program 4 "Hela flödet" med felet
  // i editorn och i PLC:n när simulatorn startar, och programmet med samma
  // namn i listan har också felet, så att eleverna inte kan jämföra.
  // Hårdvarufelen syns inte under Inställningar. Valet sparas i webbläsaren
  // på den här datorn. Öppnas med Ctrl+Shift+L eller fem snabba klick på
  // Elektroautomatiks symbol i HMI:ns bildhuvud. Lärarkoden står i facit.
  // ------------------------------------------------------------------
  const PROG4 = EXAMPLES.find((ex) => /^4\./.test(ex.title));
  const PROG4_CODE = PROG4.code;
  const TEACHER_PIN = '2580';
  const felOf = (kod) => OVNING.FEL.find((f) => f.kod === kod);
  let ovning = null;   // { kod, lagat }: övningen som pågår på den här datorn
  try {
    ovning = JSON.parse(atob(store.get('plcsim.ovning') || '')) || null;
    // Koderna var F0–F11 förut. Nu är de F1–F12, som funktionstangenterna.
    if (ovning && !ovning.v) ovning = { kod: 'F' + (+ovning.kod.slice(1) + 1), lagat: ovning.lagat, v: 2 };
    if (!felOf(ovning.kod)) ovning = null;
  } catch (e) { ovning = null; }
  // Lärarinloggningen gäller fliken: den överlever en omladdning (så att
  // eleverna inte blir av med felet så), men inte att fliken stängs.
  // En övning finns bara medan läraren är inloggad. Annars är det elevläge.
  const tchSession = {
    get() { try { return sessionStorage.getItem('plcsim.tch') === '1'; } catch (e) { return false; } },
    set(on) { try { if (on) sessionStorage.setItem('plcsim.tch', '1'); else sessionStorage.removeItem('plcsim.tch'); } catch (e) { /* ingen lagring */ } },
  };
  if (!tchSession.get() && ovning) { ovning = null; store.set('plcsim.ovning', ''); }
  // Lite gömt, så att det inte går att läsa rakt av i webbläsarens lagring.
  const saveOvning = () => { store.set('plcsim.ovning', ovning ? btoa(JSON.stringify(ovning)) : ''); showOvning(); };

  // Brickan i sidhuvudet. Inloggad lärare: vald felkod (koden säger inget om
  // felet). Annars Elev och programmet som finns i PLC:n.
  function showOvning() {
    const b = $('ovnBadge');
    b.classList.toggle('tch-on', teacherOk);
    $('btnTchOut').hidden = !teacherOk;
    // Under övningen är det program 4. Eleverna kan inte välja, öppna eller
    // rensa program, bara rätta och ladda ner sin rättelse.
    // Direkt på elementen, så att det gäller även när kodrutan är i eget fönster.
    for (const id of ['examples', 'btnClearPlc', 'btnOpen']) $(id).style.display = teacherOk ? 'none' : '';
    $('ovnRoll').textContent = teacherOk ? 'Lärare · Fel' : 'Elev ·';
    $('ovnKod').hidden = !teacherOk;
    $('ovnProg').hidden = teacherOk;
    $('ovnKod').textContent = ovning ? ovning.kod : '–';
    b.title = teacherOk
      ? 'Lärarläge: F1–F12 på tangentbordet väljer fel och startar om övningen. Klicka för lärarläget.'
      : 'Programmet som finns i PLC:n';
  }

  function applyOvning() {
    const f = ovning && felOf(ovning.kod);
    PROG4.code = f ? OVNING.program(f, PROG4_CODE) : PROG4_CODE;
    Object.assign(hiddenFaults, { deadSensor: '', stuckSensor: '', drive: false }, f && f.plant && !ovning.lagat ? f.plant : {});
    applyFaults();
  }

  // Som när simulatorn startar: paletterna i början, säkerhetskretsen
  // bruten och PLC:n i STOP, med programmet src i editorn och i PLC:n.
  function freshStart(editorCode, plcCode, msg) {
    setRun(false);
    plant.reset();
    plant.safetyOk = false;
    for (const g of Object.values(plant.guards)) Object.assign(g, { open: false, ok: true });   // skydden stängda
    hmiScreen.resetAlarms();   // larm och historik från förra felet försvinner
    for (const d of document.querySelectorAll('dialog[open]')) if (d.id !== 'teacher') d.close();
    code.value = editorCode;
    store.set('plcsim.code.trp1', code.value);
    setFile(null, '');
    setExample('');
    updateGutter();
    if (lang !== 'ST') drawDiagram();
    loadPlc(plcCode);
    updatePlcBar();
    showMsg('info', msg);
  }

  const teacher = $('teacher');
  let teacherOk = tchSession.get();
  showOvning();
  // Dold lista: rutan visar bara kod och nivå, aldrig vad felet är eller om
  // det sitter i programmet eller i maskinen. Då kan läraren byta fel medan
  // eleverna ser på. Vad koderna betyder står i lathunden i facit.
  $('tchFel').innerHTML = OVNING.FEL.map((f) =>
    `<option value="${f.kod}">${f.kod} · ${f.niva === '-' ? 'inget fel' : f.niva}</option>`).join('');
  let tchNote = '';

  function teacherStatus() {
    const f = ovning && felOf(ovning.kod);
    // Knappen syns för alla fel, så att den inte avslöjar var felet sitter.
    $('tchRepair').hidden = !f || f.typ === 'inget';
    $('tchRepair').disabled = !!(ovning && ovning.lagat);
    if (!f) { $('tchStatus').textContent = 'Ingen övning pågår. Simulatorn fungerar som vanligt.'; return; }
    let s = `Pågår: ${f.kod}${f.typ === 'inget' ? ' (inget fel).' : ` (${f.niva}).`}`;
    if (f.typ === 'program') {
      const inPlc = OVNING.rattat(f, downloadedCode || '');
      const inEd = OVNING.rattat(f, code.value);
      s += inPlc ? ' Åtgärdat: felet är borta.' : ' Inte åtgärdat än.';
      if (inEd && !inPlc) s += ' Rättat i editorn, men inte nedladdat till PLC:n.';
    } else if (f.typ === 'hardvara') {
      s += ovning.lagat ? ' Åtgärdat: felet är borta.' : ' Inte åtgärdat än.';
    }
    if (tchNote) s += ' ' + tchNote;
    $('tchStatus').textContent = s;
  }

  function openTeacher() {
    $('tchLogin').hidden = teacherOk;
    $('tchMain').hidden = !teacherOk;
    $('tchPin').value = '';
    $('tchPinMsg').textContent = '';
    tchNote = '';
    if (ovning) $('tchFel').value = ovning.kod;
    teacherStatus();
    if (!teacher.open) teacher.showModal();
    if (!teacherOk) $('tchPin').focus();
  }
  $('tchLogin').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('tchPin').value !== TEACHER_PIN) { $('tchPinMsg').textContent = 'Fel kod.'; $('tchPin').select(); return; }
    teacherOk = true;
    tchSession.set(true);
    // Inloggningen börjar med F1 (inget fel).
    if (!ovning) startOvning('F1');
    showOvning();
    openTeacher();
  });
  $('tchClose').addEventListener('click', () => teacher.close());
  teacher.addEventListener('click', (e) => { if (e.target === teacher) teacher.close(); });
  function startOvning(kod) {
    ovning = { kod, lagat: false, v: 2 };
    saveOvning();
    applyOvning();
    freshStart(PROG4.code, PROG4.code, 'Program 4 "Hela flödet" finns i PLC:n och i editorn. Logga in och sätt MASKIN TILL.');
    if (teacher.open) teacher.close();   // rutan stängs direkt, så att eleverna inte hinner läsa den
  }
  $('tchStart').addEventListener('click', () => startOvning($('tchFel').value));
  // Utloggning avslutar övningen: vanligt elevläge med grundprogrammet i
  // PLC:n, och eleverna väljer själva vilket program de laddar ner.
  function teacherLogout() {
    teacherOk = false;
    tchSession.set(false);
    // Alltid en omstart: PLC:n i STOP (MASKIN FRÅN), banden stilla och
    // grundprogrammet i PLC:n, oavsett vad som var igång.
    endOvning();
    showOvning();
    if (teacher.open) teacher.close();
  }
  $('tchLogout').addEventListener('click', teacherLogout);
  $('btnTchOut').addEventListener('click', teacherLogout);
  $('ovnBadge').addEventListener('click', () => { if (teacherOk) openTeacher(); });
  // Inloggad lärare: F1–F12 väljer felet direkt och startar om övningen.
  // Webbläsarens egna F-tangenter (F5 ladda om, F11 helskärm, F12 verktyg)
  // är avstängda så länge lärarläget är på.
  // Delete avslutar övningen (felet tas bort helt), utom i textrutor och
  // editorn där Delete raderar text.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Delete' || !teacherOk || !ovning || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const t = e.target;
    if (t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return;
    e.preventDefault();
    resetToF1();
  }, true);
  document.addEventListener('keydown', (e) => {
    const m = /^F(\d{1,2})$/.exec(e.key);
    if (!m || !teacherOk || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const kod = 'F' + m[1];
    if (!felOf(kod)) return;
    e.preventDefault();
    if (!e.repeat) startOvning(kod);
  }, true);
  function endOvning() {
    ovning = null;
    saveOvning();
    applyOvning();
    freshStart(PROG4_CODE, BASE_CODE, 'Grundprogrammet finns i PLC:n: logga in och sätt MASKIN TILL. Välj sedan ett exempel och tryck Ladda ner till PLC (Ctrl+Enter).');
    teacherStatus();
  }
  // Avsluta (och Delete) tar bort felet helt och går tillbaka till F1:
  // program 4 utan fel, så att maskinen går att återställa och köra direkt.
  const resetToF1 = () => { startOvning('F1'); teacherStatus(); };
  $('tchEnd').addEventListener('click', resetToF1);
  $('tchRepair').addEventListener('click', () => {
    const f = felOf(ovning.kod);
    if (!f || !f.plant) { tchNote = `Knappen gäller inte ${ovning.kod}. Se lathunden i facit.`; teacherStatus(); return; }
    ovning.lagat = true;
    saveOvning();
    applyOvning();
    teacherStatus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'l') { e.preventDefault(); openTeacher(); }
  });

  // Felanmälan: eleverna anmäler själva ett fel i maskinen. Stämmer både
  // komponenten och felet med övningens dolda fel lagas det, som när
  // underhåll byter en givare. Rutan ser likadan ut vilket fel som än är
  // inlagt, och svarar "hittade inget fel" på allt annat, så att den inte
  // avslöjar om felet sitter i programmet eller i maskinen.
  const report = $('report');
  $('repKomp').innerHTML = '<option value="">Välj komponent</option>' +
    '<optgroup label="Motor"><option value="TA21000">+TRP1-TA21000 Frekvensomriktare</option></optgroup>' + sensorGroups;
  const repSvar = (cls, text) => {
    $('repSvar').hidden = !text;
    $('repSvar').className = 'tch-status ' + cls;
    $('repSvar').textContent = text;
  };
  $('btnReport').addEventListener('click', () => {
    $('repKomp').value = $('repSort').value = '';
    repSvar('', '');
    report.showModal();
  });
  $('repClose').addEventListener('click', () => report.close());
  report.addEventListener('click', (e) => { if (e.target === report) report.close(); });
  $('repForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const komp = $('repKomp').value, sort = $('repSort').value;
    if (!komp || !sort) { repSvar('rep-nej', 'Välj både komponent och vad som är fel.'); return; }
    const namn = $('repKomp').selectedOptions[0].textContent;
    const f = ovning && !ovning.lagat && felOf(ovning.kod);
    if (!OVNING.felanmalan(f, komp, sort)) {
      repSvar('rep-nej', `Underhåll har kontrollerat ${namn} och hittade inget sådant fel. Läs larmet en gång till, och jämför ritningen med signalen i bevakningstabellen.`);
      return;
    }
    ovning.lagat = true;
    saveOvning();
    applyOvning();
    const gjort = sort === 'ser-inget' ? `Underhåll har bytt givaren ${namn}.`
      : sort === 'ser-nagot' ? `Underhåll har tagit bort ett föremål som låg framför givaren ${namn}.`
      : 'Underhåll har åtgärdat felet i frekvensomriktaren +TRP1-TA21000.';
    const sen = ' Tryck ÅTERSTÄLLNING LARM, TILL UTGÅNGSLÄGE och START CYKEL.';
    repSvar('rep-ok', gjort + sen);
    showMsg('info', gjort + sen);
  });
  // Fem klick inom 2 s på symbolen i bildhuvudet.
  let logoClicks = [];
  document.querySelector('.hmi-logo').addEventListener('click', () => {
    const now = performance.now();
    logoClicks = logoClicks.filter((t) => now - t < 2000).concat(now);
    if (logoClicks.length >= 5) { logoClicks = []; openTeacher(); }
  });

  // ------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------
  applyOvning();
  code.value =store.get('plcsim.code.trp1') || EXAMPLES[0].code;
  fileName = store.get('plcsim.file') || '';
  updateFileName();
  updateGutter();
  buildWatch();
  // Grundprogrammet finns i PLC:n från start, som i cellen där det alltid
  // finns ett program. PLC:n står i STOP tills någon trycker MASKIN TILL.
  // Pågår en felsökningsövning finns program 4 i PLC:n i stället.
  loadPlc(ovning ? PROG4.code : BASE_CODE);
  updatePlcBar();
  showMsg('info', ovning
    ? 'Program 4 "Hela flödet" finns i PLC:n: logga in och sätt MASKIN TILL.'
    : 'Grundprogrammet finns i PLC:n: logga in och sätt MASKIN TILL. Välj sedan ett exempel eller skriv ett eget program och tryck Ladda ner till PLC (Ctrl+Enter).');
  const savedLang = store.get('plcsim.lang');
  if (savedLang === 'FBD' || savedLang === 'LAD') setLang(savedLang);
  requestAnimationFrame(frame);
})();
