// Procedural WebAudio sounds: no asset files needed. Swap these out for samples later.
export class Audio {
  constructor() { this.ctx = null; this.master = null; this._vol = 1; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);
    // Small synthetic reverb for the shot tail.
    this.reverb = ctx.createConvolver();
    const len = ctx.sampleRate * 1.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    this.reverb.buffer = ir;
    const rv = ctx.createGain(); rv.gain.value = 0.28;
    this.reverb.connect(rv).connect(this.master);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  _noise(t, dur, { type = 'lowpass', freq = 2000, q = 0.7, gain = 1, attack = 0.001, decay = dur, toReverb = false } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain * this._vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    src.connect(f).connect(g).connect(this.master);
    if (toReverb) g.connect(this.reverb);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  _tone(t, freq, dur, { type = 'sine', gain = 0.3, endFreq = freq } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, gain * this._vol), t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  /** Continuous hum (grab tool beam). Call every frame with a 0..1 level and a pitch factor. */
  hum(level, pitch = 1) {
    if (!this.ctx) return;
    if (!this.humNodes) {
      const ctx = this.ctx;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 110;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 223;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
      const g = ctx.createGain(); g.gain.value = 0;
      o1.connect(f); o2.connect(f); f.connect(g).connect(this.master);
      o1.start(); o2.start();
      this.humNodes = { o1, o2, f, g };
    }
    const { o1, o2, g, f } = this.humNodes, t = this.ctx.currentTime;
    g.gain.setTargetAtTime(level * 0.06, t, 0.05);
    o1.frequency.setTargetAtTime(110 * pitch, t, 0.05);
    o2.frequency.setTargetAtTime(223 * pitch, t, 0.05);
    f.frequency.setTargetAtTime(500 + 600 * pitch, t, 0.05);
  }

  /** The flamethrower's roar: low rumbling noise with a crackle on top (level 0..1). */
  flame(level) {
    if (!this.ctx) return;
    let n = this.flameNodes;
    if (!n) {
      if (level <= 0.001) return;
      const ctx = this.ctx;
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.7;
      const g = ctx.createGain(); g.gain.value = 0;
      const src2 = ctx.createBufferSource(); src2.buffer = this.noiseBuf; src2.loop = true; src2.playbackRate.value = 0.7;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.4;
      const g2 = ctx.createGain(); g2.gain.value = 0;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13; const lg = ctx.createGain(); lg.gain.value = 0;
      src.connect(lp).connect(g).connect(this.master);
      src2.connect(bp).connect(g2).connect(this.master);
      lfo.connect(lg).connect(g2.gain);
      src.start(); src2.start(); lfo.start();
      n = this.flameNodes = { g, g2, lg };
    }
    const t = this.ctx.currentTime;
    n.g.gain.setTargetAtTime(level * 0.55, t, 0.06);
    n.g2.gain.setTargetAtTime(level * 0.05, t, 0.06);
    n.lg.gain.setTargetAtTime(level * 0.04, t, 0.06);
  }

  /** Engine note of the car you drive: level 0..1, pitch ~0.6 (idle) .. 2.2 (flat out). */
  engine(level, pitch = 1) {
    if (!this.ctx) return;
    if (!this.engineNodes) {
      if (level <= 0.001) return;
      const ctx = this.ctx;
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 42;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 84;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 18;
      const lg = ctx.createGain(); lg.gain.value = 0.25;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 2;
      const g = ctx.createGain(); g.gain.value = 0;
      const g2 = ctx.createGain(); g2.gain.value = 0.35;
      o1.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(this.master);
      lfo.connect(lg).connect(g.gain);
      o1.start(); o2.start(); lfo.start();
      this.engineNodes = { o1, o2, f, g, lfo, lg };
    }
    const { o1, o2, f, g, lfo, lg } = this.engineNodes, t = this.ctx.currentTime;
    g.gain.setTargetAtTime(level * 0.11, t, 0.08);
    lg.gain.setTargetAtTime(level * 0.03, t, 0.08);
    o1.frequency.setTargetAtTime(38 * pitch, t, 0.06);
    o2.frequency.setTargetAtTime(76 * pitch, t, 0.06);
    lfo.frequency.setTargetAtTime(14 * pitch, t, 0.06);
    f.frequency.setTargetAtTime(260 + 380 * pitch, t, 0.06);
  }

  /**
   * A two-stroke engine that keeps running: the chainsaw (key 'saw') and the minigun's motor
   * (key 'spin', a smooth whine). level 0..1 (0 = off), pitch ~0.5 idle .. 1.6 flat out, bite 0..1
   * (the chain loaded in something: lower, rougher).
   */
  motor(key, level, pitch = 1, bite = 0) {
    if (!this.ctx) return;
    this.motors ??= {};
    let n = this.motors[key];
    if (!n) {
      if (level <= 0.001) return;
      const ctx = this.ctx;
      const saw = key === 'saw';
      const o1 = ctx.createOscillator(); o1.type = saw ? 'sawtooth' : 'triangle'; o1.frequency.value = 60;
      const o2 = ctx.createOscillator(); o2.type = saw ? 'square' : 'sine'; o2.frequency.value = 120;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 30;
      const lg = ctx.createGain(); lg.gain.value = 0;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = saw ? 3 : 1;
      const g = ctx.createGain(); g.gain.value = 0;
      const g2 = ctx.createGain(); g2.gain.value = saw ? 0.4 : 0.5;
      // chain or barrels rattling: filtered noise
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = saw ? 2600 : 1800; nf.Q.value = 0.9;
      const ng = ctx.createGain(); ng.gain.value = 0;
      o1.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(this.master);
      ns.connect(nf).connect(ng).connect(this.master);
      lfo.connect(lg).connect(g.gain);
      o1.start(); o2.start(); lfo.start(); ns.start();
      n = this.motors[key] = { o1, o2, f, g, lfo, lg, nf, ng, saw };
    }
    const t = this.ctx.currentTime;
    if (n.saw) {
      const base = 52 * pitch * (1 - bite * 0.22);
      n.g.gain.setTargetAtTime(level * (0.09 + bite * 0.04), t, 0.05);
      n.lg.gain.setTargetAtTime(level * 0.03, t, 0.05);
      n.o1.frequency.setTargetAtTime(base, t, 0.06); n.o2.frequency.setTargetAtTime(base * 2.02, t, 0.06);
      n.lfo.frequency.setTargetAtTime(base * 0.5, t, 0.06);
      n.f.frequency.setTargetAtTime(500 + 1400 * pitch - bite * 300, t, 0.06);
      n.ng.gain.setTargetAtTime(level * (0.015 + pitch * 0.025 + bite * 0.09), t, 0.05);
      n.nf.frequency.setTargetAtTime(bite > 0.1 ? 900 + bite * 600 : 2600, t, 0.05);
    } else {
      n.g.gain.setTargetAtTime(level * 0.06, t, 0.08);
      n.lg.gain.setTargetAtTime(0, t, 0.05);
      n.o1.frequency.setTargetAtTime(90 + 520 * pitch, t, 0.1); n.o2.frequency.setTargetAtTime(180 + 1040 * pitch, t, 0.1);
      n.f.frequency.setTargetAtTime(600 + 2400 * pitch, t, 0.1);
      n.ng.gain.setTargetAtTime(level * pitch * 0.05, t, 0.08);
    }
  }

  /**
   * Weather that keeps going: rain 0..1 (a hiss with a low patter under it) and wind 0..1 (a
   * slow, gusting howl). muffle 0..1: under a roof it sounds duller and further away.
   */
  weather(rain, wind, muffle = 0) {
    if (!this.ctx) return;
    let n = this.weatherNodes;
    if (!n) {
      if (rain <= 0.001 && wind <= 0.001) return;
      const ctx = this.ctx;
      const loop = (type, freq, q, rate) => {
        const s = ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = rate;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        s.connect(f).connect(g); s.start();
        return { s, f, g };
      };
      const hi = loop('bandpass', 3400, 0.5, 0.93), lo = loop('lowpass', 800, 0.6, 0.71), wn = loop('bandpass', 420, 1.6, 0.37);
      const muff = ctx.createBiquadFilter(); muff.type = 'lowpass'; muff.frequency.value = 16000;
      for (const x of [hi, lo, wn]) x.g.connect(muff);
      muff.connect(this.master);
      // gusts: slow wobbles on the wind's loudness and pitch
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
      const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.043;
      const lg = ctx.createGain(); lg.gain.value = 0;
      const pg = ctx.createGain(); pg.gain.value = 140;
      lfo.connect(lg).connect(wn.g.gain); lfo2.connect(lg);
      lfo.connect(pg).connect(wn.f.frequency); lfo2.connect(pg);
      lfo.start(); lfo2.start();
      n = this.weatherNodes = { hi, lo, wn, muff, lg };
    }
    const t = this.ctx.currentTime;
    n.hi.g.gain.setTargetAtTime(rain * 0.045, t, 0.5);
    n.lo.g.gain.setTargetAtTime(rain * 0.07, t, 0.5);
    n.wn.g.gain.setTargetAtTime(wind * 0.05, t, 0.8);
    n.lg.gain.setTargetAtTime(wind * 0.025, t, 0.8);
    n.muff.frequency.setTargetAtTime(16000 - muffle * 15000, t, 0.3);
  }

  /** Defibrillator charging whine: rises in pitch over dur seconds. Returns a stop() function. */
  charge(dur = 1.1) {
    if (!this.ctx) return () => {};
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(500, t); o.frequency.exponentialRampToValueAtTime(3400, t + dur);
    const o2 = ctx.createOscillator(); o2.type = 'triangle';
    o2.frequency.setValueAtTime(1000, t); o2.frequency.exponentialRampToValueAtTime(6800, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07, t + dur);
    o.connect(g); o2.connect(g); g.connect(this.master);
    o.start(t); o2.start(t);
    // charged: a steady ready beep until it is used
    let stopped = false;
    const stop = () => {
      if (stopped) return; stopped = true;
      const n = ctx.currentTime;
      g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + 0.05);
      o.stop(n + 0.06); o2.stop(n + 0.06);
    };
    return stop;
  }

  /** Grenade explosion; quieter and duller with distance (d in metres). */
  boom(d = 5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const near = Math.max(0.15, Math.min(1.4, 9 / (d + 4)));
    const lp = 600 + 5000 * Math.min(1, 12 / (d + 6));
    this._noise(t, 2.2, { freq: lp, gain: 1.35 * near, decay: 1.7, toReverb: true });
    this._noise(t, 0.25, { type: 'highpass', freq: 1500, gain: 0.65 * near * near, decay: 0.12 });
    this._tone(t, 70, 1.0, { gain: 1.3 * near, endFreq: 22 });
    this._tone(t, 46, 1.5, { gain: 0.9 * near, endFreq: 18 });   // deep thump you feel more than hear
    // the echo coming back off the far walls
    this._noise(t + 0.35 + Math.min(0.4, d * 0.01), 1.2, { freq: 900, gain: 0.35 * near, decay: 1.0, toReverb: true });
    this._tone(t, 140, 0.35, { gain: 0.6 * near, type: 'triangle', endFreq: 40 });
    // debris pattering down afterwards
    for (let i = 0; i < 6; i++) this._noise(t + 0.3 + Math.random() * 0.9, 0.05, { type: 'bandpass', freq: 1800 + Math.random() * 2000, q: 2, gain: 0.12 * near, decay: 0.04 });
  }

  /** Play a sound by name; vol (0..1) scales it (e.g. a zombie groaning far away). */
  play(name, vol = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._vol = typeof vol === 'number' ? Math.max(0, vol) : 1;
    try { this.playNamed(name, t); } finally { this._vol = 1; }
  }

  playNamed(name, t) {
    switch (name) {
      case 'rifle':
        this._noise(t, 0.3, { freq: 6400, gain: 0.95, decay: 0.22, toReverb: true });
        this._noise(t, 0.08, { type: 'highpass', freq: 3200, gain: 0.6, decay: 0.05 });
        this._tone(t, 170, 0.16, { gain: 0.75, endFreq: 45 });
        break;
      case 'smg':
        this._noise(t, 0.18, { freq: 4600, gain: 0.8, decay: 0.14, toReverb: true });
        this._noise(t, 0.05, { type: 'highpass', freq: 2800, gain: 0.45, decay: 0.035 });
        this._tone(t, 160, 0.1, { gain: 0.6, endFreq: 55 });
        break;
      case 'autoshotgun':
        this._noise(t, 0.5, { freq: 3400, gain: 1.1, decay: 0.38, toReverb: true });
        this._noise(t, 0.12, { type: 'highpass', freq: 2000, gain: 0.6, decay: 0.07 });
        this._tone(t, 100, 0.32, { gain: 1.0, endFreq: 32 });
        this._noise(t + 0.09, 0.06, { type: 'bandpass', freq: 2200, q: 3, gain: 0.35, decay: 0.05 });
        break;
      case 'turret':
        this._noise(t, 0.16, { freq: 5200, gain: 0.55, decay: 0.12, toReverb: true });
        this._tone(t, 240, 0.08, { gain: 0.4, endFreq: 70 });
        break;
      case 'boltPull': this._noise(t, 0.1, { type: 'bandpass', freq: 1900, q: 2, gain: 0.6, decay: 0.08 }); this._noise(t + 0.08, 0.05, { type: 'bandpass', freq: 3400, q: 5, gain: 0.55, decay: 0.04 }); break;
      case 'shot':
        this._noise(t, 0.35, { freq: 5200, gain: 1.0, decay: 0.28, toReverb: true });
        this._noise(t, 0.12, { type: 'highpass', freq: 2500, gain: 0.5, decay: 0.06 });
        this._tone(t, 140, 0.22, { gain: 0.9, endFreq: 38 });
        break;
      case 'dry': this._noise(t, 0.04, { type: 'bandpass', freq: 3200, q: 4, gain: 0.5, decay: 0.03 }); break;
      case 'magOut': this._noise(t, 0.08, { type: 'bandpass', freq: 1800, q: 3, gain: 0.5, decay: 0.07 }); this._tone(t, 900, 0.05, { gain: 0.08, type: 'square' }); break;
      case 'magIn': this._noise(t, 0.08, { type: 'bandpass', freq: 1400, q: 3, gain: 0.8, decay: 0.07 }); this._tone(t + 0.01, 600, 0.04, { gain: 0.1, type: 'square' }); break;
      case 'slide': this._noise(t, 0.14, { type: 'bandpass', freq: 2400, q: 2, gain: 0.55, decay: 0.12 }); this._noise(t + 0.08, 0.05, { type: 'bandpass', freq: 3500, q: 5, gain: 0.6, decay: 0.04 }); break;
      case 'click': this._noise(t, 0.03, { type: 'bandpass', freq: 4000, q: 6, gain: 0.35, decay: 0.025 }); break;
      case 'casing': { const f = 3800 + Math.random() * 1600; this._tone(t, f, 0.12, { gain: 0.05, endFreq: f * 0.98 }); this._tone(t + 0.09, f * 1.1, 0.08, { gain: 0.03 }); break; }
      case 'flesh': this._noise(t, 0.12, { freq: 700, gain: 0.7, decay: 0.1 }); this._tone(t, 90, 0.08, { gain: 0.3, endFreq: 50 }); break;
      case 'bone': this._noise(t, 0.08, { type: 'bandpass', freq: 1600, q: 2, gain: 0.7, decay: 0.06 }); break;
      case 'concrete': this._noise(t, 0.1, { type: 'bandpass', freq: 2600, q: 1.2, gain: 0.45, decay: 0.08 }); break;
      case 'splat': this._noise(t, 0.15, { freq: 500, gain: 0.35, decay: 0.12 }); break;
      case 'button': this._tone(t, 520, 0.08, { gain: 0.15, type: 'square', endFreq: 500 }); this._tone(t + 0.09, 780, 0.12, { gain: 0.12, type: 'square', endFreq: 770 }); break;
      case 'thud': this._noise(t, 0.12, { freq: 300, gain: 0.5, decay: 0.1 }); break;
      // grab tool
      case 'grab': this._tone(t, 220, 0.25, { gain: 0.12, type: 'sawtooth', endFreq: 880 }); this._tone(t, 1320, 0.18, { gain: 0.05, endFreq: 1760 }); this._noise(t, 0.1, { type: 'highpass', freq: 3000, gain: 0.25, decay: 0.08 }); break;
      case 'drop': this._tone(t, 660, 0.2, { gain: 0.08, type: 'sawtooth', endFreq: 160 }); break;
      case 'throw': this._noise(t, 0.35, { type: 'bandpass', freq: 900, q: 0.8, gain: 0.7, decay: 0.3, toReverb: true }); this._tone(t, 180, 0.3, { gain: 0.25, type: 'sawtooth', endFreq: 60 }); this._tone(t, 1600, 0.12, { gain: 0.06, endFreq: 3200 }); break;
      case 'door': this._noise(t, 0.12, { freq: 380, gain: 0.8, decay: 0.1 }); this._tone(t, 110, 0.1, { gain: 0.3, endFreq: 70 }); this._noise(t + 0.03, 0.05, { type: 'bandpass', freq: 2400, q: 4, gain: 0.3, decay: 0.04 }); break;
      case 'horn': this._tone(t, 392, 0.42, { gain: 0.13, type: 'square', endFreq: 392 }); this._tone(t, 494, 0.42, { gain: 0.1, type: 'square', endFreq: 494 }); break;
      case 'crash': this._noise(t, 0.4, { freq: 900, gain: 1.0, decay: 0.35, toReverb: true }); this._noise(t, 0.25, { type: 'bandpass', freq: 2800, q: 1.5, gain: 0.5, decay: 0.2 }); this._tone(t, 75, 0.3, { gain: 0.5, endFreq: 40 }); { const f = 1300 + Math.random() * 500; this._tone(t + 0.02, f, 0.4, { gain: 0.07, type: 'triangle', endFreq: f * 0.95 }); } break;
      case 'chat': this._tone(t, 880, 0.07, { gain: 0.05, type: 'triangle', endFreq: 900 }); this._tone(t + 0.07, 1175, 0.09, { gain: 0.045, type: 'triangle', endFreq: 1180 }); break;
      case 'deny': this._tone(t, 180, 0.12, { gain: 0.1, type: 'square', endFreq: 150 }); break;
      case 'equip': this._noise(t, 0.08, { type: 'bandpass', freq: 1200, q: 2, gain: 0.35, decay: 0.07 }); this._tone(t + 0.05, 1500, 0.04, { gain: 0.05, type: 'square' }); break;
      // shotgun
      case 'shotgun':
        this._noise(t, 0.6, { freq: 3800, gain: 1.15, decay: 0.45, toReverb: true });
        this._noise(t, 0.16, { type: 'highpass', freq: 1800, gain: 0.7, decay: 0.09 });
        this._tone(t, 95, 0.4, { gain: 1.1, endFreq: 30 });
        this._tone(t, 220, 0.12, { gain: 0.35, type: 'triangle', endFreq: 60 });
        break;
      case 'pumpBack': this._noise(t, 0.09, { type: 'bandpass', freq: 1500, q: 2.5, gain: 0.7, decay: 0.08 }); this._noise(t + 0.06, 0.05, { type: 'bandpass', freq: 2600, q: 5, gain: 0.55, decay: 0.04 }); break;
      case 'pumpFwd': this._noise(t, 0.08, { type: 'bandpass', freq: 1900, q: 2.5, gain: 0.7, decay: 0.07 }); this._noise(t + 0.05, 0.05, { type: 'bandpass', freq: 3400, q: 6, gain: 0.6, decay: 0.035 }); this._tone(t + 0.05, 700, 0.05, { gain: 0.06, type: 'square' }); break;
      case 'shellIn': this._noise(t, 0.07, { type: 'bandpass', freq: 1100, q: 3, gain: 0.6, decay: 0.06 }); this._tone(t + 0.03, 420, 0.06, { gain: 0.1, type: 'square', endFreq: 380 }); break;
      case 'hull': { const f = 900 + Math.random() * 300; this._tone(t, f, 0.08, { gain: 0.06, type: 'triangle', endFreq: f * 0.8 }); this._noise(t, 0.05, { type: 'bandpass', freq: 1200, q: 2, gain: 0.15, decay: 0.04 }); break; }
      // fists
      case 'swing': this._noise(t, 0.22, { type: 'bandpass', freq: 1300 + Math.random() * 500, q: 1.6, gain: 0.5, attack: 0.06, decay: 0.2 }); break;
      case 'slice': this._noise(t, 0.16, { type: 'bandpass', freq: 2200, q: 1.2, gain: 0.65, decay: 0.13 }); this._noise(t, 0.12, { freq: 600, gain: 0.6, decay: 0.1 }); this._tone(t, 110, 0.08, { gain: 0.25, endFreq: 60 }); break;
      case 'stab': this._noise(t, 0.14, { freq: 450, gain: 0.95, decay: 0.12 }); this._tone(t, 85, 0.12, { gain: 0.45, endFreq: 45 }); this._noise(t + 0.05, 0.12, { type: 'bandpass', freq: 1600, q: 2, gain: 0.35, decay: 0.1 }); break;
      case 'clang': { const f = 1800 + Math.random() * 600; this._tone(t, f, 0.35, { gain: 0.12, type: 'triangle', endFreq: f * 0.97 }); this._tone(t, f * 2.7, 0.22, { gain: 0.05, endFreq: f * 2.6 }); this._noise(t, 0.06, { type: 'highpass', freq: 3500, gain: 0.45, decay: 0.05 }); break; }
      case 'zip': this._noise(t, 0.28, { type: 'bandpass', freq: 3600, q: 3, gain: 0.3, attack: 0.02, decay: 0.26 }); break;
      case 'tape': this._noise(t, 0.4, { type: 'bandpass', freq: 2600, q: 1.5, gain: 0.32, attack: 0.03, decay: 0.38 }); this._noise(t + 0.25, 0.25, { type: 'bandpass', freq: 3200, q: 2, gain: 0.25, decay: 0.22 }); break;
      case 'inject': this._noise(t, 0.04, { type: 'bandpass', freq: 3000, q: 4, gain: 0.5, decay: 0.03 }); this._noise(t + 0.04, 0.45, { type: 'highpass', freq: 5000, gain: 0.12, attack: 0.05, decay: 0.42 }); break;
      case 'zap':
        this._noise(t, 0.22, { type: 'highpass', freq: 1800, gain: 1.0, decay: 0.2, toReverb: true });
        this._tone(t, 120, 0.25, { gain: 0.5, type: 'sawtooth', endFreq: 60 });
        this._tone(t, 60, 0.3, { gain: 0.6, type: 'square', endFreq: 40 });
        break;
      case 'beep': this._tone(t, 1250, 0.12, { gain: 0.08, type: 'square', endFreq: 1240 }); break;
      case 'beepGood': this._tone(t, 880, 0.1, { gain: 0.08, type: 'square', endFreq: 880 }); this._tone(t + 0.13, 1320, 0.16, { gain: 0.08, type: 'square', endFreq: 1320 }); break;
      case 'whoosh': this._noise(t, 0.16, { type: 'bandpass', freq: 700 + Math.random() * 300, q: 1.2, gain: 0.35, attack: 0.05, decay: 0.15 }); break;
      case 'punch': this._noise(t, 0.1, { freq: 900, gain: 0.9, decay: 0.08 }); this._tone(t, 120, 0.09, { gain: 0.55, endFreq: 55 }); this._noise(t, 0.03, { type: 'highpass', freq: 3000, gain: 0.25, decay: 0.02 }); break;
      case 'punchHard': this._noise(t, 0.14, { freq: 700, gain: 1.0, decay: 0.12, toReverb: true }); this._tone(t, 100, 0.14, { gain: 0.7, endFreq: 42 }); this._noise(t, 0.04, { type: 'highpass', freq: 2600, gain: 0.35, decay: 0.03 }); break;
      // grenade
      case 'pin': this._tone(t, 2600, 0.05, { gain: 0.08, type: 'triangle', endFreq: 2400 }); this._noise(t, 0.05, { type: 'bandpass', freq: 5000, q: 4, gain: 0.3, decay: 0.04 }); this._tone(t + 0.07, 3200, 0.1, { gain: 0.05, endFreq: 3100 }); break;
      case 'spoon': this._tone(t, 1900, 0.18, { gain: 0.06, type: 'triangle', endFreq: 1700 }); this._tone(t + 0.02, 2900, 0.14, { gain: 0.04, endFreq: 2800 }); break;
      case 'clink': { const f = 600 + Math.random() * 250; this._tone(t, f, 0.12, { gain: 0.12, type: 'triangle', endFreq: f * 0.85 }); this._noise(t, 0.05, { type: 'bandpass', freq: 1500, q: 2, gain: 0.3, decay: 0.04 }); break; }
      case 'timeSlow': this._tone(t, 520, 0.45, { gain: 0.14, endFreq: 130 }); break;
      case 'timeFast': this._tone(t, 180, 0.3, { gain: 0.12, endFreq: 720 }); break;
      // ---- sniper rifle ----
      case 'sniper':
        this._noise(t, 0.9, { freq: 6500, gain: 1.25, decay: 0.55, toReverb: true });
        this._noise(t, 0.08, { type: 'highpass', freq: 3000, gain: 0.9, decay: 0.05 });
        this._tone(t, 120, 0.35, { gain: 1.2, endFreq: 30 });
        this._tone(t, 60, 0.6, { gain: 0.7, endFreq: 25 });
        // the crack rolling back off the buildings
        this._noise(t + 0.42, 1.1, { freq: 1400, gain: 0.32, decay: 0.95, toReverb: true });
        this._noise(t + 0.9, 0.9, { freq: 900, gain: 0.16, decay: 0.8, toReverb: true });
        break;
      case 'boltUp': this._noise(t, 0.06, { type: 'bandpass', freq: 2100, q: 3, gain: 0.6, decay: 0.05 }); this._tone(t, 900, 0.04, { gain: 0.05, type: 'square' }); break;
      case 'boltBack': this._noise(t, 0.12, { type: 'bandpass', freq: 1700, q: 2, gain: 0.65, decay: 0.1 }); this._noise(t + 0.09, 0.04, { type: 'bandpass', freq: 3600, q: 5, gain: 0.5, decay: 0.03 }); break;
      case 'boltFwd': this._noise(t, 0.1, { type: 'bandpass', freq: 2000, q: 2, gain: 0.65, decay: 0.09 }); this._noise(t + 0.07, 0.05, { type: 'bandpass', freq: 3000, q: 5, gain: 0.55, decay: 0.04 }); break;
      case 'boltDown': this._noise(t, 0.05, { type: 'bandpass', freq: 2600, q: 4, gain: 0.6, decay: 0.04 }); this._tone(t + 0.01, 650, 0.04, { gain: 0.07, type: 'square' }); break;
      case 'roundIn': this._noise(t, 0.06, { type: 'bandpass', freq: 1500, q: 3, gain: 0.45, decay: 0.05 }); this._tone(t + 0.02, 1200, 0.05, { gain: 0.04, type: 'triangle' }); break;
      case 'clipIn': this._noise(t, 0.18, { type: 'bandpass', freq: 1300, q: 1.6, gain: 0.55, attack: 0.02, decay: 0.16 }); this._tone(t + 0.15, 520, 0.05, { gain: 0.08, type: 'square' }); break;
      case 'scope': this._noise(t, 0.08, { type: 'bandpass', freq: 800, q: 2, gain: 0.25, decay: 0.07 }); break;
      case 'breath': this._noise(t, 0.6, { type: 'bandpass', freq: 700, q: 0.8, gain: 0.12, attack: 0.2, decay: 0.55 }); break;
      // ---- flintlock musket ----
      case 'flint': this._noise(t, 0.05, { type: 'highpass', freq: 4000, gain: 0.7, decay: 0.04 }); this._tone(t, 2400, 0.03, { gain: 0.05, type: 'square', endFreq: 1800 }); break;
      case 'pan': this._noise(t, 0.22, { type: 'bandpass', freq: 1800, q: 0.8, gain: 0.55, attack: 0.005, decay: 0.2 }); this._noise(t, 0.12, { freq: 600, gain: 0.35, decay: 0.1 }); break;
      case 'musket':
        this._noise(t, 1.4, { freq: 2600, gain: 1.35, decay: 1.0, toReverb: true });
        this._noise(t, 0.2, { type: 'highpass', freq: 1200, gain: 0.6, decay: 0.12 });
        this._tone(t, 70, 0.7, { gain: 1.3, endFreq: 24 });
        this._tone(t, 160, 0.25, { gain: 0.5, type: 'triangle', endFreq: 45 });
        this._noise(t + 0.5, 1.3, { freq: 700, gain: 0.3, decay: 1.1, toReverb: true });
        break;
      case 'hammer': this._noise(t, 0.05, { type: 'bandpass', freq: 2400, q: 4, gain: 0.55, decay: 0.04 }); this._tone(t, 1100, 0.04, { gain: 0.05, type: 'square' }); break;
      case 'frizzen': this._noise(t, 0.05, { type: 'bandpass', freq: 3000, q: 5, gain: 0.45, decay: 0.04 }); break;
      case 'paper': this._noise(t, 0.18, { type: 'bandpass', freq: 3800, q: 1.2, gain: 0.3, attack: 0.02, decay: 0.16 }); break;
      case 'powder': this._noise(t, 0.35, { type: 'bandpass', freq: 5200, q: 1, gain: 0.16, attack: 0.05, decay: 0.32 }); break;
      case 'ramrod': this._noise(t, 0.32, { type: 'bandpass', freq: 2300, q: 2.5, gain: 0.35, attack: 0.03, decay: 0.3 }); this._tone(t + 0.28, 800, 0.08, { gain: 0.06, type: 'triangle', endFreq: 600 }); break;
      case 'ramTap': this._noise(t, 0.05, { freq: 500, gain: 0.5, decay: 0.04 }); this._tone(t, 180, 0.05, { gain: 0.12, endFreq: 120 }); break;
      // ---- zombies and the player ----
      case 'groan': {
        const f = 70 + Math.random() * 40, d = 0.9 + Math.random() * 0.7;
        this._tone(t, f, d, { gain: 0.16, type: 'sawtooth', endFreq: f * (0.7 + Math.random() * 0.2) });
        this._tone(t, f * 1.5, d * 0.8, { gain: 0.06, type: 'sawtooth', endFreq: f * 1.1 });
        this._noise(t, d, { type: 'bandpass', freq: 500 + Math.random() * 300, q: 2.5, gain: 0.18, attack: 0.15, decay: d * 0.95 });
        break;
      }
      case 'snarl': this._tone(t, 140, 0.35, { gain: 0.18, type: 'sawtooth', endFreq: 90 }); this._noise(t, 0.35, { type: 'bandpass', freq: 900, q: 2, gain: 0.3, attack: 0.03, decay: 0.3 }); break;
      // ---- the Big Brute ----
      case 'roar': {   // a huge, long, rasping bellow
        this._tone(t, 62, 2.2, { gain: 0.42, type: 'sawtooth', attack: 0.12, endFreq: 44 });
        this._tone(t, 93, 2.0, { gain: 0.22, type: 'sawtooth', attack: 0.15, endFreq: 70 });
        this._tone(t, 31, 2.3, { gain: 0.5, attack: 0.2, endFreq: 26 });
        this._noise(t, 2.2, { type: 'bandpass', freq: 520, q: 1.4, gain: 0.55, attack: 0.18, decay: 2.0, toReverb: true });
        this._noise(t + 0.1, 1.9, { type: 'bandpass', freq: 1500, q: 2, gain: 0.22, attack: 0.25, decay: 1.6 });
        break;
      }
      case 'growl': this._tone(t, 58, 0.9, { gain: 0.3, type: 'sawtooth', attack: 0.08, endFreq: 48 }); this._noise(t, 0.9, { type: 'bandpass', freq: 420, q: 2, gain: 0.32, attack: 0.1, decay: 0.8 }); break;
      case 'rumble':   // the ground shaking
        this._tone(t, 34, 2.6, { gain: 0.55, attack: 0.6, endFreq: 28 });
        this._noise(t, 2.8, { freq: 160, gain: 0.7, attack: 0.8, decay: 2.0, toReverb: true });
        for (let i = 0; i < 8; i++) this._noise(t + 0.4 + Math.random() * 2, 0.08, { type: 'bandpass', freq: 700 + Math.random() * 900, q: 2, gain: 0.12, decay: 0.07 });
        break;
      case 'slam':     // a huge fist into the dirt
        this._tone(t, 52, 0.5, { gain: 0.8, endFreq: 24 });
        this._noise(t, 0.45, { freq: 420, gain: 0.9, decay: 0.38, toReverb: true });
        for (let i = 0; i < 5; i++) this._noise(t + 0.1 + Math.random() * 0.5, 0.05, { type: 'bandpass', freq: 900 + Math.random() * 1200, q: 2, gain: 0.12, decay: 0.04 });
        break;
      case 'swing': this._noise(t, 0.4, { type: 'bandpass', freq: 380, q: 0.8, gain: 0.5, attack: 0.12, decay: 0.26 }); break;
      case 'bossDown':
        this._tone(t, 48, 2.6, { gain: 0.42, type: 'sawtooth', attack: 0.05, endFreq: 22 });
        this._noise(t, 2.4, { type: 'bandpass', freq: 380, q: 1.5, gain: 0.4, decay: 2.2, toReverb: true });
        break;
      case 'bite': this._noise(t, 0.12, { freq: 800, gain: 0.8, decay: 0.1 }); this._noise(t + 0.06, 0.18, { freq: 400, gain: 0.6, decay: 0.15 }); this._tone(t, 100, 0.1, { gain: 0.3, endFreq: 50 }); break;
      case 'hurt': this._noise(t, 0.14, { freq: 500, gain: 0.7, decay: 0.12 }); this._tone(t, 160, 0.18, { gain: 0.25, type: 'triangle', endFreq: 90 }); break;
      case 'heartbeat': this._tone(t, 55, 0.12, { gain: 0.5, endFreq: 40 }); this._tone(t + 0.18, 50, 0.12, { gain: 0.35, endFreq: 38 }); break;
      case 'flatline': this._tone(t, 1000, 1.6, { gain: 0.06, type: 'square', endFreq: 1000 }); break;
      // ---- the skyscraper ----
      case 'buy':   // coins
        for (let i = 0; i < 4; i++) { const f = 3200 + Math.random() * 1800; this._tone(t + i * 0.045 + Math.random() * 0.02, f, 0.16, { gain: 0.05, type: 'triangle', endFreq: f * 0.97 }); }
        this._noise(t, 0.08, { type: 'highpass', freq: 5000, gain: 0.15, decay: 0.07 });
        break;
      case 'bell':  // the wave starts: a far-off, cracked bell
        for (const [f, g] of [[196, 0.16], [392, 0.08], [523, 0.05], [740, 0.035]]) this._tone(t, f, 3.2, { gain: g, endFreq: f * 0.995 });
        this._noise(t, 0.05, { type: 'bandpass', freq: 1500, q: 3, gain: 0.2, decay: 0.05, toReverb: true });
        break;
      case 'bandage': this._noise(t, 0.35, { type: 'bandpass', freq: 2600, q: 0.8, gain: 0.25, attack: 0.05, decay: 0.3 }); this._noise(t + 0.3, 0.2, { type: 'bandpass', freq: 3400, q: 0.8, gain: 0.2, decay: 0.18 }); break;
      case 'ding': this._tone(t, 1318, 0.9, { gain: 0.12, endFreq: 1318 }); this._tone(t + 0.28, 1046, 1.1, { gain: 0.11, endFreq: 1046 }); break;
      case 'liftDoor': this._noise(t, 1.1, { type: 'bandpass', freq: 600, q: 1.2, gain: 0.22, attack: 0.15, decay: 1.0 }); this._tone(t + 0.95, 140, 0.1, { gain: 0.12, endFreq: 100 }); break;
      case 'liftGo': this._tone(t, 60, 1.2, { gain: 0.2, type: 'sawtooth', endFreq: 90 }); this._noise(t, 1.4, { freq: 300, gain: 0.25, attack: 0.4, decay: 1.3 }); break;
      case 'liftStop': this._tone(t, 90, 0.8, { gain: 0.18, type: 'sawtooth', endFreq: 55 }); this._noise(t, 0.3, { freq: 250, gain: 0.3, decay: 0.28 }); break;
      case 'glass':
        for (let i = 0; i < 9; i++) { const f = 2500 + Math.random() * 4500; this._tone(t + i * 0.018 + Math.random() * 0.03, f, 0.25 + Math.random() * 0.3, { gain: 0.05, type: 'triangle', endFreq: f * 0.95 }); }
        this._noise(t, 0.5, { type: 'highpass', freq: 2800, gain: 0.8, decay: 0.45 });
        this._noise(t, 0.12, { freq: 900, gain: 0.4, decay: 0.1 });
        for (let i = 0; i < 6; i++) this._noise(t + 0.25 + Math.random() * 0.8, 0.05, { type: 'bandpass', freq: 4000 + Math.random() * 3000, q: 3, gain: 0.12, decay: 0.04 });
        break;
      case 'glassHit': this._noise(t, 0.08, { type: 'highpass', freq: 3500, gain: 0.4, decay: 0.07 }); this._tone(t, 3200, 0.15, { gain: 0.04, type: 'triangle', endFreq: 3000 }); break;
      case 'ladder': { const f = 500 + Math.random() * 120; this._tone(t, f, 0.12, { gain: 0.07, type: 'triangle', endFreq: f * 0.9 }); this._noise(t, 0.05, { type: 'bandpass', freq: 1400, q: 3, gain: 0.25, decay: 0.04 }); break; }
      case 'hatch': this._noise(t, 0.3, { freq: 700, gain: 0.55, decay: 0.25 }); this._tone(t, 220, 0.3, { gain: 0.15, type: 'triangle', endFreq: 120 }); this._noise(t + 0.25, 0.1, { type: 'bandpass', freq: 1800, q: 3, gain: 0.3, decay: 0.08 }); break;
      // ---- chainsaw, minigun, bow, snowballs ----
      case 'sawStart':
        for (let i = 0; i < 4; i++) this._noise(t + i * 0.09, 0.07, { type: 'bandpass', freq: 500 + i * 120, q: 1.5, gain: 0.5, decay: 0.06 });
        this._tone(t + 0.35, 40, 0.4, { gain: 0.35, type: 'sawtooth', endFreq: 70 });
        this._noise(t + 0.35, 0.4, { freq: 900, gain: 0.3, decay: 0.35 });
        break;
      case 'sawBone': this._noise(t, 0.09, { type: 'bandpass', freq: 3200 + Math.random() * 800, q: 3, gain: 0.35, decay: 0.08 }); break;
      case 'minigun':
        this._noise(t, 0.12, { freq: 5200, gain: 0.7, decay: 0.09, toReverb: true });
        this._tone(t, 150, 0.08, { gain: 0.5, endFreq: 50 });
        break;
      case 'spinUp': this._tone(t, 120, 0.7, { gain: 0.08, type: 'triangle', endFreq: 620 }); break;
      case 'spinDown': this._tone(t, 620, 1.2, { gain: 0.07, type: 'triangle', endFreq: 90 }); break;
      case 'bowDraw': this._noise(t, 0.6, { type: 'bandpass', freq: 420, q: 4, gain: 0.25, attack: 0.3, decay: 0.55 }); this._tone(t, 160, 0.5, { gain: 0.05, type: 'triangle', endFreq: 120 }); break;
      case 'bowShoot':
        this._tone(t, 110, 0.25, { gain: 0.4, type: 'triangle', endFreq: 70 });
        this._noise(t, 0.12, { type: 'bandpass', freq: 900, q: 1.2, gain: 0.55, decay: 0.1 });
        this._noise(t + 0.03, 0.3, { type: 'bandpass', freq: 2400, q: 1, gain: 0.2, attack: 0.05, decay: 0.25 });
        break;
      case 'arrowHit': this._noise(t, 0.08, { type: 'bandpass', freq: 1200, q: 2, gain: 0.6, decay: 0.07 }); this._tone(t, 220, 0.18, { gain: 0.12, type: 'triangle', endFreq: 160 }); break;
      case 'place': this._tone(t, 180, 0.12, { gain: 0.25, type: 'triangle', endFreq: 120 }); this._noise(t, 0.08, { type: 'lowpass', freq: 900, gain: 0.35, decay: 0.07 }); this._tone(t + 0.02, 880, 0.06, { gain: 0.05, type: 'sine' }); break;
      // ---- update 2: the Stalker, acid, perks and the Power Machine ----
      case 'shriek': {   // a thin, rising scream that cracks
        this._tone(t, 900, 1.1, { gain: 0.13, type: 'sawtooth', endFreq: 1700 });
        this._tone(t + 0.02, 1340, 1.0, { gain: 0.08, type: 'square', endFreq: 2300 });
        this._tone(t, 300, 0.9, { gain: 0.1, type: 'sawtooth', endFreq: 520 });
        this._noise(t, 1.1, { type: 'bandpass', freq: 3200, q: 3, gain: 0.35, attack: 0.08, decay: 1.0, toReverb: true });
        this._noise(t, 0.9, { type: 'highpass', freq: 5000, gain: 0.18, attack: 0.1, decay: 0.8 });
        break;
      }
      case 'hiss': this._noise(t, 0.8, { type: 'highpass', freq: 3600, gain: 0.32, attack: 0.12, decay: 0.7 }); this._noise(t, 0.6, { type: 'bandpass', freq: 1800, q: 4, gain: 0.12, attack: 0.1, decay: 0.5 }); break;
      case 'skitter':
        for (let i = 0; i < 3; i++) this._noise(t + i * 0.045 + Math.random() * 0.02, 0.03, { type: 'bandpass', freq: 2600 + Math.random() * 1600, q: 4, gain: 0.35, decay: 0.025 });
        break;
      case 'acidBurst':
        this._noise(t, 0.35, { freq: 700, gain: 0.9, decay: 0.3 });
        this._tone(t, 110, 0.25, { gain: 0.35, endFreq: 45 });
        this._noise(t + 0.08, 1.4, { type: 'highpass', freq: 2600, gain: 0.3, attack: 0.15, decay: 1.2 });
        break;
      case 'sizzle': this._noise(t, 0.7, { type: 'highpass', freq: 4200, gain: 0.25, attack: 0.05, decay: 0.6 }); this._noise(t, 0.4, { type: 'bandpass', freq: 2200, q: 6, gain: 0.08, decay: 0.35 }); break;
      case 'thunder':
        this._noise(t, 0.12, { type: 'highpass', freq: 1800, gain: 0.8, decay: 0.1 });
        this._noise(t + 0.05, 2.4, { freq: 260, gain: 1.1, attack: 0.05, decay: 2.3, toReverb: true });
        this._tone(t, 46, 1.8, { gain: 0.4, endFreq: 30 });
        break;
      case 'thunderFar':
        // a long rolling rumble, no crack
        for (let i = 0; i < 5; i++) this._noise(t + i * 0.38 + Math.random() * 0.25, 1.0, { freq: 180 + Math.random() * 120, gain: 0.55 - i * 0.07, attack: 0.15, decay: 0.95, toReverb: true });
        this._tone(t + 0.1, 38, 2.2, { gain: 0.3, endFreq: 28 });
        break;
      case 'ignite': this._noise(t, 0.5, { type: 'bandpass', freq: 900, q: 0.8, gain: 0.7, attack: 0.03, decay: 0.45, toReverb: true }); this._noise(t, 0.3, { freq: 300, gain: 0.6, decay: 0.28 }); break;
      case 'bottle': { const f = 1900 + Math.random() * 500; this._noise(t, 0.22, { type: 'highpass', freq: 3500, gain: 0.9, decay: 0.18 }); this._tone(t, f, 0.25, { gain: 0.1, type: 'triangle', endFreq: f * 0.9 }); this._tone(t + 0.03, f * 1.6, 0.2, { gain: 0.06, type: 'triangle' }); for (let i = 0; i < 4; i++) this._tone(t + 0.05 + Math.random() * 0.25, 2500 + Math.random() * 2500, 0.05, { gain: 0.04, type: 'triangle' }); break; }
      case 'flashbang':
        this._noise(t, 0.6, { freq: 7000, gain: 1.3, decay: 0.45, toReverb: true });
        this._noise(t, 0.1, { type: 'highpass', freq: 3000, gain: 1.0, decay: 0.08 });
        this._tone(t, 120, 0.3, { gain: 0.5, endFreq: 40 });
        break;
      case 'ring': this._tone(t, 3800, 3.2, { gain: 0.05, endFreq: 3700 }); this._tone(t, 5100, 2.4, { gain: 0.02, endFreq: 5050 }); break;
      case 'stick': this._noise(t, 0.08, { freq: 700, gain: 0.6, decay: 0.07 }); this._tone(t + 0.02, 260, 0.08, { gain: 0.12, type: 'square', endFreq: 180 }); break;
      case 'beep': this._tone(t, 2300, 0.07, { gain: 0.08, type: 'square' }); break;
      case 'bloodmoon':   // a deep toll and a low swell under it
        for (const [f, g] of [[98, 0.2], [147, 0.1], [196, 0.07], [311, 0.04]]) this._tone(t, f, 4.5, { gain: g, endFreq: f * 0.985 });
        this._tone(t, 49, 4, { gain: 0.25, type: 'sawtooth', endFreq: 41 });
        this._noise(t, 3.5, { freq: 220, gain: 0.35, attack: 1.2, decay: 2.2, toReverb: true });
        this._tone(t + 1.4, 392, 2.6, { gain: 0.05, type: 'triangle', endFreq: 370 });
        break;
      case 'ping': this._tone(t, 1480, 0.16, { gain: 0.09, type: 'triangle', endFreq: 1480 }); this._tone(t + 0.1, 1975, 0.25, { gain: 0.08, type: 'triangle', endFreq: 1975 }); break;
      case 'radio':   // a quick radio squelch before a callout
        this._noise(t, 0.09, { type: 'bandpass', freq: 2600, q: 1.5, gain: 0.35, decay: 0.08 });
        this._tone(t + 0.02, 1150, 0.08, { gain: 0.05, type: 'square', endFreq: 1100 });
        this._noise(t + 0.55, 0.12, { type: 'bandpass', freq: 3000, q: 1.2, gain: 0.25, decay: 0.1 });
        break;
      case 'wood': this._noise(t, 0.12, { type: 'bandpass', freq: 700, q: 1.4, gain: 0.8, decay: 0.1 }); this._tone(t, 180, 0.09, { gain: 0.25, type: 'triangle', endFreq: 120 }); break;
      case 'woodBreak':
        this._noise(t, 0.35, { type: 'bandpass', freq: 900, q: 0.9, gain: 1.0, decay: 0.3, toReverb: true });
        for (let i = 0; i < 5; i++) this._noise(t + i * 0.04 + Math.random() * 0.03, 0.06, { type: 'bandpass', freq: 1400 + Math.random() * 1600, q: 3, gain: 0.4, decay: 0.05 });
        this._tone(t, 110, 0.2, { gain: 0.35, endFreq: 60 });
        break;
      case 'sandbag': this._noise(t, 0.18, { freq: 260, gain: 0.8, decay: 0.16 }); this._noise(t, 0.1, { type: 'bandpass', freq: 1600, q: 1, gain: 0.18, decay: 0.08 }); break;
      case 'spike': this._noise(t, 0.1, { freq: 500, gain: 0.8, decay: 0.08 }); this._tone(t, 900, 0.1, { gain: 0.06, type: 'triangle', endFreq: 700 }); break;
      case 'suppressed': this._noise(t, 0.1, { type: 'bandpass', freq: 900, q: 0.9, gain: 0.5, decay: 0.08 }); this._noise(t, 0.05, { type: 'highpass', freq: 4000, gain: 0.15, decay: 0.03 }); this._tone(t, 140, 0.07, { gain: 0.25, endFreq: 70 }); break;
      case 'bat': this._noise(t, 0.12, { freq: 650, gain: 1.0, decay: 0.1, toReverb: true }); this._tone(t, 160, 0.12, { gain: 0.6, type: 'triangle', endFreq: 70 }); this._noise(t, 0.04, { type: 'bandpass', freq: 1800, q: 2, gain: 0.3, decay: 0.03 }); break;
      case 'swingHeavy': this._noise(t, 0.32, { type: 'bandpass', freq: 700 + Math.random() * 200, q: 1.3, gain: 0.55, attack: 0.1, decay: 0.26 }); break;
      case 'katana': this._noise(t, 0.2, { type: 'highpass', freq: 3600, gain: 0.35, attack: 0.04, decay: 0.16 }); this._tone(t, 2600, 0.18, { gain: 0.03, endFreq: 3400 }); break;
      case 'burn': this._noise(t, 1.2, { type: 'bandpass', freq: 700, q: 0.6, gain: 0.35, attack: 0.2, decay: 1.0 }); break;
      case 'scream':
        this._tone(t, 520, 1.3, { gain: 0.16, type: 'sawtooth', endFreq: 380 });
        this._tone(t + 0.02, 790, 1.2, { gain: 0.09, type: 'sawtooth', endFreq: 560 });
        this._tone(t, 1180, 1.0, { gain: 0.05, type: 'square', endFreq: 900 });
        this._noise(t, 1.3, { type: 'bandpass', freq: 2400, q: 1.4, gain: 0.5, attack: 0.08, decay: 1.2, toReverb: true });
        break;
      case 'powerUp':
        this._tone(t, 110, 1.4, { gain: 0.16, type: 'sawtooth', endFreq: 880 });
        this._tone(t + 0.1, 220, 1.3, { gain: 0.08, type: 'square', endFreq: 1320 });
        this._noise(t, 1.5, { type: 'bandpass', freq: 1400, q: 1.5, gain: 0.25, attack: 0.4, decay: 1.1 });
        this._tone(t + 1.35, 1760, 0.4, { gain: 0.07, type: 'triangle' });
        break;
      case 'perk': this._tone(t, 523, 0.16, { gain: 0.12, type: 'triangle' }); this._tone(t + 0.12, 659, 0.16, { gain: 0.12, type: 'triangle' }); this._tone(t + 0.24, 1047, 0.4, { gain: 0.13, type: 'triangle' }); break;
      case 'pop': this._tone(t, 520, 0.1, { gain: 0.12, type: 'triangle', endFreq: 160 }); this._noise(t, 0.06, { type: 'bandpass', freq: 1400, q: 1, gain: 0.25, decay: 0.05 }); break;
      case 'arrowNock': this._noise(t, 0.05, { type: 'bandpass', freq: 2600, q: 3, gain: 0.25, decay: 0.04 }); this._tone(t + 0.04, 900, 0.04, { gain: 0.05, type: 'triangle' }); break;
      case 'arrowFlesh': this._noise(t, 0.1, { freq: 650, gain: 0.75, decay: 0.09 }); this._tone(t, 95, 0.1, { gain: 0.35, endFreq: 55 }); break;
      case 'snowThrow': this._noise(t, 0.18, { type: 'bandpass', freq: 900, q: 1, gain: 0.3, attack: 0.04, decay: 0.15 }); break;
      case 'snowHit': this._noise(t, 0.16, { type: 'lowpass', freq: 1400, gain: 0.55, decay: 0.14 }); this._noise(t, 0.06, { type: 'highpass', freq: 3000, gain: 0.25, decay: 0.05 }); break;
      case 'snowPack': this._noise(t, 0.22, { type: 'bandpass', freq: 1800, q: 1.5, gain: 0.22, attack: 0.05, decay: 0.2 }); break;
      case 'slideDoor': this._noise(t, 0.8, { type: 'bandpass', freq: 900, q: 1, gain: 0.16, attack: 0.1, decay: 0.75 }); break;
    }
  }
}
