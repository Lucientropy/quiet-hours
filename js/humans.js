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
export async function loadModels(names, onProgress) {
  const loader = new GLTFLoader();
  const got = {}, total = {};
  const tick = () => {
    const t = names.reduce((s, n) => s + (total[n] || 5e6), 0), g = names.reduce((s, n) => s + (got[n] || 0), 0);
    onProgress?.(Math.min(1, g / t));
  };
  const out = {};
  await Promise.all(names.map(n => new Promise((res, rej) => {
    loader.load(`models/${n}.json`, gltf => { out[n] = gltf.scene; got[n] = total[n] || 1; tick(); res(); },
      e => { got[n] = e.loaded; if (e.total) total[n] = e.total; tick(); }, rej);
  })));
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
