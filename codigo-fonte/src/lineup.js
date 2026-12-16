// A "galeria" da aba Equipe: oito bonecos alinhados com as colunas da tabela.
import * as THREE from 'three';
import { ROLES } from './data.js';
import { buildFigure, poseIdle, poseWave, poseWork } from './figure.js';

export class Lineup {
  constructor(canvas, onPick) {
    this.canvas = canvas; this.onPick = onPick;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#9aa3a0', 1.9));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.6); sun.position.set(-6, 10, 8); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 6, bottom: -6 }); sun.shadow.mapSize.set(1024, 1024); this.scene.add(sun);
    this.camera = new THREE.OrthographicCamera(-4, 4, 1.6, -0.3, 0.1, 60);
    this.camera.position.set(0, 2.4, 20); this.camera.lookAt(0, 1.55, 0);
    this.items = ROLES.map((r, i) => {
      const rig = buildFigure(r.key, i + 1);
            rig.root.position.x = -3.5 + i;
      this.scene.add(rig.root);
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.47, 0.08, 28), new THREE.MeshLambertMaterial({ color: '#d8dcd6' }));
      plate.position.set(-3.5 + i, -0.04, 0); plate.receiveShadow = true; this.scene.add(plate);
      const pick = new THREE.Mesh(new THREE.BoxGeometry(0.96, 2.2, 0.8)); pick.position.set(-3.5 + i, 0.95, 0); pick.visible = false; pick.userData.i = i; this.scene.add(pick);
      return { role: r, rig, pick, spin: 0.25, target: 0.25, mode: 'idle', until: 0, phase: i };
    });
    this.ray = new THREE.Raycaster(); this.ptr = new THREE.Vector2(); this.clock = new THREE.Clock(); this.time = 0;
    this.bind();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement); this.resize();
  }
  hit(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ptr, this.camera);
    const h = this.ray.intersectObjects(this.items.map((i) => i.pick), false)[0];
    return h ? this.items[h.object.userData.i] : null;
  }
  bind() {
    const c = this.canvas; let drag = null;
    c.addEventListener('pointerdown', (e) => { const it = this.hit(e); if (it) { drag = { it, x: e.clientX, s: it.target, moved: false }; c.setPointerCapture(e.pointerId); } });
    c.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x; if (Math.abs(dx) > 3) drag.moved = true;
        drag.it.target = drag.s + dx * 0.02; c.style.cursor = 'grabbing'; return;
      }
      const it = this.hit(e);
      c.style.cursor = it ? 'grab' : 'default';
      if (this.hov !== it) { if (it && it.mode === 'idle') { it.mode = 'wave'; it.until = this.time + 1.1; } this.hov = it; }
    });
    c.addEventListener('pointerup', () => {
      if (drag && !drag.moved) { const it = drag.it; it.mode = 'work'; it.until = this.time + 3.6; this.onPick?.(it.role.key); }
      drag = null; c.style.cursor = 'default';
    });
    c.addEventListener('pointerleave', () => { this.hov = null; });
  }
  performAll() { this.items.forEach((it) => { it.mode = 'work'; it.until = this.time + 3.6; }); }
  perform(key) { const it = this.items.find((x) => x.role.key === key); if (it) { it.mode = 'wave'; it.until = this.time + 1.2; } }
  resize() {
    const p = this.canvas.parentElement; const w = p.clientWidth, h = p.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const halfW = 4; const halfH = (halfW * h) / w;
    const scale = Math.min(0.62, (halfH * 2 - 0.26) / 3.2);
    this.items.forEach((it) => it.rig.root.scale.setScalar(scale));
    const cy = halfH - 0.2;
    this.camera.left = -halfW; this.camera.right = halfW; this.camera.top = halfH; this.camera.bottom = -halfH;
    this.camera.position.set(0, cy + 1.2, 20); this.camera.lookAt(0, cy, 0);
    this.camera.updateProjectionMatrix();
    if (!this.running) this.renderer.render(this.scene, this.camera);
  }
  start() { if (this.running) return; this.running = true; this.clock.getDelta(); const l = () => { if (!this.running) return; this.raf = requestAnimationFrame(l); this.tick(); }; l(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05); this.time += dt; const t = this.time;
    for (const it of this.items) {
      if (it.mode !== 'idle' && t > it.until) it.mode = 'idle';
      it.spin += (it.target - it.spin) * Math.min(1, dt * 10);
      it.rig.root.rotation.y = it.spin;
      if (it.mode === 'wave') poseWave(it.rig, t); else if (it.mode === 'work') poseWork(it.rig, t, it.role.key); else poseIdle(it.rig, t);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
