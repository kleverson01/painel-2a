// Planta 2D para navegadores sem 3D (TVs): monta, num canvas comum, as imagens geradas
// do próprio modelo 3D (fundo, prédios e bonecos) na mesma vista da maquete.
import { ROLE, resolveModel } from './data.js';
import { hash } from './buildings.js';

const TYPE_DEP = ['colonial', 'casario', 'laboratorio', 'galpao'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

export class Plan2D {
  constructor(host, handlers = {}) {
    this.host = host; this.h = handlers;
    this.canvas = document.createElement('canvas'); this.canvas.className = 'plan2d-canvas';
    this.labels = document.createElement('div'); this.labels.className = 'plan2d-labels';
    host.append(this.canvas, this.labels);
    this.ctx = this.canvas.getContext('2d');
    this.view = { k: 1, tx: 0, ty: 0 }; this.anim = null; this.focusId = null;
    this.images = new Map(); this.data = null; this.ready = false; this.running = false;
    this.canvas.addEventListener('click', (e) => this.click(e));
    this.labels.addEventListener('click', (e) => { const l = e.target.closest('[data-f]'); if (l) this.h.onSelectFront?.(l.dataset.f, true); });
    this.ro = new ResizeObserver(() => { this.resize(); }); this.ro.observe(host);
  }
  async load() {
    const r = await fetch('2d/manifest.json', { cache: 'force-cache' });
    if (!r.ok) throw new Error('manifest');
    this.m = await r.json();
    const m = this.m;
    this.R = m.R; this.U = m.U; this.D = m.dir; this.S = m.S;
    this.ready = true;
  }
  image(key, src) {
    let e = this.images.get(key);
    if (!e) { e = { img: null }; this.images.set(key, e); img(src).then((i) => { e.img = i; this.dirty = true; }).catch(() => {}); }
    return e.img;
  }
  supports(n) { return !!(this.m && this.m.bases[n]); }
  proj(x, y, z) {
    const b = this.base;
    return [(x * this.R[0] + y * this.R[1] + z * this.R[2] - b.minR) * this.S, (b.maxU - (x * this.U[0] + y * this.U[1] + z * this.U[2])) * this.S];
  }
  depth(x, y, z) { return x * this.D[0] + y * this.D[1] + z * this.D[2]; }

  setData({ fronts, pros, assignment }) {
    if (!this.ready) return false;
    const n = fronts.length;
    if (!this.supports(n)) return false;
    if (this.n !== n) { this.n = n; this.base = this.m.bases[n]; this.baseImg = null; img(`2d/${this.base.file}`).then((i) => { this.baseImg = i; this.fit(true); this.dirty = true; }); }
    const lots = this.base.lots;
    const items = [];
    const byFront = new Map(fronts.map((f) => [f.id, []]));
    const yard = [];
    pros.forEach((p) => { const fid = assignment.get(p.id); (fid && byFront.has(fid) ? byFront.get(fid) : yard).push(p); });
    this.lotsInfo = fronts.map((f, i) => {
      const L = lots[i]; const model = resolveModel(f);
      const adq = TYPE_DEP.includes(model) && f.type === 'adequacao' ? 1 : 0;
      const key = `${model}|${adq}|${hash(f.name) % 6}`;
      const sp = this.m.models[key] || this.m.models[`${model}|0|0`];
      items.push({ kind: 'b', sp, key, x: L.x, z: L.z, d: this.depth(L.x, 0, L.z - 3.8) });
      const list = byFront.get(f.id);
      const nn = list.length, perRow = nn > 10 ? 6 : 5, gap = nn > 15 ? 1.85 : 2.3;
      list.forEach((p, j) => {
        const row = Math.floor(j / perRow), col = j % perRow, inRow = Math.min(perRow, nn - row * perRow);
        const x = L.x + (col - (inRow - 1) / 2) * gap, z = L.z + 4.9 - row * 2.35;
        items.push({ kind: 'f', p, x, z, work: true, ph: (hash(p.id) % 7), d: this.depth(x, 0, z) });
      });
      return { f, x: L.x, z: L.z, count: nn };
    });
    yard.forEach((p, j) => {
      const row = Math.floor(j / 5), col = j % 5;
      const x = this.base.yard.x + (col - 2) * 2.45, z = this.base.yard.z + 11.4 - row * 2.7;
      items.push({ kind: 'f', p, x, z, work: false, ph: 0, d: this.depth(x, 0, z) });
    });
    items.sort((a, b) => a.d - b.d);
    this.items = items;
    this.renderLabels();
    this.dirty = true;
    return true;
  }
  renderLabels() {
    this.labels.innerHTML = this.lotsInfo.map((l) => `<div class="p2-label ${this.focusId === l.f.id ? 'hot' : ''}" data-f="${l.f.id}"><div><b>${esc(l.f.name)}</b><small class="${l.f.manager ? '' : 'nomgr'}">Gestor: ${l.f.manager ? esc(l.f.manager) : 'a definir'}</small></div><span class="${l.count ? '' : 'zero'}">${l.count}</span></div>`).join('');
    this.labelEls = [...this.labels.children];
    this.placeLabels();
  }
  placeLabels() {
    if (!this.labelEls || !this.base) return;
    const { k, tx, ty } = this.view; const sc = (10.8 * this.S * k) / 540;
    this.lotsInfo.forEach((l, i) => {
      const [px, py] = this.proj(l.x, 1.7, l.z + this.m.plot / 2 + 2.1);
      const el = this.labelEls[i];
      el.style.transform = `translate(${(tx + px * k).toFixed(1)}px, ${(ty + py * k).toFixed(1)}px) scale(${sc.toFixed(3)}) translate(-50%, -50%)`;
    });
  }
  // ---- Vista -------------------------------------------------------------------
  resize() {
    const r = this.host.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.cw = r.width; this.ch = r.height; this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr)); this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.canvas.style.width = `${r.width}px`; this.canvas.style.height = `${r.height}px`;
    if (!this.anim) this.fit(true, this.focusId);
    this.dirty = true;
  }
  homeView() {
    const b = this.base; if (!b) return this.view;
    const padT = this.h.padTop?.() ?? 50, padB = this.h.padBottom?.() ?? 90;
    const aw = this.cw - 16, ah = this.ch - padT - padB;
    const k = Math.min(aw / b.w, ah / b.h);
    return { k, tx: (this.cw - b.w * k) / 2, ty: padT + (ah - b.h * k) / 2 };
  }
  lotView(id) {
    const l = this.lotsInfo?.find((x) => x.f.id === id); if (!l) return this.homeView();
    const home = this.homeView();
    const k = Math.min(home.k * 2.3, (this.cw * 0.9) / (this.m.plot * 1.5 * this.S));
    const [px, py] = this.proj(l.x, 2, l.z + 1);
    return { k, tx: this.cw / 2 - px * k, ty: this.ch / 2 - py * k };
  }
  fit(instant, id = null) {
    if (!this.base) return;
    const to = id ? this.lotView(id) : this.homeView();
    if (instant) { this.view = to; this.anim = null; this.placeLabels(); this.dirty = true; return; }
    this.anim = { from: { ...this.view }, to, t0: performance.now(), dur: 900 };
  }
  home() { this.focusId = null; this.renderLabels(); this.fit(false); }
  focusFront(id) { this.focusId = id; this.renderLabels(); this.fit(false, id); }
  setAutoRotate() {} select() {}
  // ---- Desenho -------------------------------------------------------------------
  start() { if (this.running) return; this.running = true; let last = 0; const loop = (t) => { if (!this.running) return; this.raf = requestAnimationFrame(loop); if (this.anim || t - last > 100 || this.dirty) { last = t; this.draw(t); } }; this.raf = requestAnimationFrame(loop); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  draw(t) {
    this.dirty = false;
    if (this.anim) {
      const a = this.anim; let e = Math.min(1, (t - a.t0) / a.dur); e = e * e * (3 - 2 * e);
      this.view = { k: a.from.k + (a.to.k - a.from.k) * e, tx: a.from.tx + (a.to.tx - a.from.tx) * e, ty: a.from.ty + (a.to.ty - a.from.ty) * e };
      if (e >= 1) this.anim = null;
      this.placeLabels();
    }
    const c = this.ctx, { k, tx, ty } = this.view, dpr = this.dpr || 1;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.baseImg || !this.items) return;
    c.setTransform(k * dpr, 0, 0, k * dpr, tx * dpr, ty * dpr);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.baseImg, 0, 0);
    if (this.focusId) {
      const l = this.lotsInfo.find((x) => x.f.id === this.focusId);
      if (l) {
        const h = this.m.plot / 2 - 0.2;
        const pts = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([dx, dz]) => this.proj(l.x + dx, 0.2, l.z + dz));
        c.fillStyle = 'rgba(255,176,0,0.28)'; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill();
      }
    }
    const frame = Math.floor(t / 130);
    for (const it of this.items) {
      if (it.kind === 'b') {
        const im = this.image(`m:${it.key}`, it.sp.src); if (!im) continue;
        const [px, py] = this.proj(it.x, 0, it.z);
        c.drawImage(im, px - it.sp.ax, py - it.sp.ay);
      } else {
        const fg = this.m.figures[it.p.role]; if (!fg) continue;
        const f = (frame + it.ph) % 14, idx = it.work ? (f < 8 ? f : 14 - f) : 8;
        const im = this.image(`f:${it.p.role}:${idx}`, fg.frames[idx]);
        const [px, py] = this.proj(it.x, 0.12, it.z);
        c.fillStyle = 'rgba(30,40,30,0.22)'; c.beginPath(); c.ellipse(px, py + 2, 16, 7, 0, 0, Math.PI * 2); c.fill();
        if (im) c.drawImage(im, px - fg.ax, py - fg.ay);
        const [hx, hy] = this.proj(it.x, 4.6, it.z);
        c.font = '700 15px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        const w = c.measureText(it.p.role).width + 12;
        c.fillStyle = '#17303a'; this.rr(c, hx - w / 2, hy - 10, w, 20, 6); c.fill();
        c.fillStyle = '#fff'; c.fillText(it.p.role, hx, hy + 1);
        it.hit = [px - 18, py - 80, 36, 84];
      }
    }
  }
  rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  click(e) {
    if (!this.items) return;
    const r = this.canvas.getBoundingClientRect(); const { k, tx, ty } = this.view;
    const bx = (e.clientX - r.left - tx) / k, by = (e.clientY - r.top - ty) / k;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.kind === 'f' && it.hit && bx >= it.hit[0] && bx <= it.hit[0] + it.hit[2] && by >= it.hit[1] && by <= it.hit[1] + it.hit[3]) { this.h.onSelectPro?.(it.p.id); return; }
    }
    let best = null, bd = Infinity;
    for (const l of this.lotsInfo) { const [px, py] = this.proj(l.x, 0, l.z); const d = Math.hypot(px - bx, py - by); if (d < bd) { bd = d; best = l; } }
    if (best && bd < this.m.plot * this.S * 0.75) this.h.onSelectFront?.(best.f.id); else this.h.onSelectNone?.();
  }
}
