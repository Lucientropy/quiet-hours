// The floor plan and everything placed in it. One grid cell is one metre.
// Grid y maps to world z; cell (x, y) is centred on (x + 0.5, y + 0.5).

export const W = 37, H = 25;

// Floor codes: '#' wall, '.' wood, '~' creaky wood, ',' carpet, 't' tile,
// 'h' hallway runner, 'S' stairwell, 'd' open doorway, '1'..'4' front doors.
export function buildGrid() {
  const g = [];
  for (let y = 0; y < H; y++) g.push(Array(W).fill('#'));
  const fill = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = c; };
  const set = (pts, c) => pts.forEach(([x, y]) => (g[y][x] = c));

  // Hallway and stairwell
  fill(1, 11, 35, 13, 'h');
  fill(1, 11, 2, 13, 'S');

  // Apartment 1, top left
  fill(1, 1, 8, 9, ','); fill(10, 1, 17, 3, 't'); fill(10, 5, 17, 9, '.');
  set([[9, 6], [13, 4]], 'd'); set([[14, 10]], '1');
  set([[11, 6], [14, 7], [15, 7], [13, 8], [16, 9], [10, 8], [7, 5], [6, 6]], '~');
  fill(6, 4, 8, 7, '.'); set([[7, 5], [8, 6], [6, 6]], '~');

  // Apartment 2, top right: light sleeper, hardwood bedroom with one rug
  fill(19, 1, 26, 3, 't'); fill(19, 5, 26, 9, '.'); fill(28, 1, 35, 9, '.');
  set([[22, 4], [27, 7]], 'd'); set([[23, 10]], '2');
  fill(30, 3, 32, 6, ',');
  set([[28, 6], [29, 4], [31, 7], [33, 5], [32, 8], [34, 6], [30, 2], [29, 8], [23, 7], [24, 6], [21, 8]], '~');

  // Apartment 3, bottom left
  fill(1, 15, 10, 19, '.'); fill(1, 21, 10, 23, 't'); fill(12, 15, 17, 23, ',');
  set([[4, 20], [11, 17]], 'd'); set([[6, 14]], '3');
  set([[5, 16], [6, 17], [7, 16], [9, 18], [10, 16], [10, 18], [3, 19]], '~');

  // Apartment 4, bottom right: the big one, with a cat
  fill(19, 15, 23, 23, ','); fill(25, 15, 35, 19, '.'); fill(25, 21, 35, 23, 't');
  set([[24, 17], [31, 20]], 'd'); set([[30, 14]], '4');
  set([[28, 18], [29, 17], [31, 16], [33, 18], [32, 17], [26, 16], [30, 19]], '~');
  return g;
}

export function aptOf(x, y) {
  if (y >= 1 && y <= 10) return x <= 17 ? 1 : x >= 19 ? 2 : 0;
  if (y >= 14 && y <= 23) return x <= 17 ? 3 : x >= 19 ? 4 : 0;
  return 0;
}

// Front doors. `inward` is the z direction of the apartment side.
export const DOORS = [
  { id: 1, x: 14, y: 10, inward: -1, pins: 3, band: [2, 7], tol: 0.12, spools: 0, name: 'Apartment 1', tenant: 'G. Brandt' },
  { id: 2, x: 23, y: 10, inward: -1, pins: 4, band: [3, 6], tol: 0.09, spools: 1, name: 'Apartment 2', tenant: 'P. Raman' },
  { id: 3, x: 6, y: 14, inward: 1, pins: 5, band: [3, 5], tol: 0.075, spools: 1, name: 'Apartment 3', tenant: 'T. Okafor' },
  { id: 4, x: 30, y: 14, inward: 1, pins: 6, band: [4, 6], tol: 0.065, spools: 2, name: 'Apartment 4', tenant: 'V. Lindqvist' },
];

// Furniture fills whole cells and blocks movement. `face` is the way a seat or screen points.
export const FURNITURE = [
  // Apt 1
  { t: 'bed', x: 2, y: 1, w: 2, h: 3, head: 'n', blanket: 0x6b3a3a },
  { t: 'nightstand', x: 4, y: 1, lamp: 1 },
  { t: 'wardrobe', x: 7, y: 1, w: 2 },
  { t: 'dresser', x: 1, y: 7, h: 2 },
  { t: 'couch', x: 10, y: 9, w: 3, face: 'n', color: 0x4c5a3c },
  { t: 'tv', x: 17, y: 6, h: 2, face: 'w' },
  { t: 'counter', x: 10, y: 1, w: 3 }, { t: 'counter', x: 15, y: 1, w: 2 }, { t: 'fridge', x: 17, y: 2 },
  // Apt 2
  { t: 'bed', x: 33, y: 1, w: 2, h: 3, head: 'n', blanket: 0x2f4f6f },
  { t: 'nightstand', x: 35, y: 1, lamp: 2 },
  { t: 'wardrobe', x: 28, y: 1, w: 2 },
  { t: 'desk', x: 35, y: 7, h: 2 },
  { t: 'counter', x: 19, y: 1, w: 3 }, { t: 'fridge', x: 26, y: 1 }, { t: 'table', x: 24, y: 2 },
  { t: 'couch', x: 19, y: 9, w: 3, face: 'n', color: 0x7a4b2a },
  { t: 'tv', x: 19, y: 5, h: 2, face: 'e' },
  { t: 'coffee', x: 21, y: 7 },
  { t: 'shelf', x: 25, y: 9, w: 2 },
  // Apt 3
  { t: 'couch', x: 1, y: 16, h: 3, face: 'e', color: 0x3c4f63 },
  { t: 'coffee', x: 3, y: 17 },
  { t: 'tv', x: 8, y: 19, w: 2, face: 'n' },
  { t: 'shelf', x: 9, y: 15, w: 2 },
  { t: 'counter', x: 6, y: 23, w: 5 }, { t: 'fridge', x: 1, y: 23 }, { t: 'table', x: 8, y: 21 },
  { t: 'bed', x: 14, y: 21, w: 2, h: 3, head: 's', blanket: 0x5c6b3a },
  { t: 'nightstand', x: 16, y: 23, lamp: 3 },
  { t: 'wardrobe', x: 12, y: 15, w: 2 },
  { t: 'dresser', x: 17, y: 15, h: 2 },
  // Apt 4
  { t: 'bed', x: 20, y: 15, w: 2, h: 3, head: 'n', blanket: 0x6a4a7a },
  { t: 'nightstand', x: 22, y: 15, lamp: 4 },
  { t: 'wardrobe', x: 19, y: 22, h: 2 },
  { t: 'dresser', x: 23, y: 23 },
  { t: 'couch', x: 25, y: 19, w: 3, face: 'n', color: 0x8a7a5a },
  { t: 'display', x: 34, y: 15, w: 2 },
  { t: 'tv', x: 35, y: 17, h: 2, face: 'w' },
  { t: 'coffee', x: 27, y: 16 },
  { t: 'shelf', x: 31, y: 15, w: 2 },
  { t: 'counter', x: 25, y: 23, w: 4 }, { t: 'fridge', x: 35, y: 23 }, { t: 'island', x: 32, y: 22, w: 2 },
  // Hallway
  { t: 'plant', x: 5, y: 13, fern: true }, { t: 'plant', x: 20, y: 11 },
];

// Surface height of each furniture type, for placing loot on top.
export const SURFACE = { nightstand: 0.56, wardrobe: 2.0, dresser: 0.9, couch: 0.45, tv: 0.47, counter: 0.92, fridge: 1.8, table: 0.75, coffee: 0.4, shelf: 1.0, desk: 0.75, display: 0.82, island: 0.92, plant: 0.4, bed: 0.5 };

export const LOOT = [
  { name: 'Wallet', value: 120, kg: 0.2, x: 4, y: 1, shape: 'wallet' },
  { name: 'Laptop', value: 600, kg: 2.5, x: 11, y: 1, shape: 'laptop' },
  { name: 'Cash jar', value: 220, kg: 0.6, x: 16, y: 1, shape: 'jar' },
  { name: 'Game console', value: 350, kg: 3, x: 17, y: 6, shape: 'console' },
  { name: 'Wristwatch', value: 400, kg: 0.1, x: 1, y: 7, shape: 'watch' },

  { name: 'Phone', value: 300, kg: 0.2, x: 35, y: 1, shape: 'phone' },
  { name: 'Jewellery box', value: 950, kg: 1, x: 35, y: 7, shape: 'jewel' },
  { name: 'Camera', value: 750, kg: 1.2, x: 26, y: 9, shape: 'camera' },
  { name: 'Tablet', value: 450, kg: 0.6, x: 21, y: 7, shape: 'tablet' },
  { name: 'Guitar', value: 500, kg: 4, x: 28, y: 9, shape: 'guitar' },

  { name: 'Vinyl records', value: 250, kg: 2, x: 10, y: 15, shape: 'records' },
  { name: 'Old whisky', value: 180, kg: 1.5, x: 9, y: 23, shape: 'bottle' },
  { name: 'Headphones', value: 300, kg: 0.4, x: 8, y: 21, shape: 'headphones' },
  { name: 'Gold chain', value: 650, kg: 0.1, x: 17, y: 15, shape: 'chain' },
  { name: 'Wallet', value: 90, kg: 0.2, x: 16, y: 23, shape: 'wallet' },

  { name: 'Golden egg', value: 3000, kg: 1.5, x: 34, y: 15, shape: 'egg' },
  { name: 'Watch collection', value: 1800, kg: 0.5, x: 23, y: 23, shape: 'jewel' },
  { name: 'Laptop', value: 800, kg: 2.5, x: 32, y: 22, shape: 'laptop' },
  { name: 'Cash envelope', value: 500, kg: 0.1, x: 22, y: 15, shape: 'wallet' },
  { name: 'Bronze statue', value: 700, kg: 3, x: 31, y: 15, shape: 'statue' },
];

export const RESIDENTS = [
  { apt: 1, name: 'Gus', model: 'gus', bed: { x: 2, y: 1, w: 2, h: 3, head: 'n' }, exit: [4, 2], sens: 0.6, snores: true, lamp: [4, 1], look: { sex: 'm', skin: 0xd9a27e, hair: 0x5a4632, under: 0x2f4a6b, beard: true } },
  { apt: 2, name: 'Priya', model: 'priya', bed: { x: 33, y: 1, w: 2, h: 3, head: 'n' }, exit: [32, 2], sens: 1.35, snores: false, lamp: [35, 1], look: { sex: 'f', skin: 0xa8714f, hair: 0x14100c, under: 0x6b4a8a, top: 0xc9b6d9 } },
  { apt: 3, name: 'Mr. Okafor', model: 'okafor', bed: { x: 14, y: 21, w: 2, h: 3, head: 's' }, exit: [16, 22], sens: 1.0, snores: true, lamp: [16, 23], look: { sex: 'm', skin: 0x6b4430, hair: 0x120d0a, under: 0x8a2f2f } },
  { apt: 4, name: 'Vera', model: 'vera', bed: { x: 20, y: 15, w: 2, h: 3, head: 'n' }, exit: [22, 16], sens: 0.85, snores: true, lamp: [22, 15], look: { sex: 'f', skin: 0xf0c8a8, hair: 0xc9a24a, under: 0x3a5a4a, top: 0xe8e2d0, eyes: 0x3a6a8a } },
];

export const WINDOWS = [[5, 0], [14, 0], [22, 0], [31, 0], [6, 24], [15, 24], [21, 24], [29, 24], [33, 24]];
export const HALL_LIGHTS = [[8, 12], [18, 12], [28, 12]];
export const CAT_START = [29, 18];
export const START = { x: 2.2, z: 12, yaw: -Math.PI / 2 };
