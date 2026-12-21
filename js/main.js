import * as THREE from 'three';
import { Level } from './level.js';
import { LOOT, RESIDENTS, CAT_START, START, DOORS } from './data.js';
import { Audio } from './audio.js';
import { Lockpick } from './lockpick.js';
import { Resident, Cat } from './residents.js';
import { lootMesh } from './loot.js';
import { loadModels } from './humans.js';

const $ = id => document.getElementById(id);
const BAG_MAX = 8;
const START_MIN = 90, DAWN_MIN = 360, MIN_PER_SEC = 0.5;
const STEP_NOISE = { ',': 0.12, h: 0.18, '.': 0.38, d: 0.38, t: 0.45, S: 0.3, '~': 2.4 };
const money = v => '$' + Math.round(v).toLocaleString('en-US');

class Game {
  constructor() {
    this.canvas = $('view');
    this.models = window.__models;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: !!window.__QH_TEST });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05060a);
    this.scene.fog = new THREE.FogExp2(0x06070c, 0.055);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.05, 60);
    this.scene.add(this.camera);
    this.camFwd = new THREE.Vector3();

    this.scene.add(new THREE.HemisphereLight(0x6a7cab, 0x2a221c, 0.95));
    this.scene.add(new THREE.AmbientLight(0x2a3248, 0.5));
    const torch = new THREE.SpotLight(0xfff1d8, 0, 14, 0.42, 0.55, 1.4);
    torch.position.set(0.18, -0.12, 0.05);
    torch.castShadow = true;
    torch.shadow.mapSize.set(1024, 1024);
    torch.shadow.camera.near = 0.1;
    torch.shadow.bias = -0.0005;
    this.camera.add(torch);
    torch.target.position.set(0.1, -0.1, -4);
    this.camera.add(torch.target);
    this.torchLight = torch;

    this.audio = new Audio();
    this.level = new Level(this.scene);
    this.lock = new Lockpick($('lockCanvas'), this.audio, {
      noise: l => this.noise(this.lockDoor.x + 0.5, this.lockDoor.y + 0.5, l, 'player'),
      opened: d => this.lockOpened(d),
      broke: () => { this.picks--; this.stats.broken++; this.updateHud(); return this.picks; },
      exit: () => this.closeLock(),
      kick: d => this.kickDoor(d),
    });

    this.player = { pos: new THREE.Vector3(), yaw: 0, pitch: 0, crouch: false, running: false, torch: false, eyeH: 1.62, eye: new THREE.Vector3(), bob: 0 };
    this.keys = {};
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 2.4;
    this.coinsInFlight = [];
    this.toasts = [];
    this.state = 'menu';
    this.dragLook = false;
    this.bindInput();
    this.reset();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.last = performance.now();
    this.showBest();
    if (!window.__QH_TEST) requestAnimationFrame(t => this.frame(t));

    window.claude?.hot?.snapshot?.(() => this.snapshot());
  }

  reset() {
    // items
    if (this.items) for (const it of this.items) this.scene.remove(it.mesh);
    this.items = LOOT.map((l, i) => {
      const mesh = lootMesh(l.shape);
      const top = this.level.surface.get(this.level.key(l.x, l.y)) ?? 0;
      const jx = (((i * 37) % 7) - 3) * 0.05, jz = (((i * 53) % 5) - 2) * 0.05;
      mesh.position.set(l.x + 0.5 + jx, top, l.y + 0.5 + jz);
      mesh.rotation.y = i * 1.7;
      this.scene.add(mesh);
      const item = { ...l, idx: i, mesh, taken: false, apt: this.level.apt(l.x, l.y) };
      mesh.userData.hit.userData.item = item;
      return item;
    });
    for (const d of this.level.doors) { d.open = d.target = 0; d.locked = true; d.pinsState = null; }
    if (this.level.fern) this.level.fern.userData.fern.searched = false;
    if (this.residents) for (const r of this.residents) { this.scene.remove(r.h.root, r.status); this.audio.setSnore(r.voice, 0, 200); }
    this.residents = RESIDENTS.map((c, i) => new Resident(this, c, i));
    if (this.cat) this.scene.remove(this.cat.mesh);
    this.cat = new Cat(this, CAT_START);
    for (const c of this.coinsInFlight) this.scene.remove(c.mesh);
    this.coinsInFlight = [];

    const P = this.player;
    P.pos.set(START.x, 0, START.z); P.yaw = START.yaw; P.pitch = 0; P.crouch = false; P.torch = false; P.eyeH = 1.62;
    this.bag = []; this.stash = []; this.keysHeld = new Set();
    this.picks = 5; this.coins = 6;
    this.minutes = START_MIN;
    this.alarm = null;
    this.noiseLevel = 0;
    this.stats = { woken: 0, broken: 0, kicked: 0 };
    this.holdT = 0; this.holdTarget = null;
    this.dawnWarned = false;
    this.stepAcc = 0;
    this.lastCell = '';
    this.updateHud();
  }

  // ---------- input ----------
  bindInput() {
    $('startBtn').addEventListener('click', () => this.start());
    addEventListener('keydown', e => {
      if (this.state === 'lock') return;
      if (e.code === 'Tab') e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (this.state !== 'play') return;
      if (e.code === 'KeyC') this.player.crouch = !this.player.crouch;
      if (e.ctrlKey || e.metaKey) e.preventDefault();
      if (e.code === 'KeyF') { this.player.torch = !this.player.torch; this.audio.burst({ dur: 0.03, freq: 3000, q: 3, vol: 0.12 }); }
      if (e.code === 'KeyG') this.throwCoin();
      if (e.code === 'KeyE') this.interactDown();
      if (e.code === 'Escape' && !document.pointerLockElement) this.pause();
    });
    addEventListener('keyup', e => {
      this.keys[e.code] = false;
      if (e.code === 'KeyE' && this.state === 'play') this.interactUp();
    });
    addEventListener('mousemove', e => {
      if (this.state !== 'play') return;
      if (!document.pointerLockElement && !(this.dragLook && (e.buttons & 1))) return;
      const s = 0.0022;
      this.player.yaw -= e.movementX * s;
      this.player.pitch = Math.max(-1.35, Math.min(1.35, this.player.pitch - e.movementY * s));
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) { this.dragLook = false; return; }
      if (this.state === 'lock') this.closeLock();
      if (this.state === 'play') this.pause();
    });
    this.canvas.addEventListener('click', () => { if (this.state === 'play' && !document.pointerLockElement) this.grabPointer(); });
    addEventListener('blur', () => { this.keys = {}; });
  }

  // Capture the mouse. If the browser refuses (it does for a moment after Esc),
  // fall back to drag-to-look until the next click captures it.
  async grabPointer() {
    try {
      if (!this.canvas.requestPointerLock) throw new Error('no pointer lock');
      const r = this.canvas.requestPointerLock();
      if (r && r.then) await r;
    } catch {
      if (!this.dragLook && !this.dragToldOnce) { this.dragToldOnce = true; this.toast('Click the game to capture the mouse. Until then, drag to look.'); }
      this.dragLook = true;
    }
  }

  start() {
    this.audio.start();
    if (this.state === 'over' || this.state === 'menu' && this.ended) this.reset();
    if (this.residents.some(r => !r.voice)) for (const r of this.residents) r.voice ||= this.audio.snoreVoice({ x: r.bx, y: 0.7, z: r.bz + r.hz * 1.1 });
    $('screen').hidden = true;
    $('hud').hidden = false;
    this.state = 'play';
    this.ended = false;
    this.grabPointer();
    if (this.minutes === START_MIN && !this.greeted) {
      this.greeted = true;
      this.toast('Start with Apartment 1. Crouch with C and listen for the snoring.');
    }
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'paused';
    this.keys = {};
    const s = $('screen');
    s.querySelector('.card').innerHTML = `<h2>Paused</h2><p class="lede">The building sleeps on. ${this.clockText()}.</p><button id="resumeBtn">Resume</button>`;
    s.hidden = false;
    $('resumeBtn').addEventListener('click', () => this.start());
    $('resumeBtn').focus();
  }

  // ---------- interaction ----------
  aimTarget() {
    const P = this.player;
    const cell = this.level.floorAt(P.pos.x, P.pos.z);
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const objs = this.level.interactables.concat(this.items.filter(i => !i.taken).map(i => i.mesh.userData.hit));
    const hits = this.raycaster.intersectObjects(objs, false);
    // walls between us and the thing block it
    for (const h of hits) {
      const p = h.point;
      const c = this.camera.position, l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
      if (!this.level.clearTo(c.x, c.z, p.x - (p.x - c.x) / l * 0.02, p.z - (p.z - c.z) / l * 0.02)) continue;
      const u = h.object.userData;
      if (u.item) return { kind: 'item', item: u.item };
      if (u.door) return { kind: 'door', door: u.door };
      if (u.fern) return { kind: 'fern', fern: u.fern };
    }
    if (cell === 'S') return { kind: 'stash' };
    return null;
  }

  promptFor(t) {
    if (!t) return '';
    if (t.kind === 'item') {
      const it = t.item;
      if (this.bagKg() + it.kg > BAG_MAX) return `Bag too heavy for the ${it.name.toLowerCase()} (${it.kg} kg). Stash first.`;
      return `Hold E to take ${it.name} · ${money(it.value)} · ${it.kg} kg`;
    }
    if (t.kind === 'door') {
      const d = t.door;
      if (d.locked) return this.keysHeld.has(d.id) ? `E to unlock ${d.name} with the spare key` : this.picks > 0 ? `E to pick the lock · ${d.name} · ${d.pins} pins` : `E to look at the lock · no picks left`;
      return d.target > 0.5 ? 'E to close the door' : 'E to open the door' + (this.player.crouch ? ' slowly' : '');
    }
    if (t.kind === 'fern') return t.fern.searched ? 'Just a fern' : 'E to search the fern';
    if (t.kind === 'stash') return this.bag.length ? `E to drop the bag (${money(this.bagValue())}) · hold E to leave` : 'Hold E to leave the building and end the night';
    return '';
  }

  interactDown() {
    const t = this.aimTarget();
    this.holdTarget = t; this.holdT = 0;
    if (!t) return;
    if (t.kind === 'door') {
      const d = t.door;
      if (d.locked) {
        if (this.keysHeld.has(d.id)) {
          d.locked = false; this.audio.unlock({ x: d.x + 0.5, y: 1, z: d.y + 0.5 });
          this.noise(d.x + 0.5, d.y + 0.5, 0.15, 'player');
          this.toast(`The spare key turns. ${d.name} is open.`);
        } else this.openLock(d);
      } else {
        d.target = d.target > 0.5 ? 0 : 1;
        const slow = this.player.crouch;
        this.audio.door({ x: d.x + 0.5, y: 1, z: d.y + 0.5 }, slow);
        this.noise(d.x + 0.5, d.y + 0.5, slow ? 0.12 : 0.6, 'player');
      }
      this.holdTarget = null;
    } else if (t.kind === 'fern') {
      const f = t.fern;
      if (!f.searched) {
        f.searched = true;
        this.keysHeld.add(3);
        this.audio.pickup();
        this.toast('A spare key, taped inside the pot. It says "3".');
        this.updateHud();
      }
      this.holdTarget = null;
    }
  }

  interactUp() {
    const t = this.holdTarget;
    if (t && t.kind === 'stash' && this.holdT < 0.35 && this.bag.length) this.stashBag();
    this.holdTarget = null;
    this.holdT = 0;
  }

  updateHold(dt) {
    const t = this.holdTarget;
    let need = 0;
    if (t && this.keys.KeyE) {
      const now = this.aimTarget();
      const same = now && now.kind === t.kind && now.item === t.item;
      if (!same) { this.holdTarget = null; this.holdT = 0; }
      else if (t.kind === 'item' && this.bagKg() + t.item.kg <= BAG_MAX) need = 0.35 + t.item.kg * 0.22;
      else if (t.kind === 'stash') need = 1.1;
    }
    if (need) {
      this.holdT += dt;
      $('hold').style.opacity = 1;
      $('hold').firstChild.style.width = Math.min(100, this.holdT / need * 100) + '%';
      if (this.holdT >= need) {
        if (t.kind === 'item') this.take(t.item);
        else this.leave();
        this.holdTarget = null; this.holdT = 0;
      }
    } else $('hold').style.opacity = 0;
  }

  take(it) {
    it.taken = true;
    it.mesh.visible = false;
    this.bag.push(it);
    const p = it.mesh.position;
    this.audio.pickup({ x: p.x, y: p.y, z: p.z });
    this.noise(p.x, p.z, (0.08 + it.kg * 0.1) * (this.player.crouch ? 0.7 : 1), 'player');
    this.toast(`${it.name} · ${money(it.value)}`);
    this.updateHud();
  }

  stashBag() {
    this.stash.push(...this.bag);
    this.toast(`Bag dropped: ${money(this.bagValue())} stashed.`);
    this.bag = [];
    this.audio.bag();
    this.updateHud();
  }

  bagKg() { return this.bag.reduce((s, i) => s + i.kg, 0); }
  bagValue() { return this.bag.reduce((s, i) => s + i.value, 0); }
  stashValue() { return this.stash.reduce((s, i) => s + i.value, 0); }

  // ---------- lockpicking ----------
  openLock(d) {
    this.state = 'lock';
    this.lockDoor = d;
    this.keys = {};
    $('lock').hidden = false;
    $('lockTitle').textContent = `${d.name} · ${d.tenant}`;
    $('lockInfo').textContent = `${d.pins} pins${d.spools ? ` · ${d.spools} spool` : ''} · ${this.picks} picks`;
    this.lock.open(d, this.picks);
  }

  closeLock() {
    if (this.state !== 'lock') return;
    this.lock.close();
    $('lock').hidden = true;
    this.state = 'play';
  }

  lockOpened(d) {
    d.locked = false;
    this.toast(`Click. ${d.name} is unlocked.`);
    this.noise(d.x + 0.5, d.y + 0.5, 0.2, 'player');
    this.state = 'play';
    setTimeout(() => { if (this.state !== 'lock') $('lock').hidden = true; }, 400);
  }

  kickDoor(d) {
    d.locked = false; d.target = 1; d.open = 0.8;
    this.stats.kicked++;
    this.audio.kick({ x: d.x + 0.5, y: 1, z: d.y + 0.5 });
    this.noise(d.x + 0.5, d.y + 0.5, 14, 'player');
    this.toast('BANG. The door gives way, and so does everyone\'s sleep.');
    this.lock.close();
    $('lock').hidden = true;
    this.state = 'play';
  }

  // ---------- noise, light and tenants ----------
  noise(x, z, loud, src) {
    if (src === 'player') this.noiseLevel = Math.max(this.noiseLevel, loud);
    for (const r of this.residents) r.hear(x, z, loud);
  }

  lightAt(P, r) {
    const c = this.level.floorAt(P.pos.x, P.pos.z);
    if (c === 'h' || c === 'S') return 0.8;
    const a = this.level.apt(Math.floor(P.pos.x), Math.floor(P.pos.z));
    const lit = this.residents.filter(x => x.apt === a).reduce((m, x) => Math.max(m, x.lampOn), 0);
    return 0.22 + lit * 0.6;
  }

  onWake(r) {
    this.stats.woken++;
    this.toast(`${r.name} is waking up…`);
  }

  onSpotted(r) {
    if (!this.alarm) {
      this.alarm = { t: 45, by: r.name };
      this.toast(`${r.name} saw you and is calling the police! Get to the stairwell.`);
      // the shouting rouses the building
      const hp = r.headWorld();
      for (const o of this.residents) if (o !== r && o.state === 'sleep') o.alert += 45;
      this.noise(hp.x, hp.z, 3, 'tenant');
    }
  }

  onCaught(r) { this.end('caught', `${r.name} grabbed you by the collar.`); }

  // ---------- coins ----------
  throwCoin() {
    if (this.coins <= 0) { this.toast('Out of coins.'); return; }
    this.coins--;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 12), new THREE.MeshStandardMaterial({ color: 0xd8c070, metalness: 0.9, roughness: 0.3 }));
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    mesh.position.copy(this.camera.position).addScaledVector(dir, 0.3);
    this.scene.add(mesh);
    this.coinsInFlight.push({ mesh, vel: dir.multiplyScalar(7.5).add(new THREE.Vector3(0, 1.6, 0)), done: false });
    this.updateHud();
  }

  updateCoins(dt) {
    for (const c of this.coinsInFlight) {
      if (c.done) continue;
      c.vel.y -= 9.8 * dt;
      const p = c.mesh.position, nx = p.x + c.vel.x * dt, nz = p.z + c.vel.z * dt;
      if (this.level.solid(Math.floor(nx), Math.floor(p.z)) && p.y < 2.1) { c.vel.x *= -0.4; this.audio.coin({ x: p.x, y: p.y, z: p.z }); }
      else p.x = nx;
      if (this.level.solid(Math.floor(p.x), Math.floor(nz)) && p.y < 2.1) { c.vel.z *= -0.4; this.audio.coin({ x: p.x, y: p.y, z: p.z }); }
      else p.z = nz;
      p.y += c.vel.y * dt;
      if (p.y > 2.65) { p.y = 2.65; c.vel.y *= -0.3; }
      c.mesh.rotation.x += dt * 20;
      if (p.y <= 0.01) {
        p.y = 0.003; c.done = true; c.mesh.rotation.set(0, 0, 0);
        this.audio.coin({ x: p.x, y: 0.1, z: p.z });
        this.noise(p.x, p.z, 1.6, 'coin');
      }
    }
  }

  // ---------- the loop ----------
  frame(t) {
    const dt = Math.min(0.05, (t - this.last) / 1000);
    this.last = t;
    this.step(dt);
    requestAnimationFrame(tt => this.frame(tt));
  }

  step(dt) {
    if (this.state === 'play' || this.state === 'lock') this.update(dt);
    if (this.state === 'lock') { this.lock.update(dt); this.lock.draw(); }
    this.render();
  }

  update(dt) {
    const P = this.player;
    this.minutes += dt * MIN_PER_SEC;
    if (!this.dawnWarned && this.minutes >= DAWN_MIN - 30) { this.dawnWarned = true; this.toast('5:30 AM. The sky is getting lighter. Time to go.'); }
    if (this.minutes >= DAWN_MIN) return this.end('dawn', 'The alarms go off at six. You were still inside.');
    if (this.alarm) {
      this.alarm.t -= dt;
      this.audio.siren(Math.max(0, 1 - this.alarm.t / 30));
      if (this.alarm.t <= 0) return this.end('police', 'Blue lights fill the stairwell. The police are here.');
    }

    if (this.state === 'play') this.move(dt);
    this.level.updateDoors(dt);
    for (const r of this.residents) r.update(dt);
    if (this.state === 'over') return;
    this.cat.update(dt);
    this.updateCoins(dt);
    if (this.state === 'play') this.updateHold(dt);

    // flickering hall light
    const hl = this.level.hallLights[1];
    hl.light.intensity = Math.random() < 0.03 ? 0.4 : hl.base;
    this.noiseLevel = Math.max(0, this.noiseLevel - dt * 1.6);
    this.updateHud(dt);
  }

  move(dt) {
    const P = this.player, k = this.keys;
    P.crouch = P.crouch && !k.ShiftLeft;
    const crouch = P.crouch;
    let fx = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    let sx = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    if (k.ArrowLeft) P.yaw += dt * 2.2;
    if (k.ArrowRight) P.yaw -= dt * 2.2;
    const moving = fx || sx;
    P.running = !!(moving && (k.ShiftLeft || k.ShiftRight) && !crouch);
    const kg = this.bagKg();
    const speed = (crouch ? 1.1 : P.running ? 4.2 : 2.2) * (1 - kg * 0.035);
    const len = Math.hypot(fx, sx) || 1;
    const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
    const vx = (-sin * fx + cos * sx) / len * speed, vz = (-cos * fx - sin * sx) / len * speed;
    const ox = P.pos.x, oz = P.pos.z;
    P.pos.x += vx * dt; P.pos.z += vz * dt;
    this.level.collide(P.pos, 0.27);
    const moved = Math.hypot(P.pos.x - ox, P.pos.z - oz);
    P.crouchNow = !!crouch;
    P.eyeH += ((crouch ? 1.0 : 1.62) - P.eyeH) * Math.min(1, dt * 10);
    if (moved > 0.001) {
      P.bob += moved * (P.running ? 2.2 : 2.8);
      this.stepAcc += moved;
      const stride = P.running ? 0.85 : crouch ? 0.55 : 0.68;
      if (this.stepAcc >= stride) {
        this.stepAcc = 0;
        const c = this.level.floorAt(P.pos.x, P.pos.z);
        const base = STEP_NOISE[c] ?? 0.35;
        let loud = base * (crouch ? 0.33 : P.running ? 2.6 : 1) * (1 + kg * 0.06);
        if (c === '~') {
          loud = 2.4 * (crouch ? 0.55 : P.running ? 1.5 : 1);
          this.audio.creak({ x: P.pos.x, y: 0, z: P.pos.z });
        }
        this.audio.step(c, { x: P.pos.x, y: 0, z: P.pos.z }, loud);
        this.noise(P.pos.x, P.pos.z, loud, 'player');
      }
    }
    // the player is "crouched" for detection only while actually low
    P.crouch = P.crouch;
    P.crouchVis = P.eyeH < 1.3;
  }

  render() {
    const P = this.player;
    const bob = Math.sin(P.bob) * 0.03;
    this.camera.position.set(P.pos.x, P.eyeH + bob, P.pos.z);
    this.camera.rotation.set(P.pitch, P.yaw, 0, 'YXZ');
    this.camera.updateMatrixWorld();
    this.camera.getWorldDirection(this.camFwd);
    P.eye.copy(this.camera.position);
    // detection treats you as low whenever your eye is low
    const crouchFlag = P.crouch;
    P.crouch = P.eyeH < 1.3 || crouchFlag;
    this.torchLight.intensity = P.torch ? 22 : 0;
    this.audio.listener(this.camera.position, this.camFwd);
    this.renderer.render(this.scene, this.camera);
    P.crouch = crouchFlag;
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- HUD ----------
  clockText() {
    const m = Math.floor(this.minutes), h = Math.floor(m / 60), mm = String(m % 60).padStart(2, '0');
    return `${h === 0 ? 12 : h}:${mm} AM`;
  }

  updateHud() {
    $('time').textContent = this.clockText();
    $('bagVal').textContent = money(this.bagValue());
    $('bagKg').textContent = `${this.bagKg().toFixed(1)} / ${BAG_MAX} kg`;
    $('stashVal').textContent = money(this.stashValue());
    $('picks').textContent = this.picks;
    $('coins').textContent = this.coins;
    const al = $('alarm');
    if (this.alarm) { al.hidden = false; al.textContent = `Police in ${Math.ceil(this.alarm.t)}s`; } else al.hidden = true;
    if (this.state !== 'play' && this.state !== 'lock') return;
    $('noise').querySelector('i').style.width = Math.min(100, this.noiseLevel / 2.5 * 100) + '%';
    const P = this.player;
    $('stance').textContent = (P.eyeH < 1.3 ? 'Crouched' : P.running ? 'Running' : 'Standing') + (P.torch ? ' · torch on' : '');
    const t = this.state === 'play' ? this.aimTarget() : null;
    $('prompt').textContent = !document.pointerLockElement && this.state === 'play' ? 'Click to look around' : this.promptFor(t);
    $('cross').className = t ? 'on' : '';
    const det = Math.max(0, ...this.residents.map(r => r.state === 'chase' ? 1 : r.detect));
    const d = $('detect');
    d.className = det > 0.02 ? 'show' : '';
    d.firstChild.style.width = det * 100 + '%';
    d.firstChild.style.background = det > 0.7 ? 'var(--red)' : 'var(--acc)';
    $('vignette').style.opacity = this.alarm ? 0.35 + Math.sin(performance.now() / 200) * 0.1 : det * 0.6;
    this.audio.heartbeat(Math.max(det, this.alarm ? 0.8 : 0), 1 / 60);
  }

  toast(msg) {
    const el = document.createElement('div');
    el.textContent = msg;
    const box = $('toast');
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => el.remove(), 3300);
  }

  // ---------- endings ----------
  leave() {
    if (this.bag.length) this.stashBag();
    this.end('escaped', this.alarm ? 'Sirens round the corner as you pull away.' : 'You ease the stairwell door shut behind you. Nobody will know until morning.');
  }

  end(kind, why) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.ended = true;
    if (document.pointerLockElement) document.exitPointerLock();
    $('lock').hidden = true;
    this.audio.siren(0);
    const escaped = kind === 'escaped';
    const total = escaped ? this.stashValue() : Math.round(this.stashValue() / 2);
    const titles = { escaped: 'Clean getaway', caught: 'Caught', police: 'Busted', dawn: 'Morning came' };
    const rank = total >= 9000 ? 'Quiet Hours legend' : total >= 5000 ? 'Phantom' : total >= 2500 ? 'Night owl' : total >= 800 ? 'Cat burglar' : 'Petty pilferer';
    let best = 0;
    try { best = +localStorage.getItem('qh-best') || 0; if (total > best) localStorage.setItem('qh-best', total); } catch {}
    const all = LOOT.reduce((s, l) => s + l.value, 0);
    const list = this.stash.map(i => `<li><span>${i.name}</span><span>${money(i.value)}</span></li>`).join('');
    const s = $('screen');
    s.querySelector('.card').innerHTML = `
      <h2>${titles[kind]}</h2>
      <p class="lede"></p>
      <div class="big">${money(total)}</div>
      <p class="small">${rank} · ${escaped ? 'all of the stash is yours' : 'your partner got away with half the stash'} · ${money(all)} was there for the taking${total > best ? ' · new best' : best ? ` · best ${money(best)}` : ''}</p>
      <ul class="loot">${list || '<li><span>Nothing stashed</span><span></span></li>'}</ul>
      <p class="small">Left at ${this.clockText()} · tenants woken ${this.stats.woken} · picks broken ${this.stats.broken}${this.stats.kicked ? ` · doors kicked ${this.stats.kicked}` : ''}</p>
      <button id="againBtn">Try another night</button>`;
    s.querySelector('.lede').textContent = why;
    s.hidden = false;
    $('hud').hidden = true;
    $('againBtn').addEventListener('click', () => { this.reset(); this.start(); });
  }

  showBest() {
    try { const b = +localStorage.getItem('qh-best'); if (b) $('best').textContent = `Your best night so far: ${money(b)}`; } catch {}
  }

  // Keep a run going if the page is republished while open.
  snapshot() {
    if (this.state === 'menu' || this.state === 'over') return {};
    const P = this.player;
    return {
      p: [P.pos.x, P.pos.z, P.yaw], min: this.minutes, bag: this.bag.map(i => i.idx), stash: this.stash.map(i => i.idx),
      doors: this.level.doors.map(d => [d.locked, d.target]), picks: this.picks, coins: this.coins, keys: [...this.keysHeld],
    };
  }

  restore(d) {
    if (!d || !d.p) return;
    const P = this.player;
    [P.pos.x, P.pos.z, P.yaw] = d.p;
    this.minutes = d.min;
    const take = i => { const it = this.items[i]; it.taken = true; it.mesh.visible = false; return it; };
    this.bag = d.bag.map(take); this.stash = d.stash.map(take);
    d.doors.forEach(([l, t], i) => { const dr = this.level.doors[i]; dr.locked = l; dr.target = dr.open = t; });
    this.picks = d.picks; this.coins = d.coins; this.keysHeld = new Set(d.keys);
    if (this.keysHeld.has(3) && this.level.fern) this.level.fern.userData.fern.searched = true;
    this.updateHud();
    this.pause();
    this.state = 'paused';
  }
}

const boot = async data => {
  const btn = $('startBtn');
  try {
    window.__models = await loadModels(RESIDENTS.map(r => r.model), f => { btn.textContent = `Loading tenants… ${Math.round(f * 100)}%`; });
  } catch (e) {
    console.error(e);
    btn.textContent = 'Could not load the tenants. Reload to try again.';
    $('best').textContent = String(e && e.message || e);
    return;
  }
  btn.disabled = false;
  btn.textContent = 'Start the night';
  const g = new Game();
  window.QH = g;
  if (data && data.p) { $('hud').hidden = false; g.restore(data); }
};
window.claude?.hot?.ready ? window.claude.hot.ready(boot) : boot(window.claude?.hot?.data ?? {});
