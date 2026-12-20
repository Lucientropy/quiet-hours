// Sleeping tenants and the cat. Tenants hear noise, stir, wake, sit up,
// switch on the lamp, go and look, and chase you if they see you.
import * as THREE from 'three';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const SKIN = [0xc68a64, 0x8d5a3b, 0xe0b590, 0x5a3a28];

function statusSprite() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(0.5, 0.25, 1);
  sp.renderOrder = 10;
  let last = '';
  sp.userData.set = (txt, color, alpha = 1) => {
    const k = txt + color + alpha.toFixed(1);
    if (k === last) return;
    last = k;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 128, 64);
    g.globalAlpha = alpha;
    g.font = 'bold 44px "Space Grotesk", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.7)';
    g.strokeText(txt, 64, 34);
    g.fillStyle = color;
    g.fillText(txt, 64, 34);
    tex.needsUpdate = true;
  };
  return sp;
}

function figure(pj, skin) {
  const g = new THREE.Group();
  const cloth = M(pj), sk = M(skin);
  const leg = new THREE.BoxGeometry(0.14, 0.8, 0.16).translate(0, -0.4, 0);
  const l1 = new THREE.Mesh(leg, cloth), l2 = new THREE.Mesh(leg, cloth);
  l1.position.set(-0.1, 0.82, 0); l2.position.set(0.1, 0.82, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.24), cloth);
  torso.position.y = 1.13;
  const arm = new THREE.BoxGeometry(0.11, 0.6, 0.12).translate(0, -0.3, 0);
  const a1 = new THREE.Mesh(arm, cloth), a2 = new THREE.Mesh(arm, cloth);
  a1.position.set(-0.28, 1.42, 0); a2.position.set(0.28, 1.42, 0);
  const head = new THREE.Group();
  head.position.y = 1.6;
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), sk);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x111111 });
  const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), eyeM), e2 = e1.clone();
  e1.position.set(-0.045, 0.02, 0.12); e2.position.set(0.045, 0.02, 0.12);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), M(0x2a2018));
  hair.rotation.x = -0.3;
  head.add(skull, e1, e2, hair);
  g.add(l1, l2, torso, a1, a2, head);
  for (const m of [l1, l2, torso, a1, a2, skull]) m.castShadow = true;
  g.userData = { l1, l2, a1, a2, head };
  return g;
}

export class Resident {
  constructor(game, cfg, i) {
    this.game = game;
    this.cfg = cfg;
    this.apt = cfg.apt;
    this.name = cfg.name;
    this.sens = cfg.sens;
    const { level, scene, audio } = game;
    this.level = level;
    const b = cfg.bed;
    this.hz = b.head === 'n' ? -1 : 1;
    this.bx = b.x + b.w / 2; this.bz = b.y + b.h / 2;
    this.yaw0 = this.hz < 0 ? 0 : Math.PI;   // facing the foot of the bed when sitting
    const skin = SKIN[i % SKIN.length];

    // in-bed body: a pivot at the hip that tips up to sit
    this.bed = new THREE.Group();
    this.bed.position.set(this.bx, 0.5, this.bz + this.hz * 0.35);
    this.upper = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.22).translate(0, 0.3, 0), M(cfg.pj));
    this.head = new THREE.Group();
    this.head.position.y = 0.78;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), M(skin));
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const e1 = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), eyeM), e2 = e1.clone();
    e1.position.set(-0.045, 0.02, -this.hz * 0.12); e2.position.set(0.045, 0.02, -this.hz * 0.12);
    this.head.add(skull, e1, e2);
    this.upper.add(torso, this.head);
    this.bed.add(this.upper);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 1.1), M(0x555555));
    legs.position.set(0, 0.02, -this.hz * 0.75);
    this.legs = legs;
    this.bed.add(legs);
    scene.add(this.bed);
    // tint leg bump like the blanket
    scene.traverse(o => { if (o.userData.blanket && Math.abs(o.getWorldPosition(new THREE.Vector3()).x - this.bx) < 0.3 && Math.abs(o.getWorldPosition(new THREE.Vector3()).z - this.bz) < 1.6) legs.material = o.material; });
    this.sitAmt = 0;
    this.setSit(0);

    this.fig = figure(cfg.pj, skin);
    this.fig.visible = false;
    scene.add(this.fig);
    this.pos = new THREE.Vector3(cfg.exit[0] + 0.5, 0, cfg.exit[1] + 0.5);
    this.heading = 0;

    this.status = statusSprite();
    scene.add(this.status);

    this.lamp = level.lamps[cfg.apt];
    this.lampOn = 0;
    this.voice = audio.snoreVoice({ x: this.bx, y: 0.7, z: this.bz + this.hz * 1.1 });

    this.state = 'sleep';
    this.alert = 0;
    this.detect = 0;
    this.t = 0;
    this.snoreT = Math.random() * 4;
    this.headYaw = 0;
    this.path = null;
    this.target = null;
    this.walkT = 0;
    this.lostT = 0;
    this.repathT = 0;
    this.light = 0;
    this.stirT = 0;
  }

  get awake() { return this.state !== 'sleep'; }
  get standing() { return ['walk', 'search', 'return', 'chase'].includes(this.state); }

  setSit(a) {
    this.sitAmt = a;
    this.upper.rotation.x = this.hz * (Math.PI / 2) * (1 - a);
  }

  headWorld(v = new THREE.Vector3()) {
    if (this.standing) return v.set(this.pos.x, 1.6, this.pos.z);
    return this.head.getWorldPosition(v);
  }

  faceYaw() { return (this.standing ? this.heading : this.yaw0) + this.headYaw; }

  // Is the loud part of a snore happening now? It covers your noise.
  get snoring() {
    if (!this.cfg.snores || this.state !== 'sleep' || this.alert > 40) return false;
    const p = this.snoreT % 4.4;
    return p > 1.7 && p < 3.1;
  }

  hear(x, z, loud) {
    const hp = this.headWorld();
    const d = Math.hypot(hp.x - x, hp.z - z);
    let gain = loud * 25 * this.sens / (1 + 0.35 * d * d) * this.level.muffle(x, z, hp.x, hp.z);
    if (this.snoring) gain *= 0.3;
    if (this.state === 'sleep') {
      this.alert += gain;
      if (gain > 6) this.stirT = 1.2;
      if (this.alert >= 100) this.wake(x, z);
    } else if (gain > 2.5 && this.state !== 'chase') {
      this.investigate(x, z);
    }
    return gain;
  }

  wake(x, z) {
    this.state = 'sit';
    this.t = 0;
    this.target = [x, z];
    this.game.audio.stir({ x: this.bx, y: 0.8, z: this.bz });
    this.game.onWake(this);
  }

  // Go and look at a spot; sounds outside the flat are checked from inside the front door.
  investigate(x, z) {
    let cx = Math.floor(x), cz = Math.floor(z);
    if (this.level.apt(cx, cz) !== this.apt) {
      const door = this.level.doors.find(d => d.id === this.apt);
      cx = door.x; cz = door.y + door.inward;
    }
    this.target = [cx + 0.5, cz + 0.5];
    if (this.state === 'sit' || this.state === 'look') return;
    this.goTo(this.target, 'walk');
  }

  goTo([x, z], state) {
    if (!this.standing) this.standUp();
    this.path = this.level.path(Math.floor(this.pos.x), Math.floor(this.pos.z), Math.floor(x), Math.floor(z)) || [];
    this.state = state;
    this.t = 0;
  }

  standUp() {
    this.pos.set(this.cfg.exit[0] + 0.5, 0, this.cfg.exit[1] + 0.5);
    this.heading = Math.atan2(this.pos.x - this.bx, this.pos.z - this.bz);
    this.upper.visible = false;
    this.fig.visible = true;
  }

  lieDown() {
    this.fig.visible = false;
    this.upper.visible = true;
    this.setSit(1);
    this.state = 'liedown';
    this.t = 0;
  }

  spotted() {
    if (this.state === 'chase') return;
    this.detect = 1;
    this.game.audio.shout(this.headWorld());
    this.game.onSpotted(this);
    this.goTo([this.game.player.pos.x, this.game.player.pos.z], 'chase');
    this.lostT = 0;
  }

  follow(dt, speed) {
    if (!this.path || !this.path.length) return true;
    const [nx, nz] = this.path[0];
    // open front doors on the way
    const d = this.level.doorAt(Math.floor(nx), Math.floor(nz));
    if (d && d.target < 1) { d.target = 1; d.locked = false; this.game.audio.door({ x: nx, y: 1, z: nz }); }
    const dx = nx - this.pos.x, dz = nz - this.pos.z, dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    let dh = ((want - this.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.heading += dh * Math.min(1, dt * 8);
    if (dist < 0.12) { this.path.shift(); return !this.path.length; }
    const step = Math.min(dist, speed * dt);
    this.pos.x += dx / dist * step; this.pos.z += dz / dist * step;
    this.walkT += dt * speed * 3.2;
    return false;
  }

  update(dt) {
    const g = this.game, P = g.player;
    this.t += dt;
    this.snoreT += dt;
    this.stirT -= dt;
    let lampWant = 0;

    switch (this.state) {
      case 'sleep':
        this.alert = Math.max(0, this.alert - dt * 3.5);
        // a torch in the face
        if (P.torch) {
          const hp = this.headWorld(), cam = g.camera.position;
          const to = hp.clone().sub(cam), d = to.length();
          if (d < 6 && to.normalize().dot(g.camFwd) > 0.975 && this.level.lineOfSight(cam.x, cam.z, hp.x, hp.z)) {
            this.alert += dt * 30 * this.sens;
            if (!this.torchWarned) { this.torchWarned = true; g.toast(`${this.name} squints in the torchlight…`); }
            if (this.alert >= 100) this.wake(cam.x, cam.z);
          }
        }
        this.headYaw = this.stirT > 0 ? Math.sin(this.t * 3) * 0.3 : 0;
        this.legs.scale.y = 1 + Math.sin(this.t * 1.4) * 0.08;
        break;
      case 'sit':
        this.setSit(Math.min(1, this.sitAmt + dt * 1.2));
        lampWant = this.t > 0.8 ? 1 : 0;
        if (this.t > 1.3) { this.state = 'look'; this.t = 0; }
        break;
      case 'look':
        lampWant = 1;
        this.headYaw = Math.sin(this.t * 1.3) * 0.9;
        if (this.t > 3.2) {
          if (this.target) this.goTo(this.target, 'walk');
          else { this.state = 'unsit'; this.t = 0; }
        }
        break;
      case 'walk':
        lampWant = 1;
        this.headYaw *= 0.9;
        if (this.follow(dt, 1.15)) { this.state = 'search'; this.t = 0; }
        break;
      case 'search':
        lampWant = 1;
        this.headYaw = Math.sin(this.t * 1.1) * 1.1;
        if (this.t > 4.5) { this.target = null; this.goTo([this.cfg.exit[0] + 0.5, this.cfg.exit[1] + 0.5], 'return'); }
        break;
      case 'return':
        lampWant = 1;
        this.headYaw *= 0.9;
        if (this.follow(dt, 1.0)) this.lieDown();
        break;
      case 'liedown':
        lampWant = this.t < 1.0 ? 1 : 0;
        this.setSit(Math.max(0, this.sitAmt - dt * 0.9));
        this.headYaw = 0;
        if (this.sitAmt <= 0) {
          this.state = 'sleep';
          this.alert = 50;       // lighter sleep after being up
          this.detect = 0;
          this.torchWarned = false;
        }
        break;
      case 'unsit':
        lampWant = 1;
        this.setSit(Math.max(0, this.sitAmt - dt));
        if (this.sitAmt <= 0) { this.state = 'liedown'; this.t = 0; }
        break;
      case 'chase': {
        lampWant = 1;
        this.headYaw = 0;
        this.repathT -= dt;
        const sees = this.canSee(P);
        if (sees) { this.lostT = 0; this.lastSeen = [P.pos.x, P.pos.z]; } else this.lostT += dt;
        if (this.repathT <= 0) {
          this.repathT = 0.4;
          const tgt = this.lostT < 2.5 ? [P.pos.x, P.pos.z] : this.lastSeen;
          this.path = this.level.path(Math.floor(this.pos.x), Math.floor(this.pos.z), Math.floor(tgt[0]), Math.floor(tgt[1])) || [];
        }
        this.follow(dt, 2.55);
        if (Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z) < 0.85) g.onCaught(this);
        if (this.lostT > 9) { this.state = 'search'; this.t = 0; this.detect = 0.6; }
        break;
      }
    }

    // vision
    if (this.awake && this.state !== 'liedown' && this.state !== 'chase') {
      const v = this.visibility(P);
      if (v > 0) this.detect = Math.min(1, this.detect + v * dt * 0.62);
      else this.detect = Math.max(0, this.detect - dt * 0.25);
      if (this.detect >= 1) this.spotted();
    }

    // visuals
    this.lampOn += (lampWant - this.lampOn) * Math.min(1, dt * 6);
    if (this.lamp) {
      this.lamp.light.intensity = this.lampOn * 3.2;
      this.lamp.shade.material.emissiveIntensity = this.lampOn * 1.6;
    }
    if (this.standing) {
      this.fig.position.copy(this.pos);
      this.fig.rotation.y = this.heading;
      const u = this.fig.userData, s = Math.sin(this.walkT) * 0.5;
      const moving = this.path && this.path.length;
      u.l1.rotation.x = moving ? s : 0; u.l2.rotation.x = moving ? -s : 0;
      u.a1.rotation.x = moving ? -s * 0.7 : 0; u.a2.rotation.x = moving ? s * 0.7 : 0;
      u.head.rotation.y = this.headYaw;
    } else {
      this.head.rotation.y = this.sitAmt > 0.5 ? this.headYaw : 0;
    }

    // status icon
    const hp = this.headWorld();
    this.status.position.set(hp.x, hp.y + 0.45, hp.z);
    if (this.state === 'chase') this.status.userData.set('!', '#e5484d');
    else if (this.awake) this.status.userData.set(this.detect > 0.05 ? '?!' : '?', this.detect > 0.05 ? '#f28c4e' : '#f2c14e');
    else if (this.alert > 45 || this.stirT > 0) this.status.userData.set('?', '#f2c14e', Math.min(1, this.alert / 100 + 0.3));
    else if (this.snoring) this.status.userData.set('Zzz', '#b9c9e8', 0.9);
    else if (!this.cfg.snores) this.status.userData.set('z', '#b9c9e8', 0.45);
    else this.status.userData.set('zz', '#b9c9e8', 0.5);

    // snore audio
    const p = this.snoreT % 4.4;
    let amt = 0, pitch = 220;
    if (this.cfg.snores && this.state === 'sleep' && this.alert <= 40) {
      if (p < 1.6) { amt = 0.05 * Math.sin(p / 1.6 * Math.PI); pitch = 500; }
      else if (p > 1.7 && p < 3.1) { amt = 0.55 * Math.sin((p - 1.7) / 1.4 * Math.PI); pitch = 180 + Math.sin(p * 40) * 30; }
    } else if (this.state === 'sleep') { amt = 0.015 * (0.5 + 0.5 * Math.sin(this.t * 1.4)); pitch = 700; }
    g.audio.setSnore(this.voice, amt, pitch);
  }

  canSee(P) {
    const hp = this.headWorld();
    const eye = P.eye;
    return this.level.lineOfSight(hp.x, hp.z, eye.x, eye.z) && Math.hypot(eye.x - hp.x, eye.z - hp.z) < 12;
  }

  // How visible the player is to this tenant right now (0 = not at all).
  visibility(P) {
    const hp = this.headWorld();
    const eye = P.eye;
    const dx = eye.x - hp.x, dz = eye.z - hp.z, d = Math.hypot(dx, dz);
    if (d > 10) return 0;
    const yaw = this.faceYaw();
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cos = (dx * fx + dz * fz) / (d || 1);
    if (d > 1.2 && cos < Math.cos(1.0)) return 0;          // outside a ~115° cone
    if (!this.level.lineOfSight(hp.x, hp.z, eye.x, eye.z)) return 0;
    let light = this.game.lightAt(P, this);
    if (P.torch) light = Math.max(light, 1.1);
    const stance = P.crouch ? 0.55 : 1;
    const dist = Math.max(0.15, 1.5 - d / 6.5);
    return light * stance * dist;
  }
}

export class Cat {
  constructor(game, [x, y]) {
    this.game = game;
    this.level = game.level;
    this.pos = new THREE.Vector3(x + 0.5, 0, y + 0.5);
    this.home = [x, y];
    const g = new THREE.Group();
    const fur = M(0xd08a3c), dark = M(0x2a1a10);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.38), fur); body.position.y = 0.2;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), fur); head.position.set(0, 0.32, 0.22);
    const ear = new THREE.ConeGeometry(0.03, 0.07, 6);
    const e1 = new THREE.Mesh(ear, fur), e2 = new THREE.Mesh(ear, fur);
    e1.position.set(-0.045, 0.41, 0.22); e2.position.set(0.045, 0.41, 0.22);
    const eyeM = new THREE.MeshBasicMaterial({ color: 0xc8ff60 });
    const y1 = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), eyeM), y2 = y1.clone();
    y1.position.set(-0.03, 0.335, 0.295); y2.position.set(0.03, 0.335, 0.295);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.3, 6), fur);
    tail.position.set(0, 0.32, -0.22); tail.rotation.x = -0.6;
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.13, 0.04), dark); l.position.set(i % 2 ? 0.05 : -0.05, 0.065, i < 2 ? 0.13 : -0.13); g.add(l); }
    g.add(body, head, e1, e2, y1, y2, tail);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.mesh = g; this.tail = tail;
    game.scene.add(g);
    this.heading = 0;
    this.wait = 3;
    this.path = null;
    this.cool = 0;
    this.t = 0;
  }

  update(dt) {
    const P = this.game.player;
    this.t += dt;
    this.cool -= dt;
    const d = Math.hypot(P.pos.x - this.pos.x, P.pos.z - this.pos.z);
    const reach = P.crouch ? 0.9 : P.running ? 2.6 : 1.7;
    if (d < reach && this.cool <= 0) {
      this.cool = 8;
      this.game.audio.meow({ x: this.pos.x, y: 0.3, z: this.pos.z });
      this.game.noise(this.pos.x, this.pos.z, 2.4, 'cat');
      this.game.toast('Mrrrow! The cat is not pleased to see you.');
      this.wander(4);
    }
    if (this.path && this.path.length) {
      const [nx, nz] = this.path[0];
      const dx = nx - this.pos.x, dz = nz - this.pos.z, dist = Math.hypot(dx, dz);
      this.heading = Math.atan2(dx, dz);
      if (dist < 0.08) this.path.shift();
      else { const s = Math.min(dist, dt * 0.9); this.pos.x += dx / dist * s; this.pos.z += dz / dist * s; }
    } else {
      this.wait -= dt;
      if (this.wait <= 0) { this.wander(3); this.wait = 6 + Math.random() * 8; }
    }
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.heading;
    this.tail.rotation.z = Math.sin(this.t * 2.2) * 0.4;
  }

  wander(r) {
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(this.pos.x) + Math.round((Math.random() * 2 - 1) * r);
      const y = Math.floor(this.pos.z) + Math.round((Math.random() * 2 - 1) * r);
      if (this.level.apt(x, y) === 4 && !this.level.solid(x, y) && this.level.cell(x, y) !== '4') {
        this.path = this.level.path(Math.floor(this.pos.x), Math.floor(this.pos.z), x, y);
        if (this.path) return;
      }
    }
  }
}
