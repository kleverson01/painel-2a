// Gera as imagens da planta 2D a partir do próprio modelo 3D, em vista ortográfica.
// Rodado só na hora do build (npm run assets2d); a TV apenas monta as imagens.
import * as THREE from 'three';
import { SiteScene } from './scene.js';
import { buildStructure, hash } from './buildings.js';
import { buildFigure, poseWork, poseIdle } from './figure.js';
import { ROLES } from './data.js';

const S = 18, EL = 0.86, AZ = -0.1, PLOT = 13;
const dir = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL)).normalize();
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 3000);
cam.position.copy(dir).multiplyScalar(900); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const R = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
const U = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);

function extentOf(objs, pad = 0.6) {
  const box = new THREE.Box3();
  objs.forEach((o) => { o.updateMatrixWorld(true); box.expandByObject(o); });
  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const v = new THREE.Vector3(x, y, z); const r = v.dot(R), u = v.dot(U);
    minR = Math.min(minR, r); maxR = Math.max(maxR, r); minU = Math.min(minU, u); maxU = Math.max(maxU, u);
  }
  return { minR: minR - pad, maxR: maxR + pad, minU: minU - pad, maxU: maxU + pad };
}
function shoot(renderer, scene, ext, q = 0.86) {
  const w = Math.ceil((ext.maxR - ext.minR) * S), h = Math.ceil((ext.maxU - ext.minU) * S);
  cam.left = ext.minR; cam.right = ext.minR + w / S; cam.top = ext.maxU; cam.bottom = ext.maxU - h / S; cam.updateProjectionMatrix();
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  renderer.setClearColor(0x000000, 0); renderer.render(scene, cam);
  return { w, h, src: renderer.domElement.toDataURL('image/webp', q) };
}
function lightScene() {
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#a59a82', 1.7));
  const sun = new THREE.DirectionalLight('#ffffff', 2.9);
  sun.position.set(0, 103, 48); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 10, far: 300 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  return scene;
}
function nameWithHash(v, mod) { for (let i = 0; i < 5000; i++) { const n = `f${i}`; if (hash(n) % mod === v) return n; } return 'f'; }

window.__run = async () => {
  const out = { S, R: R.toArray(), U: U.toArray(), dir: dir.toArray(), plot: PLOT, bases: {}, models: {}, figures: {} };
  const holder = document.getElementById('h');
  const canvas = document.createElement('canvas'); holder.appendChild(canvas);
  const site = new SiteScene(canvas, {});
  site.stop?.();
  // Fundos para 1 a 16 frentes
  for (let n = 1; n <= 16; n++) {
    const fronts = Array.from({ length: n }, (_, i) => ({ id: `x${i}`, name: `x${i}`, type: 'adequacao', model: 'colonial' }));
    site.buildPlots(fronts);
    site.applySky(2);
    for (const p of site.plots.values()) { p.structure.visible = false; p.sprite.visible = false; p.glow.visible = false; p.tower.visible = false; }
    if (site.train) site.base.remove(site.train.g);
    site.selRing.visible = false;
    const ext = extentOf([site.base, site.plotsGroup], 0.2);
    const shot = shoot(site.renderer, site.scene, ext, 0.84);
    out.bases[n] = {
      w: shot.w, h: shot.h, minR: cam.left, maxU: cam.top, src: shot.src,
      lots: [...site.plots.values()].map((p) => ({ x: p.x, z: p.z, row: p.row })),
      yard: { x: site.yard.x, z: site.yard.z },
    };
  }
  // Prédios: modelo x (com/sem adequação) x 6 variações
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = site.renderer.outputColorSpace;
  const typeDependent = ['colonial', 'casario', 'laboratorio', 'galpao'];
  const models = ['colonial', 'casario', 'laboratorio', 'galpao', 'conteineres', 'area_verde', 'divisa', 'obra'];
  for (const m of models) for (const adq of typeDependent.includes(m) ? [1, 0] : [0]) for (let v = 0; v < 6; v++) {
    const scene = lightScene();
    const g = buildStructure({ name: nameWithHash(v, 6), type: adq ? 'adequacao' : 'manutencao' }, m, []);
    scene.add(g);
    const ext = extentOf([g]);
    const shot = shoot(renderer, scene, ext);
    out.models[`${m}|${adq}|${v}`] = { w: shot.w, h: shot.h, ax: -ext.minR * S, ay: ext.maxU * S, src: shot.src };
  }
  // Bonecos: 8 quadros de trabalho e 1 parado, por profissão
  for (const r of ROLES) {
    const frames = [];
    for (let k = 0; k <= 8; k++) {
      const scene = lightScene();
      const rig = buildFigure(r.key, 1); rig.root.scale.setScalar(1.28); rig.root.rotation.y = -0.55;
      if (k === 8) poseIdle(rig, 0); else poseWork(rig, 0.6 + k * 0.14, r.key);
      scene.add(rig.root);
      const ext = { minR: -2.6, maxR: 2.6, minU: -0.6, maxU: 4.9 };
      const shot = shoot(renderer, scene, ext, 0.9);
      frames.push(shot.src);
      if (k === 0) out.figures[r.key] = { w: shot.w, h: shot.h, ax: 2.6 * S, ay: 4.9 * S, frames };
    }
  }
  return out;
};
