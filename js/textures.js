// Procedural canvas textures so the game ships with no image files.
import * as THREE from 'three';

function canvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function toTex(c, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function speckle(g, size, n, alpha, r) {
  for (let i = 0; i < n; i++) {
    const v = r() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
}

// Wood planks. `worn` marks a creaky board: paler, with dark gaps and nail heads.
export function woodTexture(worn = false) {
  const [c, g] = canvas(256);
  const r = rnd(worn ? 77 : 11);
  const rows = 4;
  for (let i = 0; i < rows; i++) {
    const y = (i * 256) / rows;
    const base = worn ? 200 + r() * 20 : 150 + r() * 40;
    g.fillStyle = `rgb(${base},${base * 0.72},${base * 0.48})`;
    g.fillRect(0, y, 256, 256 / rows);
    for (let k = 0; k < 26; k++) {
      g.strokeStyle = `rgba(60,35,15,${0.08 + r() * 0.12})`;
      g.lineWidth = 1 + r();
      g.beginPath();
      const yy = y + r() * 64;
      g.moveTo(0, yy);
      g.bezierCurveTo(80, yy + r() * 8 - 4, 170, yy + r() * 8 - 4, 256, yy + r() * 6 - 3);
      g.stroke();
    }
    g.fillStyle = worn ? 'rgba(20,10,5,0.85)' : 'rgba(30,18,8,0.55)';
    g.fillRect(0, y, 256, worn ? 4 : 2);
    const joint = r() * 256;
    g.fillRect(joint, y, 2, 64);
  }
  if (worn) {
    g.fillStyle = 'rgba(255,240,215,0.18)';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2a2a2a';
    for (const [x, y] of [[20, 30], [236, 30], [20, 94], [236, 94], [20, 158], [236, 158], [20, 222], [236, 222]]) {
      g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
    }
  }
  speckle(g, 256, 900, 0.08, r);
  return toTex(c);
}

export function carpetTexture() {
  const [c, g] = canvas(128);
  const r = rnd(5);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, 128, 128);
  speckle(g, 128, 5000, 0.18, r);
  return toTex(c);
}

export function tileTexture() {
  const [c, g] = canvas(256);
  const r = rnd(9);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const v = (x + y) % 2 ? 225 : 190;
    g.fillStyle = `rgb(${v},${v},${v - 6})`;
    g.fillRect(x * 64, y * 64, 64, 64);
  }
  g.strokeStyle = '#6d6a63';
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke();
  }
  speckle(g, 256, 1500, 0.06, r);
  return toTex(c);
}

export function hallTexture() {
  const [c, g] = canvas(128);
  const r = rnd(3);
  g.fillStyle = '#6e2a2c';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#a8763c';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(64, 8); g.lineTo(120, 64); g.lineTo(64, 120); g.lineTo(8, 64); g.closePath();
  g.stroke();
  g.fillStyle = '#4b1a1c';
  g.fillRect(56, 56, 16, 16);
  speckle(g, 128, 2500, 0.15, r);
  return toTex(c);
}

export function concreteTexture() {
  const [c, g] = canvas(128);
  const r = rnd(21);
  g.fillStyle = '#7d7c78';
  g.fillRect(0, 0, 128, 128);
  speckle(g, 128, 4000, 0.2, r);
  g.fillStyle = '#c9a227';
  g.fillRect(0, 118, 128, 10);
  return toTex(c);
}

export function wallpaperTexture() {
  const [c, g] = canvas(256);
  const r = rnd(31);
  g.fillStyle = '#e8e2d6';
  g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = 'rgba(0,0,0,0.05)';
    g.fillRect(x, 0, 14, 256);
  }
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.fillRect(0, 236, 256, 20);
  speckle(g, 256, 1200, 0.05, r);
  return toTex(c);
}

export function labelTexture(text, { w = 256, h = 128, bg = '#1c1c1c', fg = '#e7d9a8', font = 'bold 70px "Space Grotesk", sans-serif' } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = fg;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function glowTexture(inner = 'rgba(160,190,255,0.55)') {
  const [c, g] = canvas(128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
