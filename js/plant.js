// Anläggningen: Transportör 1 (+TRP1) i robotcellen, sedd uppifrån som på
// EPLAN-blad 22 "Layout Transportör 1" (ritning ea090511). Paletterna går från
// vänster till höger, i framriktningen.
//
// Bakåt (demontering) går paletterna tillbaka till bufferten. Då fjädrar
// stoppen i framriktning undan, och stoppen i bakriktning håller paletterna
// i stället. Robotarna plockar isär modulen: Robot 3 tar bort busbarsen,
// Robot 2 lägger tillbaka cellerna i magasinen och Robot 1 modullådan i
// Magasin 1. Bakåt blir det ingen lasertexturering, limning eller vision.
//
// Som i cellen finns alltid tre paletter. I början står två i bufferten och
// en vid Inmatning 1. Robotarna bygger en batterimodul på varje palett:
//   Inmatning 1   Robot 1 lägger på en modullåda
//   Montering 1   Robot 2 sätter i 8 celler (bara om det finns en modullåda)
//   Montering 2   Robot 3 lägger på busbars (bara om alla celler finns):
//                 7 vid seriekoppling, 14 vid parallellkoppling
//   Simulering 3  vision kontrollerar modulen
// Robotarna arbetar bara medan paletten är indexerad (uppe) och PLC:n ger
// dem lov med "+ROBn Kör". Sänks indexeringen för
// tidigt blir modulen ofullständig. Vid Utmatning 1 parkeras alla tre.
//
// Modellen vet inget om PLC-programmet. Den får utgångarna (%Q) och ger
// ingångarna (%I), precis som en riktig maskin som är kopplad till en PLC.
// Alla mått i mm, tider i ms. Lägena är avlästa från ritningen.
(function (root) {
  'use strict';

  // Transportör 2 ligger i en egen fil (trp2.js) och körs som en del av anläggningen.
  const Trp2 = root.Trp2 || require('./trp2.js').Trp2;

  const GEO = {
    beltLen: 4715,       // banans längd
    palletLen: 240,      // paletten är kvadratisk, 240 x 240
    start: [55, 295, 645], // paletternas bakkant vid start: buffert plats 1 och 2, Inmatning 1
    speed: 200,          // bandhastighet mm/s
    stopTime: 150,       // stoppets gångtid upp eller ner
    indexTime: 400,      // indexeringens gångtid upp eller ner
    alignTol: 15,        // så nära mitten paletten måste stå för att lyftas
    laser: [908, 1223],  // Simulering 1 laser (inbyggd zon)
    cells: 8,            // celler i en modul
    visionTime: 1000,    // så länge paletten står vid kontrollen innan vision är klar
    glueTime: 1800,      // så lång tid tar Robot 1 att limma botten i modullådan
    homeTime: 1500,      // så lång tid tar det för en robot att gå till hempositionen
  };

  // Stopp i framriktning. Utan luft trycker fjädern upp stoppet. Ventilen
  // ("STOPP FRÅN") sänker det. Givare 1 sitter före stoppet: paletten är
  // framme. Givare 2 sitter efter: paletten har passerat.
  const STOPS = [
    { name: 'Inmatning 1 stopp 1', x: 535, valve: 'Q1020.0', g1: 'I1032.1', g2: 'I1033.1' },
    { name: 'Inmatning 1 stopp 2', x: 885, valve: 'Q1020.1', g1: 'I1032.2', g2: 'I1033.2' },
    { name: 'Simulering 2 limning', x: 1546, valve: 'Q1020.5', g1: 'I1042.0', g2: 'I1043.0', glue: true },
    { name: 'Montering 1 stopp 1', x: 1923, valve: 'Q1020.6', g1: 'I1042.1', g2: 'I1043.1' },
    { name: 'Montering 1 stopp 2', x: 2262, valve: 'Q1020.7', g1: 'I1042.2', g2: 'I1043.2' },
    { name: 'Montering 2 stopp 1', x: 3101, valve: 'Q1021.4', g1: 'I1112.0', g2: 'I1113.0' },
    { name: 'Montering 2 stopp 2', x: 3469, valve: 'Q1021.5', g1: 'I1112.1', g2: 'I1113.1' },
    { name: 'Simulering 3 kontroll', x: 3837, valve: 'Q1022.1', g1: 'I1122.0', g2: 'I1123.0', vision: true },
  ];
  // Lägena kommer från CAD-modellen av cellen (ea089629.stp, Bosch Rexroth TS 2).
  // Där är paletten 331 mm. Simulatorn räknar med 240 mm, så måtten är
  // omräknade med 240/331. Allt räknas från stoppets anläggningsyta, där
  // palettens framkant ligger an (bakkanten för stoppen i bakriktning).
  //   Givare 1 sitter 7 mm före ytan (5 mm här): paletten är framme.
  //   Givare 2 sitter 59 mm efter ytan (43 mm här): paletten har passerat.
  const SENSOR_BEFORE = 5;
  const SENSOR_AFTER = 43;
  // Stoppet VE 2/L sett uppifrån: 75 x 66 mm, från 4 mm före ytan till 71 mm
  // efter. Stoppen sitter inte mitt i banan utan 102 mm från mitten: stoppen i
  // framriktning på ena sidan, stoppen i bakriktning på den andra. Givarna
  // sitter i samma rad som sitt stopp.
  const STOP_SHAPE = { from: -3, to: 51, width: 48, row: 74 };
  // Indexeringen PE 2 ritas från CAD-modellen (js/indexcad.js), med palettens
  // mitt som origo. Givarna för nere och uppe sitter i lägesavkänningen,
  // 19 och 28 mm efter mitten och 26 mm mot bakriktningens sida (i CAD), här
  // omräknade till simulatorns palett: [mm längs banan, mm tvärs], från mitten.
  const INDEX_SHAPE = { down: [-13, 19], up: [20, 19] };

  // Stopp i bakriktning, på andra sidan banan (blad 22, ventiler blad 614–616).
  // De fungerar som stoppen i framriktning, fast spegelvänt: paletten ligger
  // an med bakkanten mot stoppet. Givare 1 sitter före stoppet sett i
  // bakriktningen (till höger på ritningen), givare 2 efter. Stopp 2 håller
  // paletten mitt över indexeringen, stopp 1 är kön före stationen.
  // I framriktningen fjädrar de undan, och tvärtom.
  const STOPS_BACK = [
    { name: 'Inmatning 1 stopp 2 bak', x: 645, valve: 'Q1022.3', g1: 'I1032.4', g2: 'I1033.4' },
    { name: 'Inmatning 1 stopp 1 bak', x: 950, valve: 'Q1020.4', g1: 'I1032.5', g2: 'I1033.5' },
    { name: 'Montering 1 stopp 2 bak', x: 2022, valve: 'Q1021.2', g1: 'I1042.4', g2: 'I1043.4' },
    { name: 'Montering 1 stopp 1 bak', x: 2350, valve: 'Q1021.3', g1: 'I1042.5', g2: 'I1043.5' },
    { name: 'Montering 2 stopp bak', x: 3229, valve: 'Q1022.0', g1: 'I1112.3', g2: 'I1113.3' },
    { name: 'Utmatning 1 stopp bak', x: 3880, valve: 'Q1022.2', g1: 'I1122.1', g2: 'I1123.1' },
  ];

  // Indexering: lyfter paletten från bandet så att roboten kan arbeta.
  // Dubbelverkande cylinder med två spolar: FRÅN = ner, TILL = upp. Utan
  // signal stannar den där den är. Givare 1 = nere, givare 2 = uppe.
  // x = mitten, där paletten står när den ligger an mot stopp 2.
  // robot: vad roboten gör, step: tid per del i ms.
  const INDEXES = [
    { name: 'Inmatning 1 indexering', x: 765, down: 'Q1020.2', up: 'Q1020.3', sDown: 'I1032.3', sUp: 'I1033.3',
      robot: 'Robot 1', enable: 'Q3000.0', done: 'I3000.0', homeCmd: 'Q3001.0', atHome: 'I3001.0', task: 'box', step: 3000 },
    { name: 'Montering 1 indexering', x: 2142, down: 'Q1021.0', up: 'Q1021.1', sDown: 'I1042.3', sUp: 'I1043.3',
      // Robot 2 och 3 går långsammare än de kan: Robot 2 med 25 % och Robot 3 med 30 % av farten.
      robot: 'Robot 2', enable: 'Q3000.1', done: 'I3000.1', homeCmd: 'Q3001.1', atHome: 'I3001.1', task: 'cells', step: 2000,
      // Bågen med 8 lasergivare (+MNT1-BG12100…BG12800): en per cellplats.
      cellSensors: ['I1210.0', 'I1220.0', 'I1230.0', 'I1240.0', 'I1250.0', 'I1260.0', 'I1270.0', 'I1280.0'] },
    { name: 'Montering 2 indexering', x: 3349, down: 'Q1021.6', up: 'Q1021.7', sDown: 'I1112.2', sUp: 'I1113.2',
      robot: 'Robot 3', enable: 'Q3000.2', done: 'I3000.2', homeCmd: 'Q3001.2', atHome: 'I3001.2', task: 'busbars', step: 1333 },
  ];

  // Givare som ser om en palett står på ett visst ställe.
  const SENSORS = [
    { name: 'Buffert 1 plats 1', x: 120, addr: 'I1032.0' },
    { name: 'Buffert 1 plats 2', x: 400, addr: 'I1033.0' },  // kön vid Inmatning 1 stopp 1
    { name: 'Inmatning 1 palett belagd', x: 820, addr: 'I1050.0' },
    { name: 'Simulering 1 laser start', x: 930, addr: 'I1060.0' },   // vid ingången till laserstationen
    { name: 'Montering 1 palett belagd', x: 2200, addr: 'I1070.0' },
    { name: 'Montering 2 palett belagd', x: 3054, addr: 'I1130.0' },
    { name: 'Simulering 3 vision trigger', x: 3383, addr: 'I1140.0' },
    { name: 'Utmatning 1 plats 3', x: 4115, addr: 'I1122.3' },
    { name: 'Utmatning 1 plats 2', x: 4355, addr: 'I1123.2' },
    { name: 'Utmatning 1 plats 1', x: 4595, addr: 'I1122.2' },
  ];

  // Magasinen. Robot 1 hämtar modullådor i Magasin 1. Cellerna kommer från
  // Magasin 3 och 4: i cellen plockar Robot 4 och 5 dem och Transportör 2 kör
  // dem till Robot 2. Här är det förenklat: Robot 2 tar cellerna direkt ur
  // magasinen, först Magasin 3 och sedan Magasin 4. En givare per plats.
  const cellPlaces = (m, b) => Array.from({ length: 13 }, (_, i) => `I${b}${i % 2 ? 3 : 2}.${Math.floor(i / 2)}`);
  const MAGS = [
    { id: 1, name: 'Magasin 1', item: 'box', addrs: ['I1012.0', 'I1012.1', 'I1012.2', 'I1012.3'] },
    { id: 3, name: 'Magasin 3', item: 'cell', addrs: cellPlaces(3, 131) },
    { id: 4, name: 'Magasin 4', item: 'cell', addrs: cellPlaces(4, 132) },
  ];

  // Frekvensomriktaren TA21000 styr motorn MA21000. I verkligheten går
  // signalerna i ett PROFINET-telegram. Här är de förenklade till bitar.
  const DRIVE = { x: 1730, fwd: 'Q2100.0', back: 'Q2100.1', running: 'I2100.0', fault: 'I2100.1' };
  // Transportör 3: ett blått band med busbars till Robot 3, 3 rader med 14 i
  // varje, 42 totalt. Det räcker till tre parallellkopplade moduler (3 x 14),
  // och seriekopplat går 21 åt. Busbarsen fylls aldrig på: i bakåtflödet
  // lägger Robot 3 tillbaka dem. En Cognex-kamera i taket där Robot 3 sitter ser raden under sig.
  // När raden är tom matar PLC:n fram bandet tills nästa rad är under
  // kameran. Omriktaren TA23000 är förenklad till bitar, som TA21000.
  // Bakåt (demontering) lägger Robot 3 tillbaka busbarsen i raden under
  // kameran. När raden är full ("Rad full") backar PLC:n bandet en
  // radlängd, så att nästa rad får plats.
  // pos = radens avstånd före kameran i mm, 0 = under kameran.
  const TRP3 = {
    fwd: 'Q2300.0', back: 'Q2300.1', running: 'I2300.0', camera: 'I3010.0', full: 'I3010.1',
    rows: 3, perRow: 14, pitch: 120, speed: 100,
    window: 8,      // kameran ser raden när den är högst så här långt från mitten
    reach: 30,      // så långt från mitten kan Robot 3 plocka
    end: -30,       // här tar bandet slut, strax efter kameran
    maxPos: 240,    // bakåt: längre bort än så kan en rad inte komma (bandets andra ände, tredje radens plats)
  };
  const ESTOP = 'I820.0';
  const LASER = 'Q1.0';             // reläet KF10 tänder laserlampan EA10/EA10.1
  const SAFETY_FEEDBACK = 'I2.4';   // kontaktorerna QA6250A/B, 1 = strömmen bruten

  // Cellerna kopplas i serie eller parallellt. Serie: cellerna ligger med
  // varannan + och - åt samma håll, och 7 busbars kopplar ihop dem två och
  // två växelvis på var sin sida. Parallellt: alla + åt ena hållet och alla -
  // åt andra, och 7 busbars på varje sida, alltså 14.
  const BUSBARS = { serie: GEO.cells - 1, parallell: 2 * (GEO.cells - 1) };

  // Är modulen på paletten komplett?
  function complete(p) {
    return p.box && p.cells === GEO.cells && !!p.mode && p.busbars === BUSBARS[p.mode];
  }

  // Skydden runt cellen (Översikt cell). Ett öppnat skydd bryter
  // säkerhetskretsen. När det är stängt igen måste det återställas:
  //   door  servicedörrarna på framsidan, ABB Eden utan handtag. Återställs
  //         med ÅTERSTÄLLNING SÄKERHET på manöverpanelen under HMI:n.
  //   gate  grindarna med handtag och lås. Återställs med den blå knappen på
  //         panelen vid grinden.
  const GUARDS = [
    { id: 'grindV', kind: 'gate', name: 'Grind vänster' },
    { id: 'dorr1', kind: 'door', name: 'Servicedörr 1 (framsidan, vänster)' },
    { id: 'dorr2', kind: 'door', name: 'Servicedörr 2 (framsidan, höger)' },
    { id: 'grindH', kind: 'gate', name: 'Grind höger' },
  ];

  class Plant {
    constructor() {
      this.panel = { estop: false };
      this.safetyOk = true;   // säkerhetskretsen är återställd
      // Skydden: open = öppet nu, ok = stängt och återställt.
      this.guards = Object.fromEntries(GUARDS.map((g) => [g.id, { open: false, ok: true }]));
      // Fel som läraren kan lägga in. deadSensor: givaren ser aldrig något
      // (trasig). stuckSensor: något ligger framför givaren, den ser alltid något.
      this.faults = { deadSensor: '', stuckSensor: '', drive: false };
      // Hur nästa modul kopplas, 'serie' eller 'parallell'. Väljs på HMI:n
      // (Process) och gäller från det att Robot 2 sätter i den första cellen.
      this.connection = 'serie';
      // Var Robot 2 hämtar cellerna. 'mag': direkt ur Magasin 3 och 4
      // (förenklat, när bara Transportör 1 körs). 'trp2': vid Utmatning 2 på
      // Transportör 2, som i cellen. Bakåt lägger den tillbaka dem där.
      // Appen sätter 'trp2' när Transportör 2 körs tillsammans med 1.
      this.cellFeed = 'mag';
      this.reset();
    }

    // Tre tomma paletter i början av banan, som när cellen har körts bakåt.
    reset() {
      // x = palettens bakkant. box, cells, busbars: modulen på paletten.
      // laser: modulen har passerat lasern när den lyste (Simulering 1 klar).
      // laserMm: så många mm av modulen, räknat från framkanten, som lasern har texturerat.
      // mode: modulens koppling, 'serie' eller 'parallell' (null innan cellerna).
      // check: vision-kontrollens resultat ('ok', 'fel' eller null).
      // back: paletten har senast åkt bakåt, så robotarna plockar isär i stället för att bygga.
      this.pallets = GEO.start.map((x, i) => ({
        id: i + 1, x, lifted: false, box: false, laser: false, laserMm: 0, glue: 0, cells: 0, mode: null, busbars: 0, check: null, back: false,
      }));
      this.beltPos = 0;       // hur långt bandet har gått totalt (för animeringen)
      this.speed = 0;
      this.lastDir = 1;       // bandets senaste riktning: 1 = framåt, -1 = bakåt
      this.stops = STOPS.map(() => 1);         // 1 = uppe, 0 = nere
      this.stopsBack = STOPS_BACK.map(() => 1);
      // done: roboten har gjort klart sitt uppdrag och är tillbaka ("+ROBn Klar").
      // picked, start: Robot 3:s busbars som plockats och hur många delar paletten hade när den kom.
      // undo: roboten plockar isär (paletten kom bakåt).
      this.indexes = INDEXES.map(() => ({ pos: 0, dir: 0, work: 0, busy: false, done: false, finishAt: null, picked: 0, start: null, undo: false, held: 0 }));
      this.visionTimer = 0;
      this.outputs = {};
      this.motorOn = false;
      this.laserOn = false;
      this.robotOn = INDEXES.map(() => false);
      // Står roboten i hemposition (utgångsläge)? Som efter bakåtflödet gör
      // den det när simulatorn startar. PLC-programmet kräver ändå TILL
      // UTGÅNGSLÄGE före START CYKEL, som i cellen. En robot som stoppas
      // mitt i en rörelse står kvar ute vid paletten (away) tills den körs hem.
      this.robotHome = INDEXES.map(() => true);
      this.robotAway = INDEXES.map(() => false);
      this.homeTimer = INDEXES.map(() => 0);
      this.gluing = false;
      this.trp3On = false;
      this.fillMagazines();
      this.fillTrp3();
      this.trp2 = new Trp2(this);
    }

    // Tre fulla rader busbars på Transportör 3, den första under kameran.
    fillTrp3() {
      this.trp3 = Array.from({ length: TRP3.rows }, (_, i) => ({ pos: i * TRP3.pitch, n: TRP3.perRow }));
    }

    // Raden under kameran (inom range mm) som har busbars kvar.
    trp3Row(range) {
      return this.trp3.find((r) => Math.abs(r.pos) <= range && r.n > 0);
    }

    get trp3Left() {
      return this.trp3.reduce((n, r) => n + r.n, 0);
    }

    // Fyller alla magasin. true = platsen är belagd.
    fillMagazines() {
      this.mags = Object.fromEntries(MAGS.map((m) => [m.id, m.addrs.map(() => true)]));
    }

    // Tar en del ur första belagda platsen i magasinen. false = tomt.
    take(ids) {
      for (const id of ids) {
        const k = this.mags[id].indexOf(true);
        if (k >= 0) { this.mags[id][k] = false; return true; }
      }
      return false;
    }

    // Lägger tillbaka en del på sista tomma platsen, så att det som togs
    // sist läggs tillbaka först. false = magasinen är fulla.
    put(ids) {
      for (const id of ids) {
        const k = this.mags[id].lastIndexOf(false);
        if (k >= 0) { this.mags[id][k] = true; return true; }
      }
      return false;
    }

    left(ids) {
      return ids.reduce((n, id) => n + this.mags[id].filter(Boolean).length, 0);
    }

    // Säkerhetskretsen: nödstoppet bryter strömmen till motorn och ventilerna
    // direkt, oberoende av PLC-programmet. Strömmen kommer inte tillbaka när
    // nödstoppet dras ut, utan först när ÅTERSTÄLLNING SÄKERHET trycks.
    get power() {
      return this.safetyOk && !this.panel.estop && this.guardsOk;
    }

    // Alla skydd är stängda och återställda.
    get guardsOk() {
      return Object.values(this.guards).every((g) => g.ok);
    }

    // Öppna eller stäng ett skydd. Öppet bryter säkerhetskretsen.
    setGuard(id, open) {
      const g = this.guards[id];
      g.open = open;
      if (open) g.ok = false;
    }

    // Den blå knappen vid en grind: återställer grinden om den är stängd.
    resetGate(id) {
      const g = this.guards[id];
      if (!g.open) g.ok = true;
      return g.ok;
    }

    setEstop(pressed) {
      this.panel.estop = pressed;
      if (pressed) this.safetyOk = false;
    }

    // ÅTERSTÄLLNING SÄKERHET. Går bara om nödstoppet är utdraget.
    // Återställer också servicedörrarna som är stängda.
    resetSafety() {
      if (!this.panel.estop) this.safetyOk = true;
      for (const d of GUARDS) if (d.kind === 'door' && !this.guards[d.id].open) this.guards[d.id].ok = true;
      return this.safetyOk;
    }

    // Antal färdiga och godkända moduler.
    get finished() {
      return this.pallets.filter((p) => p.check === 'ok').length;
    }

    // Ser en givare vid läget sx någon palett? Framkanten räknas inte, så att
    // en palett inte ser ut att täcka två givare som sitter en palettlängd isär.
    covered(sx) {
      return this.pallets.some((p) => sx >= p.x && sx < p.x + GEO.palletLen);
    }

    // Ingångarna som PLC:n läser, med fel som läraren har lagt in.
    inputs() {
      const io = this.rawInputs();
      if (this.faults.deadSensor) io[this.faults.deadSensor] = false;
      if (this.faults.stuckSensor) io[this.faults.stuckSensor] = true;
      return io;
    }

    // Vad givarna egentligen ser, utan felen. Simulatorns larm (som ProDiag)
    // jämför med det.
    rawInputs() {
      const io = {};
      for (const s of STOPS) {
        io[s.g1] = this.covered(s.x - SENSOR_BEFORE);
        io[s.g2] = this.covered(s.x + SENSOR_AFTER);
      }
      for (const s of STOPS_BACK) {
        io[s.g1] = this.covered(s.x + SENSOR_BEFORE);
        io[s.g2] = this.covered(s.x - SENSOR_AFTER);
      }
      INDEXES.forEach((d, i) => {
        io[d.sDown] = this.indexes[i].pos < 0.05;
        io[d.sUp] = this.indexes[i].pos > 0.95;
        io[d.done] = this.indexes[i].done && this.indexes[i].pos > 0.95;
        io[d.atHome] = this.robotHome[i];
      });
      for (const s of SENSORS) io[s.addr] = this.covered(s.x);
      // Cellgivarna ser cellerna i modullådan som står vid stationen.
      for (const d of INDEXES) {
        if (!d.cellSensors) continue;
        const p = this.pallets.find((q) => Math.abs(q.x + GEO.palletLen / 2 - d.x) <= GEO.alignTol);
        d.cellSensors.forEach((a, k) => { io[a] = !!p && p.cells > k; });
      }
      for (const m of MAGS) m.addrs.forEach((a, k) => { io[a] = this.mags[m.id][k]; });
      Object.assign(io, this.trp2.inputs());
      io[DRIVE.running] = this.motorOn && Math.abs(this.speed) > 1;
      io[DRIVE.fault] = this.faults.drive;
      io[TRP3.running] = this.trp3On;
      io[TRP3.camera] = !!this.trp3Row(TRP3.window);
      io[TRP3.full] = this.trp3.some((r) => Math.abs(r.pos) <= TRP3.window && r.n >= TRP3.perRow);
      io[ESTOP] = !this.panel.estop;   // brytande (NC): 0 = nödstopp intryckt
      io[SAFETY_FEEDBACK] = !this.power;
      return io;
    }

    // Bakåt plockar roboten isär modulen i omvänd ordning: busbars, celler,
    // modullåda. Den tar bara det som ligger överst, så Robot 2 väntar inte
    // på busbars som sitter kvar, den är klar direkt. En rörelse tar d.step
    // ms och delen lyfts av mitt i rörelsen, när roboten är vid paletten.
    robotUndo(d, st, p, dt) {
      st.undo = true;
      const has = d.task === 'box' ? (p.box && p.cells === 0 ? 1 : 0)
        : d.task === 'cells' ? (p.busbars === 0 ? p.cells : 0) : p.busbars;
      if (st.start === null) st.start = has;   // så många delar ska bort
      const took = st.start - has;
      // Robot 3 håller busbaren under returrörelsen och lägger den på
      // Transportör 3 när den är framme. Full rad: den väntar vid bandet.
      if (st.held > 0 && st.work + dt >= (took - st.held + 1) * d.step) {
        if (!this.putBusbar()) { st.busy = true; st.done = false; return; }
        st.held--;
      }
      if (has > 0 && st.work + dt >= took * d.step + d.step / 2) {
        // Delen ska av nu. Fulla magasin: roboten väntar med delen kvar.
        const ok = d.task === 'box' ? this.put([1])
          : d.task === 'cells' ? (this.cellFeed === 'trp2' ? this.trp2.putOutput() : this.put([4, 3])) : true;
        if (!ok) { st.busy = true; st.done = false; return; }
        if (d.task === 'box') Object.assign(p, { box: false, glue: 0, laser: false, laserMm: 0 });
        else if (d.task === 'cells') { p.cells--; if (p.cells === 0) p.mode = null; }
        else { p.busbars--; st.held++; }
        p.check = null;
      }
      st.work += dt;
      st.busy = st.work < st.start * d.step || st.held > 0;
      st.done = !st.busy;
    }

    // Robot 3 lägger tillbaka en busbar i raden under kameran. Finns ingen
    // rad där börjar den på en ny. false = raden är full eller står inte rätt.
    putBusbar() {
      const near = this.trp3.find((r) => Math.abs(r.pos) < TRP3.pitch / 2);
      if (!near) { this.trp3.push({ pos: 0, n: 1 }); return true; }
      if (Math.abs(near.pos) > TRP3.reach || near.n >= TRP3.perRow) return false;
      near.n++;
      return true;
    }

    // Roboten arbetar på en lyft palett. Varje del tar d.step ms.
    robotWork(d, st, p, dt) {
      st.undo = false;
      st.work += dt;
      // En rörelse tar d.step ms: halva tiden ut till paletten med delen,
      // halva tiden tillbaka. Delen hamnar på paletten mitt i rörelsen.
      const n = Math.floor(st.work / d.step + 0.5);
      if (d.task === 'box') {
        if (n >= 1 && !p.box && this.take([1])) p.box = true;
        st.busy = !p.box && this.left([1]) > 0;   // tomt magasin: roboten väntar
      } else if (d.task === 'cells') {
        if (p.box && !p.mode && n >= 1) p.mode = this.connection;   // cellerna vänds efter kopplingen
        const want = Math.min(GEO.cells, n);
        if (this.cellFeed === 'trp2') {
          // Cellen hämtas vid Utmatning 2. Står ingen cell indexerad där
          // väntar roboten vid Transportör 2 tills nästa är framme.
          while (p.box && p.cells < want) {
            if (!this.trp2.takeOutput()) { st.work = Math.min(st.work, p.cells * d.step + d.step / 2 - 1); break; }
            p.cells++;
          }
          st.busy = p.box && p.cells < GEO.cells && this.trp2.cellsLeft > 0;
        } else {
          while (p.box && p.cells < want && this.take([3, 4])) p.cells++;
          st.busy = p.box && p.cells < GEO.cells && this.left([3, 4]) > 0;
        }
      } else {
        // Robot 3 plockar en busbar ur raden under kameran i början av varje
        // rörelse och lägger den på modulen mitt i rörelsen. Är raden tom
        // väntar roboten vid bandet tills PLC:n har matat fram nästa rad.
        const want = BUSBARS[p.mode || this.connection];
        const can = p.box && p.cells === GEO.cells;
        if (st.start === null) st.start = p.busbars;          // busbars när paletten kom
        const need = can ? Math.max(0, want - st.start) : 0;
        const pickNow = Math.min(need, Math.floor(st.work / d.step) + 1);
        while (st.picked < pickNow) {
          const row = this.trp3Row(TRP3.reach);
          if (!row) break;
          row.n--;
          st.picked++;
        }
        if (st.picked < pickNow) st.work = Math.min(st.work, st.picked * d.step);   // står still tills busbars finns
        const placed = Math.min(st.picked, Math.floor(st.work / d.step + 0.5));
        if (can) p.busbars = Math.max(p.busbars, st.start + placed);
        st.busy = can && p.busbars < want && (st.picked > placed || !!this.trp3Row(TRP3.reach));
      }
      // Uppdrag slutfört: allt som går att göra på paletten är gjort och
      // roboten har hunnit tillbaka (halva rörelsen efter sista delen).
      // Saknas något som roboten bygger vidare på (modullåda, celler) har
      // den inget att göra och är klar direkt. Tomt magasin: inte klar.
      const want = BUSBARS[p.mode || this.connection];
      const finished = d.task === 'box' ? p.box
        : d.task === 'cells' ? !p.box || p.cells === GEO.cells
        : !(p.box && p.cells === GEO.cells) || p.busbars === want;
      if (!finished) st.finishAt = null;
      else if (st.finishAt === null) st.finishAt = st.work > dt ? st.work + d.step / 2 : 0;
      st.done = finished && st.work >= st.finishAt;
    }

    // Ett tidssteg. q = PLC:ns utgångar { 'Q1020.0': true, ... }.
    step(dt, q) {
      const P = GEO.palletLen;
      this.outputs = q;
      const on = (a) => this.power && !!q[a];
      // Fram och back samtidigt: omriktaren startar inte.
      const fwd = on(DRIVE.fwd), back = on(DRIVE.back);
      this.motorOn = fwd !== back && !this.faults.drive;
      this.laserOn = on(LASER);
      // Robotarna arbetar bara när PLC:n ger dem lov (robotgränssnittet).
      this.robotOn = INDEXES.map((d) => on(d.enable));
      // Transportör 3 matar fram busbarsraderna. Rader som åker av bandet försvinner.
      const t3f = on(TRP3.fwd), t3b = on(TRP3.back);
      this.trp3On = t3f !== t3b;
      if (this.trp3On && t3b) {
        // Bakåt: raderna åker bort från kameran, tills den bortersta når bandets ände.
        const d3 = (TRP3.speed * dt) / 1000;
        if (!this.trp3.some((r) => r.pos + d3 > TRP3.maxPos)) for (const r of this.trp3) r.pos += d3;
      } else if (this.trp3On) {
        for (const r of this.trp3) r.pos -= (TRP3.speed * dt) / 1000;
        this.trp3 = this.trp3.filter((r) => r.pos > TRP3.end);
      }

      this.trp2.step(dt, q, this.power);

      // Omriktaren rampar upp till full fart på ungefär 0,2 s. Back = negativ fart.
      const target = this.motorOn ? (back ? -GEO.speed : GEO.speed) : 0;
      this.speed += (target - this.speed) * Math.min(1, dt / 200);
      if (!this.motorOn && Math.abs(this.speed) < 0.5) this.speed = 0;
      if (this.speed > 1) this.lastDir = 1;
      else if (this.speed < -1) this.lastDir = -1;

      const ds = dt / GEO.stopTime;
      STOPS.forEach((s, i) => {
        this.stops[i] = on(s.valve) ? Math.max(0, this.stops[i] - ds) : Math.min(1, this.stops[i] + ds);
      });
      STOPS_BACK.forEach((s, i) => {
        this.stopsBack[i] = on(s.valve) ? Math.max(0, this.stopsBack[i] - ds) : Math.min(1, this.stopsBack[i] + ds);
      });

      // Indexeringen. Står en palett snett över den kommer den inte upp.
      const di = dt / GEO.indexTime;
      INDEXES.forEach((d, i) => {
        const st = this.indexes[i];
        const up = on(d.up), down = on(d.down);
        if (up && !down) st.dir = 1;
        else if (down && !up) st.dir = -1;
        const over = this.pallets.filter((p) => p.x < d.x + P / 2 && p.x + P > d.x - P / 2);
        const aligned = over.find((p) => Math.abs(p.x + P / 2 - d.x) <= GEO.alignTol);
        const blocked = over.some((p) => p !== aligned && !p.lifted);
        const max = blocked ? 0.15 : 1;
        if (st.dir > 0 && st.pos < max) st.pos = Math.min(max, st.pos + di);
        if (st.dir < 0) st.pos = Math.max(0, st.pos - di);
        if (aligned && st.pos >= 0.5 && !aligned.lifted) { aligned.lifted = true; aligned.x = d.x - P / 2; }
        if (st.pos < 0.5) for (const p of over) p.lifted = false;

        // Roboten arbetar när paletten står uppe. Nödstoppet stoppar den.
        const held = over.find((p) => p.lifted);
        // Utan lov (HÅLL CYKEL, nödstopp) står roboten still mitt i rörelsen.
        if (held && st.pos > 0.95 && this.robotOn[i]) {
          // Robotarna bygger när bandet senast gick framåt och plockar isär när
          // det gick bakåt. En palett som står kvar efter bakåtflödet byggs
          // alltså när flödet startas framåt igen.
          (this.lastDir < 0 ? this.robotUndo : this.robotWork).call(this, d, st, held, dt);
          // Roboten lämnar hempositionen när den börjar röra sig och är
          // tillbaka när uppdraget är klart.
          if (st.done) { this.robotHome[i] = true; this.robotAway[i] = false; }
          else if (st.work > 0) { this.robotHome[i] = false; this.robotAway[i] = true; }
        }
        else if (!held || st.pos < 0.95) {
          // Paletten åker iväg medan roboten är på väg tillbaka, till exempel när
          // programmet ser att alla celler ligger på plats. Har roboten kvar
          // sitt lov går den färdigt hem. Utan lov står den kvar.
          if (st.work > 0 && this.robotOn[i]) { this.robotHome[i] = true; this.robotAway[i] = false; }
          Object.assign(st, { work: 0, busy: false, done: false, finishAt: null, picked: 0, start: null, undo: false, held: 0 });
        }
      });

      const d = (this.speed * dt) / 1000;
      this.beltPos += d;

      const holds = (ix) => this.pallets.some((o) => o.lifted && Math.abs(o.x + P / 2 - ix.x) < 1);
      if (d >= 0) {
        // Framåt. Främsta paletten först. En palett stannar mot ett stopp som
        // är uppe, mot en indexering som är på väg upp, mot paletten framför
        // eller mot banans ände. En lyft palett står still.
        this.pallets.sort((a, b) => b.x - a.x);
        let aheadRear = Infinity;
        for (const p of this.pallets) {
          if (!p.lifted) {
            let maxX = Math.min(aheadRear, GEO.beltLen) - P;
            const front = p.x + P;
            STOPS.forEach((s, i) => {
              if (this.stops[i] > 0.5 && front <= s.x + 0.001) maxX = Math.min(maxX, s.x - P);
            });
            INDEXES.forEach((ix, i) => {
              const edge = ix.x - P / 2;
              if (this.indexes[i].pos > 0.05 && !holds(ix) && front <= edge + 0.001) maxX = Math.min(maxX, edge - P);
            });
            const x = Math.max(p.x, Math.min(p.x + d, maxX));
            if (x > p.x + 1e-6) p.back = false;
            p.x = x;
          }
          aheadRear = p.x;
        }
      } else {
        // Bakåt. Sista paletten först. Stoppen i framriktning fjädrar undan,
        // och stoppen i bakriktning håller paletten med bakkanten. Paletterna
        // köar också mot en indexering som är uppe och mot banans början.
        this.pallets.sort((a, b) => a.x - b.x);
        let behindFront = 0;
        for (const p of this.pallets) {
          if (!p.lifted) {
            let minX = behindFront;
            STOPS_BACK.forEach((s, i) => {
              if (this.stopsBack[i] > 0.5 && p.x >= s.x - 0.001) minX = Math.max(minX, s.x);
            });
            INDEXES.forEach((ix, i) => {
              const edge = ix.x + P / 2;
              if (this.indexes[i].pos > 0.05 && !holds(ix) && p.x >= edge - 0.001) minX = Math.max(minX, edge);
            });
            const x = Math.min(p.x, Math.max(p.x + d, minX));
            // Bakåt syns inget lim: modullådan töms på lim direkt.
            if (x < p.x - 1e-6) { p.back = true; p.glue = 0; }
            p.x = x;
          }
          behindFront = p.x + P;
        }
      }

      // Simulering 1: lasern lyser över modulen som passerar. Bara framåt.
      if (this.laserOn && this.speed > 0) {
        for (const p of this.pallets) {
          if (p.box && p.x + P > GEO.laser[0] && p.x < GEO.laser[1]) {
            p.laser = true;
            // Botten blir svartgrå allteftersom modulen åker in under lasern.
            p.laserMm = Math.min(P, Math.max(p.laserMm || 0, p.x + P - GEO.laser[0]));
          }
        }
      }

      // Robot 1 limmar botten i modullådan vid Simulering 2, när en palett med
      // modullåda står mot stoppet. Arbetet vid Inmatning 1 går först.
      // Bakåt blir det ingen limning.
      const lim = STOPS.find((s) => s.glue);
      const atLim = this.pallets.find((p) => p.box && !p.back && Math.abs(p.x + P - lim.x) < 1);
      this.gluing = !!(atLim && atLim.glue < 1 && this.robotOn[0] && !this.indexes[0].busy);
      if (this.gluing) {
        atLim.glue = Math.min(1, atLim.glue + dt / GEO.glueTime);
        this.robotHome[0] = atLim.glue >= 1;   // limningen avbruten: roboten står kvar vid lådan
        this.robotAway[0] = atLim.glue < 1;
      }


      // TILL UTGÅNGSLÄGE: "+ROBn Hem" kör roboten till hempositionen (1,5 s),
      // när den inte har lov att arbeta.
      INDEXES.forEach((d, i) => {
        if (on(d.homeCmd) && !this.robotHome[i] && !on(d.enable)) {
          this.homeTimer[i] += dt;
          if (this.homeTimer[i] >= GEO.homeTime) { this.robotHome[i] = true; this.robotAway[i] = false; this.indexes[i].busy = false; }
        } else this.homeTimer[i] = 0;
      });

      // Vision vid Simulering 3: kontrollerar paletten som står mot stoppet.
      // Bakåt blir det ingen kontroll.
      const vs = STOPS.find((s) => s.vision);
      const atVision = this.pallets.find((p) => !p.back && Math.abs(p.x + P - vs.x) < 1);
      this.visionTimer = atVision && this.power ? this.visionTimer + dt : 0;
      if (atVision && this.visionTimer >= GEO.visionTime && !atVision.check) {
        atVision.check = complete(atVision) ? 'ok' : 'fel';
      }
    }
  }

  const LAYOUT = { STOPS, STOPS_BACK, INDEXES, SENSORS, DRIVE, ESTOP, SAFETY_FEEDBACK, LASER, SENSOR_BEFORE, SENSOR_AFTER, STOP_SHAPE, INDEX_SHAPE, BUSBARS, MAGS, TRP3 };
  root.Plant = Plant;
  root.PLANT_GEO = GEO;
  root.PLANT_LAYOUT = LAYOUT;
  root.PLANT_GUARDS = GUARDS;
  root.plantComplete = complete;
  if (typeof module !== 'undefined') module.exports = { Plant, PLANT_GEO: GEO, PLANT_LAYOUT: LAYOUT, PLANT_GUARDS: GUARDS, complete };
})(typeof window !== 'undefined' ? window : globalThis);
