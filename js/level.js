// Builds the 3D apartment floor from the grid and answers spatial questions:
// collision, line of sight, how many walls muffle a sound, and A* paths.
import * as THREE from 'three';
import { W, H, buildGrid, aptOf, DOORS, FURNITURE, SURFACE, WINDOWS, HALL_LIGHTS } from './data.js';
import * as TX from './textures.js';

export const WALL_H = 2.7;

export class Level {
  constructor(scene) {
    this.scene = scene;
    this.grid = buildGrid();
    this.blocked = new Set();      // furniture cells
    this.surface = new Map();      // cell -> furniture top height
    this.doors = [];               // front door state objects
    this.lamps = {};               // apt -> { light, shade }
    this.hallLights = [];
    this.interactables = [];       // meshes the player can aim at
    for (const f of FURNITURE) this.reserve(f);
    this.build();
  }

  key(x, y) { return y * W + x; }
  cell(x, y) { return (x < 0 || y < 0 || x >= W || y >= H) ? '#' : this.grid[y][x]; }
  apt(x, y) { return aptOf(x, y); }
  doorAt(x, y) { return this.doors.find(d => d.x === x && d.y === y); }

  reserve(f) {
    const w = f.w || 1, h = f.h || 1;
    for (let y = f.y; y < f.y + h; y++) for (let x = f.x; x < f.x + w; x++) {
      this.blocked.add(this.key(x, y));
      this.surface.set(this.key(x, y), SURFACE[f.t] ?? 0.5);
    }
  }

  // Solid for the player. NPCs may pass closed (unlocked) doors via `npc`.
  solid(x, y, npc = false) {
    const c = this.cell(x, y);
    if (c === '#') return true;
    if (this.blocked.has(this.key(x, y))) return true;
    if (c >= '1' && c <= '4') {
      const d = this.doorAt(x, y);
      if (npc) return false;
      return d.open < 0.6;
    }
    return false;
  }

  // Blocks sight: walls and closed doors.
  opaque(x, y) {
    const c = this.cell(x, y);
    if (c === '#') return true;
    if (c >= '1' && c <= '4') return this.doorAt(x, y).open < 0.3;
    return false;
  }

  lineOfSight(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const n = Math.ceil(len / 0.15);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if (this.opaque(Math.floor(ax + dx * t), Math.floor(az + dz * t))) return false;
    }
    return true;
  }

  // Like lineOfSight, but the cell holding the target itself doesn't block
  // (so you can aim at a closed door from in front of it).
  clearTo(ax, az, bx, bz) {
    const tx = Math.floor(bx), tz = Math.floor(bz);
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const n = Math.ceil(len / 0.1);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = Math.floor(ax + dx * t), z = Math.floor(az + dz * t);
      if (x === tx && z === tz) continue;
      if (this.opaque(x, z)) return false;
    }
    return true;
  }

  // Sound muffling: each wall crossed cuts it, closed doors less so.
  muffle(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    const n = Math.ceil(len / 0.2);
    let f = 1, last = -1;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = Math.floor(ax + dx * t), y = Math.floor(az + dz * t), k = this.key(x, y);
      if (k === last) continue;
      last = k;
      const c = this.cell(x, y);
      if (c === '#') f *= 0.55;
      else if (c >= '1' && c <= '4' && this.doorAt(x, y).open < 0.3) f *= 0.6;
    }
    return Math.max(f, 0.12);
  }

  floorAt(wx, wz) { return this.cell(Math.floor(wx), Math.floor(wz)); }

  // A* over cells with diagonal moves when both sides are open.
  path(sx, sy, tx, ty) {
    if (this.solid(tx, ty, true)) {
      let best = null, bd = 1e9;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const x = tx + dx, y = ty + dy;
        if (!this.solid(x, y, true) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = [x, y]; }
      }
      if (!best) return null;
      [tx, ty] = best;
    }
    const start = this.key(sx, sy), goal = this.key(tx, ty);
    const g = new Map([[start, 0]]), from = new Map(), open = [[0, start]], closed = new Set();
    const h = k => Math.hypot((k % W) - tx, Math.floor(k / W) - ty);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [, cur] = open.splice(bi, 1)[0];
      if (cur === goal) break;
      if (closed.has(cur)) continue;
      closed.add(cur);
      const cx = cur % W, cy = Math.floor(cur / W);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (this.solid(nx, ny, true)) continue;
        if (dx && dy && (this.solid(cx + dx, cy, true) || this.solid(cx, cy + dy, true))) continue;
        const nk = this.key(nx, ny), ng = g.get(cur) + (dx && dy ? 1.414 : 1);
        if (ng < (g.get(nk) ?? 1e9)) { g.set(nk, ng); from.set(nk, cur); open.push([ng + h(nk), nk]); }
      }
    }
    if (!g.has(goal)) return null;
    const out = [];
    for (let k = goal; k !== start; k = from.get(k)) out.push([k % W + 0.5, Math.floor(k / W) + 0.5]);
    return out.reverse();
  }

  // Push a circle out of solid cells.
  collide(pos, r) {
    for (let pass = 0; pass < 2; pass++) {
      const x0 = Math.floor(pos.x - r), x1 = Math.floor(pos.x + r);
      const z0 = Math.floor(pos.z - r), z1 = Math.floor(pos.z + r);
      for (let y = z0; y <= z1; y++) for (let x = x0; x <= x1; x++) {
        if (!this.solid(x, y)) continue;
        const cx = Math.max(x, Math.min(pos.x, x + 1)), cz = Math.max(y, Math.min(pos.z, y + 1));
        let dx = pos.x - cx, dz = pos.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < r) {
          if (d < 1e-5) { dx = pos.x - (x + 0.5); dz = pos.z - (y + 0.5); const l = Math.hypot(dx, dz) || 1; pos.x += dx / l * r; pos.z += dz / l * r; }
          else { pos.x += dx / d * (r - d); pos.z += dz / d * (r - d); }
        }
      }
    }
  }

  // ---------- building the meshes ----------
  build() {
    const s = this.scene;
    const tint = { 0: 0xb9a98e, 1: 0xd9c9a3, 2: 0xb7c4cf, 3: 0xc9b5a6, 4: 0xa9b59e };
    const carpetTint = { 1: 0x7a3b3b, 2: 0x5a6b7a, 3: 0x3f6b66, 4: 0x6a5a7a };

    // Floors, one instanced mesh per material
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mats = {
      wood: new THREE.MeshStandardMaterial({ map: TX.woodTexture(false), roughness: 0.7 }),
      creak: new THREE.MeshStandardMaterial({ map: TX.woodTexture(true), roughness: 0.75 }),
      carpet: new THREE.MeshStandardMaterial({ map: TX.carpetTexture(), roughness: 1 }),
      tile: new THREE.MeshStandardMaterial({ map: TX.tileTexture(), roughness: 0.35 }),
      hall: new THREE.MeshStandardMaterial({ map: TX.hallTexture(), roughness: 1 }),
      stair: new THREE.MeshStandardMaterial({ map: TX.concreteTexture(), roughness: 0.9 }),
    };
    const kind = c => ({ '.': 'wood', d: 'wood', '~': 'creak', ',': 'carpet', t: 'tile', h: 'hall', S: 'stair' }[c] || (c >= '1' && c <= '4' ? 'wood' : null));
    const cells = {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = kind(this.grid[y][x]);
      if (k) (cells[k] ||= []).push([x, y]);
    }
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    for (const [k, list] of Object.entries(cells)) {
      const im = new THREE.InstancedMesh(plane, mats[k], list.length);
      list.forEach(([x, y], i) => {
        m4.makeTranslation(x + 0.5, 0, y + 0.5);
        im.setMatrixAt(i, m4);
        const a = this.apt(x, y);
        col.set(k === 'carpet' ? carpetTint[a] || 0x777777 : 0xffffff);
        im.setColorAt(i, col);
      });
      im.receiveShadow = true;
      s.add(im);
    }

    // Walls: only those that touch open space
    const wallMat = new THREE.MeshStandardMaterial({ map: TX.wallpaperTexture(), roughness: 0.9 });
    const wallGeo = new THREE.BoxGeometry(1, WALL_H, 1).translate(0, WALL_H / 2, 0);
    const walls = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (this.grid[y][x] !== '#') continue;
      let touch = null;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const c = this.cell(x + dx, y + dy);
        if (c !== '#') { touch = touch ?? this.apt(x + dx, y + dy); }
      }
      if (touch !== null) walls.push([x, y, touch]);
    }
    const wm = new THREE.InstancedMesh(wallGeo, wallMat, walls.length);
    walls.forEach(([x, y, a], i) => {
      m4.makeTranslation(x + 0.5, 0, y + 0.5);
      wm.setMatrixAt(i, m4);
      wm.setColorAt(i, col.set(tint[a]));
    });
    wm.castShadow = wm.receiveShadow = true;
    s.add(wm);

    // Ceiling
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, H).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x55534e, roughness: 1 }));
    ceil.position.set(W / 2, WALL_H, H / 2);
    s.add(ceil);

    // Lintels over every doorway
    const lintel = new THREE.BoxGeometry(1, WALL_H - 2.1, 1).translate(0, (WALL_H + 2.1) / 2, 0);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = this.grid[y][x];
      if (c === 'd' || (c >= '1' && c <= '4')) {
        const m = new THREE.Mesh(lintel, wallMat);
        m.position.set(x + 0.5, 0, y + 0.5);
        s.add(m);
      }
    }

    for (const d of DOORS) this.buildDoor(d);
    for (const f of FURNITURE) this.buildFurniture(f);
    this.buildWindows();
    this.buildHall();
  }

  buildDoor(spec) {
    const g = new THREE.Group();
    const hinge = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.6 });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.08, 0.07).translate(0.46, 1.04, 0), wood);
    panel.castShadow = true;
    hinge.add(panel);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.8, roughness: 0.35 });
    const knobOut = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), brass);
    const corridorSide = -spec.inward;
    knobOut.position.set(0.8, 1.0, 0.06 * corridorSide);
    const knobIn = knobOut.clone(); knobIn.position.z = -0.06 * corridorSide;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), new THREE.MeshBasicMaterial({ map: TX.labelTexture(String(spec.id), { w: 128, h: 64, bg: '#c9a227', fg: '#2a1d08', font: 'bold 50px sans-serif' }) }));
    plate.position.set(0.46, 1.6, 0.04 * corridorSide);
    if (corridorSide < 0) plate.rotation.y = Math.PI;
    const lock = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.02, 12).rotateX(Math.PI / 2), brass);
    lock.position.set(0.8, 1.18, 0.045 * corridorSide);
    hinge.add(knobOut, knobIn, plate, lock);
    hinge.position.set(spec.x + 0.04, 0, spec.y + 0.5);
    g.add(hinge);
    // doormat on the corridor side
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 1 }));
    mat.position.set(spec.x + 0.5, 0.005, spec.y + 0.5 + corridorSide * 0.85);
    g.add(mat);
    this.scene.add(g);
    const door = { ...spec, open: 0, target: 0, locked: true, hinge, panel, picked: false };
    panel.userData.door = door;
    this.interactables.push(panel);
    this.doors.push(door);
  }

  updateDoors(dt) {
    for (const d of this.doors) {
      d.open += Math.sign(d.target - d.open) * Math.min(Math.abs(d.target - d.open), dt * 1.6);
      // swing into the apartment
      d.hinge.rotation.y = -d.inward * d.open * Math.PI * 0.5;
    }
  }

  buildWindows() {
    const glass = new THREE.MeshStandardMaterial({ color: 0x0a1020, emissive: 0x3a5a9a, emissiveIntensity: 0.32, roughness: 0.2 });
    const frame = new THREE.MeshStandardMaterial({ color: 0xdedad0, roughness: 0.8 });
    const glow = new THREE.MeshBasicMaterial({ map: TX.glowTexture('rgba(120,160,255,0.35)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (const [x, y] of WINDOWS) {
      const inZ = y === 0 ? 1.0 : 24.0, dir = y === 0 ? 1 : -1;
      const g = new THREE.Group();
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.1), glass);
      g.add(pane);
      for (const [w, h, px, py] of [[0.9, 0.06, 0, 0.58], [0.9, 0.06, 0, -0.58], [0.06, 1.2, 0.43, 0], [0.06, 1.2, -0.43, 0], [0.04, 1.1, 0, 0], [0.8, 0.04, 0, 0.1]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), frame);
        b.position.set(px, py, 0.02);
        g.add(b);
      }
      g.position.set(x + 0.5, 1.6, inZ + dir * 0.01);
      if (dir < 0) g.rotation.y = Math.PI;
      this.scene.add(g);
      // moonlight pooled on the floor
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.2).rotateX(-Math.PI / 2), glow);
      pool.position.set(x + 0.5, 0.01, inZ + dir * 1.2);
      this.scene.add(pool);
    }
  }

  buildHall() {
    const s = this.scene;
    for (const [x, y] of HALL_LIGHTS) {
      const light = new THREE.PointLight(0xffc98a, 2.2, 9, 1.6);
      light.position.set(x + 0.5, 2.45, y + 0.5);
      s.add(light);
      const fix = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.08, 16), new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 1.2 }));
      fix.position.set(x + 0.5, WALL_H - 0.04, y + 0.5);
      s.add(fix);
      this.hallLights.push({ light, fix, base: 2.2 });
    }
    // Exit sign and stairwell door at the west end
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ map: TX.labelTexture('EXIT', { w: 256, h: 96, bg: '#0d6b2f', fg: '#d9ffe4', font: 'bold 64px sans-serif' }) }));
    sign.position.set(1.02, 2.35, 12.5); sign.rotation.y = Math.PI / 2;
    s.add(sign);
    const exitLight = new THREE.PointLight(0x3cff7a, 1.2, 5, 2);
    exitLight.position.set(1.4, 2.2, 12.5);
    s.add(exitLight);
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.1), new THREE.MeshBasicMaterial({ color: 0x020203 }));
    dark.position.set(1.01, 1.05, 12.5); dark.rotation.y = Math.PI / 2;
    s.add(dark);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.0), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.6 }));
    rail.position.set(1.06, 0.95, 12.5);
    s.add(rail);
    // Bag drop marker
    const bagMark = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3cff7a, transparent: true, opacity: 0.35 }));
    bagMark.position.set(2, 0.012, 12);
    s.add(bagMark);
    this.stashMark = bagMark;
    // A sign at the far end
    const end = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.3), new THREE.MeshBasicMaterial({ map: TX.labelTexture('FLOOR 4', { w: 256, h: 96, bg: '#222', fg: '#cfc6b0', font: 'bold 56px sans-serif' }) }));
    end.position.set(35.98, 1.8, 12.5); end.rotation.y = -Math.PI / 2;
    s.add(end);
  }

  buildFurniture(f) {
    const w = f.w || 1, h = f.h || 1;
    const g = new THREE.Group();
    g.position.set(f.x + w / 2, 0, f.y + h / 2);
    const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });
    const B = (bw, bh, bd, mat, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
      m.position.set(x, y + bh / 2, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
    const W2 = w * 0.94, D2 = h * 0.94;
    const wood = M(0x6b4a2f), dark = M(0x2b2420), light = M(0xd8d2c4);
    const face = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[f.face || 'n'];
    switch (f.t) {
      case 'bed': {
        const hz = f.head === 'n' ? -1 : 1;
        B(W2, 0.3, D2, wood);
        B(W2 * 0.95, 0.18, D2 * 0.95, M(0xece8df), 0, 0.3, 0);
        B(W2, 1.0, 0.08, wood, 0, 0, hz * (D2 / 2 - 0.04));
        B(W2 * 0.7, 0.1, 0.38, M(0xf4f1ea), 0, 0.48, hz * (D2 / 2 - 0.32));
        const bl = B(W2 * 0.98, 0.05, D2 * 0.68, M(f.blanket), 0, 0.48, -hz * D2 * 0.16);
        bl.userData.blanket = true;
        break;
      }
      case 'nightstand': {
        B(0.5, 0.56, 0.45, wood);
        B(0.1, 0.28, 0.1, M(0x3a3a3a), 0.08, 0.56, 0.06);
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.18, 16, 1, true), M(0xe8dcc0, { emissive: 0xffc070, emissiveIntensity: 0, side: THREE.DoubleSide }));
        shade.position.set(0.08, 0.92, 0.06);
        g.add(shade);
        const light = new THREE.PointLight(0xffc580, 0, 7, 1.5);
        light.position.set(f.x + 0.58, 1.05, f.y + 0.56);
        this.scene.add(light);
        this.lamps[f.lamp] = { light, shade };
        break;
      }
      case 'wardrobe': B(W2, 2.0, D2 * 0.75, wood); B(0.02, 1.8, 0.02, dark, 0, 0.1, D2 * 0.38); break;
      case 'dresser': B(W2 * 0.9, 0.9, D2 * 0.9, wood); for (let i = 0; i < 3; i++) B(W2 * 0.92, 0.02, D2 * 0.92, dark, 0, 0.2 + i * 0.25); break;
      case 'couch': {
        const c = M(f.color, { roughness: 1 });
        B(W2, 0.42, D2, c);
        const bw = face[0] ? 0.22 : W2, bd = face[0] ? D2 : 0.22;
        B(bw, 0.45, bd, c, -face[0] * (W2 / 2 - 0.11), 0.42, -face[1] * (D2 / 2 - 0.11));
        break;
      }
      case 'tv': {
        B(W2 * 0.9, 0.45, D2 * 0.9, dark);
        const sw = face[0] ? 0.05 : W2 * 0.85, sd = face[0] ? D2 * 0.85 : 0.05;
        B(sw, 0.6, sd, M(0x0a0a0c, { roughness: 0.2 }), -face[0] * 0.15, 0.62, -face[1] * 0.15);
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
        led.position.set(face[0] * 0.35, 0.2, face[1] * 0.35 + 0.0);
        g.add(led);
        break;
      }
      case 'counter': case 'island': B(W2 * 1.06, 0.88, D2 * 0.9, M(0xcfc8b8)); B(W2 * 1.06, 0.04, D2 * 0.95, M(0x3a3a3c, { roughness: 0.3 }), 0, 0.88); break;
      case 'fridge': B(0.8, 1.8, 0.75, M(0xe9ebe8, { roughness: 0.3 })); B(0.03, 0.5, 0.03, M(0x999999), 0.3, 1.1, 0.4); break;
      case 'table': case 'desk': case 'coffee': {
        const th = SURFACE[f.t];
        B(W2 * 0.9, 0.05, D2 * 0.9, wood, 0, th - 0.05);
        for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) B(0.05, th - 0.05, 0.05, wood, sx * (W2 * 0.4), 0, sz * (D2 * 0.4));
        break;
      }
      case 'shelf': {
        B(W2, 1.0, D2 * 0.7, wood);
        const r = [0xa33, 0x36a, 0x3a5, 0xc93, 0x666];
        for (let i = 0; i < 10; i++) B(0.06, 0.22 + (i % 3) * 0.03, 0.2, M(r[i % 5]), -W2 / 2 + 0.12 + i * (W2 - 0.2) / 10, 0.62, 0);
        B(W2, 0.03, D2 * 0.7, wood, 0, 0.58);
        break;
      }
      case 'display': {
        B(W2, 0.8, D2 * 0.8, dark);
        const glassM = new THREE.MeshStandardMaterial({ color: 0xaaccff, transparent: true, opacity: 0.15, roughness: 0.05 });
        const gl = new THREE.Mesh(new THREE.BoxGeometry(W2 * 0.9, 0.5, D2 * 0.7), glassM);
        gl.position.y = 1.07; g.add(gl);
        const spot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }));
        spot.position.set(0, 1.3, 0); g.add(spot);
        break;
      }
      case 'plant': {
        B(0.4, 0.4, 0.4, M(0x8a5a3a));
        const leaf = M(0x2f5a2a, { roughness: 1 });
        for (let i = 0; i < 7; i++) {
          const l = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (i % 3) * 0.04, 8, 6), leaf);
          const a = i * 0.9;
          l.position.set(Math.cos(a) * 0.15, 0.55 + (i % 3) * 0.18, Math.sin(a) * 0.15);
          l.scale.y = f.fern ? 0.5 : 1.2;
          l.castShadow = true;
          g.add(l);
        }
        if (f.fern) {
          const hit = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
          hit.position.y = 0.5;
          hit.userData.fern = { searched: false };
          g.add(hit);
          this.interactables.push(hit);
          this.fern = hit;
        }
        break;
      }
    }
    this.scene.add(g);
    return g;
  }
}
