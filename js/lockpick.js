// Pin-tumbler lockpicking. Pins bind one at a time in a hidden order.
// Find the right tension, lift the binding pin, and let go as it reaches the shear line.
const S = 205;            // shear line y
const Y0 = S + 92;        // key pin bottom at rest
const T = 82;             // lift travel in px for h = 1

export class Lockpick {
  constructor(canvas, audio, hooks) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.audio = audio;
    this.hooks = hooks;   // { noise(loud), opened(door), broke(), exit(), kick(door), toast(msg) }
    this.active = false;
    this.keys = {};
    this.mouseDown = false;
    addEventListener('keydown', e => this.onKey(e, true));
    addEventListener('keyup', e => this.onKey(e, false));
    addEventListener('mousedown', e => { if (this.active && e.button === 0) this.mouseDown = true; });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseDown = false; });
    addEventListener('mousemove', e => { if (this.active) this.pickX += e.movementX * 0.9; });
    addEventListener('wheel', e => { if (this.active) { this.setTension(this.tension + (e.deltaY < 0 ? 1 : -1)); e.preventDefault(); } }, { passive: false });
  }

  open(door, picks) {
    this.door = door;
    this.picks = picks;
    if (!door.pinsState) {
      const pins = [];
      for (let i = 0; i < door.pins; i++) pins.push({ k: 0.25 + Math.random() * 0.6, h: 0, set: false, over: false, spool: false, ticked: false });
      const order = pins.map((_, i) => i).sort(() => Math.random() - 0.5);
      for (let i = 0; i < door.spools; i++) pins[order[pins.length - 1 - i * 2] ?? order[0]].spool = true;
      door.pinsState = { pins, order };
    }
    this.pins = door.pinsState.pins;
    this.order = door.pinsState.order;
    for (const p of this.pins) { p.set = false; p.over = false; p.h = 0; }
    this.tension = 0;
    this.strain = 0;
    this.pickX = 140;
    this.liftingIdx = -1;
    this.feel = '';
    this.rot = 0;
    this.shake = 0;
    this.active = true;
    this.mouseDown = false;
    this.keys = {};
    this.msg = 'Add tension until a pin starts to bind.';
    this.msgT = 6;
  }

  close() { this.active = false; }

  onKey(e, down) {
    if (!this.active) return;
    this.keys[e.code] = down;
    if (!down) return;
    if (e.code === 'KeyE' || e.code === 'ArrowUp') this.setTension(this.tension + 1);
    if (e.code === 'KeyQ' || e.code === 'ArrowDown') this.setTension(this.tension - 1);
    if (e.code === 'Tab' || e.code === 'Escape') { e.preventDefault(); this.hooks.exit(); }
    if (e.code === 'KeyK') this.hooks.kick(this.door);
    if (e.code === 'Space') e.preventDefault();
  }

  setTension(t) {
    t = Math.max(0, Math.min(10, t));
    if (t === this.tension) return;
    if (t === 0 && this.pins.some(p => p.set || p.over)) {
      for (const p of this.pins) { p.set = false; p.over = false; }
      this.say('Tension released. The pins drop.');
      this.audio.clunk();
    }
    this.tension = t;
    this.audio.burst({ dur: 0.02, freq: 1500, q: 3, vol: 0.08 });
  }

  say(m) { this.msg = m; this.msgT = 3; }

  pinX(i) { const n = this.pins.length; return 380 - ((n - 1) * 70) / 2 + i * 70; }

  update(dt) {
    if (!this.active) return;
    if (this.keys.KeyA || this.keys.ArrowLeft) this.pickX -= 260 * dt;
    if (this.keys.KeyD || this.keys.ArrowRight) this.pickX += 260 * dt;
    this.pickX = Math.max(60, Math.min(this.pinX(this.pins.length - 1) + 30, this.pickX));
    const lift = this.mouseDown || this.keys.Space;
    const [lo, hi] = this.door.band;
    const t = this.tension;
    const bindIdx = this.order.find(i => !this.pins[i].set);

    // which pin is the pick under?
    let sel = -1;
    this.pins.forEach((p, i) => { if (Math.abs(this.pickX - this.pinX(i)) < 22) sel = i; });

    const was = this.liftingIdx;
    this.liftingIdx = lift && sel >= 0 && !this.pins[sel].set && !this.pins[sel].over ? sel : -1;
    this.feel = '';
    this.shake = 0;

    if (this.liftingIdx >= 0) {
      const p = this.pins[sel];
      if (sel === bindIdx && t >= lo && t <= hi) {
        p.h = Math.min(1, p.h + dt * 0.42);
        this.feel = 'Binding';
        this.shake = 1.2;
        const inWin = Math.abs(p.h - p.k) <= this.door.tol;
        if (inWin && !p.ticked) { p.ticked = true; this.audio.tick(); }
        if (p.h > p.k + this.door.tol + 0.05) {
          p.over = true; p.ticked = false;
          this.audio.clunk();
          this.say('Overset! That pin is jammed above the line. Drop tension to zero and start again.');
        }
      } else if (sel === bindIdx && t > hi) {
        p.h = Math.min(1, p.h + dt * 0.04);
        this.feel = 'Seized';
        this.shake = 2.5;
        this.strain += dt * 0.7;
      } else {
        p.h = Math.min(1, p.h + dt * 1.7);
        this.feel = 'Springy';
        if (p.h >= 1 && !p.sprung) { p.sprung = true; this.audio.spring(); }
      }
    }

    // released a pin: did it set?
    if (was >= 0 && this.liftingIdx !== was) {
      const p = this.pins[was];
      p.sprung = false;
      if (was === bindIdx && !p.over && t >= lo && t <= hi && Math.abs(p.h - p.k) <= this.door.tol) {
        if (p.spool && t > lo) {
          this.say('Spool pin! The plug kicked back. Ease off a notch of tension and try again.');
          this.rot = -0.06;
          this.audio.clunk();
        } else {
          p.set = true; p.h = p.k;
          this.audio.click();
          this.hooks.noise(0.12);
          this.rot += 0.012;
        }
      }
      p.ticked = false;
    }

    // gravity on loose pins
    this.pins.forEach((p, i) => {
      if (p.set) p.h = p.k;
      else if (p.over) p.h = Math.max(p.h, p.k + this.door.tol + 0.05);
      else if (i !== this.liftingIdx) p.h = Math.max(0, p.h - dt * 3.5);
    });

    if (!(this.liftingIdx >= 0 && this.feel === 'Seized')) this.strain = Math.max(0, this.strain - dt * 0.35);
    if (this.strain >= 1) {
      this.strain = 0;
      for (const p of this.pins) { p.set = false; p.over = false; p.h = 0; }
      this.audio.snap();
      this.hooks.noise(0.9);
      this.picks = this.hooks.broke();
      this.say(this.picks > 0 ? 'Snap! Too much tension broke your pick.' : 'Snap! That was your last pick.');
      if (this.picks <= 0) { setTimeout(() => this.hooks.exit(), 900); }
    }

    this.rot += (this.pins.filter(p => p.set).length * 0.012 - this.rot) * dt * 4;
    this.msgT -= dt;

    if (this.pins.every(p => p.set)) {
      this.active = false;
      this.audio.unlock();
      this.hooks.opened(this.door);
    }
  }

  draw() {
    if (!this.active) return;
    const g = this.g, W = this.c.width, Hh = this.c.height;
    g.clearRect(0, 0, W, Hh);
    const [lo, hi] = this.door.band;
    const n = this.pins.length;
    const x0 = this.pinX(0) - 60, x1 = this.pinX(n - 1) + 60;

    // housing
    g.fillStyle = '#3b3f47';
    g.fillRect(x0 - 40, 40, x1 - x0 + 80, S - 40);
    // plug, rotated a hair as pins set
    g.save();
    g.translate((x0 + x1) / 2, S + 70);
    g.rotate(this.rot);
    g.fillStyle = '#b48a3c';
    g.fillRect(-(x1 - x0) / 2 - 40, -70, x1 - x0 + 80, 140);
    g.fillStyle = '#121318';
    g.fillRect(-(x1 - x0) / 2 - 40, 40, x1 - x0 + 80, 26);
    g.restore();

    // shear line
    g.strokeStyle = '#f2c14e';
    g.setLineDash([6, 6]);
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x0 - 50, S); g.lineTo(x1 + 50, S); g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#f2c14e';
    g.font = '600 12px "Space Grotesk", sans-serif';
    g.fillText('shear line', x1 + 20, S - 8);

    this.pins.forEach((p, i) => {
      const x = this.pinX(i);
      const j = i === this.liftingIdx ? (Math.random() - 0.5) * this.shake : 0;
      const keyLen = Y0 - p.k * T - S;
      const bottom = Y0 - p.h * T;
      const keyTop = bottom - keyLen;
      // chamber
      g.fillStyle = '#16181d';
      g.fillRect(x - 15, 46, 30, Y0 - 40);
      // spring
      g.strokeStyle = '#8d939c'; g.lineWidth = 2;
      g.beginPath();
      const sTop = 50, sBot = keyTop - 44;
      for (let k = 0; k <= 12; k++) { const yy = sTop + (sBot - sTop) * k / 12; g.lineTo(x + (k % 2 ? 8 : -8), yy); }
      g.stroke();
      // driver pin
      g.fillStyle = p.over ? '#c0563b' : '#c7ccd4';
      g.fillRect(x - 11 + j, keyTop - 44, 22, 42);
      // key pin, spool pins are waisted
      g.fillStyle = p.set ? '#7bc47f' : '#d9a441';
      if (p.spool) {
        g.fillRect(x - 11 + j, keyTop, 22, 8);
        g.fillRect(x - 6 + j, keyTop + 8, 12, Math.max(2, keyLen - 16));
        g.fillRect(x - 11 + j, bottom - 8, 22, 8);
      } else g.fillRect(x - 11 + j, keyTop, 22, keyLen);
      g.beginPath(); g.moveTo(x - 11 + j, bottom); g.lineTo(x + j, bottom + 9); g.lineTo(x + 11 + j, bottom); g.fill();
    });

    // pick
    const sel = this.liftingIdx;
    const tipY = sel >= 0 ? Y0 - this.pins[sel].h * T + 10 : Y0 + 16;
    g.strokeStyle = '#d8dde4'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, Y0 + 30);
    g.lineTo(this.pickX - 14, Y0 + 30);
    g.quadraticCurveTo(this.pickX, Y0 + 30, this.pickX, tipY);
    g.stroke();

    // wrench
    const wr = this.tension / 10;
    g.strokeStyle = '#8f96a0'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(x0 - 30, S + 132); g.lineTo(x0 - 30, S + 150 + wr * 18); g.lineTo(x0 - 120, S + 156 + wr * 30); g.stroke();

    // tension gauge
    const gx = W - 52, gy = 60, gh = 250;
    g.fillStyle = '#1d2027'; g.fillRect(gx, gy, 22, gh);
    g.fillStyle = this.feel === 'Seized' ? '#e5484d' : '#f2c14e';
    g.fillRect(gx, gy + gh - gh * wr, 22, gh * wr);
    g.strokeStyle = '#ffffff22'; g.lineWidth = 1;
    for (let i = 1; i < 10; i++) { g.beginPath(); g.moveTo(gx, gy + gh * i / 10); g.lineTo(gx + 22, gy + gh * i / 10); g.stroke(); }
    g.fillStyle = '#9a9486'; g.font = '600 12px "Space Grotesk", sans-serif';
    g.fillText('tension', gx - 8, gy + gh + 18);
    g.fillStyle = '#e9e4d8'; g.font = '700 16px "Space Grotesk", sans-serif';
    g.fillText(String(this.tension), gx + 5, gy - 10);

    // strain
    if (this.strain > 0.02) {
      g.fillStyle = '#e5484d';
      g.fillRect(40, 24, 160 * this.strain, 6);
      g.fillStyle = '#e5484d'; g.font = '600 12px "Space Grotesk", sans-serif';
      g.fillText('pick strain', 40, 18);
    }

    // feel and messages
    g.font = '700 18px "Space Grotesk", sans-serif';
    const fc = { Binding: '#7bc47f', Seized: '#e5484d', Springy: '#9ab0d0' }[this.feel];
    if (this.feel) { g.fillStyle = fc; g.fillText(this.feel === 'Seized' ? 'Seized: too much tension' : this.feel === 'Springy' ? 'Springy: not binding' : 'Binding…', 40, Hh - 50); }
    if (this.msgT > 0 || this.msg) {
      g.fillStyle = '#e9e4d8'; g.font = '500 15px "Space Grotesk", sans-serif';
      g.fillText(this.msg, 40, Hh - 20);
    }
    if (this.msgT <= 0) this.msg = '';
  }
}
