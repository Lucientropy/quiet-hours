// Tenants are MakeHuman (CC0) models exported with the game_engine rig from
// HumanGen Web, loaded as they ship. Animation is procedural: a pose sets
// rotations on a handful of bones. The rig's rest pose has identity bone
// rotations, so bone axes line up with the model: +z forward, +x the character's left.
// For limbs that hang down, a negative x rotation swings them forward; for the
// spine, a positive x rotation leans forward.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const JOINTS = ['spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];
const BONE = {
  spine: 'spine_01', chest: 'spine_02', neck: 'neck_01', head: 'head',
  shL: 'upperarm_l', shR: 'upperarm_r', elL: 'lowerarm_l', elR: 'lowerarm_r',
  hipL: 'thigh_l', hipR: 'thigh_r', knL: 'calf_l', knR: 'calf_r', anL: 'foot_l', anR: 'foot_r',
};

// Fetch every model, reporting combined progress (0..1).
// Models ship as glTF JSON with the binary buffer embedded as base64 (so any static
// host serves them). We rebuild a GLB in memory before parsing, so the loader never
// has to fetch a data: URI, which some page security policies block.
async function fetchText(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  if (!res.body || !res.body.getReader) { const t = await res.text(); onBytes(t.length); return t; }
  const reader = res.body.getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; onBytes(n);
  }
  return new TextDecoder().decode(await new Blob(parts).arrayBuffer());
}

function toGlb(text) {
  const json = JSON.parse(text);
  const uri = json.buffers[0].uri;
  const bin = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
  delete json.buffers[0].uri;
  const enc = new TextEncoder().encode(JSON.stringify(json));
  const jLen = Math.ceil(enc.length / 4) * 4, bLen = Math.ceil(bin.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + jLen + 8 + bLen), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, out.length, true);
  dv.setUint32(12, jLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jLen); out.set(enc, 20);
  dv.setUint32(20 + jLen, bLen, true); dv.setUint32(24 + jLen, 0x004e4942, true);
  out.set(bin, 28 + jLen);
  return out.buffer;
}

const SIZES = { gus: 5824156, priya: 5456400, okafor: 4654057, vera: 5463491 };
export async function loadModels(names, onProgress) {
  const loader = new GLTFLoader();
  const got = {}, total = names.reduce((s, n) => s + (SIZES[n] || 5e6), 0);
  const tick = () => onProgress?.(Math.min(0.99, names.reduce((s, n) => s + (got[n] || 0), 0) / total));
  const out = {};
  await Promise.all(names.map(async n => {
    const text = await fetchText(`models/${n}.json`, b => { got[n] = b; tick(); });
    // Make the loader decode textures through <img> elements: its default path fetches
    // blob: URLs, which the page's security policy may refuse.
    const cib = self.createImageBitmap;
    self.createImageBitmap = undefined;
    let gltf;
    try { gltf = await loader.parseAsync(toGlb(text), ''); } finally { self.createImageBitmap = cib; }
    out[n] = gltf.scene;
  }));
  onProgress?.(1);
  return out;
}

// Wrap a loaded model in a group whose origin is the pelvis, so the whole body can tip over in bed.
export function buildHuman(model, opts = {}) {
  // a model can be re-wrapped on a new night: start from its rest pose
  model.removeFromParent();
  model.position.set(0, 0, 0);
  const bones = {};
  model.traverse(o => {
    if (o.isBone) o.quaternion.identity();
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;       // skinned bounds don't follow the pose
      // Clothes and hair ship as alpha-blended, which sorts badly and leaves dark holes
      // and see-through patches. Render them as cut-outs instead: solid where the texture is.
      const m = o.material;
      if (m.transparent && !/eyes|teeth|tongue/.test(o.name)) {
        m.transparent = false;
        m.alphaTest = /hair|eyebrows|eyelashes/.test(o.name) ? 0.35 : 0.5;
        m.depthWrite = true;
        m.needsUpdate = true;
      }
    }
  });
  model.updateMatrixWorld(true);
  const pelvis = bones.pelvis.getWorldPosition(new THREE.Vector3());
  const ground = bones.Root.getWorldPosition(new THREE.Vector3()).y;
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  model.position.sub(pelvis);
  root.add(model);

  // The rest pose is an A-pose with the elbows bent forward. Work out the rotations that bring
  // each upper arm and forearm straight down, so poses can start from arms at the sides.
  const fix = {}, down = new THREE.Vector3(0, -1, 0);
  for (const side of ['L', 'R']) {
    const ua = bones[BONE['sh' + side]], la = ua.children.find(c => c.isBone), hand = la.children.find(c => c.isBone);
    const qU = new THREE.Quaternion().setFromUnitVectors(la.position.clone().normalize(), down);
    const fore = hand.position.clone().normalize().applyQuaternion(qU);
    const qW = new THREE.Quaternion().setFromUnitVectors(fore, down);
    fix['sh' + side] = qU;
    fix['el' + side] = qU.clone().invert().multiply(qW).multiply(qU);
  }
  const J = {};
  for (const j of JOINTS) J[j] = bones[BONE[j]];
  return { root, J, fix, pelvisH: pelvis.y - ground, s: 1, male: opts.sex === 'm' };
}

// ---------- poses ----------
// A pose is { j: { name: [x, y, z] } }. Missing joints are zero.
export const POSES = {
  stand: { j: { shL: [0, 0, 0.08], shR: [0, 0, -0.08], elL: [-0.15, 0, 0], elR: [-0.15, 0, 0] } },
  lie: { j: { shL: [0, 0, 0.06], shR: [0, 0, -0.06], elL: [-0.1, 0, 0], elR: [-0.1, 0, 0], head: [0.12, 0, 0], anL: [0.9, 0, 0.1], anR: [0.9, 0, -0.1] } },
  sitBed: { j: { anL: [0.3, 0, 0.05], anR: [0.3, 0, -0.05], hipL: [-Math.PI / 2, 0, 0.03], hipR: [-Math.PI / 2, 0, -0.03], spine: [0.12, 0, 0], shL: [-0.25, 0, 0.12], shR: [-0.25, 0, -0.12], elL: [-0.6, 0, 0], elR: [-0.6, 0, 0] } },
  edge: { j: { hipL: [-Math.PI / 2, 0, 0.08], hipR: [-Math.PI / 2, 0, -0.08], knL: [Math.PI / 2, 0, 0], knR: [Math.PI / 2, 0, 0], spine: [0.15, 0, 0], shL: [-0.3, 0, 0.18], shR: [-0.3, 0, -0.18], elL: [-0.5, 0, 0], elR: [-0.5, 0, 0] } },
  rise: { j: { hipL: [-1.05, 0, 0.06], hipR: [-1.05, 0, -0.06], knL: [1.35, 0, 0], knR: [1.35, 0, 0], anL: [-0.3, 0, 0], anR: [-0.3, 0, 0], spine: [0.5, 0, 0], chest: [0.1, 0, 0], shL: [-0.5, 0, 0.12], shR: [-0.5, 0, -0.12], elL: [-0.4, 0, 0], elR: [-0.4, 0, 0] } },
};

const tmp = {};
export function blendPose(a, b, t) {
  for (const n of JOINTS) {
    const pa = a.j[n] || [0, 0, 0], pb = b.j[n] || [0, 0, 0];
    tmp[n] = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
  }
  return { j: { ...tmp } };
}

const _e = new THREE.Euler(), _q = new THREE.Quaternion();
export function applyPose(h, pose) {
  for (const n of JOINTS) {
    const r = pose.j[n] || [0, 0, 0], bone = h.J[n];
    if (!bone) continue;
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    if (h.fix[n]) _q.multiply(h.fix[n]);
    bone.quaternion.copy(_q);
  }
}

// Walking and running are computed, not keyframed.
export function gaitPose(phase, run) {
  const A = run ? 0.8 : 0.42, s = Math.sin(phase), c = Math.cos(phase);
  const kneeL = Math.max(0, -c) * (run ? 1.5 : 0.7) + 0.08, kneeR = Math.max(0, c) * (run ? 1.5 : 0.7) + 0.08;
  const arm = run ? 0.85 : 0.32;
  const elb = run ? -1.4 : -0.25;
  return {
    j: {
      hipL: [-s * A, 0, 0.02], hipR: [s * A, 0, -0.02],
      knL: [kneeL, 0, 0], knR: [kneeR, 0, 0],
      anL: [-Math.max(0, s) * 0.3, 0, 0], anR: [-Math.max(0, -s) * 0.3, 0, 0],
      shL: [s * arm, 0, 0.1], shR: [-s * arm, 0, -0.1],
      elL: [elb, 0, 0], elR: [elb, 0, 0],
      spine: [run ? 0.25 : 0.03, s * 0.05, 0], chest: [0, -s * (run ? 0.12 : 0.05), 0],
    },
  };
}
