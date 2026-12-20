// All sound is synthesised with WebAudio: no audio files.
export class Audio {
  constructor() {
    this.ctx = null;
    this.snores = [];
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch { return; }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(c.destination);
    // white and brown noise buffers
    const n = c.sampleRate * 2;
    this.white = c.createBuffer(1, n, c.sampleRate);
    this.brown = c.createBuffer(1, n, c.sampleRate);
    const wd = this.white.getChannelData(0), bd = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      wd[i] = w;
      last = (last + 0.02 * w) / 1.02;
      bd[i] = last * 3.5;
    }
    // room tone
    const tone = this.loop(this.brown);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const tg = c.createGain(); tg.gain.value = 0.12;
    tone.connect(lp).connect(tg).connect(this.master);
    // heartbeat bus
    this.heart = 0;
    this.heartT = 0;
  }

  get ok() { return !!this.ctx; }
  get now() { return this.ctx.currentTime; }

  loop(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf; s.loop = true;
    s.loopStart = Math.random();
    s.start(0, Math.random() * 1.5);
    return s;
  }

  listener(pos, fwd) {
    if (!this.ctx) return;
    const l = this.ctx.listener, t = this.now;
    if (l.positionX) {
      l.positionX.setTargetAtTime(pos.x, t, 0.02); l.positionY.setTargetAtTime(pos.y, t, 0.02); l.positionZ.setTargetAtTime(pos.z, t, 0.02);
      l.forwardX.setTargetAtTime(fwd.x, t, 0.02); l.forwardY.setTargetAtTime(fwd.y, t, 0.02); l.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else {
      l.setPosition(pos.x, pos.y, pos.z);
      l.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }

  out(pos) {
    if (!pos) return this.master;
    const p = this.ctx.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = 1.2; p.rolloffFactor = 1.3; p.maxDistance = 40;
    if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y ?? 1; p.positionZ.value = pos.z; }
    else p.setPosition(pos.x, pos.y ?? 1, pos.z);
    p.connect(this.master);
    return p;
  }

  burst({ pos, dur = 0.08, freq = 800, q = 1, type = 'bandpass', vol = 0.3, buf, attack = 0.002 }) {
    if (!this.ctx) return;
    const c = this.ctx, t = this.now;
    const s = c.createBufferSource(); s.buffer = buf || this.white;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(g).connect(this.out(pos));
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  tone({ pos, f0 = 440, f1, dur = 0.2, type = 'sine', vol = 0.2, filter }) {
    if (!this.ctx) return;
    const c = this.ctx, t = this.now;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    let node = o.connect(g);
    if (filter) { const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = filter; fl.Q.value = 3; node = g.connect(fl); }
    node.connect(this.out(pos));
    o.start(t); o.stop(t + dur + 0.05);
  }

  step(surface, pos, loud) {
    const v = Math.min(0.5, 0.06 + loud * 0.25);
    if (surface === ',' || surface === 'h') this.burst({ pos, dur: 0.07, freq: 300, type: 'lowpass', vol: v * 0.6, buf: this.brown });
    else if (surface === 't') this.burst({ pos, dur: 0.05, freq: 2400, q: 2, vol: v * 0.7 });
    else if (surface === 'S') this.burst({ pos, dur: 0.06, freq: 1400, q: 1, vol: v * 0.7 });
    else this.burst({ pos, dur: 0.08, freq: 520, q: 1.5, vol: v });
  }

  creak(pos) {
    if (!this.ctx) return;
    const f = 140 + Math.random() * 60;
    this.tone({ pos, f0: f, f1: f * 0.7, dur: 0.55, type: 'sawtooth', vol: 0.32, filter: 700 + Math.random() * 300 });
    this.tone({ pos, f0: f * 2.1, f1: f * 1.6, dur: 0.4, type: 'sawtooth', vol: 0.12, filter: 1300 });
  }

  tick() { this.burst({ dur: 0.02, freq: 4200, q: 6, vol: 0.25 }); }
  click() { this.burst({ dur: 0.03, freq: 2600, q: 4, vol: 0.5 }); setTimeout(() => this.burst({ dur: 0.03, freq: 3100, q: 4, vol: 0.35 }), 45); }
  clunk() { this.burst({ dur: 0.12, freq: 600, q: 2, vol: 0.5 }); }
  snap(pos) { this.burst({ pos, dur: 0.15, freq: 3500, q: 1, vol: 0.7 }); this.tone({ pos, f0: 1800, f1: 600, dur: 0.12, type: 'square', vol: 0.08 }); }
  spring() { this.tone({ f0: 900, f1: 1400, dur: 0.12, type: 'triangle', vol: 0.05 }); }
  unlock(pos) { this.click(); setTimeout(() => this.burst({ pos, dur: 0.18, freq: 900, q: 2, vol: 0.5 }), 120); }
  door(pos, slow) { this.tone({ pos, f0: slow ? 320 : 260, f1: slow ? 290 : 180, dur: slow ? 0.9 : 0.6, type: 'sawtooth', vol: slow ? 0.05 : 0.14, filter: 900 }); }
  kick(pos) { this.burst({ pos, dur: 0.4, freq: 180, type: 'lowpass', vol: 1, buf: this.brown }); this.burst({ pos, dur: 0.25, freq: 1200, q: 1, vol: 0.6 }); }
  coin(pos) { this.tone({ pos, f0: 2600, dur: 0.35, vol: 0.18 }); this.tone({ pos, f0: 3900, dur: 0.25, vol: 0.12 }); }
  pickup(pos) { this.burst({ pos, dur: 0.18, freq: 900, q: 0.7, vol: 0.12 }); }
  bag() { this.burst({ dur: 0.25, freq: 500, q: 0.6, vol: 0.25, buf: this.brown }); }
  meow(pos) {
    if (!this.ctx) return;
    const c = this.ctx, t = this.now;
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t); o.frequency.linearRampToValueAtTime(820, t + 0.18); o.frequency.linearRampToValueAtTime(480, t + 0.6);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1600, t + 0.2); f.frequency.linearRampToValueAtTime(800, t + 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.05); g.gain.linearRampToValueAtTime(0.0, t + 0.65);
    o.connect(f).connect(g).connect(this.out(pos)); o.start(t); o.stop(t + 0.7);
  }
  shout(pos) {
    this.tone({ pos, f0: 300, f1: 420, dur: 0.25, type: 'sawtooth', vol: 0.35, filter: 1000 });
    setTimeout(() => this.tone({ pos, f0: 420, f1: 260, dur: 0.45, type: 'sawtooth', vol: 0.35, filter: 900 }), 220);
  }
  stir(pos) { this.burst({ pos, dur: 0.5, freq: 400, type: 'lowpass', vol: 0.25, buf: this.brown, attack: 0.15 }); }

  // A looping snore voice per resident; its loudness is driven each frame.
  snoreVoice(pos) {
    if (!this.ctx) return null;
    const c = this.ctx;
    const src = this.loop(this.brown);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 1.4;
    const rattle = c.createGain(); rattle.gain.value = 0.5;
    const lfo = c.createOscillator(); lfo.frequency.value = 28 + Math.random() * 8;
    const lfoG = c.createGain(); lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(rattle.gain); lfo.start();
    const g = c.createGain(); g.gain.value = 0;
    src.connect(bp).connect(rattle).connect(g).connect(this.out(pos));
    return { g, bp };
  }
  setSnore(v, amount, pitch) {
    if (!v) return;
    v.g.gain.setTargetAtTime(amount, this.now, 0.08);
    v.bp.frequency.setTargetAtTime(pitch, this.now, 0.1);
  }

  heartbeat(level, dt) {
    if (!this.ctx || level <= 0.05) { this.heartT = 0; return; }
    this.heartT -= dt;
    if (this.heartT <= 0) {
      this.heartT = 1.0 - level * 0.55;
      this.tone({ f0: 70, f1: 45, dur: 0.16, vol: 0.25 + level * 0.3 });
      setTimeout(() => this.tone({ f0: 60, f1: 40, dur: 0.14, vol: 0.18 + level * 0.25 }), 170);
    }
  }

  siren(level) {
    if (!this.ctx) return;
    if (!this.sirenNode) {
      const c = this.ctx;
      const o = c.createOscillator(); o.type = 'triangle';
      const lfo = c.createOscillator(); lfo.frequency.value = 0.8;
      const lg = c.createGain(); lg.gain.value = 180;
      lfo.connect(lg).connect(o.frequency); o.frequency.value = 760;
      const g = c.createGain(); g.gain.value = 0;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      o.connect(lp).connect(g).connect(this.master);
      o.start(); lfo.start();
      this.sirenNode = g;
    }
    this.sirenNode.gain.setTargetAtTime(level * 0.12, this.now, 0.3);
  }
}
