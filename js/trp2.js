// Transportör 2 (+TRP2): en ackumulerande FlexLink-bana som kör battericeller
// från Robot 4 och 5 till Robot 2, som på EPLAN-blad 26 "Layout Transportör 2"
// (PDF-sida 21) och funktionsbeskrivningen avsnitt 2.5.
//
//   Inmatning 2      Robot 4 och 5 lägger varannan cell på bandet
//   Simulering 4     OCV Measurement: cellens tomgångsspänning (open circuit
//                    voltage) mäts. Stopp, cellen fixeras, piggar ner, lampa
//   Simulering 5     Plasma Cleaning: cellen plasmarengörs, en lampa lyser
//                    medan cellen passerar
//   Utmatning 2      cellen längst fram indexeras och Robot 2 plockar den
//
// Cellerna åker direkt på bandet, utan paletter. Banan går åt båda hållen och
// har därför stopp och separering i båda ändar. Stoppen, separeringarna och
// indexeringarna är dubbelverkande cylindrar: FRÅN-ventilen öppnar, TILL-
// ventilen stänger. Utan signal står cylindern kvar. Givarna FRÅN och TILL
// visar ändlägena. En cylinder märkt "fram" håller bara celler som åker
// framåt, en märkt "bak" bara bakåt. Bakåt åt andra hållet glider cellen förbi.
//
// Funktionen vid Utmatning 2 (och spegelvänt vid Inmatning 2):
//   cell 1 når änden -> indexering TILL -> stopp TILL håller cell 2 ->
//   separering TILL håller cell 3. När Robot 2 har tagit cell 1 öppnas de
//   igen och nästa cell kommer fram.
//
// s = läget längs banan i mm, 0 vid Inmatning 2 och END vid Utmatning 2.
// En cell ligger mellan a (bakkant) och a + CELL. Framåt ökar s.
(function (root) {
  'use strict';

  const CELL = 150;                 // cellen i sin hållare, längs banan
  const GEO2 = {
    horiz: 3045,                    // raka biten från Inmatning 2 till kurvan
    radius: 667,                    // kurvans radie
    vert: 1262,                     // raka biten ner till Utmatning 2
    speed: 250,                     // bandhastighet mm/s
    cylTime: 300,                   // cylindrarnas gångtid
    testTime: 800,                  // spänningskontrollen tar så lång tid med piggarna nere
    robotStep: 4000,                // Robot 4/5: hämta i magasinet, lägga på bandet, tillbaka
    robot2Step: 1000,               // Robot 2 plockar cellen vid Utmatning 2
    homeTime: 1500,                 // Robot 4/5 går till hempositionen
    cell: CELL,
  };
  GEO2.len = Math.round(GEO2.horiz + (Math.PI / 2) * GEO2.radius + GEO2.vert);
  const END = GEO2.len;
  const S4 = 2550;                  // Simulering 4: stoppet, cellen står framför
  const PLASMA = [2780, 2950];      // Simulering 5: lampornas zon
  GEO2.s4 = S4;
  GEO2.plasma = PLASMA;

  // Cylindrar. kind: stop (håller cellen vid linjen x), sep (klämmer cellen
  // som står över x och håller dem bakom), index (fixerar cellen i zonen
  // [x - CELL, x] framåt eller [x, x + CELL] bakåt), pin (spänningspiggar).
  // from/to: ventilerna FRÅN och TILL. sFrom/sTo: ändlägesgivarna.
  const CYLS = [
    { id: 'inmIndex', name: 'Inmatning 2 indexering bak', kind: 'index', dir: 'bak', x: 0,
      from: 'Q1412.0', to: 'Q1413.0', sFrom: ['I1412.1', 'I1412.2'], sTo: ['I1413.1', 'I1413.2'] },
    { id: 'inmStop', name: 'Inmatning 2 stopp bak', kind: 'stop', dir: 'bak', x: CELL,
      from: 'Q1412.3', to: 'Q1413.3', sFrom: ['I1412.4'], sTo: ['I1413.4'] },
    { id: 'inmSep', name: 'Inmatning 2 separering bak', kind: 'sep', dir: 'bak', x: 2 * CELL,
      from: 'Q1412.5', to: 'Q1413.5', sFrom: ['I1412.6', 'I1412.7'], sTo: ['I1413.6', 'I1413.7'] },
    { id: 's4Sep', name: 'Simulering 4 separering', kind: 'sep', dir: 'fram', x: S4 - CELL,
      from: 'Q1532.0', to: 'Q1533.0', sFrom: ['I1532.1', 'I1532.2'], sTo: ['I1533.1', 'I1533.2'] },
    { id: 's4Stop', name: 'Simulering 4 stopp', kind: 'stop', dir: 'fram', x: S4,
      from: 'Q1512.0', to: 'Q1513.0', sFrom: ['I1512.1'], sTo: ['I1513.1'] },
    { id: 's4Index', name: 'Simulering 4 indexering', kind: 'index', dir: 'fram', x: S4,
      from: 'Q1512.2', to: 'Q1513.2', sFrom: ['I1512.3', 'I1512.4'], sTo: ['I1513.3', 'I1513.4'] },
    { id: 's4Pin', name: 'Simulering 4 spänningskontroll', kind: 'pin', dir: 'fram', x: S4,
      from: 'Q1512.5', to: 'Q1513.5', sFrom: ['I1512.6'], sTo: ['I1513.6'] },
    { id: 'utSep', name: 'Utmatning 2 separering', kind: 'sep', dir: 'fram', x: END - 2 * CELL,
      from: 'Q1612.5', to: 'Q1613.5', sFrom: ['I1612.6', 'I1612.7'], sTo: ['I1613.6', 'I1613.7'] },
    { id: 'utStop', name: 'Utmatning 2 stopp', kind: 'stop', dir: 'fram', x: END - CELL,
      from: 'Q1612.3', to: 'Q1613.3', sFrom: ['I1612.4'], sTo: ['I1613.4'] },
    { id: 'utIndex', name: 'Utmatning 2 indexering', kind: 'index', dir: 'fram', x: END,
      from: 'Q1612.0', to: 'Q1613.0', sFrom: ['I1612.1', 'I1612.2'], sTo: ['I1613.1', 'I1613.2'] },
  ];

  // Belagd-givare: ser om det står en cell vid s. Adresserna är härledda från
  // namnregeln (BG14300 = %I1430.0), de sitter direkt på IO-Link-mastrarna.
  // Givarna vid stopp och separering sitter intill stoppytan, så att de bara
  // ser en cell som har kommit fram.
  const SENS2 = [
    { name: 'Inmatning 2 indexering bak belagd', addr: 'I1420.0', x: 20 },
    { name: 'Inmatning 2 belagd', addr: 'I1430.0', x: CELL / 2 },
    { name: 'Inmatning 2 stopp bak belagd', addr: 'I1440.0', x: CELL + 20 },
    { name: 'Inmatning 2 separering bak belagd', addr: 'I1450.0', x: 2 * CELL + 20 },
    { name: 'Simulering 4 separering belagd', addr: 'I1540.0', x: S4 - CELL - 20 },
    { name: 'Simulering 4 stopp belagd', addr: 'I1520.0', x: S4 - 20 },
    { name: 'Simulering 5 plasma belagd', addr: 'I1560.0', x: (PLASMA[0] + PLASMA[1]) / 2 },
    { name: 'Utmatning 2 separering belagd', addr: 'I1650.0', x: END - 2 * CELL - 20 },
    { name: 'Utmatning 2 stopp belagd', addr: 'I1640.0', x: END - CELL - 20 },
    { name: 'Utmatning 2 indexering belagd', addr: 'I1630.0', x: END - CELL / 2 },
    { name: 'Utmatning 2 indexering fram belagd', addr: 'I1620.0', x: END - 20 },
  ];

  // Omriktaren TA22000 förenklad till bitar, som TA21000. Robot 4 och 5 har
  // samma påhittade gränssnitt som Robot 1–3. Plasmalampan går via reläet
  // KF12 (%Q1.2, PDF-sida 56). Testlampan vid Simulering 4 sitter i
  // IO-Link-ljustornet PF15500; adresserna är härledda.
  const DRIVE2 = { fwd: 'Q2200.0', back: 'Q2200.1', running: 'I2200.0', fault: 'I2200.1' };
  const ROBOTS2 = [
    { id: 4, name: 'Robot 4', enable: 'Q3000.3', done: 'I3000.3', homeCmd: 'Q3001.3', atHome: 'I3001.3', mag: 3 },
    { id: 5, name: 'Robot 5', enable: 'Q3000.4', done: 'I3000.4', homeCmd: 'Q3001.4', atHome: 'I3001.4', mag: 4 },
  ];
  const PLASMA_LAMP = 'Q1.2';
  const TEST_OK = 'Q1550.0';
  const TEST_FEL = 'Q1550.1';
  const ROBOT2_ENABLE = 'Q3000.1';

  class Trp2 {
    // plant: anläggningen, för magasinen (take/put) och strömmen.
    constructor(plant) {
      this.plant = plant;
      this.reset();
    }

    reset() {
      // Cellerna på bandet. plasma: har passerat plasman när lampan lyste.
      // tested: spänningskontrollerad. id: löpnummer för ritningen.
      this.cells = [];
      this.nextId = 1;
      this.cyl = CYLS.map(() => ({ pos: 0, dir: 0 }));   // 0 = FRÅN, 1 = TILL
      this.speed = 0;
      this.beltPos = 0;
      this.motorOn = false;
      this.lastDir = 1;         // bandets senaste riktning: 1 = framåt, -1 = bakåt
      this.fault = false;
      this.testTimer = 0;
      // Robot 4 och 5. phase: idle, pick (på väg från magasinet), wait
      // (väntar på att Inmatning 2 är ledig och det är dess tur), back.
      // place: platsen i magasinet som roboten senast tog en cell ur.
      // home: i hemposition, som när simulatorn startar.
      this.robots = ROBOTS2.map(() => ({ phase: 'idle', t: 0, done: false, place: -1, home: true, homeT: 0 }));
      this.turn = 0;            // vems tur att lägga: index i ROBOTS2
      this.robot2 = { t: 0, busy: false };
      this.toRobot2 = 0;        // celler som Robot 2 har tagit
      this.outputs = {};
    }

    cylOf(id) {
      return this.cyl[CYLS.findIndex((c) => c.id === id)];
    }

    covered(x) {
      return this.cells.some((c) => x >= c.a && x < c.a + CELL);
    }

    inputs() {
      const io = {};
      CYLS.forEach((c, i) => {
        const p = this.cyl[i].pos;
        for (const a of c.sFrom) io[a] = p < 0.05;
        for (const a of c.sTo) io[a] = p > 0.95;
      });
      for (const s of SENS2) io[s.addr] = this.covered(s.x);
      io[DRIVE2.running] = this.motorOn && Math.abs(this.speed) > 1;
      io[DRIVE2.fault] = this.fault;
      ROBOTS2.forEach((r, i) => { io[r.done] = this.robots[i].done; io[r.atHome] = this.robots[i].home; });
      return io;
    }

    // Är zonen vid Inmatning 2 ledig, så att en robot kan lägga en cell?
    get placeFree() {
      return !this.cells.some((c) => c.a < CELL + 5);
    }

    // Cellen som står indexerad vid Utmatning 2, om indexeringen är TILL.
    get atOutput() {
      if (this.cylOf('utIndex').pos < 0.95) return null;
      return this.cells.find((c) => c.a + CELL >= END - 1) || null;
    }

    // Bakåt: cellen som står indexerad vid Inmatning 2, om indexeringen är TILL.
    get atInput() {
      if (this.cylOf('inmIndex').pos < 0.95) return null;
      return this.cells.find((c) => c.a <= 1) || null;
    }

    // Celler som finns kvar för Robot 2: på bandet, i Robot 4:s och 5:s
    // gripdon och i magasinen.
    get cellsLeft() {
      const held = this.robots.filter((r) => r.phase === 'pick' || r.phase === 'wait').length;
      return this.cells.length + held + this.plant.left([3, 4]);
    }

    // Robot 2 tar cellen som står indexerad vid Utmatning 2 (steg B, när
    // Transportör 1 och 2 körs tillsammans). false = ingen cell där än.
    takeOutput() {
      const cell = this.atOutput;
      if (!cell) return false;
      this.cells.splice(this.cells.indexOf(cell), 1);
      this.toRobot2++;
      return true;
    }

    // Bakåt lägger Robot 2 tillbaka en cell vid Utmatning 2. Det går bara när
    // platsen är ledig och fixeringen FRÅN. false = roboten får vänta.
    putOutput() {
      if (this.cylOf('utIndex').pos > 0.05) return false;
      if (this.cells.some((c) => c.a + CELL > END - CELL - 5)) return false;
      this.cells.push({ id: this.nextId++, a: END - CELL, plasma: true, tested: true, from: 2 });
      this.toRobot2--;
      return true;
    }

    step(dt, q, power) {
      this.outputs = q;
      const on = (a) => power && !!q[a];
      const fwd = on(DRIVE2.fwd), back = on(DRIVE2.back);
      this.motorOn = fwd !== back && !this.fault;
      const target = this.motorOn ? (back ? -GEO2.speed : GEO2.speed) : 0;
      this.speed += (target - this.speed) * Math.min(1, dt / 200);
      if (!this.motorOn && Math.abs(this.speed) < 0.5) this.speed = 0;
      if (this.speed > 1) this.lastDir = 1;
      else if (this.speed < -1) this.lastDir = -1;

      const dc = dt / GEO2.cylTime;
      CYLS.forEach((c, i) => {
        const st = this.cyl[i];
        const f = on(c.from), t = on(c.to);
        if (t && !f) st.dir = 1;
        else if (f && !t) st.dir = -1;
        else if (!f && !t) st.dir = 0;   // utan signal står cylindern kvar
        if (st.dir > 0) st.pos = Math.min(1, st.pos + dc);
        if (st.dir < 0) st.pos = Math.max(0, st.pos - dc);
      });

      this.moveCells(dt);
      this.robotsWork(dt, on);
      this.robot2Work(dt, on);

      // Simulering 4: piggarna nere på en fixerad cell i tillräckligt länge.
      const pin = this.cylOf('s4Pin').pos > 0.95, fixed = this.cylOf('s4Index').pos > 0.95;
      const atTest = this.cells.find((c) => Math.abs(c.a + CELL - S4) < 2);
      this.testTimer = pin && fixed && atTest ? this.testTimer + dt : 0;
      if (atTest && this.testTimer >= GEO2.testTime) atTest.tested = true;

      // Simulering 5: plasmalampan lyser över cellen som passerar framåt.
      if (on(PLASMA_LAMP) && this.speed > 0) {
        for (const c of this.cells) if (c.a + CELL > PLASMA[0] && c.a < PLASMA[1]) c.plasma = true;
      }
    }

    // Håller en cylinder fast cellen c (som inte får röra sig alls)?
    holds(c) {
      return CYLS.some((y, i) => {
        const p = this.cyl[i].pos;
        if (y.kind === 'sep') return p > 0.5 && c.a < y.x - 1 && c.a + CELL > y.x + 1;
        if (y.kind === 'index' || y.kind === 'pin') {
          // Fixeringen tar bara en cell som står mot stoppet eller änden.
          // En cell som fortfarande rullar dit fortsätter tills den är framme.
          if (p < (y.kind === 'pin' ? 0.05 : 0.5)) return false;
          const z0 = y.dir === 'fram' ? y.x - CELL : y.x;
          return Math.abs(c.a - z0) < 2;
        }
        return false;
      });
    }

    moveCells(dt) {
      const d = (this.speed * dt) / 1000;
      this.beltPos += d;
      if (d >= 0) {
        // Framåt. Främsta cellen först. Den stannar mot cellen framför, mot
        // banans ände och mot ett stopp eller en separering som är TILL.
        this.cells.sort((x, y) => y.a - x.a);
        let ahead = END;
        for (const c of this.cells) {
          if (!this.holds(c)) {
            let maxB = ahead;
            CYLS.forEach((y, i) => {
              if (y.dir !== 'fram' || this.cyl[i].pos < 0.5) return;
              if ((y.kind === 'stop' || y.kind === 'sep') && c.a + CELL <= y.x + 0.5) maxB = Math.min(maxB, y.x);
            });
            c.a = Math.max(c.a, Math.min(c.a + d, maxB - CELL));
          }
          ahead = c.a;
        }
      } else {
        // Bakåt. Sista cellen först, samma sak spegelvänt.
        this.cells.sort((x, y) => x.a - y.a);
        let behind = 0;
        for (const c of this.cells) {
          if (!this.holds(c)) {
            let minA = behind;
            CYLS.forEach((y, i) => {
              if (y.dir !== 'bak' || this.cyl[i].pos < 0.5) return;
              if ((y.kind === 'stop' || y.kind === 'sep') && c.a >= y.x - 0.5) minA = Math.max(minA, y.x);
            });
            c.a = Math.min(c.a, Math.max(c.a + d, minA));
          }
          behind = c.a + CELL;
        }
      }
    }

    // Robot 4 och 5 lägger varannan cell på Inmatning 2. En robot hämtar en
    // cell i sitt magasin (halva rörelsen), väntar tills Inmatning 2 är ledig
    // och det är dess tur, lägger cellen och går tillbaka (andra halvan).
    // "+ROBn Klar" = har lagt en cell och är tillbaka, tills nästa läggs.
    //
    // Bakåt (bandet gick senast bakåt) plockar de i stället isär: roboten
    // tar cellen som står indexerad vid Inmatning 2 och lägger den i sitt
    // magasin. En robot som har en cell i gripdonet lägger tillbaka den.
    robotsWork(dt, on) {
      const half = GEO2.robotStep / 2;
      const back = this.lastDir < 0;
      ROBOTS2.forEach((r, i) => {
        const st = this.robots[i];
        // TILL UTGÅNGSLÄGE: "+ROBn Hem". Har roboten en cell i gripdonet
        // lägger den tillbaka den i magasinet på vägen hem.
        if (on(r.homeCmd) && !st.home) {
          st.homeT += dt;
          if (st.homeT >= GEO2.homeTime) {
            if (st.phase === 'pick' || st.phase === 'wait') this.plant.put([r.mag]);
            Object.assign(st, { phase: 'idle', t: 0, home: true, homeT: 0 });
          }
          return;
        }
        st.homeT = 0;
        if (!on(r.enable)) return;   // utan lov står roboten still
        if (st.phase !== 'idle') st.home = false;
        if (st.phase === 'idle' && back) {
          const cell = this.atInput;
          if (cell && this.turn === i) {
            this.cells.splice(this.cells.indexOf(cell), 1);
            this.turn = 1 - i;
            st.done = false;
            st.phase = 'ret'; st.t = 0;
          }
        } else if (st.phase === 'idle') {
          const k = this.plant.mags[r.mag].indexOf(true);   // platsen roboten tar ur
          if (this.plant.take([r.mag])) { st.phase = 'pick'; st.t = 0; st.place = k; }
        } else if (st.phase === 'ret') {
          // På väg till magasinet med cellen. Fullt magasin: roboten väntar.
          st.t += dt;
          if (st.t >= half) {
            const k = this.plant.mags[r.mag].lastIndexOf(false);
            if (this.plant.put([r.mag])) { st.place = k; st.phase = 'back'; st.t = 0; }
            else st.t = half;
          }
        } else if (st.phase === 'pick') {
          st.t += dt;
          if (st.t >= half) st.phase = 'wait';
        } else if (st.phase === 'wait' && back) {
          // Flödet har vänt: cellen går tillbaka till magasinet.
          st.phase = 'ret'; st.t = 0;
        } else if (st.phase === 'wait') {
          if (this.turn === i && this.placeFree) {
            this.cells.push({ id: this.nextId++, a: 0, plasma: false, tested: false, from: r.id });
            this.turn = 1 - i;
            st.done = false;
            st.phase = 'back'; st.t = 0;
          }
        } else if (st.phase === 'back') {
          st.t += dt;
          if (st.t >= half) { st.phase = 'idle'; st.done = true; st.home = true; }
        }
      });
    }

    // Robot 2 plockar cellen som står indexerad vid Utmatning 2. I steg C är
    // det förenklat: den plockar när den har lov ("+ROB2 Kör") och cellen
    // försvinner. I steg B lägger den cellen i modullådan vid Montering 1.
    // När Transportör 1 och 2 körs tillsammans (plant.cellFeed = 'trp2')
    // tar Robot 2 i stället cellerna till modulen, i plant.js.
    robot2Work(dt, on) {
      if (this.plant.cellFeed === 'trp2') { this.robot2.busy = false; this.robot2.t = 0; return; }
      const cell = this.atOutput;
      this.robot2.busy = !!cell && on(ROBOT2_ENABLE);
      if (!this.robot2.busy) { this.robot2.t = 0; return; }
      this.robot2.t += dt;
      if (this.robot2.t >= GEO2.robot2Step) {
        this.cells.splice(this.cells.indexOf(cell), 1);
        this.toRobot2++;
        this.robot2.t = 0;
      }
    }
  }

  const LAYOUT2 = { CYLS, SENS2, DRIVE2, ROBOTS2, PLASMA_LAMP, TEST_OK, TEST_FEL, ROBOT2_ENABLE, CELL, END };
  root.Trp2 = Trp2;
  root.TRP2_GEO = GEO2;
  root.TRP2_LAYOUT = LAYOUT2;
  if (typeof module !== 'undefined') module.exports = { Trp2, TRP2_GEO: GEO2, TRP2_LAYOUT: LAYOUT2 };
})(typeof window !== 'undefined' ? window : globalThis);
