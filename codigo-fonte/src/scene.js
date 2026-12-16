// A maquete 3D do canteiro: terreno, frentes, bonecos, sol da semana, arrastar e soltar.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ROLE, ROLES } from './data.js';
import { buildFigure, poseIdle, poseWalk, poseWork, poseWave, poseCarried, mat } from './figure.js';
import { C, bx, cyl, roof, props, bigTree, palm, truck, waterTower, chimney, buildStructure, Train, hash } from './buildings.js';
import { resolveModel } from './data.js';

const COL = 14.6, PLOT = 13, ROW_Z = [-13, 4], ROAD_Z = [-4.5, 12.5], ROAD_W = 4;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const SKY = [
  { top: '#6d9ac4', bottom: '#fbd9b5', sun: '#ffd0a0', sunI: 2.5, hemi: 1.45, angle: 0.2 },
  { top: '#62a9d9', bottom: '#d9edf2', sun: '#fff0d8', sunI: 2.8, hemi: 1.6, angle: 0.36 },
  { top: '#4a9edb', bottom: '#d3ebf7', sun: '#ffffff', sunI: 3.0, hemi: 1.7, angle: 0.5 },
  { top: '#70a8d4', bottom: '#f3e6c6', sun: '#ffeccb', sunI: 2.8, hemi: 1.55, angle: 0.65 },
  { top: '#5a709f', bottom: '#f8bd8d', sun: '#ffbe85', sunI: 2.5, hemi: 1.35, angle: 0.8 },
];

const EARTH = '#c9b48c', TAPUME = '#24505f';
const LBL_W = 600, LBL_H = 170;
function fitText(x, text, maxW, weight, max, min, family = '"Barlow Condensed", sans-serif') {
  let size = max;
  for (; size > min; size -= 2) { x.font = `${weight} ${size}px ${family}`; if (x.measureText(text).width <= maxW) return text; }
  x.font = `${weight} ${min}px ${family}`;
  let t = text;
  while (t.length > 1 && x.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return t === text ? t : `${t.trimEnd()}…`;
}
function drawLabel(c, front, count, hot) {
  const x = c.getContext('2d');
  x.clearRect(0, 0, LBL_W, LBL_H);
  x.fillStyle = hot ? '#ffb000' : '#ffffff';
  x.strokeStyle = '#17303a'; x.lineWidth = 6;
  x.beginPath(); x.roundRect(4, 4, LBL_W - 8, LBL_H - 8, 16); x.fill(); x.stroke();
  const boxW = 108, textW = LBL_W - boxW - 52;
  x.fillStyle = '#17303a'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
  const name = fitText(x, front.name, textW, 600, 66, 40);
  x.fillText(name, 26, 80);
  const mgr = front.manager ? `Gestor: ${front.manager}` : 'Gestor: a definir';
  x.fillStyle = front.manager ? '#33505b' : '#7b8a8f';
  const line2 = fitText(x, mgr, textW, front.manager ? 500 : 400, 38, 28, front.manager ? 'Barlow, sans-serif' : 'Barlow, sans-serif');
  if (!front.manager) x.font = x.font.replace(/^(\d+)/, 'italic $1');
  x.fillText(line2, 27, 136);
  x.fillStyle = count ? '#17303a' : '#c9d0cd';
  x.beginPath(); x.roundRect(LBL_W - boxW - 14, 14, boxW, LBL_H - 28, 10); x.fill();
  x.fillStyle = count ? '#ffffff' : '#17303a';
  x.font = '700 76px "Barlow Condensed", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(String(count), LBL_W - boxW / 2 - 14, LBL_H / 2 + 4);
}
function siglaTexture(role) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#17303a';
  x.beginPath(); x.roundRect(4, 4, 120, 56, 14); x.fill();
  x.fillStyle = '#fff'; x.font = '700 42px "Barlow Condensed", sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(role, 64, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class SiteScene {
  constructor(canvas, handlers) {
    this.canvas = canvas; this.h = handlers;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 1, 800);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, maxPolarAngle: 1.36, minPolarAngle: 0.25, screenSpacePanning: false, zoomSpeed: 0.8, rotateSpeed: 0.6 });
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    this.hemi = new THREE.HemisphereLight('#ffffff', '#a59a82', 1.6); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.8); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -80, right: 80, top: 60, bottom: -60, near: 10, far: 280 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.base = new THREE.Group(); this.scene.add(this.base);
    this.plotsGroup = new THREE.Group(); this.scene.add(this.plotsGroup);
    this.agentsGroup = new THREE.Group(); this.scene.add(this.agentsGroup);
    this.plots = new Map(); this.agents = new Map(); this.spin = []; this.layoutKey = '';
    this.towers = false; this.clock = new THREE.Clock(); this.time = 0;
    this.ray = new THREE.Raycaster(); this.ptr = new THREE.Vector2();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.drag = null; this.hover = null; this.fly = null; this.running = false; this.selected = null;
    this.selRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 28), new THREE.MeshBasicMaterial({ color: '#ffb000', side: THREE.DoubleSide }));
    this.selRing.rotation.x = -Math.PI / 2; this.selRing.visible = false; this.scene.add(this.selRing);
    this.siglaTex = Object.fromEntries(ROLES.map((r) => [r.key, siglaTexture(r.key)]));
    this.dayState = { from: 2, to: 2, t: 1 };
    this.applySky(2);
    this.bindPointer();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement);
    this.resize();
  }

  // ---- Terreno -------------------------------------------------------------
  buildBase(cols) {
    this.base.clear(); this.train = null;
    const g = this.base;
    const totalW = cols * COL;
    const yardW = 13.5;
    const x0 = -(totalW + yardW + ROAD_W) / 2;
    this.layout = { cols, x0, connX: x0 + yardW + ROAD_W / 2, plotsX: x0 + yardW + ROAD_W + COL / 2, yardX: x0 + yardW / 2 };
    const W = totalW + yardW + ROAD_W + 4, D = 43;
    const cx = x0 + (totalW + yardW + ROAD_W) / 2;
    const zF = -1 + D / 2, zB = -1 - D / 2;          // limites do campus
    const BACK = 10, FRONT = 11;                     // faixas de entorno: fundos e ferrovia
    const zMin = zB - BACK, zMax = zF + FRONT, depth = zMax - zMin, zc = (zMin + zMax) / 2;
    const xL = cx - W / 2, xR = cx + W / 2;
    bx(g, W, 3, depth, '#7a4e33', cx, -3.05, zc).castShadow = false;           // solo vermelho no corte da maquete
    bx(g, W, 0.05, D, C.grass, cx, -0.05, -1, false);
    // Vias do campus
    for (const z of ROAD_Z) bx(g, totalW + ROAD_W + 2, 0.06, ROAD_W, C.asphalt, this.layout.connX + (totalW + ROAD_W + 2) / 2 - ROAD_W / 2, 0, z, false);
    bx(g, ROAD_W, 0.06, ROAD_Z[1] - ROAD_Z[0] + ROAD_W + 12, C.asphalt, this.layout.connX, 0, (ROAD_Z[0] + ROAD_Z[1]) / 2 - 6, false);
    for (const z of ROAD_Z) for (let i = 0; i < cols * 3; i++) bx(g, 2, 0.02, 0.16, '#e6e4d6', this.layout.connX + 4 + i * (COL / 3), 0.06, z, false);
    // Pátio 2A
    const yx = this.layout.yardX;
    bx(g, yardW - 1, 0.1, 30, '#d3cdbb', yx, 0, -4, false);
    bx(g, 10.5, 3, 3.4, '#17303a', yx, 0.1, -15);
    bx(g, 10.8, 0.2, 3.7, '#f4f4ee', yx, 3.1, -15);
    for (let i = 0; i < 3; i++) bx(g, 1.3, 1, 0.06, '#8ec0d1', yx - 3 + i * 3, 1.2, -13.28, false);
    props(g, 0, yx - 5.2, -10.8); props(g, 3, yx + 3.6, -10.6);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.8, 8), mat('#eb6834')); m.position.set(yx - 5.8 + i * 3.8, 0.5, 9.2); m.castShadow = true; g.add(m); }
    const sign = document.createElement('canvas'); sign.width = 600; sign.height = 150;
    const sx = sign.getContext('2d'); sx.fillStyle = '#ffb000'; sx.fillRect(0, 0, 600, 150);
    sx.fillStyle = '#17303a'; sx.font = '700 88px "Barlow Condensed", sans-serif'; sx.textBaseline = 'middle'; sx.textAlign = 'center'; sx.fillText('2A Engenharia', 300, 82);
    const st = new THREE.CanvasTexture(sign); st.colorSpace = THREE.SRGBColorSpace;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.75), new THREE.MeshBasicMaterial({ map: st }));
    pl.position.set(yx, 4.5, -13.2); g.add(pl);
    bx(g, 0.2, 1.3, 0.2, C.steel, yx - 3, 3.2, -13.3); bx(g, 0.2, 1.3, 0.2, C.steel, yx + 3, 3.2, -13.3);
    this.yard = { x: yx, z: -4, w: yardW - 1, d: 30 };

    // Fundos: estacionamento com caminhões, casario de telhado colonial, caixa d'água e chaminé
    bx(g, W, 0.05, BACK, '#b7b28f', cx, -0.05, zB - BACK / 2, false);
    bx(g, 22, 0.07, 6.5, '#8a9196', xL + 13, 0, zB - 4.2, false);
    for (let i = 0; i < 6; i++) bx(g, 0.12, 0.02, 4.6, '#e6e4d6', xL + 4 + i * 3.4, 0.08, zB - 4.2, false);
    truck(g, xL + 5.7, zB - 4.2, Math.PI); truck(g, xL + 9.1, zB - 4.2, Math.PI); truck(g, xL + 15.9, zB - 4.2, Math.PI);
    chimney(g, xL + 26.5, zB - 5);
    const rowStart = xL + 31, rowEnd = xR - 12;
    let k = 0;
    for (let x = rowStart; x < rowEnd; x += 8.6, k++) {
      const len = 7.2, z = zB - 3.2 - (k % 2) * 3.4;
      bx(g, len, 2.2, 2.6, C.wall, x + len / 2, 0, z);
      roof(g, len, 2.6, 1.2, [C.tile, C.tile2, C.tile3][k % 3], x + len / 2, 2.2, z, true, 0.35);
      if (k % 2 === 0) bigTree(g, x + len + 0.7, zB - 7.8, 0.75, k);
    }
    waterTower(g, xR - 6, zB - 5.2);
    bigTree(g, xR - 2.6, zB - 2.2, 0.8, 1);
    // Árvores grandes e palmeiras dentro do campus, nas bordas
    bigTree(g, xL + 2.4, zB + 2.6, 1.0, 0); palm(g, xL + 1.6, zB + 7.5, 0.9);
    for (let i = 0; i < cols; i++) {
      const tx = this.layout.plotsX + i * COL + COL / 2 - 0.2;
      if (i < cols - 1) (i % 2 ? palm : bigTree)(g, tx, zB + 1.5, 0.62, i);
    }
    // Muro de divisa, faixa de terra vermelha e a ferrovia
    const wallZ = zF + 1.2;
    bx(g, W, 1.5, 0.3, '#d9d6cc', cx, 0, wallZ);
    for (let x = xL + 0.3; x < xR; x += 3.2) bx(g, 0.4, 1.7, 0.42, '#cbc7bc', x, 0, wallZ);
    for (let i = 0; i < cols + 1; i++) bigTree(g, xL + 6 + i * (W - 10) / cols, zF - 0.6, 0.6 + (i % 3) * 0.08, i);
    bx(g, W, 0.06, FRONT - 1.4, C.red, cx, -0.06, zF + 1.4 + (FRONT - 1.4) / 2, false);
    const railZ = zF + 6.4; this.railZ = railZ;
    for (let i = 0; i < 18; i++) { const px = xL + 3 + ((i * 37) % 97) / 97 * (W - 6), pz = zF + 2.2 + ((i * 53) % 29) / 29 * (FRONT - 3); if (Math.abs(pz - railZ) > 1.8) bx(g, 1.6 + (i % 3), 0.04, 1.1 + (i % 2), i % 2 ? C.red2 : C.red3, px, 0, pz, false); }
    bx(g, W, 0.16, 2.6, '#8f8577', cx, 0, railZ, false);
    for (let x = xL + 0.4; x < xR - 0.2; x += 0.9) bx(g, 0.22, 0.08, 2.0, '#5f4d3d', x, 0.16, railZ, false);
    for (const dz of [-0.62, 0.62]) bx(g, W, 0.12, 0.1, '#7d868a', cx, 0.24, railZ + dz, false);
    for (let i = 0; i < 9; i++) { const tx = xL + 5 + i * (W - 10) / 8; bigTree(g, tx + (i % 2) * 2, railZ + 3.1 + (i % 2) * 0.6, 0.45 + (i % 3) * 0.08, i); }
    // Bocas de túnel nas extremidades
    for (const [x, dir] of [[xL + 2.2, 1], [xR - 2.2, -1]]) {
      bx(g, 4.4, 4.2, 6.2, '#9a5a35', x, 0, railZ);
      bx(g, 0.1, 2.9, 2.6, '#1d1f20', x + dir * 2.21, 0, railZ, false);
      bx(g, 4.5, 0.3, 6.3, '#7f9a55', x, 4.2, railZ, false);
    }
    this.train = new Train(g, railZ, xL + 4.5, xR - 4.5);
    this.centerX = cx; this.worldW = W; this.worldD = D;
    this.frame = { cx, zMin: zB - 3, zMax: zF + 6, W };
  }
  plotPos(i, n) {
    const cols = this.layout.cols;
    const top = Math.ceil(n / 2);
    const row = i < top ? 0 : 1;
    const col = row === 0 ? i : i - top;
    return { x: this.layout.plotsX + col * COL, z: ROW_Z[row], row };
  }
  buildPlots(fronts) {
    this.plotsGroup.clear(); this.plots.clear(); this.spin = [];
    const cols = Math.max(5, Math.ceil(fronts.length / 2));
    this.buildBase(cols);
    fronts.forEach((f, i) => {
      const p = this.plotPos(i, fronts.length);
      const g = new THREE.Group(); g.position.set(p.x, 0, p.z); this.plotsGroup.add(g);
      const model = resolveModel(f);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(PLOT, 0.12, PLOT), mat(model === 'area_verde' ? '#9cbd78' : C.paving)); pad.position.y = 0.06; pad.receiveShadow = true; pad.userData.frontId = f.id; g.add(pad);
      bx(g, PLOT - 1.2, 0.04, 5.6, EARTH, 0, 0.12, 3.2, false);   // canteiro onde a equipe trabalha
      // Tapume em três lados, portão voltado para a via
      const fh = 1.1;
      bx(g, PLOT, fh, 0.14, TAPUME, 0, 0, -PLOT / 2);
      bx(g, 0.14, fh, PLOT, TAPUME, -PLOT / 2, 0, 0);
      bx(g, 0.14, fh, PLOT, TAPUME, PLOT / 2, 0, 0);
      bx(g, PLOT / 2 - 1.6, 0.5, 0.14, TAPUME, -(PLOT / 4 + 0.8), 0, PLOT / 2);
      bx(g, PLOT / 2 - 1.6, 0.5, 0.14, TAPUME, PLOT / 4 + 0.8, 0, PLOT / 2);
      const structure = buildStructure(f, model, this.spin); g.add(structure);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(PLOT - 0.3, PLOT - 0.3), new THREE.MeshBasicMaterial({ color: '#ffb000', transparent: true, opacity: 0, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.15; g.add(glow);
      const canvas = document.createElement('canvas'); canvas.width = LBL_W; canvas.height = LBL_H; drawLabel(canvas, f, 0, false);
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: true }));
      sprite.scale.set(10.8, 10.8 * LBL_H / LBL_W, 1); sprite.position.set(0, 1.7, PLOT / 2 + 2.1); sprite.renderOrder = 10; sprite.userData.frontId = f.id; g.add(sprite);
      const tower = new THREE.Group(); tower.position.set(0, 0, -3.8); tower.visible = false; g.add(tower);
      this.plots.set(f.id, { front: f, group: g, pad, structure, glow, sprite, tex, canvas, tower, x: p.x, z: p.z, row: p.row, count: 0, hot: false, tGrow: 1, sig: '' });
    });
    this.applyTowerMode();
    if (this.selected) this.selRing.visible = false;
  }

  // ---- Sincronização com os dados --------------------------------------------
  sync({ fronts, pros, assignment, instant = false }) {
    const key = fronts.map((f) => `${f.id}:${f.name}:${f.type}:${resolveModel(f)}`).join('|');
    for (const f of fronts) { const pl = this.plots.get(f.id); if (pl) pl.front = f; }
    if (key !== this.layoutKey) { this.layoutKey = key; this.buildPlots(fronts); if (!this.userMoved) this.home(true); instant = true; }
    const known = new Set(pros.map((p) => p.id));
    for (const [id, a] of this.agents) if (!known.has(id)) { this.agentsGroup.remove(a.rig.root); this.agents.delete(id); }
    pros.forEach((p, idx) => {
      if (!this.agents.has(p.id)) {
        const rig = buildFigure(p.role, idx);
        const pick = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 3.4, 8)); pick.position.y = 1.6; pick.visible = false; pick.userData.proId = p.id; rig.root.add(pick);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.siglaTex[p.role], depthTest: false })); sp.scale.set(1.25, 0.62, 1); sp.position.y = 3.5; sp.renderOrder = 5; rig.root.add(sp);
        rig.root.scale.setScalar(1.28);
        this.agentsGroup.add(rig.root);
        const a = { id: p.id, role: p.role, rig, pick, path: [], state: 'idle', delay: 0, wave: 0, place: null, spot: null, facing: 0 };
        this.agents.set(p.id, a);
        const yardSlot = this.slotYard(idx);
        rig.root.position.set(yardSlot.x, 0.12, yardSlot.z);
      }
    });
    // Destino de cada profissional
    const counts = new Map(); const byPlace = new Map();
    pros.forEach((p) => { const f = assignment.get(p.id) || null; const k = f && this.plots.has(f) ? f : '__yard'; if (!byPlace.has(k)) byPlace.set(k, []); byPlace.get(k).push(p); });
    for (const [place, list] of byPlace) {
      list.forEach((p, i) => {
        const a = this.agents.get(p.id);
        const fid = place === '__yard' ? null : place;
        const spot = fid ? this.slotPlot(fid, i, list.length) : this.slotYard(i);
        this.routeAgent(a, fid, spot, instant || reduced());
      });
      if (place !== '__yard') counts.set(place, list);
    }
    for (const [fid, plot] of this.plots) this.setPlotLabel(plot, counts.get(fid)?.length || 0);
    this.lastCounts = counts; this.rebuildTowers();
  }
  setPlotLabel(plot, count, hot = plot.hot) {
    const sig = `${count}|${hot}|${plot.front.name}|${plot.front.manager || ''}`;
    if (plot.sig === sig) return;
    plot.sig = sig; plot.count = count; plot.hot = hot;
    drawLabel(plot.canvas, plot.front, count, hot);
    plot.tex.needsUpdate = true;
  }
  slotPlot(fid, i, n) {
    const p = this.plots.get(fid);
    const perRow = n > 10 ? 6 : 5;
    const gap = n > 15 ? 1.85 : 2.3;
    const row = Math.floor(i / perRow), col = i % perRow;
    const inRow = Math.min(perRow, n - row * perRow);
    return { x: p.x + (col - (inRow - 1) / 2) * gap, z: p.z + 4.9 - row * 2.35 };
  }
  slotYard(i) {
    const y = this.yard;
    const perRow = 5;
    const row = Math.floor(i / perRow), col = i % perRow;
    return { x: y.x + (col - 2) * 2.45, z: y.z + 11.4 - row * 2.7 };
  }
  gateOf(fid) {
    if (!fid) return { x: this.layout.connX - ROAD_W / 2 - 0.4, z: 4, road: null };
    const p = this.plots.get(fid);
    return { x: p.x, z: p.z + PLOT / 2 + 0.2, road: ROAD_Z[p.row], row: p.row };
  }
  routeAgent(a, fid, spot, instant) {
    const same = a.place === fid && a.spot && Math.hypot(a.spot.x - spot.x, a.spot.z - spot.z) < 0.01;
    if (same && a.state !== 'drag') return;
    const pos = a.rig.root.position;
    if (a.state === 'drag') { // solto com o mouse: cai no terreno e vai direto para o posto
      a.spot = spot; a.place = fid; a.placed = true; a.path = [{ x: spot.x, z: spot.z }]; a.state = 'walk'; a.delay = 0; a.speed = 12;
      return;
    }
    const samePlace = a.place === fid && a.placed;
    a.spot = spot;
    if (instant) {
      pos.set(spot.x, 0.12, spot.z); a.path = []; a.place = fid; a.placed = true; this.arrive(a, fid); return;
    }
    const path = [];
    if (!samePlace) {
      const from = this.gateOf(a.place);
      const to = this.gateOf(fid);
      const conn = this.layout.connX;
      if (a.placed !== false) path.push({ x: from.x, z: from.z });
      const roadFrom = from.road ?? null, roadTo = to.road ?? null;
      if (roadFrom !== null) path.push({ x: from.x, z: roadFrom });
      if (roadFrom !== null && roadTo !== null && roadFrom === roadTo) {
        path.push({ x: to.x, z: roadTo });
      } else {
        if (roadFrom !== null) path.push({ x: conn, z: roadFrom });
        if (roadTo !== null) { path.push({ x: conn, z: roadTo }); path.push({ x: to.x, z: roadTo }); } else path.push({ x: conn, z: from.z ?? 4 });
      }
      path.push({ x: to.x, z: to.z });
    }
    path.push({ x: spot.x, z: spot.z });
    a.path = path; a.place = fid; a.placed = true; a.state = 'walk';
    a.delay = samePlace ? 0 : Math.random() * 0.35;
    const dist = path.reduce((s, q, i) => s + Math.hypot(q.x - (i ? path[i - 1].x : pos.x), q.z - (i ? path[i - 1].z : pos.z)), 0);
    a.speed = Math.max(6, Math.min(26, dist / 1.9)); // todos chegam em tempo parecido
  }
  arrive(a, fid) {
    a.state = fid ? 'work' : 'idle';
    const p = a.rig.root.position;
    const toward = fid ? this.plots.get(fid) : null;
    a.facing = toward ? (((Math.round(p.x * 2) % 2) === 0 ? -1 : 1) * 1.05) : 0.25;
    a.rig.root.rotation.y = a.facing;
    a.settle = 0;
  }

  // ---- Sol e céu --------------------------------------------------------------
  applySky(day) {
    const s = SKY[day];
    const a = s.angle * Math.PI;
    this.sun.position.set(this.centerXs() + Math.cos(a) * 95, 18 + Math.sin(a) * 85, 48);
    this.sun.target.position.set(this.centerXs(), 0, -2);
    this.sun.color.set(s.sun); this.sun.intensity = s.sunI; this.hemi.intensity = s.hemi;
    this.day = day;
  }
  centerXs() { return this.centerX || 0; }
  setDay(day) {
    this.dayState = { from: this.dayState.to, to: day, t: reduced() ? 1 : 0 };
    if (reduced()) this.applySky(day);
  }

  // ---- Torres de efetivo -------------------------------------------------------
  setTowers(v) { this.towers = v; this.applyTowerMode(); this.rebuildTowers(); }
  applyTowerMode() { for (const p of this.plots.values()) { p.structure.visible = !this.towers; p.tower.visible = this.towers; } }
  rebuildTowers() {
    if (!this.towers) return;
    for (const [fid, plot] of this.plots) {
      plot.tower.clear();
      const list = (this.lastCounts?.get(fid) || []).slice().sort((a, b) => ROLE[a.role].stack - ROLE[b.role].stack);
      list.forEach((p, i) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.92, 4.4), mat(ROLE[p.role].color));
        m.position.y = 0.55 + i; m.castShadow = true; m.receiveShadow = true; plot.tower.add(m);
      });
      plot.tGrow = reduced() ? 1 : 0;
          }
  }

  // ---- Câmera ---------------------------------------------------------------------
  homePose() {
    const vf = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const el = 0.86, az = -0.1;
    const fr = this.frame || { cx: this.centerXs(), zMin: -24, zMax: 22, W: this.worldW || 100 };
    const cx = fr.cx, W = fr.W;
    const cam = new THREE.PerspectiveCamera(this.camera.fov, this.camera.aspect || 1.6, 1, 2000);
    const corners = [];
    for (const x of [cx - W / 2, cx + W / 2]) for (const z of [fr.zMin, fr.zMax]) corners.push(new THREE.Vector3(x, 0, z));
    const place = (d, tz) => {
      const tgt = new THREE.Vector3(cx, 0, tz);
      cam.position.set(tgt.x + Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, tgt.z + Math.cos(az) * Math.cos(el) * d);
      cam.lookAt(tgt); cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      let maxX = 0, minY = 9, maxY = -9;
      for (const c of corners) { const v = c.clone().project(cam); maxX = Math.max(maxX, Math.abs(v.x)); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
      return { tgt, maxX, minY, maxY };
    };
    let tz = -1, d = 200;
    for (let it = 0; it < 6; it++) {
      let lo = 30, hi = 900;
      for (let i = 0; i < 26; i++) { d = (lo + hi) / 2; const r = place(d, tz); if (r.maxX <= 0.98 && r.maxY - r.minY <= 1.72) hi = d; else lo = d; }
      d = hi;
      const r = place(d, tz);
      tz += (0.11 - (r.maxY + r.minY) / 2) * d * Math.tan(vf) / Math.sin(el);
    }
    const r = place(d, tz);
    return { pos: cam.position.clone(), tgt: r.tgt };
  }
  home(instant = false) {
    const h = this.homePose();
    this.controls.maxDistance = h.pos.distanceTo(h.tgt) * 1.7; this.controls.minDistance = 10;
    this.userMoved = false;
    if (instant) { this.camera.position.copy(h.pos); this.controls.target.copy(h.tgt); this.fly = null; this.controls.update(); } else this.flyTo(h.pos, h.tgt, 1.1);
  }
  flyTo(pos, tgt, dur = 1) {
    if (reduced()) dur = 0.001;
    this.fly = { p0: this.camera.position.clone(), t0: this.controls.target.clone(), p1: pos.clone(), t1: tgt.clone(), k: 0, dur };
  }
  focusFront(fid, keepAngle = false) {
    const p = this.plots.get(fid); if (!p) return;
    const tgt = new THREE.Vector3(p.x, 1.6, p.z + 0.5);
    const dir = keepAngle ? this.camera.position.clone().sub(this.controls.target).normalize() : new THREE.Vector3(-0.28, 0.62, 0.82).normalize();
    this.flyTo(tgt.clone().add(dir.multiplyScalar(44)), tgt, 1.05);
    this.userMoved = true;
  }
  focusAgent(id) {
    const a = this.agents.get(id); if (!a) return;
    const s = a.spot || a.rig.root.position;
    const tgt = new THREE.Vector3(s.x, 1.4, s.z);
    this.flyTo(tgt.clone().add(new THREE.Vector3(-5, 11, 18)), tgt, 0.95); this.userMoved = true;
  }
  setAutoRotate(v, speed = 0.28) { this.controls.autoRotate = v && !reduced(); this.controls.autoRotateSpeed = speed; }

  // ---- Interação -------------------------------------------------------------------
  setPtr(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.camera);
  }
  pickAgent() {
    const picks = [...this.agents.values()].map((a) => a.pick);
    const hit = this.ray.intersectObjects(picks, false)[0];
    return hit ? this.agents.get(hit.object.userData.proId) : null;
  }
  pickPlot() {
    const objs = [...this.plots.values()].flatMap((p) => [p.pad, p.sprite]);
    const hit = this.ray.intersectObjects(objs, false)[0];
    this.lastPickLabel = !!hit && hit.object.isSprite;
    return hit ? hit.object.userData.frontId : null;
  }
  groundPoint(y = 0) {
    this.groundPlane.constant = -y;
    const v = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.groundPlane, v) ? v : null;
  }
  inYard(v) { return v && this.yard && Math.abs(v.x - this.yard.x) < this.yard.w / 2 + 1 && Math.abs(v.z - this.yard.z) < 18; }
  plotAt(v) {
    if (!v) return null;
    for (const [fid, p] of this.plots) if (Math.abs(v.x - p.x) < PLOT / 2 + 0.7 && Math.abs(v.z - p.z) < PLOT / 2 + 1.5) return fid;
    return null;
  }
  bindPointer() {
    const c = this.canvas;
    let down = null;
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.h.onInterrupt?.();
      this.setPtr(e);
      const a = this.pickAgent();
      const pos = { x: e.clientX, y: e.clientY };
      down = { ...pos, agent: a, front: a ? null : this.pickPlot(), moved: false }; down.label = this.lastPickLabel;
      if (a) { this.controls.enabled = false; c.setPointerCapture(e.pointerId); }
      else this.userMoved = true;
    });
    c.addEventListener('pointermove', (e) => {
      this.setPtr(e);
      if (down?.agent) {
        if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) {
          down.moved = true;
          const a = down.agent; a.state = 'drag'; a.path = [];
          this.drag = { agent: a, target: undefined };
          c.style.cursor = 'grabbing'; this.h.onDragStart?.(a.id);
          this.setHover(null);
        }
        if (this.drag) {
          const v = this.groundPoint(2.2);
          if (v) { this.drag.agent.rig.root.position.lerp(new THREE.Vector3(v.x, 2.2, v.z), 0.55); }
          const g = this.groundPoint(0.1);
          const fid = this.plotAt(g);
          const yard = !fid && this.inYard(g);
          this.drag.target = fid || (yard ? null : undefined);
          for (const [id, p] of this.plots) p.glowTo = id === fid ? 0.55 : 0;
          this.h.onDragOver?.(fid, yard, e.clientX, e.clientY);
        }
        return;
      }
      if (e.buttons) return;
      const a = this.pickAgent();
      const fid = a ? null : this.pickPlot();
      this.setHover(a, fid, e);
      c.style.cursor = a ? 'grab' : fid ? 'pointer' : 'default';
      for (const [id, p] of this.plots) p.glowTo = id === fid ? 0.16 : 0;
    });
    const finish = (e) => {
      if (!down) return;
      const d = down; down = null;
      this.controls.enabled = true;
      if (this.drag) {
        const { agent, target } = this.drag; this.drag = null;
        c.style.cursor = 'default';
        for (const p of this.plots.values()) p.glowTo = 0;
        agent.rig.root.position.y = 0.12;
        this.h.onDragEnd?.(agent.id, target);
        if (agent.state === 'drag') { const s = agent.spot; agent.path = [{ x: s.x, z: s.z }]; agent.state = 'walk'; agent.delay = 0; agent.speed = 16; }
        return;
      }
      if (d.agent) { d.agent.wave = 1.6; this.h.onSelectPro?.(d.agent.id); return; }
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) {
        if (d.front) this.h.onSelectFront?.(d.front, d.label);
        else this.h.onSelectNone?.();
      }
    };
    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', finish);
    c.addEventListener('pointerleave', () => { if (!this.drag) { this.setHover(null); for (const p of this.plots.values()) p.glowTo = 0; } });
    c.addEventListener('wheel', () => { this.userMoved = true; this.fly = null; }, { passive: true });
  }
  setHover(agent, fid, e) { this.hover = agent ? agent.id : null; this.h.onHover?.(agent ? agent.id : null, fid || null, e); }
  select(id) {
    this.selected = id;
    this.selRing.visible = !!id;
  }
  settle() { for (const a of this.agents.values()) if (a.path.length || a.state === 'walk') { const q = a.spot; a.rig.root.position.set(q.x, 0.12, q.z); a.path = []; this.arrive(a, a.place); } }
  waveAll() { for (const a of this.agents.values()) a.wave = 1.8; }
  waveAgent(id) { const a = this.agents.get(id); if (a) a.wave = 1.8; }

  // ---- Laço ----------------------------------------------------------------------
  resize() {
    const p = this.canvas.parentElement;
    const w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (this.layout && !this.userMoved) this.home(true);
    if (!this.running) this.renderer.render(this.scene, this.camera);
  }
  start() { if (this.running) return; this.running = true; this.clock.getDelta(); const loop = () => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.tick(); }; loop(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05); this.time += dt; const t = this.time;
    if (this.fly) {
      const f = this.fly; f.k = Math.min(1, f.k + dt / f.dur);
      const e = f.k * f.k * (3 - 2 * f.k);
      this.camera.position.lerpVectors(f.p0, f.p1, e); this.controls.target.lerpVectors(f.t0, f.t1, e);
      if (f.k >= 1) this.fly = null;
    }
    this.controls.update();
    const ds = this.dayState;
    if (ds.t < 1) {
      ds.t = Math.min(1, ds.t + dt / 1.5);
      const e = ds.t * ds.t * (3 - 2 * ds.t);
      const a0 = SKY[ds.from], a1 = SKY[ds.to];
      const ang = THREE.MathUtils.lerp(a0.angle, a1.angle, e) * Math.PI;
      this.sun.position.set(this.centerXs() + Math.cos(ang) * 95, 18 + Math.sin(ang) * 85, 48);
      this.sun.color.set(a0.sun).lerp(new THREE.Color(a1.sun), e);
      this.sun.intensity = THREE.MathUtils.lerp(a0.sunI, a1.sunI, e); this.hemi.intensity = THREE.MathUtils.lerp(a0.hemi, a1.hemi, e);
    }
    for (const s of this.spin) s.rotation.y = Math.sin(t * 0.18) * 0.9;
    if (this.train && !reduced()) this.train.update(dt);
    for (const p of this.plots.values()) {
      const to = p.glowTo ?? 0;
      p.glow.material.opacity += (to - p.glow.material.opacity) * Math.min(1, dt * 12);
      if (this.towers && p.tGrow < 1) { p.tGrow = Math.min(1, p.tGrow + dt * 1.6); p.tower.scale.y = 0.02 + p.tGrow * (2 - p.tGrow) * 0.98; }
    }
    for (const a of this.agents.values()) this.tickAgent(a, dt, t);
    if (this.selected) {
      const a = this.agents.get(this.selected);
      if (a) { this.selRing.position.set(a.rig.root.position.x, 0.2, a.rig.root.position.z); this.selRing.scale.setScalar(1 + Math.sin(t * 4) * 0.05); }
    }
    this.renderer.render(this.scene, this.camera);
  }
  tickAgent(a, dt, t) {
    const r = a.rig, pos = r.root.position;
    if (a.state === 'drag') { poseCarried(r, t); return; }
    if (a.wave > 0) a.wave -= dt;
    if (a.state === 'walk') {
      if (a.delay > 0) { a.delay -= dt; poseIdle(r, t); return; }
      const q = a.path[0];
      if (!q) { this.arrive(a, a.place); return; }
      const dx = q.x - pos.x, dz = q.z - pos.z, dist = Math.hypot(dx, dz);
      const step = a.speed * dt;
      if (dist <= step) { pos.x = q.x; pos.z = q.z; a.path.shift(); if (!a.path.length) { pos.y = 0.12; this.arrive(a, a.place); } }
      else {
        pos.x += (dx / dist) * step; pos.z += (dz / dist) * step;
        const yaw = Math.atan2(dx, dz); let d = yaw - r.root.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d)); r.root.rotation.y += d * Math.min(1, dt * 12);
      }
      pos.y = 0.12;
      poseWalk(r, t * Math.max(0.8, a.speed / 10));
      return;
    }
    if (a.wave > 0) { poseWave(r, a.wave); return; }
    if (a.state === 'work') poseWork(r, t, a.role); else poseIdle(r, t);
  }
  snapshot(background) {
    this.renderer.render(this.scene, this.camera);
    const src = this.canvas;
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, c.height);
    g.addColorStop(0, background.top); g.addColorStop(1, background.bottom);
    x.fillStyle = g; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0);
    return c;
  }
}
