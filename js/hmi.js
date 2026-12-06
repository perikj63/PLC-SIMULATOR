// HMI:n i cellen, som pekskärmen ovanför manöverpanelen. Bildhuvud med
// driftmode, klocka och larmrad, bilderna i mitten och bildfoten med
// bildgrupper och bilder. Bilderna följer handhavandet (EA Handhavande
// maskin, avsnitt 7): Översikt, Startvillkor, Manuell, Diagnostik, Process
// och Underhåll.
//
// HMI:n läser anläggningen och PLC:n. Den styr bara det som cellens
// standardprogram sköter: maskin till/från, kvittera larm och lamptest.
// Elevens program ser inget av det, utom knapparna på manöverpanelen.
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);

  // Bildgrupper (nedre raden i bildfoten) och deras bilder (övre raden).
  // off = finns i cellen men inte i simulatorn.
  const GROUPS = [
    { id: 'oversikt', label: 'Översikt', pics: [
      { id: 'oversikt', label: 'Översikt' },
      // sub: en extra rad på knappen. Härifrån körs linen (Val av flöde).
      { id: 'trp1', label: 'Givarlayout Transportör 1', sub: 'Här kör vi linen', section: 'givare' },
      { id: 'mag1', label: 'Givarlayout Magasin 1' },
      { id: 'mnt1', label: 'Givarlayout Montering 1' },
      { id: 'trp2', label: 'Givarlayout Transportör 2' },
      { id: 'mag3', label: 'Givarlayout Magasin 3' },
      { id: 'mag4', label: 'Givarlayout Magasin 4' },
    ] },
    { id: 'start', label: 'Startvillkor', pics: [{ id: 'start', label: 'Startvillkor' }] },
    { id: 'manuell', label: 'Manuell', pics: [{ id: 'manuell', label: 'Transportör 1' }] },
    { id: 'diag', label: 'Diagnostik', pics: [{ id: 'larm', label: 'Larm' }, { id: 'historik', label: 'Larmhistorik' }] },
    { id: 'process', label: 'Process', pics: [{ id: 'process', label: 'Skiftregister TRP1 Fram' }] },
    { id: 'underhall', label: 'Underhåll', pics: [{ id: 'underhall', label: 'Underhåll' }] },
  ];
  const ALL_PICS = GROUPS.flatMap((g) => g.pics.map((p) => Object.assign({ group: g.id }, p)));

  // Larm som HMI:n övervakar, som ProDiag i cellen. Larm måste kvitteras med
  // ÅTERSTÄLL LARM. Varningar och meddelanden försvinner av sig själva.
  const ALARMS = [
    { id: 'estop', kind: 'Larm', station: 'Robotcell', text: 'Nödstopp intryckt (+UC101-SG8200): strömmen till motor och ventiler är bruten',
      when: (c) => c.plant.panel.estop },
    { id: 'safety', kind: 'Larm', station: 'Robotcell', text: 'Nödstoppskretsen är bruten. Tryck ÅTERSTÄLLNING SÄKERHET',
      when: (c) => !c.plant.panel.estop && !c.plant.safetyOk },
    { id: 'drive', kind: 'Larm', station: '+TRP1', text: 'Frekvensomriktaren +TRP1-TA21000 har fel',
      when: (c) => c.plant.faults.drive },
    { id: 'plcfel', kind: 'Larm', station: 'PLC_1', text: 'PLC:n gick till STOP på grund av ett fel i programmet',
      when: (c) => !!c.plc.error },
    { id: 'plcstop', kind: 'Varning', station: 'PLC_1', text: 'PLC:n är i STOP. Styrknappar → MASKIN TILL',
      when: (c) => !c.plc.run && !c.plc.error },
    { id: 'mag1', kind: 'Varning', station: '+TRP1', text: 'Magasin 1 är tomt. Robot 1 väntar på modullådor (Fyll på på bilden Givarlayout Magasin 1)',
      when: (c) => c.plant.left([1]) === 0 },
    { id: 'mag34', kind: 'Varning', station: '+MAG3/+MAG4', text: 'Magasin 3 och 4 är tomma. Robotarna väntar på celler (Fyll på på bilderna Givarlayout Magasin 3 och 4)',
      when: (c) => c.plant.left([3, 4]) === 0 },
    { id: 'man', kind: 'Meddelande', station: 'Robotcell', text: 'DRIFTMODE MAN: handkörning',
      when: (c) => !c.hmi.auto },
  ];

  // Utloggning efter så lång tid utan aktivitet i linen. I cellen 30 min.
  const LOGOUT_MS = 15 * 60 * 1000;

  // Startvillkoren, i den ordning de ska uppfyllas (handhavandet 7.2).
  // [text, vad det betyder i simulatorn, villkor]. null = tom rad.
  const START = [
    ['Tryck maskin till', 'Styrknappar → MASKIN TILL sätter PLC:n i RUN', (c) => c.plc.run],
    ['Återställ nödstoppsknappar', 'Dra ut nödstoppet på manöverpanelen', (c) => !c.plant.panel.estop],
    ['Återställ nödstoppskrets', 'Tryck ÅTERSTÄLLNING SÄKERHET, den blinkar blått', (c) => c.plant.safetyOk],
    ['Stäng skyddsgrindar', 'Grindarna finns inte i simulatorn', () => true],
    ['Återställ skydd', 'Grindarna finns inte i simulatorn', () => true],
    ['Robot 1 i auto', 'Robotarna i simulatorn står alltid i auto', () => true],
    ['Robot 2 i auto', 'Robotarna i simulatorn står alltid i auto', () => true],
    ['Robot 3 i auto', 'Robotarna i simulatorn står alltid i auto', () => true],
    ['Robot 4 i auto', 'Robotarna i simulatorn står alltid i auto', () => true],
    ['Robot 5 i auto', 'Robotarna i simulatorn står alltid i auto', () => true],
    null,
    null,
    ['Välj automatik', 'Vrid DRIFTMODE till AUTO', (c) => c.hmi.auto],
    ['Åtgärda och kvittera larm', 'Inga larm i Diagnostik. Tryck ÅTERSTÄLLNING LARM', (c, s) => !s.alarms.some((a) => a.def.kind === 'Larm')],
    ['Kör till utgångsläge', 'Tryck TILL UTGÅNGSLÄGE. Lampan blinkar vitt medan robotarna går hem och lyser fast när allt är i utgångsläge', (c, s) => s.running || s.homeLit],
    ['Starta automatikcykel', 'Tryck START CYKEL när den blinkar. Klart när den lyser fast', (c, s) => s.running],
  ];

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

  const clock = () => new Date().toLocaleTimeString('sv-SE');

  class HmiScreen {
    // ctx: { plant, plc, hmi, simTime(), setRun(on), store, gotoCode() }
    constructor(ctx) {
      this.c = ctx;
      this.alarms = [];      // aktuella larm: { def, active, acked, time }
      this.history = [];     // larmhistorik, nyast först
      this.prev = {};
      this.ackPrev = false;
      this.lastActive = 0;   // simuleringstid för senaste aktiviteten i linen
      this.lampTest = false;
      this.startLitSince = null;
      this.running = false;  // automatikcykeln är igång
      this.lastRender = 0;
      this.cleanUntil = 0;
      this.svg = $('plant');
      this.fullBox = this.svg.getAttribute('viewBox');
      this.renderers = {};
      this.build();
      const saved = ctx.store.get('plcsim.hmi');
      this.show(ALL_PICS.some((p) => p.id === saved && !p.off) ? saved : 'trp1');
    }

    // ------------------------------------------------------------------
    // Bildbyte
    // ------------------------------------------------------------------
    show(id) {
      const pic = ALL_PICS.find((p) => p.id === id);
      if (!pic || pic.off) return;
      this.pic = pic;
      this.c.store.set('plcsim.hmi', id);
      const sec = pic.section || pic.id;
      for (const s of document.querySelectorAll('.hv')) s.hidden = s.id !== 'hv-' + sec;
      // Givarlayouten syns också i Manuell. I cellen ser man den riktiga
      // maskinen när man handkör, här får ritningen ersätta den.
      if (sec === 'givare' || sec === 'manuell') {
        const wrap = this.svg.parentNode;
        const slot = sec === 'manuell' ? $('manualPlant') : $('hv-givare');
        if (wrap.parentNode !== slot) slot.prepend(wrap);
        this.svg.setAttribute('viewBox', pic.viewBox || this.fullBox);
        this.svg.classList.toggle('zoom', !!pic.viewBox);
        if (this.svg.zoomer) this.svg.zoomer.reset();   // bilden är utgångsläget för zoomen
      }
      for (const b of $('hmiGroups').children) b.classList.toggle('active', b.dataset.group === pic.group);
      const pics = $('hmiPics');
      pics.innerHTML = '';
      for (const p of GROUPS.find((g) => g.id === pic.group).pics) {
        const b = html('button', 'hb' + (p.id === id ? ' active' : ''), pics, p.label);
        if (p.sub) html('small', 'hb-sub', b, p.sub);
        if (p.off) { b.disabled = true; b.title = 'Finns i cellen men inte i simulatorn'; }
        else b.addEventListener('click', () => this.show(p.id));
      }
      this.lastRender = 0;
    }

    build() {
      const groups = $('hmiGroups');
      for (const g of GROUPS) {
        const b = html('button', 'hb', groups, g.label);
        b.dataset.group = g.id;
        b.addEventListener('click', () => this.show(g.pics.find((p) => !p.off).id));
      }
      $('hmiAlarm').addEventListener('click', (e) => { if (e.target.id !== 'hmiCode') this.show('larm'); });
      $('hmiCode').addEventListener('click', () => this.c.gotoCode());

      // Styrknappar: maskin till och från. I simulatorn är det PLC:ns RUN/STOP.
      const pop = $('hmiPopup');
      // Bara den som är inloggad får använda dem.
      $('hmiStyr').addEventListener('click', () => {
        if (!pop.hidden) { pop.hidden = true; return; }
        if (this.requireLogin('Styrknappar')) pop.hidden = false;
      });
      // Fliken står kvar öppen så att man ser MASKIN TILL bli grön.
      $('hmiOn').addEventListener('click', () => {
        if (!this.requireProgram('Maskinen kan inte startas.')) return;
        if (!this.c.plc.run && this.c.onNewStart) this.c.onNewStart();
        this.c.setRun(true);
        this.renderHead();
      });
      $('hmiOff').addEventListener('click', () => { this.c.setRun(false); this.renderHead(); });
      $('hmiPopClose').addEventListener('click', () => { pop.hidden = true; });

      // Inloggning med knappen eller kortet mot kortläsaren på panelen. Det
      // finns två behörigheter, som i cellen: Trainer1 och Admin1. Bara Admin1
      // får handköra (Manuell) och ändra under Process.
      this.user = '';
      // Rutan fälls ut under Logga in-knappen.
      const userPop = html('div', 'hmi-popup hmi-userpop', $('hmiLogin').parentNode);
      userPop.hidden = true;
      html('div', 'hv-title', userPop, 'Logga in');
      for (const [name, text] of [['Trainer1', 'Trainer1: köra cellen'], ['Admin1', 'Admin1: också handköra och ändra under Process']]) {
        const b = html('button', 'hb big', userPop, text);
        b.addEventListener('click', () => { setUser(name); userPop.hidden = true; });
      }
      html('button', 'hb', userPop, 'Avbryt').addEventListener('click', () => { userPop.hidden = true; });
      const setUser = (name) => {
        if (name && this.c.onNewStart) this.c.onNewStart();   // ny inloggning
        this.user = name;
        $('hmiLogin').textContent = name ? 'Logga ut' : 'Logga in';
        $('hmiLogin').classList.toggle('in', !!name);
        $('hmiUser').textContent = 'Användare: ' + name;
        for (const t of document.querySelectorAll('.rfid-tag')) t.classList.toggle('in', t.dataset.user === name);
        this.lastRender = 0;
        this.activity();
        if (!name) pop.hidden = true;   // utloggad: Styrknappar stängs
      };
      this.setUser = setUser;
      // Allt man trycker på i HMI:n och på manöverpanelen räknas som aktivitet.
      for (const box of document.querySelectorAll('.hmi-bezel, .panel-card')) {
        box.addEventListener('pointerdown', () => this.activity(), true);
        box.addEventListener('keydown', () => this.activity(), true);
      }
      const login = () => {
        // Inloggningen går också när maskinen är från, men det måste finnas
        // ett program i PLC:n. Grundprogrammet laddas in när simulatorn startar.
        if (this.user) { setUser(''); return; }
        if (this.requireProgram('Det går inte att logga in.')) userPop.hidden = false;
      };
      $('hmiLogin').addEventListener('click', login);
      const blinka = () => {
        $('rfid').classList.add('read');
        setTimeout(() => $('rfid').classList.remove('read'), 400);
      };
      $('rfid').addEventListener('click', () => { login(); blinka(); });

      // RFID-taggarna under taggläsaren. Klicka på en tagg, så förs den fram
      // till läsaren och läses, eller dra den dit. Läsaren loggar in med
      // taggens namn direkt. Samma tagg en gång till loggar ut, som i cellen.
      const läsTagg = (name) => {
        blinka();
        if (!this.requireProgram('Det går inte att logga in.')) return;
        userPop.hidden = true;
        setUser(this.user === name ? '' : name);
      };
      const överLäsaren = (x, y) => {
        const r = $('rfid').getBoundingClientRect();
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      };
      for (const tag of document.querySelectorAll('.rfid-tag')) {
        let start = null, flyttad = false;
        const flytta = (dx, dy, mjukt) => {
          tag.style.transition = mjukt ? 'transform .35s ease' : 'none';
          tag.style.transform = dx || dy ? `translate(${dx}px, ${dy}px) rotate(-8deg)` : '';
        };
        tag.addEventListener('pointerdown', (e) => {
          start = { x: e.clientX, y: e.clientY };
          flyttad = false;
          tag.setPointerCapture(e.pointerId);
        });
        tag.addEventListener('pointermove', (e) => {
          if (!start) return;
          const dx = e.clientX - start.x, dy = e.clientY - start.y;
          if (Math.abs(dx) + Math.abs(dy) > 5) flyttad = true;
          if (flyttad) { flytta(dx, dy, false); tag.classList.add('dras'); }
        });
        const släpp = (e) => {
          if (!start) return;
          start = null;
          tag.classList.remove('dras');
          if (flyttad) {
            // Dragen: läses bara om den släpps över läsaren.
            if (överLäsaren(e.clientX, e.clientY)) läsTagg(tag.dataset.user);
            flytta(0, 0, true);
            return;
          }
          // Klick: taggen åker fram till läsaren, läses och åker tillbaka.
          const r = $('rfid').getBoundingClientRect(), t = tag.getBoundingClientRect();
          flytta(r.left + r.width / 2 - (t.left + t.width / 2), r.top + r.height * 0.56 - (t.top + t.height / 2), true);
          setTimeout(() => läsTagg(tag.dataset.user), 330);
          setTimeout(() => flytta(0, 0, true), 750);
        };
        tag.addEventListener('pointerup', släpp);
        tag.addEventListener('pointercancel', () => { start = null; tag.classList.remove('dras'); flytta(0, 0, true); });
        // Med tangentbordet: Enter eller mellanslag läser taggen.
        tag.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); läsTagg(tag.dataset.user); }
        });
      }

      this.flows = [];
      this.buildOverview();
      this.buildFlow($('hv-givare'), 'gv-flow');
      this.buildTrp2();
      // Vilka namnrutor som syns väljs i Inställningar (app.js).
      this.buildStart();
      this.buildAlarms();
      this.buildHistory();
      this.buildProcess();
      this.buildMaintenance();
      this.buildMagazines();
      this.buildMontering1();
    }

    // ------------------------------------------------------------------
    // Val av flöde, som på HMI:n i cellen. Finns på Översikt cell och på
    // Givarlayout Transportör 1. PLC-programmet gör en pil blå när den
    // riktningen går att välja: höger (framåt) när cykeln är startad, vänster
    // (bakåt) när alla paletter har kommit till banans ände. Ett tryck på en
    // blå pil skickar HMI_FlodeFram eller HMI_FlodeBak till PLC:n så länge
    // den hålls in. Rutan för riktningen som körs blir grön.
    // ------------------------------------------------------------------
    buildFlow(parent, cls) {
      const flow = html('div', 'ov-flow' + (cls ? ' ' + cls : ''), parent);
      const arrow = (side, key, tag, text) => {
        const b = html('button', 'ov-arrow ' + side, null);
        b.setAttribute('aria-label', text);
        b.title = `${text}: ${tag}. Blå = går att välja.`;
        const set = (v) => { this.c.hmi[key] = v; };
        b.addEventListener('pointerdown', (e) => {
          if (!this.requireProgram('Det går inte att välja flöde.')) return;
          b.setPointerCapture(e.pointerId); set(true);
        });
        b.addEventListener('pointerup', () => set(false));
        b.addEventListener('pointercancel', () => set(false));
        return b;
      };
      const back = arrow('left', 'flowBack', '"HMI_FlodeBak" %M11.1', 'Kör bakåt');
      const fwd = arrow('right', 'flowFwd', '"HMI_FlodeFram" %M11.0', 'Kör framåt');
      flow.append(back);
      const boxBack = html('span', 'ov-flowbox', flow, 'Bakåt');
      boxBack.title = 'Lyser grönt när PLC:n sätter "HMI_FlodeBak_Aktiv" %M22.3';
      html('span', 'ov-flowname', flow, 'Val av flöde');
      const boxFwd = html('span', 'ov-flowbox', flow, 'Framåt');
      boxFwd.title = 'Lyser grönt när PLC:n sätter "HMI_FlodeFram_Aktiv" %M22.2';
      flow.append(fwd);
      this.flows.push({ flow, back, fwd, boxBack, boxFwd });
    }

    // Givarlayout Transportör 2: banan med givare och ventiler, som EPLAN-blad 26.
    buildTrp2() {
      const sec = document.createElement('section');
      sec.className = 'hv';
      sec.id = 'hv-trp2';
      sec.hidden = true;
      document.querySelector('.hmi-body').insertBefore(sec, $('hmiClean'));
      const svg = el('svg', { id: 'trp2Svg', viewBox: '0 0 1600 880', role: 'img', 'aria-label': 'Transportör 2 sedd uppifrån, med givare, stopp, separeringar och indexeringar' }, sec);
      this.trp2View = new root.Trp2View(svg, this.c.plant);
      if (root.SvgZoom) new root.SvgZoom(svg);
    }

    renderFlow() {
      const plc = this.c.plc;
      const m = (a) => plc.run && !!plc.mem[a];
      for (const f of this.flows) {
        f.fwd.classList.toggle('blue', m('M22.0'));
        f.back.classList.toggle('blue', m('M22.1'));
        f.boxFwd.classList.toggle('on', m('M22.2'));
        f.boxBack.classList.toggle('on', m('M22.3'));
        f.boxFwd.textContent = m('M22.2') ? 'Framåt aktivt' : 'Framåt';
        f.boxBack.textContent = m('M22.3') ? 'Bakåt aktivt' : 'Bakåt';
        f.fwd.classList.toggle('pressed', !!this.c.hmi.flowFwd);
        f.back.classList.toggle('pressed', !!this.c.hmi.flowBack);
      }
      // På Givarlayout Montering 1 (inzoomad ritning) syns inte valet.
      this.flows[1].flow.hidden = !!(this.pic && this.pic.viewBox);
    }

    // ------------------------------------------------------------------
    // Logik som går varje bildruta: larm, kvittering och om cykeln går.
    // ------------------------------------------------------------------
    update() {
      const c = this.c;
      this.checkAlarms();
      this.checkLogout();
      if (c.hmi.ack && !this.ackPrev) this.ack();   // ÅTERSTÄLLNING LARM på panelen (spärrad utan inloggning)
      this.ackPrev = c.hmi.ack;

      // Cykeln går när START CYKEL lyser fast. Den blinkar när linjen är redo.
      // Startvillkor 15: lampan i TILL UTGÅNGSLÄGE lyser fast (inte blinkar).
      const homeLit = c.plc.run && !!c.plc.mem['M20.2'];
      if (!homeLit) this.homeLitSince = null;
      else if (this.homeLitSince == null) this.homeLitSince = c.simTime();
      const lit = c.plc.run && !!c.plc.mem['M20.0'];
      // Villkoret står kvar grönt när START CYKEL trycks och den vita lampan
      // slocknar, så länge START CYKEL lyser (cykeln startar och går).
      this.homeLit = (homeLit && c.simTime() - this.homeLitSince >= 700) || (this.homeLit && lit);
      const t = c.simTime();
      if (!lit) this.startLitSince = null;
      else if (this.startLitSince === null) this.startLitSince = t;
      this.running = lit && c.hmi.auto && t - this.startLitSince >= 700;

      // Transportör 2 ritas varje bildruta, så att cellerna rör sig mjukt.
      if (this.pic.id === 'trp2') this.trp2View.render();
      const now = performance.now();
      if (now - this.lastRender < 100) return;
      this.lastRender = now;
      this.renderHead();
      this.renderFlow();
      const r = this.renderers[this.pic.section || this.pic.id];
      if (r) r();
      const left = Math.ceil((this.cleanUntil - now) / 1000);
      $('hmiClean').hidden = left <= 0;
      if (left > 0) $('hmiCleanLeft').textContent = left;
    }

    checkAlarms() {
      this.diagIo = this.c.plant.inputs();
      this.diagRaw = this.c.plant.rawInputs();
      this.diagDefs();
      for (const def of ALARMS.concat([...this.diag.values()])) {
        const on = !!def.when(this.c);
        if (on === !!this.prev[def.id]) continue;
        this.prev[def.id] = on;
        let a = this.alarms.find((x) => x.def === def);
        if (on) {
          if (!a) { a = { def }; this.alarms.unshift(a); }
          Object.assign(a, { active: true, acked: false, time: clock() });
          this.log(def, 'Inkommande');
        } else if (a) {
          a.active = false;
          this.log(def, 'Utgående');
          if (a.acked || def.kind !== 'Larm') this.alarms.splice(this.alarms.indexOf(a), 1);
        }
      }
    }

    // ------------------------------------------------------------------
    // Övervakning som ProDiag i cellen. Simulatorn larmar oavsett vilket
    // program som körs, när maskinen är till (PLC:n i RUN):
    //   Timeout: en cylinder når inte sitt ändläge inom 3 s, eller en
    //   givare ser inte paletten eller cellen som står där (trasig givare).
    //   Beläggningsfel: en givare ser något fast inget står där (något
    //   ligger framför givaren).
    //   Timeout, stopp: ett stopp är nere i 8 s medan bandet går utan att
    //   någon palett passerar (programmet väntar på en givare som inte kommer).
    // Givarfelen larmar efter 5 s, så att linan hinner reagera först.
    // ------------------------------------------------------------------
    held(id, cond, ms) {
      const t = this.c.simTime();
      if (!cond || !this.c.plc.run) { delete this.diagSince[id]; return false; }
      if (this.diagSince[id] == null) this.diagSince[id] = t;
      return t - this.diagSince[id] >= ms;
    }

    diagDefs() {
      if (!this.diag) {
        this.diag = new Map();
        this.diagSince = {};
        this.cylSensors = new Set();
        const tag = (a) => (root.IO_TAGS.find((x) => x.addr === a) || { name: a }).name;
        const add = (def) => this.diag.set(def.id, Object.assign({ kind: 'Larm' }, def));
        const on = (q) => this.c.plant.power && !!this.c.plant.outputs[q];
        // Indexeringarna på Transportör 1.
        for (const d of root.PLANT_LAYOUT.INDEXES) {
          this.cylSensors.add(d.sUp); this.cylSensors.add(d.sDown);
          add({ id: 'to-' + d.up, station: '+TRP1', text: `Timeout: ${d.name} kom inte upp (${tag(d.sUp)})`,
            when: () => this.held('to-' + d.up, on(d.up) && !on(d.down) && !this.diagIo[d.sUp], 3000) });
          add({ id: 'to-' + d.down, station: '+TRP1', text: `Timeout: ${d.name} kom inte ner (${tag(d.sDown)})`,
            when: () => this.held('to-' + d.down, on(d.down) && !on(d.up) && !this.diagIo[d.sDown], 3000) });
        }
        // Stoppen på Transportör 1: en palett har stått vid stoppet (givare 1)
        // och stoppet är nere medan bandet går, men givare 2 ser inte att den
        // passerar inom 8 s. Programmet väntar då på en givare som aldrig kommer
        // (till exempel en trasig "passerat"-givare). Ett stopp som bara hålls
        // nere, utan någon palett, larmar inte.
        const L = root.PLANT_LAYOUT;
        const armed = {};
        for (const [list, sign] of [[L.STOPS, 1], [L.STOPS_BACK, -1]]) {
          for (const st of list) {
            const id = 'pass-' + st.valve;
            add({ id, station: '+TRP1',
              text: `Timeout: paletten vid ${st.name} har inte passerat på 8 s (${tag(st.g2)})`,
              when: () => {
                if (!on(st.valve)) armed[id] = false;
                else {
                  if (this.diagIo[st.g1]) armed[id] = true;
                  if (this.diagIo[st.g2]) armed[id] = false;
                }
                return this.held(id, armed[id] && this.c.plant.motorOn && sign * this.c.plant.speed > 1, 8000);
              } });
          }
        }
        // Cylindrarna på Transportör 2.
        for (const c of root.TRP2_LAYOUT.CYLS) {
          for (const a of [...c.sTo, ...c.sFrom]) this.cylSensors.add(a);
          add({ id: 'to-' + c.to, station: '+TRP2', text: `Timeout: ${c.name} kom inte till TILL (${tag(c.sTo[0])})`,
            when: () => this.held('to-' + c.to, on(c.to) && !on(c.from) && !c.sTo.every((a) => this.diagIo[a]), 3000) });
          add({ id: 'to-' + c.from, station: '+TRP2', text: `Timeout: ${c.name} kom inte till FRÅN (${tag(c.sFrom[0])})`,
            when: () => this.held('to-' + c.from, on(c.from) && !on(c.to) && !c.sFrom.every((a) => this.diagIo[a]), 3000) });
        }
        this.diagTag = tag;
      }
      // Givare som PLC:n ser annorlunda än verkligheten (trasig eller skymd).
      // Larmet finns kvar i listan när felet tas bort, tills det kvitteras.
      const f = this.c.plant.faults;
      for (const [a, dead] of [[f.deadSensor, true], [f.stuckSensor, false]]) {
        if (!a || this.cylSensors.has(a)) continue;
        const id = (dead ? 'dead-' : 'stuck-') + a;
        if (this.diag.has(id)) continue;
        const t = root.IO_TAGS.find((x) => x.addr === a);
        const station = (t.name.match(/^\+\w+/) || ['Robotcell'])[0];
        const what = t.comment.replace(/\s*\([^)]*\)$/, '');   // utan "(palett framme)" och liknande
        this.diag.set(id, {
          id, kind: 'Larm', station,
          text: dead
            ? `Timeout: ${t.name} ser ingenting, fast det står något där (${what}). Kontrollera givaren`
            : `Beläggningsfel: ${t.name} ser något, men det står inget där (${what}). Kontrollera givaren`,
          when: () => {
            const fault = dead ? this.c.plant.faults.deadSensor === a : this.c.plant.faults.stuckSensor === a;
            return this.held(id, fault && this.diagIo[a] !== this.diagRaw[a], 5000);
          },
        });
      }
    }

    // ÅTERSTÄLL LARM: kvitterar alla larm. De som är borta försvinner ur listan.
    // Som när simulatorn startar: inga larm, tom historik och ProDiag-
    // övervakningen börjar om. Används när läraren byter fel, så att inget
    // från det förra felet syns kvar.
    resetAlarms() {
      this.alarms = [];
      this.history = [];
      this.prev = {};
      if (this.diagSince) this.diagSince = {};
      this.ackPrev = false;
      this.homeLitSince = null;
      this.homeLit = false;
      this.startLitSince = null;
      this.running = false;
      this.lastRender = 0;
      for (const b of ['larm', 'historik']) if (this.renderers[b]) this.renderers[b]();
    }

    ack() {
      for (const a of this.alarms) {
        if (a.def.kind === 'Larm' && !a.acked) { a.acked = true; this.log(a.def, 'Kvitterad'); }
      }
      this.alarms = this.alarms.filter((a) => a.active);
      this.lastRender = 0;
    }

    log(def, event) {
      this.history.unshift({ time: clock(), def, event });
      if (this.history.length > 200) this.history.pop();
    }

    status(a) {
      if (a.def.kind !== 'Larm') return 'Inkommande';
      if (a.active) return a.acked ? 'Inkommande, kvitterad' : 'Inkommande';
      return 'Utgående, ej kvitterad';
    }

    // Är enheterna i utgångsläge? TRP1: indexeringarna nere och bandet stilla.
    // TRP2: fixeringarna och piggarna FRÅN och bandet stilla. Robot: står i
    // hemposition.
    home() {
      const p = this.c.plant, t2 = p.trp2;
      const trp1 = p.indexes.every((s) => s.pos < 0.05) && Math.abs(p.speed) < 0.5;
      const L2 = root.TRP2_LAYOUT;
      const trp2 = L2.CYLS.every((c, i) => !(c.kind === 'index' || c.kind === 'pin') || t2.cyl[i].pos < 0.05) && Math.abs(t2.speed) < 0.5;
      const robots = [...p.robotHome, ...t2.robots.map((r) => r.home)];
      return { trp1, trp2, robots, all: trp1 && robots.every(Boolean) };
    }

    // Startvillkoren. När ett villkor inte är uppfyllt blir resten gula.
    // Rad 11 och 12 är reserver: de följer raden före, gula eller gröna.
    startSteps() {
      let blocked = false;
      return START.map((s, i) => {
        if (!s) return { n: i + 1, reserve: true, ok: !blocked };
        const met = !!s[2](this.c, this);
        const ok = met && !blocked;
        if (!met) blocked = true;
        return { n: i + 1, text: s[0], hint: s[1], ok, met };
      });
    }

    // ------------------------------------------------------------------
    // Bildhuvud, larmrad och informationsrad
    // ------------------------------------------------------------------
    // Meddelanderuta mitt på HMI:n med en OK-knapp.
    message(title, text) {
      if (!this.msgPop) {
        this.msgPop = html('div', 'hmi-popup hmi-msg', null);
        $('hmiClean').before(this.msgPop);
        this.msgTitle = html('div', 'hv-title', this.msgPop);
        this.msgText = html('p', 'hmi-msg-text', this.msgPop);
        html('button', 'hb big', this.msgPop, 'OK').addEventListener('click', () => { this.msgPop.hidden = true; });
      }
      this.msgTitle.textContent = title;
      this.msgText.textContent = text;
      this.msgPop.hidden = false;
    }

    // Finns det ett program i PLC:n? Annars en meddelanderuta och false.
    requireProgram(what) {
      if (this.c.plc.rt) return true;
      $('hmiPopup').hidden = true;
      this.message('Inget program i PLC:n', `${what} Ladda ner ett program till PLC:n först: välj ett exempel eller skriv ett eget och tryck Ladda ner till PLC (Ctrl+Enter).`);
      return false;
    }

    // Finns ett riktigt PLC-program? Med bara grundprogrammet går det att
    // logga in och sätta MASKIN TILL, men inget mer.
    requireRealProgram(what) {
      if (this.c.realProgram()) return true;
      this.message('Ladda ner ett PLC-program', `${what} går inte med bara grundprogrammet i PLC:n. Det räcker till att logga in och sätta MASKIN TILL. Programmet i editorn är inte nedladdat förrän du trycker Ladda ner till PLC (uppe i fältet står vilket program som finns i PLC:n). När sidan laddas om finns bara grundprogrammet i PLC:n.`);
      return false;
    }

    // Är någon inloggad? Annars en meddelanderuta och false. ÅTERSTÄLLNING
    // LARM och ÅTERSTÄLLNING SÄKERHET kräver inloggning, som i cellen.
    // Både Trainer1 och Admin1 får återställa.
    requireLogin(what) {
      if (this.user) return true;
      this.message('Logga in först', `${what} kräver inloggning. Tryck Logga in på HMI:n eller håll kortet mot kortläsaren på manöverpanelen. Både Trainer1 och Admin1 har behörighet.`);
      return false;
    }

    // Något händer i linen: någon trycker på HMI:n eller panelen, eller
    // maskinen rör sig. Utan aktivitet på 15 minuter loggas man ut.
    activity() {
      this.lastActive = this.c.simTime();
    }

    checkLogout() {
      const p = this.c.plant;
      const moving = p.motorOn || p.trp3On || p.gluing || p.indexes.some((s) => s.busy);
      if (!this.user || moving) { this.activity(); return; }
      if (this.c.simTime() - this.lastActive >= LOGOUT_MS) {
        const who = this.user;
        this.setUser('');
        this.message('Utloggad', `${who} loggades ut automatiskt efter ${LOGOUT_MS / 60000} minuter utan aktivitet i linen.`);
      }
    }

    // Får den inloggade handköra och ändra i skiftregistret?
    get admin() {
      return this.user === 'Admin1';
    }

    renderHead() {
      const c = this.c;
      // Styrknappar: röd när maskinen inte är till, grön när den är till.
      $('hmiStyr').classList.toggle('on', c.plc.run);
      $('hmiStyr').classList.toggle('off', !c.plc.run);
      $('hmiOn').classList.toggle('green', c.plc.run);   // MASKIN TILL lyser grön när maskinen är till
      $('hmiMode').textContent = `Driftmode: ${c.hmi.auto ? 'Auto' : 'Manuell'}${this.running ? ', kontinuerlig' : ''}`;
      $('hmiTime').textContent = new Date().toLocaleString('sv-SE');
      $('hmiWarn').classList.toggle('on', this.alarms.some((a) => a.def.kind !== 'Meddelande'));

      const a = this.alarms.find((x) => x.def.kind === 'Larm' && !x.acked)
        || this.alarms.find((x) => x.def.kind === 'Larm') || this.alarms[0];
      const line = $('hmiAlarm');
      line.className = 'hmi-alarm' + (a ? ' ' + { Larm: 'larm', Varning: 'varning', Meddelande: 'meddelande' }[a.def.kind] : '');
      $('hmiAlarmText').textContent = a ? `${a.def.station}: ${a.def.text}` : 'Inga larm';
      $('hmiAlarmTime').textContent = a ? a.time : '';
      $('hmiAlarmState').textContent = a ? this.status(a) : '';
      $('hmiAlarmCount').textContent = this.alarms.length > 1 ? `+${this.alarms.length - 1}` : '';

      const next = this.startSteps().find((s) => s.text && !s.ok);
      $('hmiInfo').textContent = next
        ? `Startvillkor ${next.n}: ${next.text}. ${next.hint}.`
        : 'Alla startvillkor uppfyllda. Automatikcykeln är igång.';
    }

    // ------------------------------------------------------------------
    // Översikt cell: hela cellen uppifrån som på HMI:n, enheter i
    // utgångsläge och val av flöde. Lägena är avlästa från HMI-bilden.
    // Transportör 2 och 3, Robot 4 och 5 och magasinen ritas men styrs inte
    // än. De står alltid i utgångsläge.
    // ------------------------------------------------------------------
    buildOverview() {
      const sec = $('hv-oversikt');
      const top = html('div', 'ov-top', sec);
      html('div', 'hv-title ov-title', top, 'Översikt cell');
      this.buildFlow(top);

      const body = html('div', 'ov', sec);
      const side = html('div', 'ov-side', body);
      html('div', 'ov-head', side, 'Enhet i utgångsläge:');
      // sim = styrs i simulatorn. De andra står alltid i utgångsläge.
      const units = [['TRP 1', true], ['TRP 2', true], ['Robot 1', true], ['Robot 2', true], ['Robot 3', true], ['Robot 4', true], ['Robot 5', true]];
      this.homeLeds = units.map(([name, sim]) => {
        const r = html('div', 'ov-unit', side);
        html('span', '', r, name + ':');
        if (!sim) r.title = 'Finns i cellen men styrs inte i simulatorn än';
        return html('span', 'ov-led', r);
      });

      const svg = el('svg', { viewBox: '320 380 1390 730', class: 'ov-svg', role: 'img', 'aria-label': 'Översikt över robotcellen' }, body);
      const G = root.PLANT_GEO, L = root.PLANT_LAYOUT;
      const ox = (mm) => 590 + (mm * 1020) / G.beltLen;   // Transportör 1 i bilden
      this.ox = ox;
      const off = (g, text) => { el('title', {}, g, text); return g; };
      const notSim = 'finns i cellen, styrs inte i simulatorn än';

      // Stängslet runt cellen
      const fence = [[350, 400, 350, 975], [350, 975, 480, 1092], [480, 1092, 1690, 1092], [1240, 390, 1240, 720],
        [1240, 525, 1655, 525], [1655, 525, 1655, 950]];
      for (const [x1, y1, x2, y2] of fence) el('line', { x1, y1, x2, y2, class: 'ov-fence' }, svg);
      el('line', { x1: 350, y1: 400, x2: 455, y2: 400, class: 'ov-fence' }, svg);
      el('line', { x1: 350, y1: 540, x2: 455, y2: 540, class: 'ov-fence' }, svg);
      el('line', { x1: 455, y1: 400, x2: 455, y2: 540, class: 'ov-fence' }, svg);

      // Magasin och utrustning runt cellen (styrs inte än)
      // label = text i bilden (magasinen som har egna HMI-bilder)
      const mag = (x, y, w, h, cls, name, label) => {
        off(el('rect', { x, y, width: w, height: h, class: 'ov-mag ' + (cls || '') }, svg), `${name}: ${notSim}`);
        if (label) el('text', { x: x + w / 2, y: y + h / 2 + 7, class: 'ov-magname', 'text-anchor': 'middle' }, svg, label);
      };
      mag(362, 412, 80, 112, '', 'Utrustning');
      mag(485, 405, 175, 107, 'dark', 'Vridbord');
      el('circle', { cx: 572, cy: 460, r: 44, class: 'ov-table' }, svg);
      el('line', { x1: 520, y1: 460, x2: 625, y2: 460, class: 'ov-table-bar' }, svg);
      mag(765, 405, 150, 66, '', 'Magasin 1 (Robot 1)');   // hyllan med modullådor
      el('text', { x: 840, y: 498, class: 'ov-magname', 'text-anchor': 'middle' }, svg, 'Mag 1');
      for (const x of [790, 820, 850, 880]) el('line', { x1: x, y1: 415, x2: x, y2: 462, class: 'ov-rack' }, svg);
      el('rect', { x: 995, y: 395, width: 230, height: 96, rx: 48, class: 'ov-mag' }, svg);
      mag(1060, 392, 105, 102, '', 'Utrustning');
      mag(470, 722, 132, 238, '', 'Utrustning');
      mag(485, 970, 85, 112, '', 'Skåp');
      mag(1622, 955, 68, 133, '', 'Skåp');

      // Robot 4 och 5 med sina magasin, och Transportör 2 som går dit
      mag(1250, 545, 160, 120, '', 'Magasin 4 (Robot 5)', 'Mag 4');
      mag(1480, 545, 165, 220, '', 'Magasin 3 (Robot 4)', 'Mag 3');
      for (let y = 600; y < 765; y += 20) el('line', { x1: 1485, y1: y, x2: 1530, y2: y, class: 'ov-rack' }, svg);
      const trp2 = off(el('g', { class: 'ov-trp2' }, svg), `+TRP2 Transportör 2: ${notSim}`);
      el('path', { d: 'M1015 850 L1015 760 Q1015 682 1090 682 L1540 682', class: 'ov-belt2' }, trp2);
      el('path', { d: 'M1015 850 L1015 760 Q1015 682 1090 682 L1540 682', class: 'ov-belt2-mid' }, trp2);
      el('rect', { x: 980, y: 705, width: 70, height: 145, class: 'ov-mag' }, trp2);
      for (let x = 1120; x < 1530; x += 52) el('rect', { x, y: 672, width: 30, height: 20, rx: 2, class: 'ov-pallet2' }, trp2);
      this.robotArm(svg, 1440, 655, [[1440, 655], [1420, 620]], 'ov-robot2', `+ROB5: ${notSim}`);
      this.robotArm(svg, 1545, 700, [[1545, 700], [1530, 660]], 'ov-robot2', `+ROB4: ${notSim}`);

      // Transportör 3 under stativet, vid Robot 3
      off(el('rect', { x: 1140, y: 875, width: 255, height: 68, class: 'ov-trp3' }, svg), `+TRP3 Transportör 3: ${notSim}`);

      // Transportör 1
      el('rect', { x: ox(0), y: 965, width: ox(G.beltLen) - ox(0), height: 60, class: 'ov-belt' }, svg);
      for (let mm = 0; mm < G.beltLen; mm += G.palletLen) {
        el('line', { x1: ox(mm), y1: 965, x2: ox(mm), y2: 1025, class: 'ov-belt-seg' }, svg);
      }
      el('rect', { x: ox(G.laser[0]), y: 958, width: ox(G.laser[1]) - ox(G.laser[0]), height: 74, class: 'ov-laser' }, svg);
      this.ovMotor = el('circle', { cx: ox(L.DRIVE.x), cy: 1052, r: 12, class: 'ov-motor' }, svg);
      el('text', { x: ox(L.DRIVE.x), y: 1057, class: 'ov-m', 'text-anchor': 'middle' }, svg, 'M');

      // Stativet över Montering 1 och 2, med kryssförband
      const fx0 = ox(1900), fx1 = ox(3570), fy0 = 858, fy1 = 1085, fm = (fx0 + fx1) / 2;
      const portal = el('g', { class: 'ov-portal' }, svg);
      el('rect', { x: fx0, y: fy0, width: fx1 - fx0, height: fy1 - fy0 }, portal);
      for (const [a, b] of [[fx0, fm], [fm, fx1]]) {
        el('line', { x1: a + 15, y1: fy0 + 15, x2: b - 15, y2: fy1 - 15 }, portal);
        el('line', { x1: b - 15, y1: fy0 + 15, x2: a + 15, y2: fy1 - 15 }, portal);
      }
      this.ovPallets = el('g', {}, svg);   // paletterna syns genom stativet

      // Robot 1–3. Verktyget går till paletten när roboten arbetar.
      const R = [
        { base: [850, 790], home: [800, 905] },             // IRB 5710 på golvet
        { base: [ox(L.INDEXES[1].x), 905], home: [ox(L.INDEXES[1].x) + 35, 935] },  // SCARA i stativet
        { base: [ox(L.INDEXES[2].x), 925], home: [ox(L.INDEXES[2].x), 955] },       // delta i stativet
      ];
      this.ovRobots = L.INDEXES.map((d, i) => {
        const g = el('g', { class: 'ov-robot-g' }, svg);
        const [bx, by] = R[i].base;
        el('rect', { x: bx - 34, y: by - 34, width: 68, height: 68, rx: 10, class: 'ov-robot' }, g);
        el('circle', { cx: bx, cy: by, r: 22, class: 'ov-robot-j' }, g);
        const arm = el('line', { x1: bx, y1: by, class: 'ov-arm' }, g);
        const tool = el('circle', { r: 9, class: 'ov-tool' }, g);
        return Object.assign({ g, arm, tool, at: [ox(d.x), 995] }, R[i]);
      });

      // Blå namn med pilar, som på HMI:n
      const names = [['+ROB 1', 810, 565, 685], ['+TRP 2', 1055, 575, 690], ['+ROB 5', 1440, 562, 625],
        ['+ROB 4', 1590, 598, 680, 1570], ['+ROB 2', 1072, 780, 895], ['+ROB 3', 1230, 823, 935],
        ['+TRP 3', 1385, 797, 865], ['+TRP 1', 912, 882, 950]];
      for (const [t, x, y, y2, x2] of names) {
        el('text', { x, y, class: 'ov-name', 'text-anchor': 'middle' }, svg, t);
        el('line', { x1: x, y1: y + 8, x2: x2 || x, y2, class: 'ov-pointer', 'marker-end': 'url(#ovArrow)' }, svg);
      }
      el('defs', {}, svg).innerHTML =
        '<marker id="ovArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#2a2ad0"/></marker>';

      // Grindarna. Grön = OK, gul = återställ, röd = nödstopp.
      this.gates = [[350, 705, 350, 920], [985, 1087, 1365, 1087], [1245, 535, 1465, 535], [1655, 540, 1655, 765], [1655, 810, 1655, 935]]
        .map(([x1, y1, x2, y2]) => el('line', { x1, y1, x2, y2, class: 'ov-gate' }, svg));
      this.renderers.oversikt = () => this.renderOverview();
    }

    // En robot som inte styrs än: fot och arm i viloläge.
    robotArm(svg, bx, by, pts, cls, title) {
      const g = el('g', { class: cls }, svg);
      el('title', {}, g, title);
      el('rect', { x: bx - 18, y: by - 18, width: 36, height: 36, rx: 6, class: 'ov-robot' }, g);
      el('polyline', { points: pts.map((p) => p.join(',')).join(' '), class: 'ov-arm thin' }, g);
      el('circle', { cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1], r: 6, class: 'ov-tool' }, g);
    }

    renderOverview() {
      const p = this.c.plant, G = root.PLANT_GEO, ox = this.ox;
      const h = this.home();
      [h.trp1, h.trp2, ...h.robots].forEach((on, i) => this.homeLeds[i].classList.toggle('on', on));
      const gate = p.panel.estop ? 'bad' : p.safetyOk ? 'ok' : 'warn';
      for (const g of this.gates) g.setAttribute('class', 'ov-gate ' + gate);
      this.ovMotor.classList.toggle('on', p.motorOn);
      this.ovRobots.forEach((r, i) => {
        const busy = p.indexes[i].busy || (i === 0 && p.gluing);
        r.g.classList.toggle('busy', busy);
        r.g.classList.toggle('on', p.robotOn[i]);
        // Robot 1 limmar vid Simulering 2, annars arbetar alla vid sin indexering.
        const at = i === 0 && p.gluing ? [ox(root.PLANT_LAYOUT.STOPS.find((s) => s.glue).x - G.palletLen / 2), 995] : r.at;
        const [tx, ty] = busy ? at : r.home;
        r.arm.setAttribute('x2', tx); r.arm.setAttribute('y2', ty);
        r.tool.setAttribute('cx', tx); r.tool.setAttribute('cy', ty);
      });
      this.ovPallets.innerHTML = '';
      const w = ox(G.palletLen) - ox(0);
      for (const q of p.pallets) {
        const cls = q.check ? q.check : q.box ? 'box' : 'empty';
        const g = el('g', { class: 'ov-pallet ' + cls + (q.lifted ? ' lifted' : '') }, this.ovPallets);
        el('rect', { x: ox(q.x) + 2, y: 969, width: w - 4, height: 52, rx: 3 }, g);
        el('text', { x: ox(q.x) + w / 2, y: 1002, 'text-anchor': 'middle' }, g, q.id);
      }
    }

    // ------------------------------------------------------------------
    // Startvillkor
    // ------------------------------------------------------------------
    buildStart() {
      const sec = $('hv-start');
      html('div', 'hv-title', sec, 'Startvillkor');
      const list = html('div', 'sv-list', sec);
      this.svRows = START.map((s, i) => {
        const r = html('div', 'sv-row', list);
        html('span', 'sv-n', r, i + 1);
        html('span', 'sv-text', r, s ? s[0] : '');
        html('span', 'sv-hint', r, s ? s[1] : 'Reserv: följer raden före');
        return r;
      });
      html('p', 'hv-note', sec, 'Gult = väntar, grönt = uppfyllt. Villkoren uppfylls uppifrån och ner: så länge ett villkor är gult är alla under det också gula.');
      this.renderers.start = () => {
        this.startSteps().forEach((s, i) => this.svRows[i].classList.toggle('ok', s.ok));
      };
    }

    // ------------------------------------------------------------------
    // Diagnostik: aktuella larm och larmhistorik
    // ------------------------------------------------------------------
    buildAlarms() {
      const sec = $('hv-larm');
      html('div', 'hv-title', sec, 'Larm');
      const wrap = html('div', 'al-wrap', sec);
      const t = html('table', 'al', wrap);
      t.innerHTML = '<thead><tr><th>Klass</th><th>Station</th><th>Text</th><th>Tid</th><th>Status</th></tr></thead>';
      const body = html('tbody', '', t);
      const bar = html('div', 'hv-bar', sec);
      const b = html('button', 'hb big', bar, 'ÅTERSTÄLL LARM');
      b.addEventListener('click', () => { if (this.requireRealProgram('ÅTERSTÄLL LARM') && this.requireLogin('ÅTERSTÄLL LARM')) this.ack(); });
      html('span', 'hv-note', bar, 'Samma som ÅTERSTÄLLNING LARM på manöverpanelen. Ett larm försvinner när felet är åtgärdat och larmet är kvitterat.');
      this.renderers.larm = () => {
        body.innerHTML = '';
        if (!this.alarms.length) {
          html('td', 'al-none', html('tr', '', body), 'Inga aktuella larm').colSpan = 5;
          return;
        }
        for (const a of this.alarms) {
          const tr = html('tr', 'al-' + a.def.kind.toLowerCase() + (a.acked ? ' acked' : '') + (a.active ? '' : ' gone'), body);
          for (const v of [a.def.kind, a.def.station, a.def.text, a.time, this.status(a)]) html('td', '', tr, v);
        }
      };
    }

    buildHistory() {
      const sec = $('hv-historik');
      html('div', 'hv-title', sec, 'Larmhistorik');
      const wrap = html('div', 'al-wrap', sec);
      const t = html('table', 'al', wrap);
      t.innerHTML = '<thead><tr><th>Tid</th><th>Klass</th><th>Station</th><th>Text</th><th>Händelse</th></tr></thead>';
      const body = html('tbody', '', t);
      let shown = null;
      this.renderers.historik = () => {
        if (shown === this.history[0]) return;   // ritas bara om när något har hänt
        shown = this.history[0];
        body.innerHTML = '';
        if (!this.history.length) html('td', 'al-none', html('tr', '', body), 'Inga händelser än').colSpan = 5;
        for (const h of this.history) {
          const tr = html('tr', 'al-' + h.def.kind.toLowerCase(), body);
          for (const v of [h.time, h.def.kind, h.def.station, h.def.text, h.event]) html('td', '', tr, v);
        }
      };
    }

    // ------------------------------------------------------------------
    // Process: skiftregistret för TRP1 framriktning. I cellen är det PLC:ns
    // data om varje palett. Här visas det som faktiskt står på banan.
    // ------------------------------------------------------------------
    buildProcess() {
      const G = root.PLANT_GEO, L = root.PLANT_LAYOUT, P = G.palletLen;
      const atStop = (i) => L.STOPS[i].x - P / 2;   // mitten av paletten när den står mot stoppet
      this.places = [
        ['Buffert1Plats1', G.start[0] + P / 2], ['Inmatning1Stopp1', atStop(0)], ['Inmatning1Stopp2', atStop(1)],
        ['Simulering2Limning', atStop(2)], ['Montering1Stopp1', atStop(3)], ['Montering1Stopp2', atStop(4)],
        ['Montering2Stopp1', atStop(5)], ['Montering2Stopp2', atStop(6)], ['Simulering3', atStop(7)],
        ['Utmatning1Stopp', G.beltLen - 2.5 * P], ['Utmatning1Plats2', G.beltLen - 1.5 * P], ['Utmatning1Plats1', G.beltLen - P / 2],
      ];
      const sec = $('hv-process');
      html('div', 'hv-title', sec, 'Skiftregister TRP1 Fram');

      // Koppling av nästa modul. Gäller från det att Robot 2 sätter i den
      // första cellen. Serie: 7 busbars, parallellt: 14.
      const plant = this.c.plant;
      const saved = this.c.store.get('plcsim.koppling');
      if (saved === 'serie' || saved === 'parallell') plant.connection = saved;
      const bar = html('div', 'hv-bar pr-mode', sec);
      html('span', 'pr-mode-name', bar, 'Koppling av nästa modul:');
      const B = root.PLANT_LAYOUT.BUSBARS;
      const modeBtns = [['serie', `Serie (${B.serie} busbars)`], ['parallell', `Parallellt (${B.parallell} busbars)`]].map(([m, text]) => {
        const b = html('button', 'hb', bar, text);
        b.title = 'Bara Admin1 får ändra under Process';
        b.addEventListener('click', () => {
          if (!this.admin) { editNote.textContent = 'Bara Admin1 får ändra under Process. Logga in som Admin1 på HMI:n eller med taggen.'; return; }
          plant.connection = m; this.c.store.set('plcsim.koppling', m); this.lastRender = 0;
          editNote.textContent = `Ändrat: nästa modul kopplas ${m === 'serie' ? 'i serie' : 'parallellt'}.`;
        });
        return [m, b];
      });
      html('span', 'hv-note', bar, 'Serie: varannan cell vänd, + och - växelvis. Parallellt: alla + åt ena hållet och alla - åt andra.');
      const wrap = html('div', 'al-wrap', sec);
      const t = html('table', 'pr', wrap);
      t.innerHTML = '<thead><tr><th>Plats</th><th>Palett</th><th>TRP belagd</th><th>Palett belagd</th>' +
        '<th>Simulering 1 klar</th><th>Simulering 2 klar</th><th>Antal celler</th><th>Antal busbars</th><th>Simulering 3</th>' +
        '<th>Serie</th><th>Parallellt</th></tr></thead>';
      const body = html('tbody', '', t);
      // Admin1 kan ändra i skiftregistret genom att klicka i en ruta. I
      // simulatorn ändras då det som paletten faktiskt bär.
      const G2 = root.PLANT_GEO, B2 = root.PLANT_LAYOUT.BUSBARS;
      const EDIT = {
        2: (q) => { q.box = !q.box; },
        3: (q) => { q.laser = !q.laser; },
        4: (q) => { q.glue = q.glue >= 1 ? 0 : 1; },
        5: (q) => { q.cells = (q.cells + 1) % (G2.cells + 1); },
        6: (q) => { q.busbars = (q.busbars + 1) % (B2[q.mode || 'serie'] + 1); },
        7: (q) => { q.check = q.check === 'ok' ? 'fel' : q.check === 'fel' ? null : 'ok'; },
        8: (q) => { q.mode = q.mode === 'serie' ? null : 'serie'; },
        9: (q) => { q.mode = q.mode === 'parallell' ? null : 'parallell'; },
      };
      const rowPallet = [];
      const rows = this.places.map(([name], i) => {
        const tr = html('tr', '', body);
        html('td', 'pr-name', tr, name);
        const cells = [...Array(10)].map(() => html('td', '', tr));
        cells.forEach((td, k) => {
          if (!EDIT[k]) return;
          td.addEventListener('click', () => {
            const q = rowPallet[i];
            if (!q) return;
            if (!this.admin) { editNote.textContent = 'Bara Admin1 får ändra under Process. Logga in som Admin1 på HMI:n eller med taggen.'; return; }
            EDIT[k](q);
            editNote.textContent = `Ändrat: ${name}, palett ${q.id}.`;
            this.lastRender = 0;
          });
        });
        return cells;
      });
      const moving = html('p', 'hv-note', sec);
      const editNote = html('p', 'hv-note pr-edit', sec);
      html('p', 'hv-note', sec, 'I cellen håller PLC:n reda på varje palett i ett skiftregister. Simulatorn visar vad som faktiskt står på varje plats. Palett belagd = modullåda på paletten. Serie och Parallellt visar hur modulen på paletten kopplas. Bara Admin1 får ändra under Process: kopplingen av nästa modul och rutorna i skiftregistret (klicka i en ruta). Trainer1 kan bara titta.');

      const dot = (td, on) => { td.className = 'pr-dot' + (on ? ' on' : ''); td.textContent = ''; };
      this.renderers.process = () => {
        for (const [m, b] of modeBtns) { b.classList.toggle('active', plant.connection === m); b.classList.toggle('locked', !this.admin); }
        t.classList.toggle('editable', this.admin);
        const pallets = plant.pallets;
        const placed = new Set();
        rows.forEach((cells, i) => {
          const mid = this.places[i][1];
          const q = pallets.find((x) => Math.abs(x.x + P / 2 - mid) <= 20);
          if (q) placed.add(q);
          rowPallet[i] = q;
          cells[0].textContent = q ? q.id : '';
          cells[0].className = 'pr-id';
          dot(cells[1], !!q);
          dot(cells[2], q && q.box);
          dot(cells[3], q && q.laser);
          dot(cells[4], q && q.glue >= 1);
          cells[5].textContent = q ? q.cells : '';
          cells[6].textContent = q ? q.busbars : '';
          cells[5].className = cells[6].className = 'pr-num';
          cells[7].textContent = q && q.check ? (q.check === 'ok' ? 'OK' : 'Fel') : '';
          cells[7].className = 'pr-check' + (q && q.check ? ' ' + q.check : '');
          dot(cells[8], q && q.mode === 'serie');
          dot(cells[9], q && q.mode === 'parallell');
        });
        const between = pallets.filter((x) => !placed.has(x)).map((x) => x.id).sort();
        moving.textContent = between.length ? `På väg mellan platserna: palett ${between.join(', ')}` : '';
      };
    }

    // Roboten vid Magasin 3 eller 4 följer Robot 4/5 i Transportör 2:
    // hämtar på platsen (pick), väntar med cellen vid TRP2 (wait), tillbaka.
    renderMagRobot(v) {
      const st = this.c.plant.trp2.robots[v.idx];
      const half = root.TRP2_GEO.robotStep / 2;
      const lerp = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
      let target = v.home, holding = false;
      if (st.phase === 'pick') {
        // Första halvan: till platsen. Andra halvan: med cellen mot TRP2.
        const place = st.place >= 0 ? v.placeXY(st.place) : v.home;
        const u = st.t / half;
        target = u < 0.5 ? lerp(v.home, place, u * 2) : lerp(place, v.out, (u - 0.5) * 2);
        holding = u >= 0.5;
      } else if (st.phase === 'wait') { target = v.out; holding = true; }
      else if (st.phase === 'back') target = lerp(v.out, v.home, Math.min(1, st.t / half));
      v.cur = lerp(v.cur, target, 0.5);
      const A1 = 95, A2 = 90, dx = v.cur.x - v.base.x, dy = v.cur.y - v.base.y;
      const dist = Math.min(Math.max(Math.hypot(dx, dy), 20), A1 + A2 - 1);
      const a = Math.atan2(dy, dx), bend = Math.acos((A1 * A1 + dist * dist - A2 * A2) / (2 * A1 * dist));
      const ex = v.base.x + A1 * Math.cos(a - bend), ey = v.base.y + A1 * Math.sin(a - bend);
      const tx = v.base.x + dist * Math.cos(a), ty = v.base.y + dist * Math.sin(a);
      for (const [ln, x1, y1, x2, y2] of [[v.l1, v.base.x, v.base.y, ex, ey], [v.l2, ex, ey, tx, ty]]) {
        ln.setAttribute('x1', x1); ln.setAttribute('y1', y1); ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
      }
      v.elbow.setAttribute('cx', ex); v.elbow.setAttribute('cy', ey);
      v.tool.setAttribute('x', tx - 9); v.tool.setAttribute('y', ty - 6);
      v.tool.setAttribute('visibility', holding ? 'visible' : 'hidden');
    }

    // ------------------------------------------------------------------
    // Givarlayout för magasinen, som på HMI:n. Grön lampa = platsen är belagd.
    //   Magasin 1: hylla med två våningar, en modullåda till vänster och en
    //   till höger på varje (BG10120-BG10123).
    //   Magasin 3 och 4: bord med robot och 13 cellplatser i en rad längs
    //   bordskanten. Plats 1 är närmast roboten.
    // ------------------------------------------------------------------
    buildMagazines() {
      const host = document.querySelector('.hmi-body');
      const popup = $('hmiClean');
      const tags = new Map(root.IO_TAGS.map((t) => [t.addr, t]));
      for (const m of root.PLANT_LAYOUT.MAGS) {
        const sec = document.createElement('section');
        sec.className = 'hv';
        sec.id = 'hv-mag' + m.id;
        sec.hidden = true;
        host.insertBefore(sec, popup);
        const svg = el('svg', { viewBox: '0 0 1000 520', class: 'mag-svg', role: 'img', 'aria-label': 'Givarlayout ' + m.name }, sec);
        el('defs', {}, svg).innerHTML =
          `<marker id="magArrow${m.id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#1f1fd8"/></marker>`;
        const arrow = (x1, y1, x2, y2) => el('line', { x1, y1, x2, y2, class: 'mag-arrow', 'marker-end': `url(#magArrow${m.id})` }, svg);
        // Lampa och taggnamn, som "● +TRP1-BG10120" på HMI:n. x = lampans mitt.
        const label = (x, y, addr, extra) => {
          const g = el('g', {}, svg);
          const t = tags.get(addr);
          el('title', {}, g, `${t.name}  %${addr}
${t.comment}`);
          const led = el('circle', { cx: x, cy: y - 6, r: 8, class: 'mag-led' }, g);
          el('text', { x: x + 12, y, class: 'mag-label' }, g, t.name + extra);
          return led;
        };
        let leds, items, robotView = null;
        if (m.id === 1) {
          // Hyllan sedd framifrån: två stolpar och två hyllplan.
          for (const x of [380, 600]) el('rect', { x, y: 40, width: 22, height: 450, class: 'mag-post' }, svg);
          items = [];
          leds = [];
          [70, 300].forEach((y, row) => {
            el('rect', { x: 380, y: y + 52, width: 242, height: 10, class: 'mag-shelf' }, svg);
            [0, 1].forEach((side) => {
              const k = row * 2 + side;
              items.push(el('rect', { x: side ? 506 : 406, y: y + 4, width: 90, height: 46, rx: 3, class: 'mag-box' }, svg));
              el('rect', { x: side ? 590 : 396, y: y + 2, width: 14, height: 18, class: 'mag-sensor' }, svg);
              const ly = y + 16;
              if (side) { arrow(820, ly - 6, 606, ly - 6); leds.push(label(836, ly, m.addrs[k], '')); }
              else { arrow(205, ly - 6, 394, ly - 6); leds.push(label(30, ly, m.addrs[k], '')); }
            });
          });
        } else {
          // Bordet uppifrån, som HMI-bilden. Magasin 3: platserna vid bordets
          // vänstra ände, Plats 1 närmast Robot 4. Magasin 4: platserna längs
          // framkanten till höger, Plats 1 till vänster. Två rader hål,
          // varannan plats i varje rad.
          const mag3 = m.id === 3;
          const robotNo = mag3 ? 4 : 5;
          el('rect', mag3 ? { x: 560, y: 150, width: 400, height: 290, rx: 4, class: 'mag-table' }
            : { x: 520, y: 110, width: 430, height: 330, rx: 4, class: 'mag-table' }, svg);
          const strip = mag3 ? { x: 470, y: 160, w: 270, h: 52 } : { x: 600, y: 380, w: 320, h: 52 };
          el('rect', { x: strip.x, y: strip.y, width: strip.w, height: strip.h, rx: 3, class: 'mag-strip' }, svg);
          // Platsens mitt: Magasin 3 räknar från höger (vid roboten), Magasin 4 från vänster.
          const step = (strip.w - 30) / 12;
          const placeXY = (k) => ({
            x: mag3 ? strip.x + strip.w - 15 - k * step : strip.x + 15 + k * step,
            y: strip.y + (k % 2 ? 15 : 37),
          });
          items = m.addrs.map((a, k) => {
            const p = placeXY(k);
            el('circle', { cx: p.x, cy: p.y, r: 3, class: 'mag-hole' }, svg);
            return el('rect', { x: p.x - 9, y: p.y - 6, width: 18, height: 12, rx: 2, class: 'mag-cell' }, svg);
          });
          const p1 = placeXY(0), p13 = placeXY(12);
          if (mag3) {
            el('text', { x: 700, y: 80, class: 'mag-plats', 'text-anchor': 'middle' }, svg, 'PLATS 1');
            arrow(708, 88, p1.x, p1.y - 8);
            el('text', { x: 450, y: 110, class: 'mag-plats', 'text-anchor': 'middle' }, svg, 'PLATS 13');
            arrow(458, 118, p13.x, p13.y + 8);
          } else {
            el('text', { x: 960, y: 395, class: 'mag-plats' }, svg, 'PLATS 13');
            arrow(955, 388, p13.x + 10, p13.y);
            el('text', { x: 560, y: 480, class: 'mag-plats', 'text-anchor': 'middle' }, svg, 'PLATS 1');
            arrow(566, 462, p1.x - 4, p1.y + 8);
          }
          // Roboten (ABB, sexaxlig) uppifrån: fot och två armar. Den hämtar en
          // cell på platsen och lämnar den på Transportör 2 (pilen ut från bordet).
          const base = mag3 ? { x: 790, y: 245 } : { x: 820, y: 210 };
          const out = mag3 ? { x: 900, y: 120 } : { x: 990, y: 200 };
          el('text', { x: out.x, y: out.y - 14, class: 'mag-plats', 'text-anchor': 'middle' }, svg, 'Till TRP2');
          el('rect', { x: base.x - 34, y: base.y - 34, width: 68, height: 68, rx: 6, class: 'mag-robot-plate' }, svg);
          el('circle', { cx: base.x, cy: base.y, r: 26, class: 'mag-robot' }, svg);
          const l1 = el('line', { class: 'mag-arm' }, svg);
          const l2 = el('line', { class: 'mag-arm' }, svg);
          const elbow = el('circle', { r: 9, class: 'mag-joint' }, svg);
          el('circle', { cx: base.x, cy: base.y, r: 11, class: 'mag-joint' }, svg);
          const tool = el('rect', { width: 18, height: 12, rx: 2, class: 'mag-cell' }, svg);
          el('text', { x: base.x, y: base.y - 44, class: 'mag-rname', 'text-anchor': 'middle' }, svg, `+ROB${robotNo}`);
          const home = { x: base.x + (mag3 ? -40 : -60), y: base.y + 80 };
          robotView = { base, out, home, placeXY, l1, l2, elbow, tool, idx: mag3 ? 0 : 1, cur: home };
          leds = m.addrs.map((a, k) => label(70, 40 + k * 35, a, ` Plats ${k + 1}`));
        }
        this.renderers['mag' + m.id] = () => {
          const io = this.c.plant.inputs();
          const full = this.c.plant.mags[m.id];
          m.addrs.forEach((a, k) => {
            leds[k].classList.toggle('on', !!io[a]);
            items[k].setAttribute('visibility', full[k] ? 'visible' : 'hidden');
          });
          if (robotView) this.renderMagRobot(robotView);
        };
      }
      // Hylla, bord och etiketter ligger i SVG:n. Fyll på magasinen:
      for (const m of root.PLANT_LAYOUT.MAGS) {
        const sec = $('hv-mag' + m.id);
        const bar = html('div', 'hv-bar', sec);
        const b = html('button', 'hb', bar, 'Fyll på ' + m.name);
        b.addEventListener('click', () => { this.c.plant.mags[m.id] = m.addrs.map(() => true); this.lastRender = 0; });
        html('span', 'hv-note', bar, m.id === 1
          ? 'Robot 1 hämtar modullådor här. Är magasinet tomt väntar roboten.'
          : `Robot ${m.id === 3 ? 4 : 5} hämtar cellerna här och lägger dem på Transportör 2 (exempel 6). När Transportör 1 körs utan TRP2 tar Robot 2 cellerna direkt, först ur Magasin 3 och sedan ur Magasin 4.`);
      }
    }

    // ------------------------------------------------------------------
    // Givarlayout Montering 1: bågen med 8 lasergivare, en per cellplats,
    // snett framifrån som på HMI:n. Udda givare har namnet till vänster och
    // jämna till höger. Grön lampa = givaren ser en cell.
    // ------------------------------------------------------------------
    buildMontering1() {
      const d = root.PLANT_LAYOUT.INDEXES.find((x) => x.cellSensors);
      const tags = new Map(root.IO_TAGS.map((t) => [t.addr, t]));
      const sec = document.createElement('section');
      sec.className = 'hv';
      sec.id = 'hv-mnt1';
      sec.hidden = true;
      document.querySelector('.hmi-body').insertBefore(sec, $('hmiClean'));
      const svg = el('svg', { viewBox: '0 0 1000 520', class: 'mag-svg', role: 'img', 'aria-label': 'Givarlayout Montering 1' }, sec);
      el('defs', {}, svg).innerHTML =
        '<marker id="mntArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#1f1fd8"/></marker>';

      // Benen och bågen. Bågen stiger från vänster ben till höger ben.
      el('polygon', { points: '400,262 440,250 446,500 406,512', class: 'mnt-leg' }, svg);
      el('polygon', { points: '620,112 660,104 664,390 624,398', class: 'mnt-leg' }, svg);
      const P0 = [415, 258], P1 = [500, 150], P2 = [650, 108];
      const bez = (t) => [0, 1].map((i) => (1 - t) * (1 - t) * P0[i] + 2 * (1 - t) * t * P1[i] + t * t * P2[i]);
      el('path', { d: `M${P0} Q${P1} ${P2}`, class: 'mnt-beam' }, svg);
      el('path', { d: `M${P0} Q${P1} ${P2}`, class: 'mnt-beam-top' }, svg);

      this.mntLeds = [];
      this.mntBeams = [];
      d.cellSensors.forEach((a, k) => {
        const [x, y] = bez(0.06 + (k * 0.88) / 7);
        const beam = el('line', { x1: x + 4, y1: y + 14, x2: x + 22, y2: y + 40, class: 'mnt-beam-laser' }, svg);
        el('rect', { x: x - 11, y: y - 16, width: 22, height: 28, rx: 3, class: 'mnt-sensor', transform: `rotate(-18 ${x} ${y})` }, svg);
        el('line', { x1: x + 4, y1: y + 10, x2: x + 16, y2: y + 26, class: 'mnt-cable' }, svg);
        // Namnet: givare 1, 3, 5, 7 till vänster, 2, 4, 6, 8 till höger, nedifrån och upp.
        // En rad per givarpar (1-2, 3-4, 5-6, 7-8), nedifrån och upp i bågens höjd.
        const ly = 268 - Math.floor(k / 2) * 50, left = k % 2 === 0;
        const t = tags.get(a);
        const g = el('g', {}, svg);
        el('title', {}, g, `${t.name}  %${a}
${t.comment}`);
        const lx = left ? 110 : 760;
        const led = el('circle', { cx: lx, cy: ly - 6, r: 8, class: 'mag-led' }, g);
        el('text', { x: lx + 12, y: ly, class: 'mag-label' }, g, t.name);
        el('line', { x1: left ? 300 : 750, y1: ly - 6, x2: left ? x - 14 : x + 14, y2: y - 2, class: 'mag-arrow', 'marker-end': 'url(#mntArrow)' }, svg);
        this.mntLeds.push(led);
        this.mntBeams.push(beam);
      });
      const bar = html('div', 'hv-bar', sec);
      html('span', 'hv-note', bar, 'Bågen står över banan strax efter Montering 1 stopp 2. Varje givare ser en cellplats i modullådan. Gröna lampor och röda strålar = givaren ser en cell.');
      this.renderers.mnt1 = () => {
        const io = this.c.plant.inputs();
        d.cellSensors.forEach((a, k) => {
          this.mntLeds[k].classList.toggle('on', !!io[a]);
          this.mntBeams[k].setAttribute('visibility', io[a] ? 'visible' : 'hidden');
        });
      };
    }

    // ------------------------------------------------------------------
    // Underhåll: lamptest och rengöring av skärmen
    // ------------------------------------------------------------------
    buildMaintenance() {
      const sec = $('hv-underhall');
      html('div', 'hv-title', sec, 'Underhåll');
      const grid = html('div', 'uh', sec);
      const lt = html('button', 'hb big', grid, 'Lamptest');
      lt.title = 'Håll in: alla lampor på manöverpanelen och ljuspelaren lyser';
      const set = (v) => { this.lampTest = v; lt.classList.toggle('active', v); };
      lt.addEventListener('pointerdown', (e) => { lt.setPointerCapture(e.pointerId); set(true); });
      lt.addEventListener('pointerup', () => set(false));
      lt.addEventListener('pointercancel', () => set(false));
      const clean = html('button', 'hb big', grid, 'Clean Screen');
      clean.title = 'Låser skärmen i 15 sekunder så att den kan torkas av';
      clean.addEventListener('click', () => { this.cleanUntil = performance.now() + 15000; this.lastRender = 0; });
      for (const name of ['Användare', 'Exit Runtime']) {
        const b = html('button', 'hb big', grid, name);
        b.disabled = true;
        b.title = 'Finns i cellen men inte i simulatorn';
      }
      html('p', 'hv-note', sec, 'Lamptest: håll in knappen. Alla lampor på manöverpanelen och ljuspelaren ska lysa. En lampa som inte tänds är trasig.');
    }
  }

  root.HmiScreen = HmiScreen;
})(window);
