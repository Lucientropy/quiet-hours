// Jointed procedural people: a small rig of groups (pelvis, spine, chest, neck,
// head, arms, legs) dressed with smooth primitives, plus a pose system.
// The body faces +z. For limbs that hang down, a negative x rotation swings them
// forward; for the spine, a positive x rotation leans forward.
import * as THREE from 'three';

const mat = (color, rough = 0.6) => new THREE.MeshStandardMaterial({ color, roughness: rough });

function cap(r, len, m) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14).translate(0, -len / 2, 0), m);
  mesh.castShadow = true;
  return mesh;
}
function blob(sx, sy, sz, m, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), m);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}
function joint(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export const JOINTS = ['spine', 'chest', 'neck', 'head', 'shL', 'shR', 'elL', 'elR', 'hipL', 'hipR', 'knL', 'knR', 'anL', 'anR'];

// opts: { sex: 'm'|'f', skin, hair, under (briefs/shorts colour), top (women's top), beard }
export function buildHuman(opts) {
  const male = opts.sex === 'm';
  const s = male ? 1 : 0.95;
  const skin = mat(opts.skin, 0.55);
  const hair = mat(opts.hair, 0.9);
  const under = mat(opts.under, 0.8);
  const top = mat(opts.top ?? opts.under, 0.85);
  const lipM = mat(new THREE.Color(opts.skin).multiplyScalar(0.72).getHex(), 0.5);
  const torsoM = male ? skin : top;

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const J = {};

  // pelvis, wrapped in briefs or shorts
  root.add(blob(male ? 0.155 : 0.175, 0.11, 0.105, under, 0, -0.01, 0));
  const band = new THREE.Mesh(new THREE.TorusGeometry(male ? 0.145 : 0.16, 0.012, 6, 28), mat(new THREE.Color(opts.under).multiplyScalar(0.55).getHex()));
  band.rotation.x = Math.PI / 2; band.scale.z = 1; band.scale.y = 0.72;
  band.position.y = 0.075;
  root.add(band);

  // spine and chest
  J.spine = joint(root, 0, 0.08, 0);
  J.spine.add(blob(male ? 0.15 : 0.135, 0.15, male ? 0.105 : 0.095, torsoM, 0, 0.08, 0));
  J.chest = joint(J.spine, 0, 0.2 * s, 0);
  J.chest.add(blob(male ? 0.2 : 0.16, 0.16, male ? 0.12 : 0.1, torsoM, 0, 0.09, 0));
  if (male) {
    for (const sx of [-1, 1]) J.chest.add(blob(0.085, 0.055, 0.04, skin, sx * 0.075, 0.12, 0.085));
    J.chest.add(blob(0.07, 0.11, 0.03, skin, 0, -0.05, 0.08)); // abdomen
  } else {
    for (const sx of [-1, 1]) {
      J.chest.add(blob(0.068, 0.064, 0.058, top, sx * 0.068, 0.085, 0.07));
    }
  }

  // neck and head
  J.neck = joint(J.chest, 0, 0.22 * s, 0);
  J.neck.add(cap(0.048, 0.06, skin).translateY(0.07));
  J.head = joint(J.neck, 0, 0.08, 0);
  const H = J.head;
  H.add(blob(0.098, 0.118, 0.108, skin, 0, 0.115, 0));         // cranium
  H.add(blob(0.078, 0.072, 0.086, skin, 0, 0.055, 0.018));      // jaw
  for (const sx of [-1, 1]) {
    H.add(blob(0.012, 0.03, 0.02, skin, sx * 0.1, 0.105, -0.005)); // ears
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.05, 10), skin);
  nose.rotation.x = Math.PI / 2 - 0.35;
  nose.position.set(0, 0.09, 0.117);
  H.add(nose);
  H.add(blob(0.02, 0.012, 0.012, skin, 0, 0.068, 0.118));      // nose tip
  // eyes with lids that close in sleep
  const white = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.3 });
  const iris = new THREE.MeshStandardMaterial({ color: opts.eyes ?? 0x3a2a1a, roughness: 0.2 });
  const lids = [], brows = [];
  for (const sx of [-1, 1]) {
    H.add(blob(0.017, 0.012, 0.01, white, sx * 0.04, 0.118, 0.098));
    H.add(blob(0.008, 0.008, 0.004, iris, sx * 0.04, 0.118, 0.107));
    const lid = blob(0.019, 0.014, 0.012, skin, sx * 0.04, 0.119, 0.099);
    lids.push(lid); H.add(lid);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.007, 0.01), hair);
    brow.position.set(sx * 0.042, 0.143, 0.103);
    brows.push(brow); H.add(brow);
  }
  const upperLip = blob(0.022, 0.006, 0.008, lipM, 0, 0.05, 0.103);
  const lowerLip = blob(0.02, 0.007, 0.008, lipM, 0, 0.038, 0.1);
  const mouth = blob(0.016, 0.001, 0.004, new THREE.MeshBasicMaterial({ color: 0x2a0a0a }), 0, 0.044, 0.104);
  H.add(upperLip, lowerLip, mouth);

  // hair
  if (male) {
    const capG = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const c = new THREE.Mesh(capG, hair);
    c.scale.set(0.106, 0.13, 0.116); c.position.set(0, 0.118, -0.006); c.rotation.x = -0.42;
    H.add(c, blob(0.1, 0.12, 0.098, hair, 0, 0.112, -0.02));
    if (opts.beard) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), hair);
      b.scale.set(0.083, 0.064, 0.09); b.position.set(0, 0.045, 0.024);
      H.add(blob(0.03, 0.007, 0.01, hair, 0, 0.058, 0.106)); // moustache
      H.add(b);
      H.remove(mouth);
    }
  } else {
    const capG = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const c = new THREE.Mesh(capG, hair);
    c.scale.set(0.112, 0.136, 0.122); c.position.set(0, 0.116, -0.008); c.rotation.x = -0.55;
    H.add(c, blob(0.104, 0.122, 0.1, hair, 0, 0.115, -0.022));
    const back = cap(0.1, 0.22, hair); back.scale.z = 0.42; back.position.set(0, 0.12, -0.075);
    H.add(back);
    for (const sx of [-1, 1]) { const st = cap(0.024, 0.19, hair); st.scale.z = 0.7; st.position.set(sx * 0.088, 0.16, -0.025); st.rotation.z = sx * 0.12; H.add(st); }
  }

  // arms
  const armR = male ? 0.054 : 0.036, foreR = male ? 0.045 : 0.031;
  const shX = male ? 0.215 : 0.175;
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const sh = joint(J.chest, sx * shX, 0.17, 0);
    J['sh' + side] = sh;
    sh.add(blob(male ? 0.075 : 0.048, male ? 0.065 : 0.045, male ? 0.07 : 0.045, skin, sx * 0.01, 0, 0)); // shoulder
    sh.add(cap(armR, 0.24 * s, skin));
    if (male) sh.add(blob(0.05, 0.085, 0.058, skin, 0, -0.13, 0.018)); // biceps
    const el = joint(sh, 0, -0.29 * s, 0);
    J['el' + side] = el;
    el.add(cap(foreR, 0.22 * s, skin));
    if (male) el.add(blob(0.05, 0.08, 0.05, skin, 0, -0.06, 0));
    const hand = blob(0.032, 0.058, 0.018, skin, 0, -0.29 * s, 0.005);
    el.add(hand);
    const thumb = cap(0.011, 0.035, skin);
    thumb.position.set(sx * -0.0, -0.26 * s, 0.025); thumb.rotation.x = -0.5;
    el.add(thumb);
  }

  // legs
  const thighR = male ? 0.072 : 0.07;
  const hipX = male ? 0.088 : 0.1;
  for (const [side, sx] of [['L', 1], ['R', -1]]) {
    const hip = joint(root, sx * hipX, -0.06, 0);
    J['hip' + side] = hip;
    hip.add(cap(thighR, 0.36 * s, skin));
    hip.add(cap(thighR + 0.008, male ? 0.13 : 0.1, under)); // briefs / shorts leg
    const kn = joint(hip, 0, -0.43 * s, 0);
    J['kn' + side] = kn;
    kn.add(cap(0.05, 0.34 * s, skin));
    kn.add(blob(0.052, 0.09, 0.055, skin, 0, -0.12, -0.012)); // calf
    const an = joint(kn, 0, -0.4 * s, 0);
    J['an' + side] = an;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.23), skin);
    foot.position.set(0, -0.03, 0.055);
    foot.castShadow = true;
    an.add(foot);
  }

  const pelvisH = 0.43 * s * 2 + 0.07;
  return { root, J, lids, brows, mouth, pelvisH, male, s };
}

// ---------- poses ----------
// A pose is { j: { name: [x, y, z] } }. Missing joints are zero.
export const POSES = {
  stand: { j: { shL: [0, 0, 0.1], shR: [0, 0, -0.1], elL: [-0.12, 0, 0], elR: [-0.12, 0, 0] } },
  lie: { j: { shL: [0, 0, 0.1], shR: [0, 0, -0.1], elL: [-0.05, 0, 0], elR: [-0.05, 0, 0], head: [0.15, 0, 0], anL: [1.4, 0, 0.15], anR: [1.4, 0, -0.15] } },
  sitBed: { j: { anL: [0.6, 0, 0.1], anR: [0.6, 0, -0.1], hipL: [-Math.PI / 2, 0, 0.03], hipR: [-Math.PI / 2, 0, -0.03], spine: [0.12, 0, 0], shL: [-0.25, 0, 0.15], shR: [-0.25, 0, -0.15], elL: [-0.6, 0, 0], elR: [-0.6, 0, 0] } },
  edge: { j: { hipL: [-Math.PI / 2, 0, 0.08], hipR: [-Math.PI / 2, 0, -0.08], knL: [Math.PI / 2, 0, 0], knR: [Math.PI / 2, 0, 0], spine: [0.15, 0, 0], shL: [-0.3, 0, 0.2], shR: [-0.3, 0, -0.2], elL: [-0.5, 0, 0], elR: [-0.5, 0, 0] } },
  rise: { j: { hipL: [-1.05, 0, 0.06], hipR: [-1.05, 0, -0.06], knL: [1.35, 0, 0], knR: [1.35, 0, 0], spine: [0.55, 0, 0], chest: [0.1, 0, 0], shL: [-0.5, 0, 0.15], shR: [-0.5, 0, -0.15], elL: [-0.4, 0, 0], elR: [-0.4, 0, 0] } },
};

const tmp = {};
export function blendPose(a, b, t) {
  for (const n of JOINTS) {
    const pa = a.j[n] || [0, 0, 0], pb = b.j[n] || [0, 0, 0];
    tmp[n] = [pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t];
  }
  return { j: { ...tmp } };
}

export function applyPose(h, pose) {
  for (const n of JOINTS) {
    const r = pose.j[n] || [0, 0, 0];
    h.J[n].rotation.set(r[0], r[1], r[2]);
  }
}

// Walking and running are computed, not keyframed.
export function gaitPose(phase, run) {
  const A = run ? 0.85 : 0.45, s = Math.sin(phase), c = Math.cos(phase);
  const kneeL = Math.max(0, -c) * (run ? 1.5 : 0.7) + 0.08, kneeR = Math.max(0, c) * (run ? 1.5 : 0.7) + 0.08;
  const arm = run ? 0.9 : 0.35;
  const elb = run ? -1.45 : -0.25;
  return {
    j: {
      hipL: [-s * A, 0, 0.02], hipR: [s * A, 0, -0.02],
      knL: [kneeL, 0, 0], knR: [kneeR, 0, 0],
      shL: [s * arm, 0, 0.12], shR: [-s * arm, 0, -0.12],
      elL: [elb, 0, 0], elR: [elb, 0, 0],
      spine: [run ? 0.28 : 0.04, s * 0.05, 0], chest: [0, -s * (run ? 0.15 : 0.06), 0],
    },
  };
}
