// Ljud: motorbrum när banden går och robotljud när robotarna rör sig.
// Bandmotorerna syntetiseras med Web Audio. Robotarna spelar ljudfilen
// ljud/robot.mp3 om den finns, annars ett syntetiskt servoljud. Filen spelas
// med ett vanligt <audio>-element, som fungerar från file://. Ljudet läser
// bara anläggningens tillstånd och påverkar ingenting i simuleringen.
(function (root) {
  'use strict';

  const ROBOT_FILE = 'ljud/robot.mp3';

  class Sound {
    constructor() {
      this.ctx = null;
      this.on = false;
      this.volume = 0.5;      // 0–1, från reglaget
      this.beltVolume = 0.3;  // bandmotorernas balans mot robotarna, 0–1 (fast)
      this.prev = null;      // robotarnas arbetsläge förra bilden, för att se rörelse
      this.lastMove = null;   // när varje robot senast rörde sig (ms)
      this.robotAudio = null; // ljudfilen, när den har gått att läsa in
      this.robotLevel = 0;    // robotljudets nivå 0–1, glider mot målet
    }

    // Webbläsaren tillåter ljud först efter ett klick, så ljudet byggs upp här.
    enable(on) {
      this.on = on;
      if (on && !this.ctx) this.build();
      this.pause(!on);
    }

    // Tyst utan att stänga av, till exempel när fliken är dold.
    pause(paused) {
      if (!this.ctx) return;
      if (paused) this.ctx.suspend();
      else this.ctx.resume();
      if (this.robotAudio) {
        if (paused) this.robotAudio.pause();
        else this.robotAudio.play().catch(() => {});
      }
    }

    // Ljudnivå 0–1. Gäller även innan ljudet har byggts upp.
    setVolume(v) {
      this.volume = v;
      if (this.ctx) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
    }

    // Robotljudet från fil. Saknas filen används det syntetiska servoljudet.
    loadRobotFile() {
      const a = new Audio(ROBOT_FILE);
      a.loop = true;
      a.volume = 0;
      a.addEventListener('canplaythrough', () => {
        if (this.robotAudio) return;
        this.robotAudio = a;
        if (this.on && !document.hidden) a.play().catch(() => {});
      }, { once: true });
      a.load();
    }

    build() {
      const AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(ctx.destination);
      this.beltBus = ctx.createGain();
      this.beltBus.gain.value = this.beltVolume;
      this.beltBus.connect(this.master);
      this.noise = this.noiseBuffer();
      // En motor per band, med lite olika ton så att de går att skilja åt.
      this.belts = [this.motor(48), this.motor(56), this.motor(64)];
      this.servo = this.servoVoice();
      this.loadRobotFile();
    }

    noiseBuffer() {
      const ctx = this.ctx;
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return buf;
    }

    noiseSource() {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.start();
      return src;
    }

    // Bandmotor: brum från motorn, ett växellådsvin och lite rassel från bandet.
    // Tonen följer farten, så man hör omriktaren rampa upp och ner.
    motor(base) {
      const ctx = this.ctx;
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this.beltBus);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500;
      lp.connect(out);
      const osc = [base, base * 1.01, base * 4.6].map((f, i) => {
        const o = ctx.createOscillator();
        o.type = i < 2 ? 'sawtooth' : 'sine';
        o.frequency.value = f;
        const g = ctx.createGain();
        g.gain.value = i < 2 ? 0.25 : 0.08;
        o.connect(g).connect(lp);
        o.start();
        return o;
      });
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      bp.Q.value = 0.8;
      const ng = ctx.createGain();
      ng.gain.value = 0.05;
      this.noiseSource().connect(bp).connect(ng).connect(out);
      return { out, osc, base };
    }

    // Servomotorer i robotarna: ett vin som sveper upp och ner med rörelsen.
    servoVoice() {
      const ctx = this.ctx;
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(this.master);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = 520;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.9;
      const depth = ctx.createGain();
      depth.gain.value = 140;
      lfo.connect(depth).connect(o.frequency);
      const og = ctx.createGain();
      og.gain.value = 0.12;
      o.connect(og).connect(out);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3000;
      bp.Q.value = 1.5;
      const ng = ctx.createGain();
      ng.gain.value = 0.04;
      this.noiseSource().connect(bp).connect(ng).connect(out);
      o.start();
      lfo.start();
      return { out, o, lfo };
    }

    // Hur många robotar rör sig just nu? Arbetet räknas bara när det går
    // framåt: en robot som väntar på en palett eller på lov står tyst.
    // I långsam simulering ändras arbetet inte varje bild, så en robot
    // räknas som igång en kort stund efter senaste rörelsen.
    robotsMoving(p, ms) {
      const t2 = p.trp2;
      const now = [
        ...p.indexes.map((st, i) => [st.work, p.homeTimer[i] > 0 || (i === 0 && p.gluing)]),
        ...t2.robots.map((r) => [r.t, r.homeT > 0]),
        [t2.robot2.t, false],
      ];
      const prev = this.prev || now;
      this.prev = now;
      this.lastMove = this.lastMove || now.map(() => -Infinity);
      let n = 0;
      now.forEach(([work, homing], i) => {
        if ((work !== prev[i][0] && work > 0) || homing) this.lastMove[i] = ms;
        if (ms - this.lastMove[i] < 150) n++;
      });
      return n;
    }

    // Anropas varje bild. Nivåerna glider mot målet, så att ljudet inte klickar.
    update(p) {
      if (!this.on || !this.ctx) return;
      const t = this.ctx.currentTime;
      const G = root.PLANT_GEO, G2 = root.TRP2_GEO;
      const speeds = [
        Math.abs(p.speed) / G.speed,
        Math.abs(p.trp2.speed) / G2.speed,
        p.trp3On ? 1 : 0,
      ];
      this.belts.forEach((b, i) => {
        const s = Math.min(1, speeds[i]);
        b.out.gain.setTargetAtTime(s * (i === 2 ? 0.5 : 0.8), t, 0.08);
        const f = b.base * (0.6 + 0.4 * s);
        b.osc[0].frequency.setTargetAtTime(f, t, 0.08);
        b.osc[1].frequency.setTargetAtTime(f * 1.01, t, 0.08);
        b.osc[2].frequency.setTargetAtTime(f * 4.6, t, 0.08);
      });
      const n = this.robotsMoving(p, t * 1000);
      if (this.robotAudio) {
        // Ljudfilen: tonar in när någon robot rör sig, starkare ju fler.
        const target = n ? Math.min(1, 0.6 + 0.2 * n) : 0;
        this.robotLevel += (target - this.robotLevel) * 0.1;
        this.robotAudio.volume = Math.min(1, this.robotLevel * this.volume);
        this.servo.out.gain.setTargetAtTime(0, t, 0.06);
        return;
      }
      this.servo.out.gain.setTargetAtTime(Math.min(1, n * 0.45), t, 0.06);
      // Fler robotar samtidigt: lite högre ton och snabbare svep.
      this.servo.o.frequency.setTargetAtTime(480 + 40 * n, t, 0.1);
      this.servo.lfo.frequency.setTargetAtTime(0.8 + 0.3 * n, t, 0.1);
    }
  }

  root.Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
