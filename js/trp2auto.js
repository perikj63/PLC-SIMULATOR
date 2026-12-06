// Standardprogrammet för Transportör 2 (+TRP2), steg B. I cellen kör PLC:n
// alla transportörer i samma program. I simulatorn styr eleverna oftast bara
// Transportör 1, så den här delen kör TRP2 när elevens program inte gör det.
// Den motsvarar cellens standardprogram, precis som handkörningen i app.js,
// och styr bara via in- och utgångar.
//
// Samma steg som exempel 6, plus bakåtflödet:
//
//   Framåt   Robot 4 och 5 lägger celler vid Inmatning 2. Bandet går hela
//            tiden och cellerna köar mot stoppen.
//            Simulering 4 (OCV): stopp, fixera, piggar ner, test, piggar upp,
//            släpp. Simulering 5: plasmalampan lyser när givaren ser en cell.
//            Utmatning 2: cellen längst fram fixeras och Robot 2 tar den till
//            modulen vid Montering 1. Sedan släpps nästa fram.
//   Bakåt    Robot 2 lägger tillbaka cellerna vid Utmatning 2. Alla stopp och
//            fixeringar i framriktning är öppna och bandet går bakåt. Vid
//            Inmatning 2 fixeras cellen längst fram och Robot 4 eller 5 tar
//            den till magasinet. Sedan släpps nästa fram.
//
// Riktningen följer Transportör 1: den som Transportör 1 senast kördes åt.
// Programmet går när automatikcykeln går (START CYKEL lyser fast i AUTO).
// TILL UTGÅNGSLÄGE öppnar fixeringarna och piggarna och kör Robot 4 och 5 hem.
(function (root) {
  'use strict';

  const L2 = root.TRP2_LAYOUT || require('./trp2.js').TRP2_LAYOUT;
  const cyl = Object.fromEntries(L2.CYLS.map((c) => [c.id, c]));
  const occ = Object.fromEntries(L2.SENS2.map((s) => [s.name, s.addr]));
  const TEST_TIME = 1000;   // spänningstestet: piggarna nere så här länge
  const FRAM = ['s4Sep', 's4Stop', 's4Index', 's4Pin', 'utSep', 'utStop', 'utIndex'];
  const BAK = ['inmIndex', 'inmStop', 'inmSep'];

  // Alla utgångar som programmet styr. Robot 2 hör till Transportör 1.
  const OUTPUTS = [
    ...L2.CYLS.flatMap((c) => [c.from, c.to]),
    L2.DRIVE2.fwd, L2.DRIVE2.back, L2.PLASMA_LAMP, L2.TEST_OK, L2.TEST_FEL,
    ...L2.ROBOTS2.flatMap((r) => [r.enable, r.homeCmd]),
  ];

  class Trp2Auto {
    // trp1: omriktaren på Transportör 1 ({ fwd, back }), för riktningen.
    constructor(trp1) {
      this.trp1 = trp1;
      this.reset();
    }

    reset() {
      this.sS4 = 0;        // Simulering 4
      this.sUt = 0;        // Utmatning 2
      this.sIn = 0;        // Inmatning 2, bakåt
      this.dir = 1;        // 1 = framåt, -1 = bakåt
      this.hemkor = false;
      this.testFrom = null;
      this.homePrev = false;
    }

    // En PLC-cykel. i: ingångarna, q: utgångarna (TRP2-utgångarna skrivs
    // över). o.kor: cykeln går. o.home: TILL UTGÅNGSLÄGE är tryckt. o.t: tid i ms.
    scan(i, q, o) {
      const to = (id) => cyl[id].sTo.every((a) => i[a]);
      const from = (id) => cyl[id].sFrom.every((a) => i[a]);
      const kor = !!o.kor;

      // Riktningen: den som Transportör 1:s omriktare senast fick.
      const f1 = q[this.trp1.fwd], b1 = q[this.trp1.back];
      const dir = b1 && !f1 ? -1 : f1 && !b1 ? 1 : this.dir;
      if (dir !== this.dir) { this.sS4 = 0; this.sUt = 0; this.sIn = 0; }
      this.dir = dir;

      // TILL UTGÅNGSLÄGE (flanken), bara när cykeln inte går.
      if (o.home && !this.homePrev && !kor) { this.hemkor = true; this.sS4 = 0; this.sUt = 0; this.sIn = 0; }
      this.homePrev = !!o.home;
      const iHem = ['s4Index', 's4Pin', 'utIndex', 'inmIndex'].every(from)
        && L2.ROBOTS2.every((r) => i[r.atHome]) && !i[L2.DRIVE2.running];
      if (this.hemkor && (iHem || kor)) this.hemkor = false;
      const hem = this.hemkor;

      for (const a of OUTPUTS) q[a] = false;
      const set = (id, side, v) => { if (v) q[cyl[id][side]] = true; };

      if (dir > 0) {
        // ---- Simulering 4 spänningskontroll (OCV) ----
        const s = this.sS4;
        if (s === 0 && i[occ['Simulering 4 stopp belagd']] && to('s4Stop') && kor) this.sS4 = 10;
        else if (s === 10 && to('s4Index') && kor) this.sS4 = 20;
        else if (s === 20 && to('s4Pin') && kor) this.sS4 = 30;
        else if (s === 30 && o.t - this.testFrom >= TEST_TIME && kor) this.sS4 = 40;
        else if (s === 40 && from('s4Pin') && kor) this.sS4 = 50;
        else if (s === 50 && from('s4Index') && kor) this.sS4 = 60;
        else if (s === 60 && !i[occ['Simulering 4 stopp belagd']] && kor) this.sS4 = 70;
        else if (s === 70 && to('s4Stop') && kor) this.sS4 = 80;
        else if (s === 80 && from('s4Sep') && kor) this.sS4 = 0;
        if (this.sS4 !== 30) this.testFrom = o.t;
        const t = this.sS4;
        set('s4Stop', 'to', kor && (t === 0 || t === 70));
        set('s4Stop', 'from', t === 60);
        set('s4Sep', 'to', t === 10);
        set('s4Sep', 'from', t === 80);
        set('s4Index', 'to', t === 10);
        set('s4Index', 'from', t === 50 || hem);
        set('s4Pin', 'to', t === 20);
        set('s4Pin', 'from', t === 40 || hem);
        q[L2.TEST_OK] = t === 30;
        q[L2.PLASMA_LAMP] = kor && !!i[occ['Simulering 5 plasma belagd']];

        // ---- Utmatning 2: cellen längst fram till Robot 2 ----
        const u = this.sUt;
        if (u === 0 && i[occ['Utmatning 2 indexering fram belagd']] && kor) this.sUt = 10;
        else if (u === 10 && to('utIndex') && to('utStop') && kor) this.sUt = 20;
        else if (u === 20 && !i[occ['Utmatning 2 indexering belagd']] && kor) this.sUt = 30;
        else if (u === 30 && from('utIndex') && kor) this.sUt = 40;
        else if (u === 40 && from('utStop') && from('utSep') && kor) this.sUt = 0;
        const v = this.sUt;
        for (const id of ['utIndex', 'utStop', 'utSep']) set(id, 'to', v === 10);
        set('utIndex', 'from', v === 30 || hem);
        set('utStop', 'from', v === 40);
        set('utSep', 'from', v === 40);

        // Bakåtstoppen vid Inmatning 2 öppna, annars fixeras den nya cellen.
        for (const id of BAK) set(id, 'from', !from(id));
        q[L2.DRIVE2.fwd] = kor && !hem;
        for (const r of L2.ROBOTS2) q[r.enable] = kor && !hem;
      } else {
        // ---- Bakåt: allt i framriktning öppet ----
        for (const id of FRAM) set(id, 'from', !from(id));
        const open = FRAM.every(from);

        // ---- Inmatning 2: cellen längst fram till Robot 4 eller 5 ----
        const n = this.sIn;
        if (n === 0 && i[occ['Inmatning 2 indexering bak belagd']] && kor) this.sIn = 10;
        else if (n === 10 && to('inmIndex') && to('inmStop') && kor) this.sIn = 20;
        else if (n === 20 && !i[occ['Inmatning 2 belagd']] && kor) this.sIn = 30;
        else if (n === 30 && from('inmIndex') && kor) this.sIn = 40;
        else if (n === 40 && from('inmStop') && from('inmSep') && kor) this.sIn = 0;
        const w = this.sIn;
        for (const id of BAK) set(id, 'to', w === 10);
        set('inmIndex', 'from', w === 30 || hem);
        set('inmStop', 'from', w === 40);
        set('inmSep', 'from', w === 40);

        q[L2.DRIVE2.back] = kor && !hem && open;
        for (const r of L2.ROBOTS2) q[r.enable] = kor && !hem;   // roboten tar cellen när den är fixerad
      }
      for (const r of L2.ROBOTS2) q[r.homeCmd] = hem;
    }
  }

  // Vilka transportörer skriver programmet src till? Ett tagg-namn inom
  // citattecken eller en %Q-adress räknas, kommentarer inte.
  // { trp1, trp2 }: true om någon utgång till transportören skrivs.
  Trp2Auto.writes = (src, ioTags) => {
    const txt = src.replace(/\(\*[\s\S]*?\*\)/g, '').replace(/\/\/.*$/gm, '');
    const used = (x) => txt.includes(`"${x.name}"`) || txt.includes('%' + x.addr);
    const outs = ioTags.filter((x) => x.addr[0] === 'Q' && used(x));
    return {
      trp2: outs.some((x) => OUTPUTS.includes(x.addr)),
      trp1: outs.some((x) => /^\+(TRP1|MNT1|UC1)-/.test(x.name) && !OUTPUTS.includes(x.addr)),
    };
  };
  Trp2Auto.OUTPUTS = OUTPUTS;
  root.Trp2Auto = Trp2Auto;
  if (typeof module !== 'undefined') module.exports = { Trp2Auto };
})(typeof window !== 'undefined' ? window : globalThis);
