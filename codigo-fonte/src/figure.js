// Os bonecos: geometria compartilhada, ferramenta de cada ofício e animações.
import * as THREE from 'three';
import { ROLE } from './data.js';

const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return mats.get(key);
}
const geos = new Map();
function geo(key, make) { if (!geos.has(key)) geos.set(key, make()); return geos.get(key); }
const box = (w, h, d) => geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (a, b, h, s = 10) => geo(`c${a},${b},${h},${s}`, () => new THREE.CylinderGeometry(a, b, h, s));
const sph = (r, s = 14) => geo(`s${r},${s}`, () => new THREE.SphereGeometry(r, s, Math.round(s * 0.75)));
const dome = (r) => geo(`d${r}`, () => new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));

function part(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = shadow; parent.add(m);
  return m;
}

const SKIN = ['#8d5a3b', '#c58c62', '#6b4329', '#e0b08a', '#a8714a'];
const STEEL = '#7f8a90', WOOD = '#a97b4f', DARK = '#2a3338';

const TOOLS = {
  PD(h) { // colher de pedreiro e balde
    part(h, cyl(0.04, 0.04, 0.26, 6), mat(WOOD), 0, -0.1, 0.05);
    const blade = part(h, box(0.26, 0.03, 0.42), mat(STEEL), 0, -0.24, 0.25);
    blade.rotation.y = Math.PI / 4;
  },
  AJ(h) { // pá
    const s = part(h, cyl(0.035, 0.035, 1.5, 6), mat(WOOD), 0, -0.18, 0.1);
    s.rotation.x = 0.15;
    part(h, box(0.36, 0.44, 0.04), mat(STEEL), 0, -1.08, 0.0);
  },
  PT(h) { // rolo de pintura com cabo
    part(h, cyl(0.035, 0.035, 0.95, 6), mat(STEEL), 0, 0.3, 0.05);
    const roller = part(h, cyl(0.1, 0.1, 0.6, 12), mat('#f4f4ee'), 0, 0.82, 0.05);
    roller.rotation.z = Math.PI / 2;
  },
  MC(h) { // serrote
    part(h, box(0.09, 0.2, 0.18), mat(WOOD), 0, -0.08, 0.06);
    part(h, box(0.03, 0.14, 0.72), mat(STEEL), 0, -0.08, 0.5);
  },
  SR(h) { // maçarico de solda
    part(h, cyl(0.05, 0.05, 0.42, 8), mat(DARK), 0, -0.1, 0.12).rotation.x = 1.3;
    part(h, sph(0.05, 8), mat('#ffd24a', { emissive: '#ffb000', emissiveIntensity: 0.9 }), 0, -0.05, 0.36, false);
  },
  BB(h) { // chave de grifo
    part(h, box(0.08, 0.72, 0.08), mat(STEEL), 0, -0.3, 0.06);
    part(h, box(0.26, 0.1, 0.14), mat('#c23b35'), 0, -0.66, 0.06);
  },
  ENC(h) { // prancheta
    const b = part(h, box(0.46, 0.6, 0.04), mat(WOOD), 0, -0.14, 0.2); b.rotation.x = -0.7;
    const paper = part(b, box(0.38, 0.5, 0.01), mat('#ffffff'), 0, 0, 0.028, false); paper.castShadow = false;
  },
  JD(h) { // regador
    part(h, cyl(0.2, 0.22, 0.34, 12), mat('#2f9e54'), 0, -0.28, 0.08);
    const spout = part(h, cyl(0.03, 0.05, 0.42, 6), mat('#2f9e54'), 0, -0.2, 0.42); spout.rotation.x = 1.1;
  },
};

function headgear(head, role, color) {
  if (role === 'JD') { // chapéu de palha
    part(head, cyl(0.68, 0.68, 0.05, 18), mat('#d9c07a'), 0, 0.22, 0);
    part(head, cyl(0.3, 0.36, 0.26, 14), mat('#d9c07a'), 0, 0.36, 0);
    part(head, cyl(0.365, 0.365, 0.06, 14), mat('#2f7d46'), 0, 0.27, 0);
    return;
  }
  const c = role === 'ENC' ? '#fafaf5' : role === 'PT' ? '#fafaf5' : color;
  part(head, dome(0.43), mat(c), 0, 0.1, 0);
  const brim = part(head, cyl(0.47, 0.47, 0.05, 16), mat(c), 0, 0.11, 0.05);
  brim.scale.z = 1.08;
  part(head, box(0.1, 0.1, 0.72), mat(c), 0, 0.5, -0.02).scale.y = 0.6;
  if (role === 'SR') { // máscara de solda
    part(head, box(0.56, 0.5, 0.05), mat('#3a4449'), 0, -0.06, 0.37);
    part(head, box(0.3, 0.1, 0.02), mat('#1dc7c7', { emissive: '#0d7f7f', emissiveIntensity: 0.6 }), 0, -0.02, 0.402, false);
  }
}

export function buildFigure(roleKey, seed = 0) {
  const color = ROLE[roleKey].color;
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const shirt = roleKey === 'PT' ? '#f2f1ea' : roleKey === 'ENC' ? '#f7c62f' : color;
  const pants = roleKey === 'PT' ? '#e6e5dc' : roleKey === 'JD' ? '#5d6b3a' : roleKey === 'ENC' ? '#2f3b45' : '#3a4a57';
  const skin = SKIN[seed % SKIN.length];

  const hipY = 0.92;
  const legL = new THREE.Group(); legL.position.set(-0.2, hipY, 0); body.add(legL);
  const legR = new THREE.Group(); legR.position.set(0.2, hipY, 0); body.add(legR);
  for (const l of [legL, legR]) {
    part(l, box(0.3, 0.74, 0.34), mat(pants), 0, -0.37, 0);
    part(l, box(0.34, 0.2, 0.48), mat('#2a2622'), 0, -0.82, 0.06);
  }
  const torso = new THREE.Group(); torso.position.y = hipY; body.add(torso);
  part(torso, box(0.8, 0.82, 0.5), mat(shirt), 0, 0.41, 0);
  part(torso, box(0.82, 0.09, 0.52), mat('#f4f7e6'), 0, 0.28, 0, false);       // faixa refletiva
  part(torso, box(0.82, 0.14, 0.52), mat('#3b3530'), 0, 0.04, 0, false);        // cinto
  if (roleKey === 'ENC') part(torso, box(0.1, 0.84, 0.52), mat('#f4f7e6'), 0, 0.41, 0, false);
  if (roleKey === 'MC') part(torso, box(0.84, 0.42, 0.54), mat('#a97b4f'), 0, 0.2, 0); // avental
  if (roleKey === 'SR') part(torso, box(0.7, 0.72, 0.54), mat('#5a4a3c'), 0, 0.4, 0);  // avental de raspa
  if (roleKey === 'PT') { // respingos de tinta
    part(torso, sph(0.07, 6), mat('#1baf7a'), -0.2, 0.55, 0.24, false);
    part(torso, sph(0.05, 6), mat('#eb6834'), 0.18, 0.34, 0.24, false);
  }
  const head = new THREE.Group(); head.position.y = 1.2; torso.add(head);
  part(head, sph(0.38), mat(skin));
  part(head, sph(0.055, 6), mat('#14191c'), -0.14, 0.03, 0.34, false);
  part(head, sph(0.055, 6), mat('#14191c'), 0.14, 0.03, 0.34, false);
  headgear(head, roleKey, color);

  const armL = new THREE.Group(); armL.position.set(-0.52, 0.74, 0); torso.add(armL);
  const armR = new THREE.Group(); armR.position.set(0.52, 0.74, 0); torso.add(armR);
  for (const a of [armL, armR]) {
    part(a, box(0.24, 0.66, 0.28), mat(shirt), 0, -0.3, 0);
    part(a, sph(0.14, 8), mat(skin), 0, -0.68, 0);
  }
  const hand = new THREE.Group(); hand.position.set(0, -0.7, 0); armR.add(hand);
  TOOLS[roleKey](hand);

  let sparks = null;
  if (roleKey === 'SR') {
    sparks = new THREE.Group(); sparks.position.set(0, -1.02, 0.5); armR.add(sparks);
    const sm = new THREE.MeshBasicMaterial({ color: '#ffd24a' });
    for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(sph(0.045, 5), sm); s.visible = false; sparks.add(s); }
  }
  const rig = { root, body, torso, head, armL, armR, legL, legR, sparks, phase: seed * 1.37 };
  root.userData.rig = rig;
  return rig;
}

const reset = (r) => {
  r.armL.rotation.set(0, 0, 0); r.armR.rotation.set(0, 0, 0);
  r.legL.rotation.x = 0; r.legR.rotation.x = 0;
  r.torso.rotation.set(0, 0, 0); r.head.rotation.set(0, 0, 0);
  r.body.position.y = 0;
  if (r.sparks) r.sparks.children.forEach((s) => { s.visible = false; });
};

export function poseIdle(r, t) {
  reset(r);
  const s = Math.sin(t * 1.6 + r.phase);
  r.armL.rotation.x = s * 0.05; r.armR.rotation.x = -s * 0.05 - 0.12;
  r.head.rotation.y = Math.sin(t * 0.5 + r.phase) * 0.35;
  r.body.position.y = Math.abs(s) * 0.01;
}
export function poseWalk(r, t) {
  reset(r);
  const s = Math.sin(t * 11 + r.phase);
  r.legL.rotation.x = s * 0.75; r.legR.rotation.x = -s * 0.75;
  r.armL.rotation.x = -s * 0.6; r.armR.rotation.x = s * 0.35 - 0.2;
  r.body.position.y = Math.abs(Math.cos(t * 11 + r.phase)) * 0.09;
  r.torso.rotation.x = 0.09;
}
export function poseCarried(r, t) {
  reset(r);
  const s = Math.sin(t * 7);
  r.legL.rotation.x = 0.2 + s * 0.35; r.legR.rotation.x = 0.2 - s * 0.35;
  r.armL.rotation.z = -2.3 + s * 0.12; r.armR.rotation.z = 2.3 - s * 0.12;
  r.head.rotation.x = 0.3;
}
export function poseWave(r, t) {
  reset(r);
  r.armL.rotation.z = -2.7 + Math.sin(t * 12) * 0.3;
  r.armR.rotation.x = -0.15;
  r.body.position.y = Math.max(0, Math.sin(t * 8)) * 0.16;
  r.head.rotation.z = Math.sin(t * 6) * 0.1;
}
export function poseWork(r, t, role) {
  reset(r);
  const p = t + r.phase;
  switch (role) {
    case 'PD': { // assenta tijolo
      const s = Math.sin(p * 5);
      r.armR.rotation.x = -1.25 + s * 0.4; r.armR.rotation.z = -0.15;
      r.armL.rotation.x = -0.7; r.torso.rotation.x = 0.28 + s * 0.05;
      break;
    }
    case 'AJ': { // cava com a pá
      const s = Math.sin(p * 3);
      r.armR.rotation.x = -0.55 + s * 0.45; r.armL.rotation.x = -0.9 + s * 0.45;
      r.torso.rotation.x = 0.35 + s * 0.22; r.legL.rotation.x = 0.2; r.legR.rotation.x = -0.15;
      break;
    }
    case 'PT': { // rolo para cima e para baixo
      const s = Math.sin(p * 2.6);
      r.armR.rotation.x = -1.75 + s * 0.55; r.armL.rotation.x = -0.25;
      r.body.position.y = (s + 1) * 0.03;
      break;
    }
    case 'MC': { // serra
      const s = Math.sin(p * 8);
      r.armR.rotation.x = -1.05 + s * 0.28; r.armL.rotation.x = -0.65;
      r.torso.rotation.x = 0.3; r.head.rotation.x = 0.2;
      break;
    }
    case 'SR': { // solda com faíscas
      r.armR.rotation.x = -1.15 + Math.sin(p * 13) * 0.02; r.armL.rotation.x = -0.5;
      r.torso.rotation.x = 0.28;
      if (r.sparks) r.sparks.children.forEach((sp, i) => {
        const f = ((p * 2.2 + i * 0.17) % 1);
        sp.visible = Math.sin(p * 3) > -0.3;
        sp.position.set(Math.sin(i * 2.4) * f * 0.8, Math.cos(i * 1.3) * f * 0.5 - f * f * 0.7, Math.cos(i * 3.1) * f * 0.8);
      });
      break;
    }
    case 'BB': { // aperta conexão
      const s = Math.sin(p * 3.4);
      r.armR.rotation.x = -1.3; r.armR.rotation.y = s * 0.55; r.armL.rotation.x = -1.1;
      r.torso.rotation.x = 0.2;
      break;
    }
    case 'ENC': { // confere a prancheta e olha em volta
      r.armR.rotation.x = -0.72; r.armL.rotation.x = -0.72; r.armL.rotation.z = 0.5;
      r.head.rotation.y = Math.sin(p * 0.9) * 0.75; r.head.rotation.x = Math.max(0, Math.sin(p * 0.45)) * 0.3;
      break;
    }
    case 'JD': { // rega
      const s = Math.sin(p * 1.5);
      r.armR.rotation.x = -0.95 + s * 0.14; r.armR.rotation.z = -0.2 + s * 0.12;
      r.head.rotation.x = 0.25; r.head.rotation.y = s * 0.2;
      break;
    }
    default: poseIdle(r, t);
  }
}

// Retratos renderizados dos próprios modelos 3D, usados na planilha, equipe e PDF.
export function renderPortraits(keys, size = 192) {
  const out = {};
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size); renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#8d97a0', 2.4));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2); sun.position.set(3, 5, 6); scene.add(sun);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  cam.position.set(1.6, 3.0, 6.4); cam.lookAt(0, 1.72, 0);
  for (const k of keys) {
    const r = buildFigure(k, 1);
    poseIdle(r, 0); r.armR.rotation.x = -0.6;
    r.root.rotation.y = 0.15;
    scene.add(r.root);
    renderer.render(scene, cam);
    out[k] = renderer.domElement.toDataURL('image/png');
    scene.remove(r.root);
  }
  renderer.dispose(); renderer.forceContextLoss?.();
  return out;
}
