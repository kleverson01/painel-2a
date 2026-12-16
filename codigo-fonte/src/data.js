import { cloud, listDocs, upsertDoc, deleteDoc, subscribe } from './cloud.js';
// Modelo de dados, regras de alocação, indicadores e persistência.
export const ROLES = [
  { key: 'PD', name: 'Pedreiro', plural: 'Pedreiros', color: '#eb6834', stack: 1 },
  { key: 'AJ', name: 'Ajudante', plural: 'Ajudantes', color: '#6250d6', stack: 6 },
  { key: 'PT', name: 'Pintor', plural: 'Pintores', color: '#1baf7a', stack: 2 },
  { key: 'MC', name: 'Marceneiro', plural: 'Marceneiros', color: '#e87ba4', stack: 4 },
  { key: 'SR', name: 'Serralheiro', plural: 'Serralheiros', color: '#e34948', stack: 7 },
  { key: 'BB', name: 'Bombeiro', plural: 'Bombeiros', color: '#2a78d6', stack: 0 },
  { key: 'ENC', name: 'Encarregado', plural: 'Encarregados', color: '#eda100', stack: 3 },
  { key: 'JD', name: 'Jardineiro', plural: 'Jardineiros', color: '#008300', stack: 5 },
];
export const ROLE = Object.fromEntries(ROLES.map((r) => [r.key, r]));
export const STACK_ROLES = [...ROLES].sort((a, b) => a.stack - b.stack);
export const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];
export const ABSENCES = ['Falta', 'Atestado', 'Férias', 'Folga', 'Afastado'];
export const FRONT_TYPES = { adequacao: 'Adequação', obra: 'Obra', manutencao: 'Manutenção' };
// Modelos 3D das frentes, inspirados nos prédios do complexo fabril.
export const MODELS = {
  auto: 'Automático pelo nome',
  colonial: 'Prédio com telhado colonial',
  casario: 'Casario',
  laboratorio: 'Laboratório',
  galpao: 'Galpão industrial',
  conteineres: 'Contêineres',
  area_verde: 'Área verde',
  divisa: 'Muro de divisa',
  obra: 'Obra nova com grua',
};
const nameKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
export function resolveModel(f) {
  if (f.model && f.model !== 'auto' && MODELS[f.model]) return f.model;
  const n = nameKey(f.name);
  if (/CONT[AE]INER|CONTEINER/.test(n)) return 'conteineres';
  if (/RECANTO|VERDE|JARDIM|PRACA|PAISAG|HORTA/.test(n)) return 'area_verde';
  if (/DIVISA|MURO|CERCA|PORTARIA|GUARITA/.test(n)) return 'divisa';
  if (f.type === 'obra') return 'obra';
  if (/GALP|ALMOX|DEPOSITO|OFICINA|MANUT|ARMAZEM|CALDEIRA/.test(n) || f.type === 'manutencao') return 'galpao';
  if (/LAB|BIO|ESPECT|USMS|SCB|ANALIS|QUALIDADE|CONTROLE|PRODUCAO|FABRIC/.test(n)) return 'laboratorio';
  if (/SALAO|PREDIO|ADMIN|SEDE|CASA|AUDITORIO|REFEITORIO|RESTAURANTE/.test(n)) return 'colonial';
  let h = 7; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return ['colonial', 'laboratorio', 'casario'][h % 3];
}

// ---- Datas / semanas -------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export function mondayOf(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
}
export function addWeeks(week, n) { const d = parseIso(week); d.setDate(d.getDate() + 7 * n); return iso(d); }
export function dayDate(week, day) { const d = parseIso(week); d.setDate(d.getDate() + day); return d; }
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function weekLabel(week) {
  const a = dayDate(week, 0), b = dayDate(week, 4);
  const left = a.getMonth() === b.getMonth() ? pad(a.getDate()) : `${pad(a.getDate())} ${MONTHS[a.getMonth()]}`;
  return `${left} a ${pad(b.getDate())} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
}
export const shortDate = (week, day) => { const d = dayDate(week, day); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
export function currentDayIndex() { const w = (new Date().getDay() + 6) % 7; return w > 4 ? 0 : w; }

// ---- Estado ------------------------------------------------------------------
export const store = {
  state: null,
  week: mondayOf(new Date()),
  day: currentDayIndex(),
  listeners: new Set(),
  undo: [], redo: [],
  saveStatus: 'loading',
  mode: 'server',
};
export const uid = (p) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
export function emit(kind = 'data') { store.listeners.forEach((f) => f(kind)); }

export function defaultFronts() {
  const out = [];
  for (let i = 1; i <= 9; i++) out.push({ id: `f${pad(i)}`, name: `Adequação ${pad(i)}`, type: 'adequacao', manager: '', model: 'auto', since: null, until: null });
  out.push({ id: 'fman', name: 'Manutenção', type: 'manutencao', manager: '', model: 'auto', since: null, until: null });
  return out;
}
export function emptyState() { return { example: false, professionals: [], fronts: defaultFronts(), weeks: {}, absences: {} }; }

export function nextCode(state, role) {
  let max = 0;
  for (const p of state.professionals) if (p.role === role) { const n = parseInt(p.code.split('-')[1], 10); if (n > max) max = n; }
  return `${role}-${pad(max + 1)}`;
}
export function makePro(state, role, name = '', since = null) {
  const p = { id: uid('p'), code: nextCode(state, role), name: name.trim(), role, since, until: null };
  state.professionals.push(p);
  return p;
}
export const proLabel = (p) => p.name || p.code;
export const proFull = (p) => (p.name ? `${p.name} (${p.code})` : `${ROLE[p.role].name} ${p.code.split('-')[1]} (${p.code})`);

// Dados de exemplo: claramente marcados; o usuário os troca via CSV ou começa do zero.
const SEED_COUNTS = { PD: 6, AJ: 7, PT: 3, MC: 2, SR: 2, BB: 2, ENC: 2, JD: 2 };
const SEED_PLAN = [
  { f01: 'ENC PD PD AJ AJ', f02: 'PT PT', f03: 'MC AJ', f04: 'PD PD AJ', f06: 'SR AJ', f07: 'BB', f09: 'JD JD', fman: 'ENC BB PT SR' },
  { f01: 'ENC PD PD AJ AJ', f02: 'PT PT AJ', f03: 'MC MC AJ', f04: 'PD PD AJ', f06: 'SR SR', f07: 'BB', f08: 'PD', fman: 'ENC BB PT' },
  { f01: 'ENC PD PD PD AJ AJ', f02: 'PT PT PT', f03: 'MC MC', f05: 'PD PD AJ AJ', f06: 'SR SR AJ', f07: 'BB BB', f08: 'PD AJ', f09: 'JD', fman: 'ENC' },
  { f01: 'PD PD AJ', f03: 'MC', f05: 'ENC PD PD AJ AJ', f06: 'SR AJ', f07: 'BB', f08: 'PD AJ', f09: 'JD JD', fman: 'ENC BB PT SR' },
  { f01: 'ENC PD AJ', f02: 'PT', f05: 'PD PD AJ', f08: 'MC AJ', f09: 'JD', fman: 'ENC BB PT SR' },
];
export function exampleState() {
  const s = emptyState();
  s.example = true;
  for (const r of ROLES) for (let i = 0; i < SEED_COUNTS[r.key]; i++) makePro(s, r.key);
  const week = mondayOf(new Date());
  s.weeks[week] = {};
  SEED_PLAN.forEach((plan, day) => {
    const used = new Set();
    s.weeks[week][day] = {};
    for (const [fid, txt] of Object.entries(plan)) {
      s.weeks[week][day][fid] = txt.split(' ').map((role) => {
        const p = s.professionals.find((x) => x.role === role && !used.has(x.id));
        used.add(p.id);
        return p.id;
      });
    }
  });
  return s;
}

// ---- Consultas ----------------------------------------------------------------
const activeIn = (x, week) => (!x.since || week >= x.since) && (!x.until || week < x.until);
export const prosIn = (week = store.week, s = store.state) => s.professionals.filter((p) => activeIn(p, week));
export const frontsIn = (week = store.week, s = store.state) => s.fronts.filter((f) => activeIn(f, week));
export const proById = (id) => store.state.professionals.find((p) => p.id === id);
export const frontById = (id) => store.state.fronts.find((f) => f.id === id);
export function cell(week, day, frontId, s = store.state) { return s.weeks[week]?.[day]?.[frontId] || []; }
export function frontOf(week, day, proId, s = store.state) {
  const d = s.weeks[week]?.[day];
  if (!d) return null;
  for (const [fid, ids] of Object.entries(d)) if (ids.includes(proId)) return fid;
  return null;
}
export function setCell(s, week, day, frontId, ids) {
  s.weeks[week] ??= {}; s.weeks[week][day] ??= {};
  if (ids.length) s.weeks[week][day][frontId] = ids; else delete s.weeks[week][day][frontId];
}
export function absenceOf(week, day, proId, s = store.state) { return s.absences?.[week]?.[day]?.[proId] || null; }
export function setAbsence(s, week, day, proId, reason) {
  s.absences ??= {};
  if (reason) {
    assign(s, week, day, proId, null);
    s.absences[week] ??= {}; s.absences[week][day] ??= {};
    s.absences[week][day][proId] = reason;
  } else if (s.absences[week]?.[day]?.[proId]) {
    delete s.absences[week][day][proId];
    if (!Object.keys(s.absences[week][day]).length) delete s.absences[week][day];
    if (!Object.keys(s.absences[week]).length) delete s.absences[week];
  }
}
export function assign(s, week, day, proId, frontId) {
  if (frontId) setAbsence(s, week, day, proId, null);
  const d = s.weeks[week]?.[day];
  if (d) for (const fid of Object.keys(d)) { if (d[fid].includes(proId)) setCell(s, week, day, fid, d[fid].filter((x) => x !== proId)); }
  if (frontId) setCell(s, week, day, frontId, [...cell(week, day, frontId, s), proId]);
}
export function allocationCount(proId, s = store.state) {
  let n = 0;
  for (const w of Object.values(s.weeks)) for (const d of Object.values(w)) for (const ids of Object.values(d)) if (ids.includes(proId)) n++;
  return n;
}
export function proAllocationsBefore(proId, week, s = store.state) {
  return Object.keys(s.weeks).some((wk) => wk < week && Object.values(s.weeks[wk]).some((d) => Object.values(d).some((ids) => ids.includes(proId))));
}

// ---- Alterações com desfazer ------------------------------------------------------
export function commit(fn, label = '') {
  if (store.readOnly) { emit('readonly'); return false; }
  const before = JSON.stringify(store.state);
  fn(store.state);
  const after = JSON.stringify(store.state);
  if (after === before) return false;
  store.undo.push({ snap: before, label }); if (store.undo.length > 80) store.undo.shift();
  store.redo = [];
  scheduleSave(); emit('data');
  return true;
}
export function undo() {
  const u = store.undo.pop(); if (!u) return null;
  store.redo.push({ snap: JSON.stringify(store.state), label: u.label });
  store.state = JSON.parse(u.snap); scheduleSave(); emit('data'); return u.label;
}
export function redo() {
  const r = store.redo.pop(); if (!r) return null;
  store.undo.push({ snap: JSON.stringify(store.state), label: r.label });
  store.state = JSON.parse(r.snap); scheduleSave(); emit('data'); return r.label;
}
export function removePro(s, id, week) {
  const p = s.professionals.find((x) => x.id === id); if (!p) return;
  for (const wk of Object.keys(s.weeks)) if (wk >= week) for (let d = 0; d < 5; d++) assign(s, wk, d, id, null);
  if (proAllocationsBefore(id, week, s)) p.until = week; // preserva o histórico das semanas anteriores
  else s.professionals = s.professionals.filter((x) => x.id !== id);
}
export function removeFront(s, id, week) {
  const f = s.fronts.find((x) => x.id === id); if (!f) return;
  for (const wk of Object.keys(s.weeks)) if (wk >= week) for (let d = 0; d < 5; d++) if (s.weeks[wk][d]) delete s.weeks[wk][d][id];
  const earlier = Object.keys(s.weeks).some((wk) => wk < week && Object.values(s.weeks[wk]).some((d) => d[id]?.length));
  if (earlier) f.until = week; else s.fronts = s.fronts.filter((x) => x.id !== id);
}

// ---- Indicadores ---------------------------------------------------------------------
export function statsFor(week = store.week, s = store.state) {
  const pros = prosIn(week, s), fronts = frontsIn(week, s);
  const available = pros.length;
  const proSet = new Map(pros.map((p) => [p.id, p]));
  const perDay = DAYS.map((name, day) => {
    const byRole = Object.fromEntries(ROLES.map((r) => [r.key, 0]));
    const byType = { adequacao: 0, obra: 0, manutencao: 0 };
    let allocated = 0, activeFronts = 0;
    for (const f of fronts) {
      const ids = cell(week, day, f.id, s).filter((id) => proSet.has(id));
      if (ids.length) { activeFronts++; byType[f.type]++; }
      allocated += ids.length;
      ids.forEach((id) => { byRole[proSet.get(id).role]++; });
    }
    const absent = pros.filter((p) => absenceOf(week, day, p.id, s)).length;
    return { name, day, allocated, available, absent, util: available ? allocated / available : 0, activeFronts, byRole, byType, idle: available - allocated - absent };
  });
  const perFront = fronts.map((f) => {
    const days = DAYS.map((_, d) => cell(week, d, f.id, s).filter((id) => proSet.has(id)));
    const byRole = Object.fromEntries(ROLES.map((r) => [r.key, 0]));
    days.forEach((ids) => ids.forEach((id) => { byRole[proSet.get(id).role]++; }));
    return { front: f, perDay: days.map((x) => x.length), manDays: days.reduce((a, x) => a + x.length, 0), byRole,
      daysActive: days.filter((x) => x.length).length, noLeadDays: days.filter((ids) => ids.length && !ids.some((id) => proSet.get(id).role === 'ENC')).length };
  });
  const perRole = ROLES.map((r) => {
    const count = pros.filter((p) => p.role === r.key).length;
    const manDays = perDay.reduce((a, d) => a + d.byRole[r.key], 0);
    return { role: r, count, manDays, capacity: count * 5, util: count ? manDays / (count * 5) : 0 };
  });
  const manDays = perDay.reduce((a, d) => a + d.allocated, 0);
  const capacity = available * 5;
  return { week, pros, fronts, available, perDay, perFront, perRole, manDays, capacity, util: capacity ? manDays / capacity : 0 };
}
export function weekHistory(s = store.state) {
  return Object.keys(s.weeks).sort().map((week) => { const st = statsFor(week, s); return { week, manDays: st.manDays, util: st.util }; }).filter((x) => x.manDays > 0);
}

// ---- Persistência -------------------------------------------------------------------------
// Na página hospedada, os dados ficam no banco da própria página (capability db):
//   painel/base       equipe, frentes e marcação de exemplo
//   semanas/<semana>  alocações e ausências de cada semana
// Sem acesso ao banco (fora da conta), cai para o armazenamento deste navegador.
const LS_KEY = '2a-alocacao-estado';
function setStatus(v) { store.saveStatus = v; emit('status'); }
function lsSet(v) { try { localStorage.setItem(LS_KEY, v); return true; } catch { return false; } }
function lsGet() { try { return localStorage.getItem(LS_KEY); } catch { return null; } }
function normalize(s) {
  s.professionals ??= []; s.fronts ??= []; s.weeks ??= {}; s.absences ??= {};
  if (!s.fronts.length) s.fronts = defaultFronts();
  for (const f of s.fronts) { f.manager ??= ''; f.model ??= 'auto'; }
  return s;
}
const saved = new Map();          // caminho do documento -> JSON gravado por último
const remote = { base: null, weeks: new Map() };
const WEEK_RE = /^\d{4}-\d{2}-\d{2}$/;
function toDocs(s) {
  const docs = new Map();
  docs.set('painel/base', { example: !!s.example, professionals: s.professionals, fronts: s.fronts });
  const weeks = new Set([...Object.keys(s.weeks || {}), ...Object.keys(s.absences || {})]);
  for (const w of weeks) if (WEEK_RE.test(w)) docs.set(`semanas/${w}`, { days: s.weeks[w] || {}, absences: s.absences?.[w] || {} });
  return docs;
}
const clone = (v) => JSON.parse(JSON.stringify(v));
function fromRemote() {
  const b = remote.base || {};
  const s = { example: !!b.example, professionals: clone(b.professionals || []), fronts: clone(b.fronts || []), weeks: {}, absences: {} };
  for (const [w, d] of remote.weeks) {
    s.weeks[w] = clone(d.days || {});
    if (d.absences && Object.keys(d.absences).length) s.absences[w] = clone(d.absences);
  }
  return normalize(s);
}
function applyRows(rows) {
  remote.base = null; remote.weeks = new Map();
  for (const r of rows) {
    if (r.caminho === 'painel/base') remote.base = r.dados;
    else if (r.caminho.startsWith('semanas/')) { const w = r.caminho.slice(8); if (WEEK_RE.test(w)) remote.weeks.set(w, r.dados); }
  }
}
async function refresh() {
  try { applyRows(await listDocs()); onRemote({ fromCache: false, hasPendingWrites: false }); if (store.saveStatus === 'offline') setStatus('saved'); }
  catch { if (store.mode === 'server') setStatus('offline'); }
}

export async function loadState() {
  if (!cloud.configured) {
    store.mode = 'local';
    const raw = lsGet();
    store.state = raw ? normalize(JSON.parse(raw)) : exampleState();
    setStatus('local');
    return;
  }
  store.mode = 'server';
  store.readOnly = cloud.role !== 'editor';
  try {
    applyRows(await listDocs());
    store.state = remote.base ? fromRemote() : exampleState();
    if (remote.base) for (const [k, v] of toDocs(store.state)) saved.set(k, JSON.stringify(v));
    setStatus(store.readOnly ? 'readonly' : 'saved');
  } catch {
    store.state = exampleState(); store.offline = true;
    setStatus('offline');
  }
  store.loaded = true;
  let t = null;
  subscribe(() => { clearTimeout(t); t = setTimeout(refresh, 300); });
}
let remoteTimer = null;
function onRemote(meta) {
  if (!store.loaded || meta.fromCache || meta.hasPendingWrites || !remote.base) return;
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => {
    if (dirty || saving) return;
    const next = fromRemote();
    const docs = toDocs(next);
    const changed = [...docs].some(([k, v]) => saved.get(k) !== JSON.stringify(v)) || [...saved.keys()].some((k) => !docs.has(k));
    if (!changed && JSON.stringify(next) === JSON.stringify(store.state)) return;
    saved.clear(); for (const [k, v] of docs) saved.set(k, JSON.stringify(v));
    store.state = next; store.offline = false;
    if (store.saveStatus === 'offline') setStatus(store.readOnly ? 'readonly' : 'saved');
    emit('remote');
  }, 400);
}
let saveTimer = null, saving = false, dirty = false;
export function scheduleSave() {
  dirty = true;
  clearTimeout(saveTimer);
  if (store.mode === 'server') setStatus('saving');
  saveTimer = setTimeout(flushSave, 500);
}
export async function flushSave() {
  if (!dirty || saving) return;
  dirty = false;
  if (store.mode !== 'server') { lsSet(JSON.stringify(store.state)); setStatus('local'); return; }
  if (store.readOnly) { setStatus('readonly'); return; }
  if (!saved.size && remote.base === null && !store.state.example) { /* primeira gravação num banco vazio */ }
  saving = true;
  try {
    const docs = toDocs(store.state);
    for (const [path, body] of docs) {
      const j = JSON.stringify(body);
      if (saved.get(path) === j) continue;
      await upsertDoc(path, JSON.parse(j));
      saved.set(path, j);
    }
    for (const path of [...saved.keys()]) if (!docs.has(path)) { await deleteDoc(path); saved.delete(path); }
    setStatus(dirty ? 'saving' : 'saved');
  } catch (e) {
    if (e?.code === '42501') { store.readOnly = true; setStatus('readonly'); }
    else { dirty = true; setStatus('error'); }
  } finally {
    saving = false;
    if (dirty && store.saveStatus === 'saving') flushSave();
  }
}
export function retrySave() { dirty = true; flushSave(); }
