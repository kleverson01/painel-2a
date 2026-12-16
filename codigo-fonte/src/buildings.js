// Prédios da maquete, inspirados no complexo fabril: alvenaria branca, telhado colonial,
// galpões com lanternim, laboratórios com casa de máquinas, ferrovia e terra vermelha.
import * as THREE from 'three';
import { mat } from './figure.js';

export const C = {
  wall: '#f1efe8', wall2: '#e9e6dc', wall3: '#e3e7e6', tile: '#c4643a', tile2: '#b4552f', tile3: '#cf7446',
  shed: '#a9adab', shed2: '#c4c7c4', glass: '#5e7f8e', glass2: '#46677a', frame: '#3e4c52',
  conc: '#bfc3bd', steel: '#6f7b82', tarp: '#2a78d6', earth: '#c9b48c', paving: '#d4d0c4', asphalt: '#4d5a60',
  red: '#b9562e', red2: '#a64a27', red3: '#c8693d', leaf: '#3f7a3a', leaf2: '#4f8a44', leaf3: '#5f9a4c', trunk: '#6d5038',
  grass: '#a4b37f',
};

export function bx(g, w, h, d, c, x, y, z, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
  m.position.set(x, y + h / 2, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m);
  return m;
}
export function cyl(g, rt, rb, h, c, x, y, z, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(c));
  m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
  return m;
}
export function hash(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; }

// Telhado de quatro águas (inset = d/2) ou de duas águas (inset = 0), com beiral.
const roofCache = new Map();
export function roof(g, w, d, h, color, x, y, z, hip = true, eave = 0.35) {
  const key = `${w},${d},${h},${hip},${eave}`;
  let geo = roofCache.get(key);
  if (!geo) {
    const W = w / 2 + eave, D = d / 2 + eave, r = hip ? Math.max(0, W - D) : W;
    const A = [-W, 0, -D], B = [W, 0, -D], Cc = [W, 0, D], Dd = [-W, 0, D], R1 = [-r, h, 0], R2 = [r, h, 0];
    const tris = [Dd, Cc, R2, Dd, R2, R1, B, A, R1, B, R1, R2, A, Dd, R1, Cc, B, R2];
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    roofCache.set(key, geo);
  }
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m);
  return m;
}
function windows(g, x0, x1, y, z, n, w = 0.8, h = 0.85, c = C.glass) {
  for (let i = 0; i < n; i++) bx(g, w, h, 0.06, c, x0 + ((x1 - x0) * (i + 0.5)) / n, y, z, false);
}
function hvac(g, x, y, z) {
  bx(g, 1.1, 0.6, 0.8, '#d9dcd9', x, y, z);
  cyl(g, 0.28, 0.28, 0.06, '#5b666b', x, y + 0.6, z, 14);
}

export function scaffold(g, x, z, w, h) {
  for (let i = 0; i <= 3; i++) for (const dz of [0, 1.1]) bx(g, 0.1, h, 0.1, C.steel, x + (w * i) / 3, 0, z + dz);
  for (let y = 1.3; y < h; y += 1.5) {
    bx(g, w + 0.1, 0.1, 0.1, C.steel, x + w / 2, y, z);
    bx(g, w, 0.08, 1.05, '#c6a26a', x + w / 2, y, z + 0.55);
  }
}
export function crane(g, x, z, h, parts) {
  bx(g, 1.2, 0.3, 1.2, C.conc, x, 0, z);
  bx(g, 0.34, h, 0.34, '#eda100', x, 0.3, z);
  const top = new THREE.Group(); top.position.set(x, h + 0.3, z); g.add(top);
  bx(top, 8.6, 0.24, 0.24, '#eda100', 2.2, 0, 0);
  bx(top, 1.1, 0.7, 0.7, C.conc, -1.6, -0.4, 0);
  bx(top, 0.05, 2.1, 0.05, C.steel, 4.4, -2.0, 0, false);
  bx(top, 0.7, 0.14, 0.7, '#c6a26a', 4.4, -2.1, 0);
  parts.push(top);
}
export function props(g, kind, x, z) {
  if (kind === 0) { for (let y = 0; y < 3; y++) for (let i = 0; i < 3; i++) bx(g, 0.5, 0.26, 0.9, '#b9603c', x + i * 0.55, y * 0.28, z); }
  else if (kind === 1) { const m = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.9, 9), mat('#dcc48c')); m.position.set(x, 0.45, z); m.castShadow = true; g.add(m); }
  else if (kind === 2) { for (let i = 0; i < 3; i++) cyl(g, 0.26, 0.26, 0.48, ['#1baf7a', '#fafaf5', '#eb6834'][i], x + i * 0.6, 0, z, 10); }
  else { for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 8), mat(i % 2 ? '#e8e8e2' : C.steel)); m.rotation.z = Math.PI / 2; m.position.set(x, 0.12 + (i > 2 ? 0.2 : 0), z + (i % 3) * 0.24); m.castShadow = true; g.add(m); } }
}

// Árvore de copa larga (como as mangueiras e fícus do complexo) e palmeira.
export function bigTree(g, x, z, s = 1, seed = 0) {
  cyl(g, 0.22 * s, 0.32 * s, 1.6 * s, C.trunk, x, 0, z, 7);
  const greens = [C.leaf, C.leaf2, C.leaf3];
  const blobs = [[0, 2.5, 0, 1.45], [0.95, 2.2, 0.3, 1.05], [-0.9, 2.25, -0.2, 1.1], [0.2, 2.15, -0.95, 1.0], [-0.3, 3.1, 0.35, 0.95]];
  blobs.forEach(([bx_, by, bz, r], i) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), mat(greens[(i + seed) % 3]));
    m.position.set(x + bx_ * s, by * s, z + bz * s); m.castShadow = true; m.receiveShadow = true; g.add(m);
  });
}
export function palm(g, x, z, s = 1) {
  const t = cyl(g, 0.11 * s, 0.16 * s, 3.4 * s, '#8b7a5e', x, 0, z, 6); t.rotation.z = 0.06;
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.34 * s, 0.05, 1.7 * s), mat(i % 2 ? C.leaf2 : C.leaf3));
    const a = (i / 7) * Math.PI * 2;
    leaf.position.set(x + Math.sin(a) * 0.7 * s, 3.3 * s, z + Math.cos(a) * 0.7 * s);
    leaf.rotation.set(0.5 * Math.cos(a), a, -0.5 * Math.sin(a) * 0);
    leaf.rotation.order = 'YXZ'; leaf.rotation.y = a; leaf.rotation.x = 0.55;
    leaf.castShadow = true; g.add(leaf);
  }
}
export function truck(g, x, z, rot = 0) {
  const t = new THREE.Group(); t.position.set(x, 0, z); t.rotation.y = rot; g.add(t);
  bx(t, 1.7, 2.0, 3.6, '#f5f5f2', 0, 0.45, -0.6);       // baú refrigerado
  bx(t, 1.6, 1.3, 1.3, '#f5f5f2', 0, 0.45, 1.85);       // cabine
  bx(t, 1.5, 0.5, 0.06, '#3b4c55', 0, 1.2, 2.51, false); // para-brisa
  bx(t, 0.7, 0.35, 0.5, '#9aa2a4', 0, 2.45, -2.2);       // aparelho de frio
  for (const [wx, wz] of [[-0.8, 1.7], [0.8, 1.7], [-0.8, -1.4], [0.8, -1.4]]) { const w = cyl(t, 0.36, 0.36, 0.3, '#262c2f', wx, 0.21, wz, 10); w.rotation.z = Math.PI / 2; w.position.y = 0.36; }
}
export function waterTower(g, x, z) {
  cyl(g, 0.45, 0.6, 8.5, '#eeeeea', x, 0, z, 14);
  cyl(g, 1.5, 1.2, 2.6, '#f4f4f0', x, 8.5, z, 18);
  cyl(g, 1.55, 1.55, 0.25, '#d8d8d2', x, 11.1, z, 18);
}
export function chimney(g, x, z) {
  bx(g, 2.4, 1.6, 2.4, C.wall, x, 0, z);
  cyl(g, 0.55, 0.85, 15, '#f2f2ee', x, 1.6, z, 14);
  cyl(g, 0.6, 0.6, 0.5, '#c4643a', x, 14.2, z, 14);
}

// Cada modelo ocupa a metade de trás do lote (z de -6.2 a -1.2) e larga a frente livre para a equipe.
const ZB = -3.8;
function colonial(g, h) {
  const stories = h % 2 ? 2 : 1, H = stories * 2.5;
  bx(g, 10, H, 4.6, C.wall, 0, 0, ZB);
  bx(g, 10.1, 0.25, 4.7, '#d9d5c8', 0, 0, ZB, false);               // barrado
  for (let s = 0; s < stories; s++) windows(g, -4.6, 4.6, 0.9 + s * 2.5, ZB + 2.32, 6, 0.85, 1.0);
  bx(g, 1.3, 1.9, 0.08, '#6a4a34', 0, 0, ZB + 2.33, false);          // porta
  bx(g, 3.2, 0.12, 1.1, C.tile2, 0, 2.15, ZB + 2.8);                  // marquise
  roof(g, 10, 4.6, 1.7, [C.tile, C.tile2, C.tile3][h % 3], 0, H, ZB, true);
}
function casario(g, h) {
  for (const [dz, len] of [[-1.15, 10.4], [1.3, 7.8]]) {
    const x = dz > 0 ? -1.2 : 0;
    bx(g, len, 2.1, 1.9, C.wall, x, 0, ZB + dz);
    windows(g, x - len / 2 + 0.4, x + len / 2 - 0.4, 0.8, ZB + dz + 0.97, Math.round(len / 1.6), 0.6, 0.8);
    roof(g, len, 1.9, 1.05, h % 2 ? C.tile : C.tile3, x, 2.1, ZB + dz, false, 0.3);
  }
  bx(g, 1.4, 2.1, 1.9, C.wall2, 4.2, 0, ZB + 1.3);                    // anexo
  roof(g, 1.4, 1.9, 0.8, C.tile2, 4.2, 2.1, ZB + 1.3, true, 0.25);
}
function laboratorio(g, h) {
  const floors = 2 + (h % 2), H = floors * 2.3;
  const w = h % 3 === 2 ? 10.2 : 9.4;
  bx(g, w, H, 4.8, h % 3 === 1 ? C.wall3 : C.wall, 0, 0, ZB);
  for (let f = 0; f < floors; f++) bx(g, w - 0.8, 0.85, 0.06, C.glass2, 0, 0.75 + f * 2.3, ZB + 2.42, false);  // janela em fita
  bx(g, w + 0.2, 0.3, 5, '#e2e2dc', 0, H, ZB);                                                                 // platibanda
  if (h % 2 === 0) for (let i = 0; i < 6; i++) bx(g, 0.18, H - 0.3, 0.5, '#7e9aa8', -w / 2 + 0.9 + i * ((w - 1.8) / 5), 0.15, ZB + 2.6); // brises
  bx(g, 2.2, 1.7, 2.2, C.wall2, -w / 2 + 1.6, H, ZB - 0.8);                                                   // casa de máquinas
  hvac(g, 0.6, H + 0.3, ZB - 0.9); hvac(g, 2.1, H + 0.3, ZB - 0.9); hvac(g, 3.6, H + 0.3, ZB + 0.6);
  for (let i = 0; i < 3; i++) cyl(g, 0.16, 0.16, 1.6, '#b8bcb8', 1 + i * 1.1, H + 0.3, ZB + 1.6, 8);           // exaustores
}
function galpao(g, h) {
  const W = 11.4, D = 5.6, H = 3.6;
  bx(g, W, H, D, C.shed2, 0, 0, ZB - 0.2);
  roof(g, W, D, 1.0, C.shed, 0, H, ZB - 0.2, false, 0.4);
  for (const dz of [-1.4, 1.4]) bx(g, W - 0.6, 0.32, 0.55, '#e7ebea', 0, H + 0.45, ZB - 0.2 + dz, true); // lanternins
  for (const x of [-3.2, 0.3, 3.8]) bx(g, 2.4, 2.6, 0.08, x === 0.3 ? C.tarp : '#7c878b', x, 0, ZB - 0.2 + D / 2 + 0.02, false);
  for (let i = 0; i < 4; i++) bx(g, 2.3, 0.05, 0.1, '#1c5ca6', 0.3, 0.5 + i * 0.55, ZB - 0.2 + D / 2 + 0.06, false);
  if (h % 2) bx(g, 1.4, 1.2, 0.6, '#c23b35', 5.2, 0, ZB + 3.2);
}
function conteineres(g, h) {
  const colors = ['#f2f2ee', '#2f6f9e', '#e9e9e4', '#c45a2f', '#f2f2ee', '#3d7a5a'];
  let k = h;
  for (let i = 0; i < 4; i++) for (let lvl = 0; lvl < (i === 3 ? 1 : 2); lvl++) {
    const c = bx(g, 2.3, 1.25, 4.4, colors[k++ % colors.length], -3.9 + i * 2.45, lvl * 1.27, ZB);
    c.castShadow = true;
    bx(g, 2.32, 0.08, 4.42, '#9aa2a4', -3.9 + i * 2.45, lvl * 1.27 + 1.18, ZB, false);
  }
  bx(g, 0.9, 0.6, 0.5, '#d4d6d4', 3.45, 0.7, ZB + 2.35);                  // ar-condicionado
  for (let s = 0; s < 6; s++) bx(g, 1, 0.12, 0.4, C.steel, 2.6, s * 0.22, ZB + 2.6 + s * 0.2 * 0); // escada
}
function areaVerde(g, h) {
  bx(g, 12.2, 0.05, 12.2, '#8fb36a', 0, 0.12, 0, false);
  bx(g, 1.4, 0.06, 12.2, '#d9cfb5', 1.8, 0.14, 0, false);                   // caminho
  bigTree(g, -3.6, -3.6, 1.05, h); bigTree(g, 4.4, -3.9, 0.85, h + 1); palm(g, -4.8, 1.6, 0.9);
  for (const z of [-1.2, 2.2]) { bx(g, 1.6, 0.12, 0.5, '#8a6a4a', 3.5, 0.45, z); bx(g, 0.1, 0.45, 0.4, C.steel, 2.9, 0, z); bx(g, 0.1, 0.45, 0.4, C.steel, 4.1, 0, z); }
  for (let i = 0; i < 4; i++) for (const x of [-1.6, 1.6]) bx(g, 0.18, 2.4, 0.18, '#8a6a4a', x, 0, -5 + i * 1.2); // pergolado
  for (let i = 0; i < 6; i++) bx(g, 3.6, 0.12, 0.16, '#8a6a4a', 0, 2.4, -5.3 + i * 0.75);
}
function divisa(g, h) {
  bx(g, 12.6, 2.2, 0.35, '#d8d5cc', 0, 0, -5.9);
  for (let i = 0; i <= 6; i++) bx(g, 0.45, 2.4, 0.5, '#cbc7bc', -6.2 + i * 2.07, 0, -5.9);
  bx(g, 12.7, 0.12, 0.45, '#b9b5aa', 0, 2.2, -5.9, false);
  bx(g, 2.4, 2.3, 2.2, C.wall, -3.8, 0, -3.2);                               // guarita
  windows(g, -4.6, -3, 1.0, -2.08, 2, 0.6, 0.7);
  roof(g, 2.4, 2.2, 0.9, C.tile, -3.8, 2.3, -3.2, true, 0.3);
  for (let i = 0; i < 5; i++) bx(g, 0.55, 0.4, 0.9, '#b6b0a2', 1.5 + (i % 3) * 0.6, Math.floor(i / 3) * 0.42, -3.6); // blocos
  bx(g, 3.2, 0.06, 0.06, '#e34948', 3.8, 1.0, -2.6, false);                  // fita zebrada
}
function obra(g, h, spin) {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) bx(g, 0.5, 6.6, 0.5, C.conc, -3.6 + i * 3.6, 0, ZB - 1.6 + j * 3.2);
  for (let y = 0; y < 2; y++) bx(g, 8.4, 0.3, 4.2, y ? C.conc : '#ccd0ca', 0, 3.1 + y * 3.1, ZB);
  crane(g, 5.3, ZB + 1, 8.2, spin);
  props(g, 0, -4.8, -0.4); props(g, 1, -1.8, -0.3);
}

const BUILD = { colonial, casario, laboratorio, galpao, conteineres, area_verde: areaVerde, divisa };
export function buildStructure(front, model, spin) {
  const g = new THREE.Group();
  const h = hash(front.name);
  if (model === 'obra') { obra(g, h, spin); return g; }
  BUILD[model](g, h);
  // Sinais da adequação em andamento
  if (front.type === 'adequacao' && ['colonial', 'laboratorio', 'casario', 'galpao'].includes(model)) {
    const v = h % 3, top = model === 'laboratorio' ? 5.2 : model === 'casario' ? 2.6 : 3.4;
    if (v === 0) scaffold(g, -4.6, ZB + 2.55, 5.2, top);
    else if (v === 1) { bx(g, 5.4, top - 0.4, 0.06, C.tarp, 2, 0, ZB + 2.75); scaffold(g, -0.8, ZB + 2.85, 5.6, top - 0.2); }
    else scaffold(g, 0.4, ZB + 2.55, 4.6, top);
  }
  if (!['area_verde', 'obra'].includes(model)) { props(g, h % 4, -4.7, -0.5); props(g, (h + 2) % 4, 3.0, -0.4); }
  return g;
}

// Trem de minério passando na ferrovia ao fundo da cena.
export class Train {
  constructor(parent, z, xMin, xMax) {
    this.g = new THREE.Group(); parent.add(this.g);
    this.z = z; this.xMin = xMin; this.xMax = xMax; this.cars = [];
    const loco = new THREE.Group();
    bx(loco, 4.6, 1.9, 1.7, '#24505f', 0, 0.45, 0); bx(loco, 1.4, 0.7, 1.75, '#24505f', 1.4, 2.35, 0);
    bx(loco, 4.62, 0.22, 1.72, '#ffb000', 0, 1.1, 0, false); bx(loco, 0.06, 0.5, 1.2, '#cfe3ea', 2.1, 2.5, 0, false);
    this.cars.push({ obj: loco, len: 4.8 });
    for (let i = 0; i < 9; i++) {
      const w = new THREE.Group();
      bx(w, 3.4, 1.3, 1.6, i % 3 ? '#7d4a32' : '#6c3f2b', 0, 0.45, 0);
      const ore = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 3.2, 3, 1), mat('#a8432a')); ore.rotation.z = Math.PI / 2; ore.rotation.x = Math.PI / 6; ore.rotation.order = 'ZXY'; ore.scale.set(1, 1, 0.5); ore.position.y = 1.75; w.add(ore);
      this.cars.push({ obj: w, len: 3.6 });
    }
    for (const c of this.cars) {
      for (const dx of [-c.len / 2 + 0.7, c.len / 2 - 0.7]) for (const dz of [-0.6, 0.6]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.2, 10), mat('#2b2f31')); wh.rotation.x = Math.PI / 2; wh.position.set(dx, 0.36, dz); c.obj.add(wh); }
      this.g.add(c.obj);
    }
    this.total = this.cars.reduce((a, c) => a + c.len + 0.3, 0);
    this.x = xMin - 20; this.wait = 6; this.speed = 7;
    this.place();
  }
  place() {
    let x = this.x;
    for (const c of this.cars) {
      c.obj.position.set(x, 0.32, this.z);
      c.obj.visible = x - c.len / 2 > this.xMin && x + c.len / 2 < this.xMax;
      x -= c.len + 0.3;
    }
  }
  update(dt) {
    if (this.wait > 0) { this.wait -= dt; if (this.wait <= 0) this.x = this.xMin; else return; }
    this.x += this.speed * dt;
    if (this.x - this.total > this.xMax) { this.wait = 28 + Math.random() * 20; this.x = this.xMin - 20; }
    this.place();
  }
}
