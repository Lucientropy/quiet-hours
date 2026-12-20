// Sleeping tenants and the cat. Tenants hear noise, stir, wake, sit up,
// switch on the lamp, climb out of bed, go and look, and chase you if they see you.
import * as THREE from 'three';
import { buildHuman, POSES, blendPose, applyPose, gaitPose } from './humans.js';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
const GETUP = 2.0;                 // seconds to climb out of bed
const KEYS = [0, 0.9, 1.45, GETUP]; // sitBed -> edge -> rise -> stand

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


const ease = t => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAngle = (a, b, t) => a + ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI) * t;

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
    this.yaw0 = this.hz < 0 ? 0 : Math.PI;   // in bed, legs point to the foot of the bed
    this.side = Math.sign(cfg.exit[0] + 0.5 - this.bx) || 1;
    this.sideYaw = this.side > 0 ? Math.PI / 2 : -Math.PI / 2;

    this.h = buildHuman(cfg.look);
    scene.add(this.h.root);
    this.eyeMark = new THREE.Object3D();
    this.eyeMark.position.set(0, 0.12, 0.08);
    this.h.J.head.add(this.eyeMark);

    // the bed's blanket: thicken it over the legs, fold it back on getting up
    scene.updateMatrixWorld(true);
    const wp = new THREE.Vector3();
    scene.traverse(o => {
      if (!o.userData.blanket) return;
      o.getWorldPosition(wp);
      if (Math.abs(wp.x - this.bx) < 0.3 && Math.abs(wp.z - this.bz) < 1.6) this.blanket = o;
    });
    if (this.blanket) {
      this.blanketZ = this.blanket.position.z;
      this.blanketLen = this.blanket.geometry.parameters.depth;
    }
    this.fold = 0;

    this.pos = new THREE.Vector3(cfg.exit[0] + 0.5, 0, cfg.exit[1] + 0.5);
    this.heading = this.sideYaw;
    this.phase = 0;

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
    this.sitAmt = 0;
    this.path = null;
    this.target = null;
    this.lostT = 0;
    this.repathT = 0;
    this.stirT = 0;
    this.breath = Math.random() * 6;
    this.animate(0);
  }

  get awake() { return this.state !== 'sleep'; }
  get standing() { return ['walk', 'search', 'return', 'chase'].includes(this.state); }

  headWorld(v = new THREE.Vector3()) {
    return this.eyeMark.getWorldPosition(v);
  }

  faceYaw() { return this.h.root.rotation.y + this.headYaw; }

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
    this.target = null;
    this.investigate(x, z);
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
    if (this.standing) this.goTo(this.target, 'walk');
  }

  goTo([x, z], state) {
    this.path = this.level.path(Math.floor(this.pos.x), Math.floor(this.pos.z), Math.floor(x), Math.floor(z)) || [];
    this.state = state;
    this.t = 0;
  }

  // Leave the bed. `then` runs once standing beside it.
  getUp(then) {
    this.state = 'getup';
    this.t = 0;
    this.then = then;
  }

  spotted() {
    if (this.state === 'chase' || this.chasePending) return;
    this.detect = 1;
    this.game.audio.shout(this.headWorld());
    this.game.onSpotted(this);
    const chase = () => { this.chasePending = false; this.goTo([this.game.player.pos.x, this.game.player.pos.z], 'chase'); this.lostT = 0; };
    if (this.standing) chase();
    else { this.chasePending = true; this.getUp(chase); }
  }

  follow(dt, speed) {
    if (!this.path || !this.path.length) return true;
    const [nx, nz] = this.path[0];
    const d = this.level.doorAt(Math.floor(nx), Math.floor(nz));
    if (d && d.target < 1) { d.target = 1; d.locked = false; this.game.audio.door({ x: nx, y: 1, z: nz }); }
    const dx = nx - this.pos.x, dz = nz - this.pos.z, dist = Math.hypot(dx, dz);
    this.heading = lerpAngle(this.heading, Math.atan2(dx, dz), Math.min(1, dt * 8));
    if (dist < 0.12) { this.path.shift(); return !this.path.length; }
    const step = Math.min(dist, speed * dt);
    this.pos.x += dx / dist * step; this.pos.z += dz / dist * step;
    this.phase += step * (speed > 2 ? 3.6 : 5.2);
    this.moving = true;
    return false;
  }

  update(dt) {
    const g = this.game, P = g.player;
    this.t += dt;
    this.snoreT += dt;
    this.stirT -= dt;
    this.breath += dt;
    this.moving = false;
    let lampWant = 0;

    switch (this.state) {
      case 'sleep':
        this.alert = Math.max(0, this.alert - dt * 3.5);
        if (P.torch) {
          const hp = this.headWorld(), cam = g.camera.position;
          const to = hp.clone().sub(cam), d = to.length();
          if (d < 6 && to.normalize().dot(g.camFwd) > 0.975 && this.level.lineOfSight(cam.x, cam.z, hp.x, hp.z)) {
            this.alert += dt * 30 * this.sens;
            if (!this.torchWarned) { this.torchWarned = true; g.toast(`${this.name} squints in the torchlight…`); }
            if (this.alert >= 100) this.wake(cam.x, cam.z);
          }
        }
        this.headYaw = this.stirT > 0 ? Math.sin(this.t * 3) * 0.35 : this.headYaw * 0.95;
        break;
      case 'sit':
        this.sitAmt = Math.min(1, this.sitAmt + dt * 1.1);
        lampWant = this.t > 0.8 ? 1 : 0;
        if (this.t > 1.4) { this.state = 'look'; this.t = 0; }
        break;
      case 'look':
        lampWant = 1;
        this.headYaw = Math.sin(this.t * 1.3) * 0.9;
        if (this.t > 3.2) {
          if (this.target) { const tg = this.target; this.getUp(() => this.goTo(this.target || tg, 'walk')); }
          else { this.state = 'unsit'; this.t = 0; }
        }
        break;
      case 'getup':
        lampWant = 1;
        this.headYaw *= 0.9;
        this.fold = Math.min(1, this.t / 0.9);
        if (this.t >= GETUP) {
          this.pos.set(this.cfg.exit[0] + 0.5, 0, this.cfg.exit[1] + 0.5);
          this.heading = this.sideYaw;
          const then = this.then; this.then = null;
          if (then) then(); else { this.state = 'search'; this.t = 0; }
        }
        break;
      case 'walk':
        lampWant = 1;
        this.headYaw *= 0.9;
        if (this.follow(dt, 1.15)) { this.state = 'search'; this.t = 0; }
        break;
      case 'search':
        lampWant = 1;
        this.headYaw = Math.sin(this.t * 1.1) * 1.0;
        if (this.t > 4.5) { this.target = null; this.goTo([this.cfg.exit[0] + 0.5, this.cfg.exit[1] + 0.5], 'return'); }
        break;
      case 'return':
        lampWant = 1;
        this.headYaw *= 0.9;
        if (this.follow(dt, 1.0)) {
          this.heading = lerpAngle(this.heading, this.sideYaw + Math.PI, 1);
          this.state = 'getin'; this.t = 0;
        }
        break;
      case 'getin':
        lampWant = 1;
        this.fold = Math.max(0, 1 - (this.t - (GETUP - 0.9)) / 0.9);
        if (this.t >= GETUP) { this.state = 'liedown'; this.t = 0; this.sitAmt = 1; this.fold = 0; }
        break;
      case 'liedown':
        lampWant = this.t < 1.0 ? 1 : 0;
        this.sitAmt = Math.max(0, this.sitAmt - dt * 0.8);
        this.headYaw *= 0.9;
        if (this.sitAmt <= 0) {
          this.state = 'sleep';
          this.alert = 50;       // lighter sleep after being up
          this.detect = 0;
          this.torchWarned = false;
        }
        break;
      case 'unsit':
        lampWant = 1;
        this.headYaw *= 0.9;
        this.sitAmt = Math.max(0, this.sitAmt - dt);
        if (this.sitAmt <= 0.5) { this.state = 'liedown'; this.t = 0; }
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
    if (this.awake && !['liedown', 'chase', 'getin'].includes(this.state)) {
      const v = this.visibility(P);
      if (v > 0) this.detect = Math.min(1, this.detect + v * dt * 0.62);
      else this.detect = Math.max(0, this.detect - dt * 0.25);
      if (this.detect >= 1) this.spotted();
    }

    this.animate(dt);

    this.lampOn += (lampWant - this.lampOn) * Math.min(1, dt * 6);
    if (this.lamp) {
      this.lamp.light.intensity = this.lampOn * 3.2;
      this.lamp.shade.material.emissiveIntensity = this.lampOn * 1.6;
    }

    // status icon
    const hp = this.headWorld();
    this.status.position.set(hp.x, hp.y + 0.42, hp.z);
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

  // ---------- animation ----------
  bedRoot(sit) {
    return { x: this.bx, y: 0.58, z: this.bz + this.hz * 0.29, yaw: this.yaw0, tilt: -Math.PI / 2 * (1 - sit) };
  }

  getupFrame(t) {
    // root transforms at each key
    const exitX = this.cfg.exit[0] + 0.5, exitZ = this.cfg.exit[1] + 0.5;
    const pz = this.bz + this.hz * 0.29;
    const edgeX = this.bx + this.side * 0.78;
    const roots = [
      this.bedRoot(1),
      { x: edgeX, y: 0.53, z: pz, yaw: this.sideYaw, tilt: 0 },
      { x: lerp(edgeX, exitX, 0.55), y: 0.74 * this.h.s, z: lerp(pz, exitZ, 0.55), yaw: this.sideYaw, tilt: 0 },
      { x: exitX, y: this.h.pelvisH, z: exitZ, yaw: this.sideYaw, tilt: 0 },
    ];
    const poses = [POSES.sitBed, POSES.edge, POSES.rise, POSES.stand];
    let k = 0;
    while (k < 2 && t > KEYS[k + 1]) k++;
    const u = ease(Math.min(1, Math.max(0, (t - KEYS[k]) / (KEYS[k + 1] - KEYS[k]))));
    const a = roots[k], b = roots[k + 1];
    return {
      root: { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u), yaw: lerpAngle(a.yaw, b.yaw, u), tilt: lerp(a.tilt, b.tilt, u) },
      pose: blendPose(poses[k], poses[k + 1], u),
    };
  }

  animate(dt) {
    const h = this.h, R = h.root;
    let root, pose;
    const st = this.state;
    if (st === 'getup' || st === 'getin') {
      const f = this.getupFrame(st === 'getup' ? this.t : GETUP - this.t);
      root = f.root; pose = f.pose;
    } else if (this.standing) {
      const run = st === 'chase';
      if (this.moving) pose = gaitPose(this.phase, run);
      else pose = blendPose(POSES.stand, POSES.stand, 0);
      const bob = this.moving ? Math.abs(Math.sin(this.phase)) * (run ? 0.05 : 0.025) : 0;
      root = { x: this.pos.x, y: h.pelvisH - (run ? 0.05 : 0) + bob, z: this.pos.z, yaw: this.heading, tilt: 0 };
    } else {
      // in bed: lying (0) to sitting up (1)
      const s = ease(this.sitAmt);
      root = this.bedRoot(s);
      pose = blendPose(POSES.lie, POSES.sitBed, s);
      if (st === 'sleep' && this.stirT > 0) pose.j.shL = [-0.4, 0, 0.5];
    }
    // head turning and breathing
    pose.j.head = [(pose.j.head?.[0] || 0), this.headYaw * 0.6, 0];
    pose.j.neck = [(pose.j.neck?.[0] || 0), this.headYaw * 0.4, 0];
    applyPose(h, pose);
    R.position.set(root.x, root.y, root.z);
    R.rotation.y = root.yaw;
    R.rotation.x = root.tilt;
    const br = Math.sin(this.breath * (this.awake ? 2.2 : 1.3));
    h.J.chest.scale.set(1 + br * 0.015, 1, 1 + br * 0.03);

    // face: eyes shut in sleep, angry brows in a chase, mouth open to snore or shout
    const asleep = st === 'sleep' || (st === 'liedown' && this.sitAmt < 0.4);
    for (const l of h.lids) l.visible = asleep;
    const angry = st === 'chase' ? 0.35 : st === 'search' || st === 'look' ? 0.12 : 0;
    h.brows[0].rotation.z = angry; h.brows[1].rotation.z = -angry;
    h.mouth.scale.y = 0.001 * (this.snoring ? 6 : st === 'chase' ? 9 : 1);

    // blanket: thick over the legs, folded toward the foot while out of bed
    if (this.blanket) {
      const B = this.blanket, f = ease(this.fold);
      const len = lerp(0.92, 0.42, f);
      B.scale.set(1, lerp(4.6, 1.6, f), len);
      B.position.y = lerp(0.585, 0.52, f);
      B.position.z = this.blanketZ - this.hz * (this.blanketLen * (1 - len) / 2);
    }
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
