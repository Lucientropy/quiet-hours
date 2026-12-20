// Small procedural props for everything worth stealing.
import * as THREE from 'three';

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const gold = () => std(0xd4a937, { metalness: 0.9, roughness: 0.25 });

export function lootMesh(shape) {
  const g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    g.add(m);
    return m;
  };
  switch (shape) {
    case 'wallet': add(new THREE.BoxGeometry(0.12, 0.03, 0.09), std(0x5a3418), 0, 0.015); break;
    case 'laptop':
      add(new THREE.BoxGeometry(0.34, 0.02, 0.24), std(0xb8bcc4, { metalness: 0.7 }), 0, 0.01);
      add(new THREE.BoxGeometry(0.34, 0.22, 0.012), std(0xb8bcc4, { metalness: 0.7 }), 0, 0.12, -0.12, -0.3);
      add(new THREE.PlaneGeometry(0.3, 0.18), std(0x111522, { emissive: 0x1a2a55, emissiveIntensity: 0.6 }), 0, 0.12, -0.112, -0.3);
      break;
    case 'jar':
      add(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 16), std(0xbfe0ff, { transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 0.09);
      add(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 12), std(0x5e8a4a), 0, 0.06);
      add(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 16), gold(), 0, 0.19);
      break;
    case 'console':
      add(new THREE.BoxGeometry(0.3, 0.07, 0.24), std(0x161616, { roughness: 0.3 }), 0, 0.035);
      add(new THREE.BoxGeometry(0.2, 0.005, 0.01), new THREE.MeshBasicMaterial({ color: 0x3aa0ff }), 0, 0.05, 0.121);
      break;
    case 'watch':
      add(new THREE.TorusGeometry(0.035, 0.01, 8, 20), gold(), 0, 0.01, 0, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 16), std(0x223344, { metalness: 0.5 }), 0, 0.016);
      break;
    case 'phone':
      add(new THREE.BoxGeometry(0.075, 0.01, 0.15), std(0x0e0e10, { roughness: 0.2 }), 0, 0.005);
      add(new THREE.PlaneGeometry(0.065, 0.13), new THREE.MeshBasicMaterial({ color: 0x223a66 }), 0, 0.011, 0, -Math.PI / 2);
      break;
    case 'jewel':
      add(new THREE.BoxGeometry(0.22, 0.1, 0.15), std(0x7a1a2a, { roughness: 0.6 }), 0, 0.05);
      add(new THREE.BoxGeometry(0.23, 0.03, 0.16), gold(), 0, 0.115);
      break;
    case 'camera':
      add(new THREE.BoxGeometry(0.14, 0.09, 0.08), std(0x1a1a1a), 0, 0.045);
      add(new THREE.CylinderGeometry(0.03, 0.035, 0.08, 16), std(0x333333, { metalness: 0.6 }), 0, 0.045, 0.07, Math.PI / 2);
      break;
    case 'tablet':
      add(new THREE.BoxGeometry(0.2, 0.01, 0.28), std(0x2a2a2e, { roughness: 0.2 }), 0, 0.005);
      break;
    case 'guitar': {
      const wood = std(0xb06a2a, { roughness: 0.35 });
      const body = add(new THREE.CylinderGeometry(0.19, 0.19, 0.09, 20), wood, 0, 0.25, 0.12, Math.PI / 2 - 0.25);
      add(new THREE.CylinderGeometry(0.15, 0.15, 0.09, 20), wood, 0, 0.5, 0.05, Math.PI / 2 - 0.25);
      add(new THREE.BoxGeometry(0.05, 0.55, 0.03), std(0x3a2a1a), 0, 0.86, -0.04, -0.25);
      body.castShadow = true;
      break;
    }
    case 'records':
      for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.31, 0.012, 0.31), std([0x8a2a2a, 0x2a4a8a, 0xd9c27a, 0x222222][i]), 0, 0.006 + i * 0.013, 0, 0, i * 0.1);
      break;
    case 'bottle':
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 12), std(0x8a4a12, { transparent: true, opacity: 0.8, roughness: 0.1 }), 0, 0.1);
      add(new THREE.CylinderGeometry(0.015, 0.02, 0.08, 8), std(0x8a4a12, { roughness: 0.1 }), 0, 0.24);
      break;
    case 'headphones':
      add(new THREE.TorusGeometry(0.08, 0.012, 8, 20, Math.PI), std(0x222222), 0, 0.02, 0, -Math.PI / 2);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), std(0x333333), 0.08, 0.02, 0);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), std(0x333333), -0.08, 0.02, 0);
      break;
    case 'chain':
      add(new THREE.TorusGeometry(0.06, 0.006, 6, 24), gold(), 0, 0.006, 0, Math.PI / 2);
      break;
    case 'egg':
      add(new THREE.CylinderGeometry(0.05, 0.07, 0.05, 12), gold(), 0, 0.025);
      add(new THREE.SphereGeometry(0.08, 20, 16), std(0xe0b030, { metalness: 1, roughness: 0.15, emissive: 0x3a2400, emissiveIntensity: 0.4 }), 0, 0.15).scale.y = 1.3;
      break;
    case 'statue':
      add(new THREE.BoxGeometry(0.16, 0.05, 0.16), std(0x222222), 0, 0.025);
      add(new THREE.CylinderGeometry(0.04, 0.06, 0.3, 10), std(0x8a5a2a, { metalness: 0.8, roughness: 0.35 }), 0, 0.2);
      add(new THREE.SphereGeometry(0.06, 12, 10), std(0x8a5a2a, { metalness: 0.8, roughness: 0.35 }), 0, 0.4);
      break;
  }
  // a generous invisible box so it is easy to aim at
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.4, shape === 'guitar' ? 1.1 : 0.35, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = shape === 'guitar' ? 0.5 : 0.12;
  g.add(hit);
  g.userData.hit = hit;
  return g;
}
