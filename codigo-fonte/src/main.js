import { store, ROLES, ROLE, DAYS, FRONT_TYPES, MODELS, resolveModel, statsFor, weekLabel, shortDate, addWeeks, mondayOf, prosIn, frontsIn, proById, frontById, cell, frontOf, assign, setCell, ABSENCES, absenceOf, setAbsence, iso, dayDate, commit, undo, redo, loadState, retrySave, flushSave, proLabel, proFull, makePro, removePro, removeFront, emptyState, uid, weekHistory, allocationCount, emit, currentDayIndex, scheduleSave } from './data.js';
import { buildDailyWorkbook, readXlsx, pickDailySheet, isDailyRows, planDailyImport } from './daily.js';
import { parseCsv, planImport, weekCsv, databaseCsv, tidyCsv, templateCsv, download } from './csv.js';
import { renderPortraits } from './figure.js';
import { SiteScene, SKY } from './scene.js';
import { Lineup } from './lineup.js';
import * as Charts from './charts.js';
import { exportPdf } from './pdf.js';
import { installFonts, fontsReady } from './fonts.js';
import { cloud, initCloud } from './cloud.js';
import { Plan2D } from './plan2d.js';
import { photos, loadPhotos, uploadPhoto, updatePhoto, deletePhoto } from './photos.js';
import { subscribe } from './cloud.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'];
const lower = (s) => s.toLowerCase();
const dayPrep = (d) => `na ${lower(DAYS[d])}`;
const pct = (v) => `${Math.round(v * 100)}%`;
const qty = (n, a, b) => `${n} ${n === 1 ? a : b}`;

let site = null, plan2d = null, plan2dOk = false, lineup = null, portraits = {}, webgl = true;
const ui = { view: 'site', side: { type: 'day' }, playing: false, tour: false, towers: false, hintDone: false };

const face = (role, cls = '') => (portraits[role] ? `<img class="${cls}" src="${portraits[role]}" alt="">` : `<span class="coin ${cls}" style="--c:${ROLE[role].color}">${role}</span>`);

// ---- Avisos e diálogos ------------------------------------------------------
let toastTimer;
function toast(msg, actions = [], ms = 6500) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>`;
  actions.forEach(([label, fn]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.hidden = true; fn(); }; t.appendChild(b); });
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
function ask({ title, text, ok = 'Confirmar', danger = false, cancel = 'Cancelar' }) {
  return new Promise((res) => {
    const d = $('#dlg');
    d.innerHTML = `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="dlg-actions"><button id="dlgNo">${esc(cancel)}</button><button id="dlgOk" class="${danger ? 'danger' : 'primary'}">${esc(ok)}</button></div>`;
    const end = (v) => { d.close(); res(v); };
    $('#dlgNo', d).onclick = () => end(false); $('#dlgOk', d).onclick = () => end(true);
    d.oncancel = (e) => { e.preventDefault(); end(false); };
    d.showModal();
  });
}

// ---- Cena ------------------------------------------------------------------------
function assignmentMap(week = store.week, day = store.day) {
  const m = new Map();
  for (const f of frontsIn(week)) for (const id of cell(week, day, f.id)) m.set(id, f.id);
  return m;
}
const presentPros = (week, day) => prosIn(week).filter((p) => !absenceOf(week, day, p.id));
const vizFocus = (id) => { site?.focusFront(id); if (plan2dOk) plan2d.focusFront(id); };
const vizHome = () => { site?.home(); if (plan2dOk) plan2d.home(); };
function syncScene(instant = false) {
  if (!site) {
    if (plan2dOk && plan2d.setData({ fronts: frontsIn(), pros: presentPros(store.week, store.day), assignment: assignmentMap() })) { $('#plan2d').classList.add('art'); return; }
    $('#plan2d')?.classList.remove('art');
    renderPlan(); return;
  }
  site.sync({ fronts: frontsIn(), pros: presentPros(store.week, store.day), assignment: assignmentMap(), instant });
}
function renderPlan() {
  const el = $('#planTiles'); if (!el) return;
  const fronts = frontsIn(), pros = prosIn();
  const absent = new Set(pros.filter((p) => absenceOf(store.week, store.day, p.id)).map((p) => p.id));
  const placed = new Set();
  const focus = ui.side.type === 'front' ? ui.side.id : null;
  const man = (p) => `<span class="plan-man" title="${esc(proFull(p))}"><i style="--c:${ROLE[p.role].color}">${p.role}</i><span>${esc(proLabel(p))}</span></span>`;
  const order = (a, b) => ROLES.findIndex((r) => r.key === a.role) - ROLES.findIndex((r) => r.key === b.role);
  const tiles = fronts.map((f) => {
    const list = cell(store.week, store.day, f.id).map(proById).filter(Boolean).sort(order);
    list.forEach((p) => placed.add(p.id));
    return `<div class="plan-tile t-${f.type} ${list.length ? '' : 'empty'} ${focus === f.id ? 'on' : ''}" data-plan="${f.id}">
      <div class="plan-roof"><div><b>${esc(f.name)}</b><small>Gestor: ${f.manager ? esc(f.manager) : 'a definir'}</small></div><span class="n">${list.length}</span></div>
      <div class="plan-body">${list.length ? list.map(man).join('') : '<span class="plan-empty">Sem equipe neste dia</span>'}</div></div>`;
  });
  const yard = pros.filter((p) => !placed.has(p.id) && !absent.has(p.id)).sort(order);
  tiles.unshift(`<div class="plan-tile yard" data-plan=""><div class="plan-roof"><div><b>Pátio 2A</b><small>Sem frente${absent.size ? `, ${absent.size} ${absent.size === 1 ? 'ausente' : 'ausentes'}` : ''}</small></div><span class="n">${yard.length}</span></div>
    <div class="plan-body">${yard.length ? yard.map(man).join('') : '<span class="plan-empty">Toda a equipe tem frente</span>'}</div></div>`);
  el.innerHTML = `${ui.tv ? '' : '<p class="plan-note">Planta 2D: este navegador não abre a maquete 3D.</p>'}<div class="plan-grid">${tiles.join('')}</div>`;
  if (focus) el.querySelector(`[data-plan="${focus}"]`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
}
function setSky(day) {
  const s = $('#stage').style;
  s.setProperty('--sky-top', SKY[day].top); s.setProperty('--sky-bottom', SKY[day].bottom);
}
function moveSun(day) {
  const pos = [10, 30, 50, 70, 90][day];
  const t = (pos - 10) / 80; const h = 4 * t * (1 - t);
  const sun = $('#sun'); sun.style.left = `${pos}%`; sun.style.bottom = `${60 + h * 22}px`;
}
function setDay(day, { fromPlayback = false } = {}) {
  if (!fromPlayback) stopPlay();
  store.day = day;
  setSky(day); moveSun(day);
  site?.setDay(day);
  syncScene();
  if (ui.view === 'board') renderBoard(); if (ui.view === 'charts') renderCharts();
  renderDays(); renderSide();
}
function setWeek(week) {
  stopPlay(); store.week = week; emit('data');
  const has = Object.keys(store.state.weeks[week] || {}).length;
  if (!has) toast('Semana sem alocações. Toda a equipe está no pátio.', [['Copiar semana anterior', copyPreviousWeek]]);
}

// ---- Dias ----------------------------------------------------------------------------
function renderDays() {
  const st = statsFor();
  $('#dayButtons').innerHTML = st.perDay.map((d, i) => `<button data-d="${i}" class="${i === store.day ? 'on' : ''}" aria-pressed="${i === store.day}" title="${esc(d.name)}: ${d.allocated} em obra, ${d.activeFronts} frentes"><b>${DS[i]} ${shortDate(store.week, i)}</b><small>${d.allocated} em ${d.activeFronts} frentes</small></button>`).join('');
}

// ---- Painel lateral ---------------------------------------------------------------------
function chip(p, { remove = false, link = false, draggable = false, note = '' } = {}) {
  return `<span class="chip ${link ? 'link' : ''} ${note ? 'abs' : ''}" ${link ? `data-pro="${p.id}" role="button" tabindex="0"` : ''} ${draggable ? `draggable="true" data-drag="${p.id}"` : ''} title="${esc(proFull(p))}">${face(p.role)}<span class="nm">${esc(proLabel(p))}${note ? `, ${esc(note.toLowerCase())}` : ''}</span>${remove ? `<button data-rm="${p.id}" aria-label="Tirar ${esc(proLabel(p))} da frente">×</button>` : ''}</span>`;
}
function renderSide() {
  const el = $('#side'); if (!el) return;
  const s = ui.side;
  if (s.type === 'pro' && proById(s.id)) return renderProSide(el, proById(s.id));
  if (s.type === 'front' && frontById(s.id)) return renderFrontSide(el, frontById(s.id));
  ui.side = { type: 'day' }; site?.select(null);
  const st = statsFor(); const d = st.perDay[store.day];
  const allocated = assignmentMap();
  const absent = st.pros.filter((p) => absenceOf(store.week, store.day, p.id));
  const free = st.pros.filter((p) => !allocated.has(p.id) && !absenceOf(store.week, store.day, p.id));
  const noLead = st.fronts.filter((f) => { const ids = cell(store.week, store.day, f.id); return ids.length && !ids.some((id) => proById(id)?.role === 'ENC'); });
  const stopped = st.fronts.filter((f) => !cell(store.week, store.day, f.id).length);
  el.innerHTML = `
    <h2>${DAYS[store.day]}, ${shortDate(store.week, store.day)}</h2>
    <div class="big"><div><b>${d.allocated}</b><span>de ${d.available} em obra</span></div><div><b>${pct(d.util)}</b><span>utilização</span></div><div><b>${d.activeFronts}</b><span>de ${st.fronts.length} frentes</span></div></div>
    <section><h3>Efetivo do dia</h3><div class="role-tally">${ROLES.map((r) => `<button data-role-focus="${r.key}" title="${esc(r.plural)}">${face(r.key)}<b>${d.byRole[r.key]}</b><br><small>${r.key}</small></button>`).join('')}</div></section>
    <section><h3>No pátio (${free.length})</h3>${free.length ? `<div class="chips">${free.map((p) => chip(p, { link: true })).join('')}</div>` : '<p class="sub">Toda a equipe tem frente hoje.</p>'}</section>
    ${absent.length ? `<section><h3>Ausentes (${absent.length})</h3><div class="chips">${absent.map((p) => chip(p, { link: true, note: absenceOf(store.week, store.day, p.id) })).join('')}</div></section>` : ''}
    ${stopped.length ? `<section><h3>Frentes sem equipe (${stopped.length})</h3><ul class="list-plain">${stopped.map((f) => `<li><button data-front-open="${f.id}">${esc(f.name)}</button></li>`).join('')}</ul></section>` : ''}
    ${noLead.length ? `<section><h3>Equipes sem encarregado (${noLead.length})</h3><ul class="list-plain">${noLead.map((f) => `<li><button data-front-open="${f.id}">${esc(f.name)}</button></li>`).join('')}</ul></section>` : ''}`;
}
function renderProSide(el, p) {
  const fronts = frontsIn();
  const today = frontOf(store.week, store.day, p.id);
  el.innerHTML = `
    <button class="quiet back" data-back>Voltar ao resumo do dia</button>
    <div class="portrait-head">${face(p.role)}<div><h2>${esc(proLabel(p))}</h2><span class="sub">${esc(ROLE[p.role].name)}, ${esc(p.code)}</span></div></div>
    <label class="field">Nome<input id="proName" value="${esc(p.name)}" placeholder="Sem nome cadastrado" maxlength="60"></label>
    <section><h3>Agenda da semana</h3><table class="agenda"><tbody>${DAYS.map((d, i) => {
      const cur = frontOf(store.week, i, p.id) || '';
      return `<tr class="${i === store.day ? 'today' : ''}"><td>${DS[i]}</td><td><select data-agenda="${i}" aria-label="Frente ${d}"><option value="">Pátio, sem frente</option>${fronts.map((f) => `<option value="${f.id}" ${f.id === cur ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<optgroup label="Ausente">${ABSENCES.map((a) => `<option value="abs:${a}" ${absenceOf(store.week, i, p.id) === a ? 'selected' : ''}>${a}</option>`).join('')}</optgroup></select></td></tr>`;
    }).join('')}</tbody></table>
    <div class="btn-row"><button id="proAll" ${today ? '' : 'disabled'}>Manter ${today ? esc(frontById(today).name) : 'a frente'} a semana toda</button></div></section>
    <section><div class="btn-row"><button id="proFocus">Ver na maquete</button><button class="danger" id="proDel">Excluir profissional</button></div></section>`;
  $('#proName', el).onchange = (e) => commit((s) => { s.professionals.find((x) => x.id === p.id).name = e.target.value.trim(); });
  $$('[data-agenda]', el).forEach((sel) => { sel.onchange = () => commit((s) => {
    const dd = +sel.dataset.agenda;
    if (sel.value.startsWith('abs:')) setAbsence(s, store.week, dd, p.id, sel.value.slice(4));
    else { setAbsence(s, store.week, dd, p.id, null); assign(s, store.week, dd, p.id, sel.value || null); }
  }); });
  const all = $('#proAll', el); if (all) all.onclick = () => { commit((s) => { for (let d = 0; d < 5; d++) assign(s, store.week, d, p.id, today); }); toast(`${proLabel(p)} ficou em ${frontById(today).name} a semana toda.`, [['Desfazer', doUndo]]); };
  $('#proFocus', el).onclick = () => { site?.focusAgent(p.id); site?.waveAgent(p.id); };
  $('#proDel', el).onclick = () => deletePro(p);
}
function renderFrontSide(el, f) {
  const st = statsFor();
  const pf = st.perFront.find((x) => x.front.id === f.id);
  const ids = cell(store.week, store.day, f.id);
  const pros = ids.map(proById).filter(Boolean);
  el.innerHTML = `
    <button class="quiet back" data-back>Voltar ao resumo do dia</button>
    <h2>${esc(f.name)}</h2><span class="sub">${FRONT_TYPES[f.type]}, ${pf ? qty(pf.manDays, 'homem-dia', 'homens-dia') : ''} na semana</span>
    <label class="field">Gestor da frente<input id="frontMgr" value="${esc(f.manager)}" placeholder="Digite o nome do gestor" maxlength="60" autocomplete="off"></label>
    <section><div class="mini-days">${DS.map((d, i) => `<button data-d="${i}" class="${i === store.day ? 'on' : ''}"><b>${pf?.perDay[i] ?? 0}</b><small>${d}</small></button>`).join('')}</div></section>
    <section><h3>${DAYS[store.day]} (${pros.length})</h3>${pros.length ? `<div class="chips">${pros.map((p) => chip(p, { remove: true, link: true })).join('')}</div>` : '<p class="sub">Nenhum profissional nesta frente hoje.</p>'}
    <div class="btn-row"><button class="primary" id="frontAdd">Alocar profissional</button>${pros.length ? '<button id="frontAll">Repetir equipe na semana</button>' : ''}</div></section>`;
  $('#frontAdd', el).onclick = (e) => openPicker(e.currentTarget, store.day, f.id);
  const mgr = $('#frontMgr', el);
  mgr.onchange = () => setManager(f.id, mgr.value);
  mgr.onkeydown = (e) => { if (e.key === 'Enter') mgr.blur(); };
  if (ui.focusManager) { ui.focusManager = false; mgr.focus(); mgr.select(); }
  const fa = $('#frontAll', el);
  if (fa) fa.onclick = () => { commit((s) => { for (let d = 0; d < 5; d++) if (d !== store.day) for (const id of ids) assign(s, store.week, d, id, f.id); }); toast(`Equipe de ${f.name} repetida na semana.`, [['Desfazer', doUndo]]); };
}
function setManager(fid, value) {
  const v = value.trim();
  const f = frontById(fid); if (!f || (f.manager || '') === v) return;
  commit((s) => { s.fronts.find((x) => x.id === fid).manager = v; });
  toast(v ? `${v} é o gestor de ${f.name}.` : `${f.name} ficou sem gestor.`, [['Desfazer', doUndo]], 4000);
}
const managerLine = (f) => (f.manager ? `Gestor: ${esc(f.manager)}` : '<span class="nomgr">Gestor: a definir</span>');
function openSidePro(id) { ui.side = { type: 'pro', id }; site?.select(id); renderSide(); if (ui.view !== 'site') switchView('site'); }
function openSideFront(id) { ui.side = { type: 'front', id }; site?.select(null); renderSide(); if (!site && !plan2dOk) renderPlan(); }

// ---- Seletor de profissionais ---------------------------------------------------------
function openPicker(anchor, day, frontId) {
  const pop = $('#picker');
  const pros = prosIn();
  const here = new Set(cell(store.week, day, frontId));
  const f = frontById(frontId);
  pop.innerHTML = `<header><b>${esc(f.name)}, ${lower(DAYS[day])}</b><input id="pkFilter" placeholder="Filtrar por nome ou sigla" aria-label="Filtrar profissionais"></header><div class="opts" id="pkOpts"></div>`;
  const opts = $('#pkOpts', pop);
  const draw = (q = '') => {
    const nq = q.trim().toLowerCase();
    let html = '';
    const candidates = pros.filter((p) => !here.has(p.id) && (!nq || proFull(p).toLowerCase().includes(nq) || ROLE[p.role].name.toLowerCase().includes(nq)));
    const row = (p) => {
      const where = frontOf(store.week, day, p.id);
      return `<button data-pick="${p.id}">${face(p.role)}<span>${esc(proLabel(p))}<small>${esc(ROLE[p.role].name)}${where ? `, hoje em ${esc(frontById(where)?.name || '')}` : ', livre'}</small></span></button>`;
    };
    const free = candidates.filter((p) => !frontOf(store.week, day, p.id));
    const busy = candidates.filter((p) => frontOf(store.week, day, p.id));
    if (free.length) html += `<h4>Livres</h4>${free.map(row).join('')}`;
    if (busy.length) html += `<h4>Em outra frente (serão movidos)</h4>${busy.map(row).join('')}`;
    opts.innerHTML = html || '<div class="empty">Nenhum profissional encontrado.</div>';
  };
  draw();
  $('#pkFilter', pop).oninput = (e) => draw(e.target.value);
  opts.onclick = (e) => {
    const b = e.target.closest('[data-pick]'); if (!b) return;
    commit((s) => assign(s, store.week, day, b.dataset.pick, frontId));
    closePicker();
  };
  pop.hidden = false;
  const r = anchor.getBoundingClientRect();
  const h = pop.offsetHeight;
  pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 300))}px`;
  pop.style.top = `${r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 4}px`;
  $('#pkFilter', pop).focus();
  setTimeout(() => document.addEventListener('pointerdown', outsidePicker), 0);
}
function outsidePicker(e) { if (!e.target.closest('#picker')) closePicker(); }
function closePicker() { $('#picker').hidden = true; document.removeEventListener('pointerdown', outsidePicker); }

// ---- Quadro -----------------------------------------------------------------------------
function renderBoard() {
  const el = $('#view-board'); const st = statsFor();
  const dlist = ui.tv ? [store.day] : [0, 1, 2, 3, 4];
  const allocated = DAYS.map((_, d) => assignmentMap(store.week, d));
  const todayMon = mondayOf(new Date()) === store.week ? currentDayIndex() : -1;
  el.innerHTML = `
    <div class="board-tools"><h2>${ui.tv ? `Equipes de ${esc(lower(DAYS[store.day]))}, ${shortDate(store.week, store.day)}` : `Quadro da semana de ${esc(weekLabel(store.week))}`}</h2>
      <button id="bdCopy">Copiar semana anterior</button>
      <button id="bdRepeat">Repetir ${lower(DAYS[store.day])} na semana</button>
      <button class="danger" id="bdClear">Limpar semana</button></div>
    <div class="board-wrap"><table class="board ${ui.tv ? 'tv-day' : ''}"><thead><tr><th class="corner">Frente de serviço</th>${dlist.map((i) => [DAYS[i], i]).map(([d, i]) => `<th class="${i === store.day ? 'on' : ''}"><button data-d="${i}">${d}<small>${shortDate(store.week, i)}, ${st.perDay[i].allocated} em obra</small></button></th>`).join('')}</tr></thead>
    <tbody>${st.fronts.map((f) => `<tr><th scope="row"><button data-front-go="${f.id}">${esc(f.name)}</button><small class="mgr">${managerLine(f)}</small><small>${FRONT_TYPES[f.type]}</small></th>${dlist.map((d) => {
      const pros = cell(store.week, d, f.id).map(proById).filter(Boolean);
      return `<td data-cell="${f.id}" data-day="${d}" class="${d === todayMon ? 'today-col' : ''}"><div class="chips">${pros.map((p) => chip(p, { draggable: true, remove: true })).join('')}</div><button class="add-cell" data-add="${f.id}" data-day="${d}" aria-label="Alocar em ${esc(f.name)}, ${DAYS[d]}" title="Alocar profissional">+</button>${pros.length ? `<span class="cell-n">${pros.length}</span>` : ''}</td>`;
    }).join('')}</tr>`).join('')}
    <tr class="free"><th scope="row"><button disabled style="opacity:1;cursor:default">Sem frente</button><small>Pátio 2A</small></th>${dlist.map((d) => {
      const pros = st.pros.filter((p) => !allocated[d].has(p.id) && !absenceOf(store.week, d, p.id));
      return `<td data-cell="" data-day="${d}"><div class="chips">${pros.map((p) => chip(p, { draggable: true })).join('')}</div>${pros.length ? `<span class="cell-n">${pros.length}</span>` : ''}</td>`;
    }).join('')}</tr>
    ${dlist.some((d) => st.pros.some((p) => absenceOf(store.week, d, p.id))) ? `<tr class="free absent"><th scope="row"><button disabled style="opacity:1;cursor:default">Ausentes</button><small>Falta, atestado, férias</small></th>${dlist.map((d) => {
      const pros = st.pros.filter((p) => absenceOf(store.week, d, p.id));
      return `<td data-cell="" data-day="${d}"><div class="chips">${pros.map((p) => chip(p, { draggable: true, note: absenceOf(store.week, d, p.id) })).join('')}</div>${pros.length ? `<span class="cell-n">${pros.length}</span>` : ''}</td>`;
    }).join('')}</tr>` : ''}</tbody></table></div>`;
  $('#bdCopy', el).onclick = copyPreviousWeek;
  $('#bdRepeat', el).onclick = repeatDay;
  $('#bdClear', el).onclick = clearWeek;
}
async function copyPreviousWeek() {
  const prev = addWeeks(store.week, -1);
  const data = store.state.weeks[prev];
  if (!data || !Object.keys(data).length) { toast('A semana anterior não tem alocações para copiar.'); return; }
  const has = Object.values(store.state.weeks[store.week] || {}).some((d) => Object.keys(d).length);
  if (has && !(await ask({ title: 'Substituir esta semana?', text: 'As alocações da semana aberta serão trocadas pelas da semana anterior.', ok: 'Substituir' }))) return;
  commit((s) => {
    const valid = new Set(prosIn(store.week, s).map((p) => p.id));
    const fronts = new Set(frontsIn(store.week, s).map((f) => f.id));
    s.weeks[store.week] = {};
    for (const [d, byFront] of Object.entries(data)) for (const [fid, ids] of Object.entries(byFront)) if (fronts.has(fid)) { const keep = ids.filter((id) => valid.has(id)); if (keep.length) setCell(s, store.week, +d, fid, keep); }
  });
  toast('Semana anterior copiada.', [['Desfazer', doUndo]]);
}
async function repeatDay() {
  const src = store.state.weeks[store.week]?.[store.day];
  if (!src || !Object.keys(src).length) { toast(`${DAYS[store.day]} está vazia. Aloque alguém antes de repetir.`); return; }
  if (!(await ask({ title: `Repetir ${lower(DAYS[store.day])} na semana?`, text: 'Os outros quatro dias passam a ter exatamente a mesma distribuição.', ok: 'Repetir' }))) return;
  commit((s) => { for (let d = 0; d < 5; d++) if (d !== store.day) s.weeks[store.week][d] = JSON.parse(JSON.stringify(src)); });
  toast('Distribuição repetida na semana.', [['Desfazer', doUndo]]);
}
async function clearWeek() {
  if (!(await ask({ title: 'Limpar esta semana?', text: `Todas as alocações de ${weekLabel(store.week)} serão removidas. A equipe e as frentes continuam cadastradas.`, ok: 'Limpar semana', danger: true }))) return;
  commit((s) => { delete s.weeks[store.week]; });
  toast('Semana limpa.', [['Desfazer', doUndo]]);
}

// ---- Indicadores --------------------------------------------------------------------------
function renderCharts() {
  const el = $('#view-charts'); const st = statsFor();
  const sel = store.day;
  const best = st.perDay.reduce((a, b) => (b.util > a.util ? b : a), st.perDay[0]);
  const low = [...st.perRole].filter((r) => r.count).sort((a, b) => a.util - b.util)[0];
  const peak = st.perDay.reduce((a, b) => (b.allocated > a.allocated ? b : a), st.perDay[0]);
  const ads = st.perFront.filter((f) => f.front.type === 'adequacao');
  const adsTop = [...ads].sort((a, b) => b.manDays - a.manDays)[0];
  const adsStopped = ads.filter((a) => !a.manDays);
  const counts = Object.fromEntries(Object.keys(FRONT_TYPES).map((k) => [k, st.fronts.filter((f) => f.type === k).length]));
  const avgActive = st.perDay.reduce((a, d) => a + d.activeFronts, 0) / 5;
  const hist = weekHistory();
  if (!st.available) { el.innerHTML = '<div class="empty-state"><h2>Sem equipe cadastrada</h2><p>Adicione profissionais na aba Equipe ou importe a planilha para ver os indicadores.</p></div>'; return; }
  el.innerHTML = `<div class="charts">
    <article class="pane span-5"><h3>Utilização</h3><p class="find">${st.manDays ? `Maior ocupação na ${lower(best.name)}. ${low ? `${esc(low.role.plural)} têm a menor utilização.` : ''}` : 'Sem alocações nesta semana.'}</p>
      <div class="hero-util"><b>${pct(st.util)}</b><span>${st.manDays} de ${st.capacity} homens-dia possíveis</span></div>
      ${Charts.utilByDay(st, sel)}<h4>Por profissão</h4>${Charts.utilByRole(st)}</article>
    <article class="pane span-7"><h3>Obra</h3><p class="find">Efetivo em obra a cada dia. Pico de ${peak.allocated} ${dayPrep(peak.day)}.</p>${Charts.obraHistogram(st, sel)}</article>
    <article class="pane span-7"><h3>Adequação</h3><p class="find">${adsTop?.manDays ? `${esc(adsTop.front.name)} concentra mais gente (${adsTop.manDays} homens-dia).` : 'Sem equipe nas adequações nesta semana.'}${adsStopped.length ? ` ${qty(adsStopped.length, 'adequação ficou', 'adequações ficaram')} sem equipe.` : ''}</p>${Charts.adequacaoHeat(st, sel) || '<p class="empty-state">Nenhuma frente do tipo adequação cadastrada.</p>'}</article>
    <article class="pane span-5"><h3>Frentes de serviço</h3><p class="find">Quantas frentes tiveram equipe a cada dia.</p>
      <div class="tiles"><div><b>${st.fronts.length}</b><span>Cadastradas</span></div><div><b>${counts.adequacao}</b><span>Adequação</span></div><div><b>${counts.obra}</b><span>Obra</span></div><div><b>${counts.manutencao}</b><span>Manutenção</span></div></div>
      ${Charts.frontsByDay(st, sel)}<p class="find" style="margin-top:6px">Média de ${avgActive.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} frentes ativas por dia.</p></article>
    <article class="pane span-12"><h3>Homens-dia por frente</h3><p class="find">Toda a semana, da frente com mais gente para a com menos. As cores são as mesmas das profissões no gráfico de obra.</p>${Charts.frontsRanking(st)}</article>
    ${hist.length >= 2 ? `<article class="pane span-12"><h3>Semanas registradas</h3><p class="find">Clique em uma coluna para abrir a semana.</p>${Charts.weeksHistory(hist, store.week)}</article>` : ''}
  </div>`;
}

// ---- Equipe ----------------------------------------------------------------------------------
function renderTeam() {
  const st = statsFor();
  $('#teamSum').textContent = `${qty(st.available, 'profissional', 'profissionais')} ativos na semana aberta. Clique em um boneco para vê-lo trabalhar; arraste para girá-lo.`;
  $('#roleCols').innerHTML = ROLES.map((r) => {
    const list = st.pros.filter((p) => p.role === r.key);
    return `<div class="role-col" style="--c:${r.color}"><div class="rn"><span class="swatch"></span>${r.name}</div><small class="sg">Sigla ${r.key}</small>
      <div class="stepper"><button data-step="-1" data-role="${r.key}" aria-label="Remover ${r.name}" ${list.length ? '' : 'disabled'}>−</button><input type="number" min="0" max="99" value="${list.length}" data-qty="${r.key}" aria-label="Quantidade de ${r.plural}"><button data-step="1" data-role="${r.key}" aria-label="Adicionar ${r.name}">+</button></div>
      <ul class="people">${list.map((p) => `<li title="${esc(p.code)}"><input value="${esc(p.name)}" placeholder="${esc(p.code)}" data-name="${p.id}" aria-label="Nome de ${esc(p.code)}"><button data-del="${p.id}" aria-label="Excluir ${esc(proLabel(p))}" title="Excluir">×</button></li>`).join('')}</ul></div>`;
  }).join('');
  const autoName = (f) => MODELS[resolveModel({ ...f, model: 'auto' })].toLowerCase();
  $('#frontsList').innerHTML = `<div class="front-row head"><span>Frente</span><span>Gestor</span><span>Tipo</span><span>Modelo na maquete</span><span></span></div>` + st.fronts.map((f) => `<div class="front-row"><input value="${esc(f.name)}" data-fname="${f.id}" aria-label="Nome da frente" maxlength="40"><input value="${esc(f.manager)}" data-fmgr="${f.id}" aria-label="Gestor de ${esc(f.name)}" placeholder="Gestor a definir" maxlength="60"><select data-ftype="${f.id}" aria-label="Tipo">${Object.entries(FRONT_TYPES).map(([k, v]) => `<option value="${k}" ${k === f.type ? 'selected' : ''}>${v}</option>`).join('')}</select><select data-fmodel="${f.id}" aria-label="Modelo 3D de ${esc(f.name)}">${Object.entries(MODELS).map(([k, v]) => `<option value="${k}" ${k === (f.model || 'auto') ? 'selected' : ''}>${k === 'auto' ? `Automático: ${autoName(f)}` : v}</option>`).join('')}</select><button data-fdel="${f.id}" aria-label="Excluir ${esc(f.name)}" title="Excluir frente">×</button></div>`).join('');
}
const addSince = (s) => (Object.keys(s.weeks).some((w) => w < store.week) ? store.week : null);
function pickToRemove(role, n) {
  const list = prosIn().filter((p) => p.role === role);
  const score = (p) => [0, 1, 2, 3, 4].filter((d) => frontOf(store.week, d, p.id)).length * 100 + (p.name ? 10 : 0);
  return [...list].sort((a, b) => score(a) - score(b) || b.code.localeCompare(a.code)).slice(0, n);
}
async function changeQty(role, target) {
  target = Math.max(0, Math.min(99, target | 0));
  const list = prosIn().filter((p) => p.role === role);
  if (target > list.length) {
    commit((s) => { for (let i = list.length; i < target; i++) makePro(s, role, '', addSince(s)); });
    toast(`${ROLE[role].plural}: agora são ${target}. Novos profissionais aguardam no pátio.`, [['Desfazer', doUndo]]);
    lineup?.perform(role);
  } else if (target < list.length) {
    const rem = pickToRemove(role, list.length - target);
    const busy = rem.filter((p) => [0, 1, 2, 3, 4].some((d) => frontOf(store.week, d, p.id)));
    if (busy.length && !(await ask({ title: `Reduzir ${lower(ROLE[role].plural)}?`, text: `${busy.map(proLabel).join(', ')} ${busy.length === 1 ? 'tem alocações' : 'têm alocações'} nesta semana, que serão removidas. As semanas anteriores não mudam.`, ok: 'Reduzir', danger: true }))) { renderTeam(); return; }
    commit((s) => rem.forEach((p) => removePro(s, p.id, store.week)));
    toast(`${ROLE[role].plural}: agora são ${target}.`, [['Desfazer', doUndo]]);
  }
}
async function deletePro(p) {
  const n = allocationCount(p.id);
  if (n && !(await ask({ title: `Excluir ${proLabel(p)}?`, text: 'Ele sai da semana aberta e das seguintes. As semanas anteriores continuam como foram registradas.', ok: 'Excluir', danger: true }))) return;
  commit((s) => removePro(s, p.id, store.week));
  if (ui.side.type === 'pro' && ui.side.id === p.id) { ui.side = { type: 'day' }; renderSide(); }
  toast(`${proLabel(p)} foi excluído.`, [['Desfazer', doUndo]]);
}
function dialogAddPro() {
  const d = $('#dlg');
  d.innerHTML = `<h2>Adicionar profissional</h2><label class="field">Profissão<select id="apRole">${ROLES.map((r) => `<option value="${r.key}">${r.name} (${r.key})</option>`).join('')}</select></label><label class="field">Nome (opcional)<input id="apName" maxlength="60" placeholder="Sem nome, entra com o código da sigla"></label><div class="dlg-actions"><button id="apNo">Cancelar</button><button class="primary" id="apOk">Adicionar</button></div>`;
  d.oncancel = null;
  $('#apNo', d).onclick = () => d.close();
  $('#apOk', d).onclick = () => {
    const role = $('#apRole', d).value, name = $('#apName', d).value;
    let created; commit((s) => { created = makePro(s, role, name, addSince(s)); });
    d.close(); lineup?.perform(role);
    toast(`${proLabel(created)} entrou na equipe e aguarda no pátio.`, [['Desfazer', doUndo]]);
  };
  d.showModal();
}

// ---- Reprodução ---------------------------------------------------------------------------------
let playToken = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function banner(title, text) { const b = $('#banner'); b.innerHTML = `<b>${esc(title)}</b><span>${esc(text)}</span>`; b.hidden = false; }
// ---- Modo TV: exibição contínua, sem edição ------------------------------------------------
let tvToken = 0, wakeLock = null, idleTimer = null;
async function keepAwake() {
  try { if (ui.tv && navigator.wakeLock && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch { wakeLock = null; }
}
function tvClock() {
  const n = new Date();
  $('#tvClock').textContent = `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}
function markUpdated() {
  const n = new Date();
  $('#tvUpd').textContent = `Dados de ${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}
function poke() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'), 4000);
}
function enterTv() {
  if (ui.tv) return;
  ui.tv = true; document.body.classList.add('tv'); $('#tvbar').hidden = false;
  $('#exportMenu').hidden = true;
  closePicker(); if ($('#dlg').open) $('#dlg').close();
  tvClock(); markUpdated(); poke(); keepAwake();
  ui.tvClockTimer = setInterval(tvClock, 15000);
  tvLoop();
}
function exitTv() {
  if (!ui.tv) return;
  ui.tv = false; tvToken++;
  document.body.classList.remove('tv', 'idle'); $('#tvbar').hidden = true;
  clearInterval(ui.tvClockTimer);
  try { wakeLock?.release(); } catch { /* sem efeito */ }
  wakeLock = null;
  stopPlay(false); $('#banner').hidden = true; site?.setAutoRotate(false);
  if (location.hash === '#tv') history.replaceState(null, '', location.pathname + location.search);
  try { if (document.fullscreenElement) document.exitFullscreen(); } catch { /* sem efeito */ }
  switchView('site'); vizHome();
}
// O modo TV mostra só o dia de hoje (no fim de semana, a segunda-feira seguinte).
function tvToday() {
  const now = new Date(); const wd = now.getDay();
  if (wd === 0 || wd === 6) { const d = new Date(now); d.setDate(d.getDate() + (wd === 6 ? 2 : 1)); return { week: mondayOf(d), day: 0 }; }
  return { week: mondayOf(now), day: wd - 1 };
}
async function tvLoop() {
  const token = ++tvToken;
  const alive = () => ui.tv && token === tvToken;
  const wait = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (!alive()) return false; await sleep(250); } return alive(); };
  while (alive()) {
    const { week, day } = tvToday();
    if (store.week !== week) { store.week = week; emit('data'); }
    // 1. Canteiro do dia, visão geral
    switchView('site'); ui.side = { type: 'day' }; site?.select(null);
    setDay(day, { fromPlayback: true }); vizHome(); site?.setAutoRotate(true, 0.18);
    const st = statsFor().perDay[day];
    banner(`${DAYS[day]}, ${shortDate(store.week, day)}`, `${qty(st.allocated, 'profissional', 'profissionais')} em ${qty(st.activeFronts, 'frente', 'frentes')}`);
    if (!(await wait(6000))) return;
    $('#banner').hidden = true;
    if (!(await wait(18000))) return;
    site?.setAutoRotate(false);
    // 2. Visita às frentes com equipe hoje
    const list = frontsIn().filter((f) => cell(store.week, day, f.id).length);
    for (const f of list) {
      vizFocus(f.id); openSideFront(f.id);
      if (!(await wait(5000))) return;
    }
    ui.side = { type: 'day' }; renderSide(); vizHome();
    if (!(await wait(4000))) return;
    // 3. Fotos das atividades do dia
    if (!(await tvShowPhotos(alive, wait))) return;
    // 4. Quadro só com a coluna de hoje
    switchView('board'); $('#view-board').scrollTop = 0;
    if (!(await wait(10000))) return;
    smoothScroll($('#view-board'));
    if (!(await wait(10000))) return;
  }
}
function smoothScroll(el) {
  try { el.scrollTo({ top: el.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch { el.scrollTop = el.scrollHeight; }
}
function stopPlay(restore = true) {
  if (!ui.playing && !ui.tour) return;
  playToken++; ui.playing = false; ui.tour = false;
  $('#banner').hidden = true; site?.setAutoRotate(false);
  $('#btnPlay').textContent = '▶ Reproduzir a semana'; $('#btnTour').textContent = 'Visitar frentes';
  if (restore) vizHome();
}
async function playWeek() {
  if (ui.playing) { stopPlay(); return; }
  stopPlay(false); switchView('site');
  const token = ++playToken; ui.playing = true; ui.side = { type: 'day' }; site?.select(null);
  $('#btnPlay').textContent = '■ Parar';
  vizHome(); site?.setAutoRotate(true);
  const first = store.day;
  for (let d = 0; d < 5; d++) {
    setDay(d, { fromPlayback: true });
    const st = statsFor().perDay[d];
    banner(`${DAYS[d]} ${shortDate(store.week, d)}`, `${qty(st.allocated, 'profissional', 'profissionais')} em ${qty(st.activeFronts, 'frente', 'frentes')}, ${pct(st.util)} de utilização`);
    await sleep(3400);
    if (token !== playToken) return;
  }
  const w = statsFor();
  banner('Semana concluída', `${w.manDays} homens-dia, ${pct(w.util)} de utilização`);
  site?.waveAll();
  await sleep(2600);
  if (token !== playToken) return;
  stopPlay(); setDay(first);
}
async function tourFronts() {
  if (ui.tour) { stopPlay(); return; }
  stopPlay(false); switchView('site');
  const list = frontsIn().filter((f) => cell(store.week, store.day, f.id).length);
  if (!list.length) { toast(`Nenhuma frente com equipe ${dayPrep(store.day)}.`); return; }
  const token = ++playToken; ui.tour = true; $('#btnTour').textContent = '■ Parar a visita';
  for (const f of list) {
    vizFocus(f.id); openSideFront(f.id);
    const ids = cell(store.week, store.day, f.id).map(proById).filter(Boolean);
    const count = ROLES.filter((r) => ids.some((p) => p.role === r.key)).map((r) => `${ids.filter((p) => p.role === r.key).length} ${r.key}`).join(', ');
    banner(f.name, count);
    await sleep(3000);
    if (token !== playToken) return;
  }
  stopPlay(); ui.side = { type: 'day' }; renderSide();
}

// ---- Importar / Exportar -----------------------------------------------------------------------------
async function handleFile(file) {
  if (!file) return;
  let plan;
  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf.slice(0, 4));
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const sheets = await readXlsx(buf);
      const daily = pickDailySheet(sheets);
      const first = sheets.find((x) => !x.hidden) || sheets[0];
      plan = daily ? planDailyImport(daily.rows, store.state) : planImport(first?.rows || []);
    } else {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { text = new TextDecoder('windows-1252').decode(buf); }
      const rows = parseCsv(text);
      plan = isDailyRows(rows) ? planDailyImport(rows, store.state) : planImport(text);
    }
  } catch (e) { console.error(e); toast('Não consegui ler o arquivo. Feche-o no Excel e tente de novo.'); return; }
  const d = $('#dlg');
  if (plan.ok && plan.daily) { showDailyPreview(file, plan); return; }
  if (!plan.ok) {
    d.innerHTML = `<h2>Importação não realizada</h2><p>${esc(plan.error)}</p><div class="dlg-actions"><button id="x1">Baixar modelo CSV</button><button class="primary" id="x2">Fechar</button></div>`;
    $('#x1', d).onclick = () => download('modelo_alocacao_2A.csv', templateCsv());
    $('#x2', d).onclick = () => d.close();
    d.oncancel = null; d.showModal(); return;
  }
  const s = plan.summary;
  d.innerHTML = `<h2>Pré-visualização da importação</h2><p>${esc(file.name)}</p>
    <div class="summary"><div><b>${s.allocations}</b><span>Alocações</span></div>${s.managers ? `<div><b>${s.managers}</b><span>Gestores</span></div>` : ''}<div><b>${s.weeks.length}</b><span>${s.weeks.length === 1 ? 'Semana' : 'Semanas'}</span></div><div><b>${s.pros}</b><span>Profissionais novos</span></div><div><b>${s.fronts}</b><span>Frentes novas</span></div></div>
    ${s.weeks.length ? `<p>${s.weeks.length === 1 ? 'Semana' : 'Semanas'} ${s.weeks.map((w) => esc(weekLabel(w))).join('; ')} ${s.weeks.length === 1 ? 'será substituída' : 'serão substituídas'} pelo conteúdo do arquivo.</p>` : '<p>O arquivo só atualiza a equipe; nenhuma semana muda.</p>'}
    ${plan.startFresh ? '<p>Os dados de exemplo serão descartados.</p>' : ''}
    ${plan.warnings.length ? `<h3>Pontos a conferir (${plan.warnings.length})</h3><ul class="warns">${plan.warnings.slice(0, 60).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <div class="dlg-actions"><button id="imNo">Cancelar</button><button class="primary" id="imOk">Aplicar importação</button></div>`;
  d.oncancel = null;
  $('#imNo', d).onclick = () => d.close();
  $('#imOk', d).onclick = () => {
    commit((st) => { Object.assign(st, plan.next); });
    d.close();
    if (s.weeks.length && !s.weeks.includes(store.week)) { store.week = s.weeks[s.weeks.length - 1]; emit('data'); }
    toast(`Importação aplicada: ${qty(s.allocations, 'alocação', 'alocações')}.`, [['Desfazer', doUndo]]);
    site?.waveAll();
  };
  d.showModal();
}
function showDailyPreview(file, plan) {
  const d = $('#dlg'); const s = plan.summary;
  const when = `${lower(DAYS[plan.day])}, ${shortDate(plan.week, plan.day)}`;
  d.innerHTML = `<h2>Programação de ${esc(when)}</h2><p>${esc(file.name)}</p>
    <div class="summary"><div><b>${s.allocations}</b><span>Em frentes</span></div><div><b>${s.absent}</b><span>Ausentes</span></div><div><b>${s.pros}</b><span>Profissionais novos</span></div><div><b>${s.fronts}</b><span>Frentes novas</span></div></div>
    <p>A programação de ${esc(when)} será trocada pela da planilha. Os outros dias não mudam.</p>
    ${plan.notes.length ? `<h3>Observações da 2A (${plan.notes.length})</h3><ul class="warns notes">${plan.notes.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    ${plan.warnings.length ? `<h3>Pontos a conferir (${plan.warnings.length})</h3><ul class="warns">${plan.warnings.slice(0, 60).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
    <div class="dlg-actions"><button id="imNo">Cancelar</button><button class="primary" id="imOk">Aplicar programação</button></div>`;
  d.oncancel = null;
  $('#imNo', d).onclick = () => d.close();
  $('#imOk', d).onclick = () => {
    commit((st) => { Object.assign(st, plan.next); });
    d.close();
    store.week = plan.week; setDay(plan.day);
    switchView('site');
    toast(`Programação de ${when} aplicada: ${s.allocations} em frentes, ${s.absent} ${s.absent === 1 ? 'ausente' : 'ausentes'}.`, [['Desfazer', doUndo]]);
    site?.waveAll();
  };
  d.showModal();
}
async function downloadDaily() {
  try {
    const { blob, date } = await buildDailyWorkbook(store.state, store.week, store.day);
    const r = await download(`2A_programacao_${iso(date)}.xlsx`, blob);
    if (r !== 'declined') toast(`Planilha de ${lower(DAYS[store.day])}, ${shortDate(store.week, store.day)} baixada. Envie para a 2A preencher.`);
  } catch (e) { console.error(e); toast('Não foi possível gerar a planilha diária.'); }
}
function dialogImport() {
  const d = $('#dlg');
  d.innerHTML = `<h2>Importar planilha</h2><p>Aceita a planilha diária devolvida pela 2A (Excel ou CSV) e o quadro semanal em CSV. Você confere o resultado antes de aplicar.</p>
  <div class="format-help"><b>Planilha diária:</b> baixe em Exportar CSV, opção Planilha diária para a 2A, envie para a empreiteira e importe o arquivo devolvido. Só o dia da planilha muda.</div>
  <div class="format-help"><b>Quadro semanal:</b> em cada célula, separe os profissionais com <code>+</code> ou vírgula. Vale escrever:
  <br><code>2 PD</code> quantidade por sigla, <code>PD-01</code> código, <code>João Silva (PD)</code> nome com sigla, ou só <code>João Silva</code> se já estiver cadastrado.</div>
  <div class="dlg-actions"><button id="imTpl">Baixar modelo em branco</button><button id="imCancel">Cancelar</button><button class="primary" id="imPick">Escolher arquivo</button></div>`;
  d.oncancel = null;
  $('#imTpl', d).onclick = () => download('modelo_alocacao_2A.csv', templateCsv());
  $('#imCancel', d).onclick = () => d.close();
  $('#imPick', d).onclick = () => { d.close(); $('#fileInput').click(); };
  d.showModal();
}
async function doPdf() {
  stopPlay(false);
  const busy = $('#busy'); busy.hidden = false;
  await new Promise((r) => setTimeout(r, 60));
  try {
    const r = await exportPdf({ site: webgl ? { captureWeek } : null, portraits });
    if (r !== 'declined') toast('PDF pronto. Confira na pasta de downloads.');
  } catch (e) {
    console.error(e); toast('Não foi possível gerar o PDF. Tente de novo; se persistir, reinicie o painel.');
  } finally { busy.hidden = true; }
}
function captureWeek(curDay) {
  const r = site.renderer; const oldPr = r.getPixelRatio();
  const savePos = site.camera.position.clone(), saveTgt = site.controls.target.clone(), aspect = site.camera.aspect, towers = site.towers, sel = site.selected;
  if (towers) site.setTowers(false);
  site.select(null); site.stop();
  const shoot = (day, w, h, q) => {
    r.setPixelRatio(1); r.setSize(w, h, false);
    site.camera.aspect = w / h; site.camera.updateProjectionMatrix();
    const pose = site.homePose(); site.camera.position.copy(pose.pos); site.camera.lookAt(pose.tgt); site.controls.target.copy(pose.tgt);
    site.applySky(day); site.dayState = { from: day, to: day, t: 1 };
    site.sync({ fronts: frontsIn(), pros: presentPros(store.week, day), assignment: assignmentMap(store.week, day), instant: true });
    site.settle(); for (const a of site.agents.values()) site.tickAgent(a, 0, 3.3);
    return site.snapshot(SKY[day]).toDataURL('image/jpeg', q);
  };
  const hero = shoot(curDay, 1800, 1032, 0.9);
  const days = [0, 1, 2, 3, 4].map((d) => shoot(d, 800, 400, 0.82));
  r.setPixelRatio(oldPr);
  site.applySky(curDay); site.dayState = { from: curDay, to: curDay, t: 1 };
  site.camera.position.copy(savePos); site.controls.target.copy(saveTgt);
  site.resize();
  site.camera.aspect = aspect; site.camera.updateProjectionMatrix();
  syncScene(true);
  if (towers) site.setTowers(true);
  site.select(sel);
  if (ui.view === 'site') site.start();
  return { hero, days };
}

// ---- Vistas -----------------------------------------------------------------------------------------
function switchView(v) {
  ui.view = v;
  $$('.tabs button').forEach((b) => { const on = b.dataset.view === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  $$('.view').forEach((s) => s.classList.toggle('on', s.id === `view-${v}`));
  if (site) { if (v === 'site') site.start(); else { site.stop(); stopPlay(false); } }
  if (plan2dOk) { if (v === 'site') plan2d.start(); else plan2d.stop(); }
  if (lineup) { if (v === 'team') lineup.start(); else lineup.stop(); }
  renderAll();
}
function renderStatus() {
  const el = $('#status'); el.classList.remove('bad');
  const s = store.saveStatus;
  el.title = '';
  if (s === 'saved') el.textContent = 'Salvo na nuvem';
  else if (s === 'saving') el.textContent = 'Salvando';
  else if (s === 'local') { el.textContent = 'Salvo só neste navegador'; el.title = 'O banco não está configurado. Preencha o arquivo config.js.'; }
  else if (s === 'offline') { el.classList.add('bad'); el.textContent = 'Sem conexão com o banco'; el.title = 'Os dados podem estar desatualizados. A página tenta de novo sozinha.'; }
  else if (s === 'readonly') { el.textContent = 'Somente leitura'; el.title = 'Esta conta só visualiza o painel.'; }
  else if (s === 'error') { el.classList.add('bad'); el.innerHTML = 'Não salvo <button id="retry">Tentar de novo</button>'; $('#retry').onclick = retrySave; } else el.textContent = '';
  $('#undo').disabled = !store.undo.length; $('#redo').disabled = !store.redo.length;
}
// ---- Fotos das atividades ----------------------------------------------------------------------
const WD = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const frontName = (id) => frontById(id)?.name || 'Sem frente';
let photoLoading = null, photoErr = '';
function weekRange(week) { return [iso(dayDate(week, 0)), iso(dayDate(week, 6))]; }
async function ensurePhotos(force = false) {
  const [a, b] = weekRange(store.week);
  if (!force && photos.from === a && photos.to === b && photos.loaded) return;
  if (photoLoading && !force) return photoLoading;
  photoLoading = loadPhotos(a, b).then(() => { photoErr = ''; }).catch((e) => { photoErr = e?.message || 'erro'; }).finally(() => { photoLoading = null; if (ui.view === 'photos') renderPhotos(); });
  return photoLoading;
}
function renderPhotos() {
  const el = $('#view-photos');
  const [a] = weekRange(store.week);
  if (photos.from !== a) { ensurePhotos(); }
  const online = cloud.configured;
  const list = photos.from === a ? photos.list : [];
  const weekly = list.filter((p) => p.semana);
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ d, date: iso(dayDate(store.week, d)), items: list.filter((p) => !p.semana && p.data === iso(dayDate(store.week, d))) })).filter((x) => x.d < 5 || x.items.length);
  const card = (p) => `<button class="ph-card" data-photo="${esc(p.path)}"><img src="${esc(p.url)}" alt="${esc(p.legenda || frontName(p.frente))}" loading="lazy"><span><b>${esc(frontName(p.frente))}</b>${p.legenda ? `<small>${esc(p.legenda)}</small>` : ''}</span></button>`;
  el.innerHTML = `<div class="ph-head"><div><h2>Fotos da semana de ${esc(weekLabel(store.week))}</h2>
    <p>${online ? 'As fotos de cada dia aparecem no modo TV. Dá para enviar pelo celular, direto da obra.' : 'As fotos precisam da conexão com o Supabase.'}</p></div>
    <button class="primary" id="btnPhotoAdd" ${online ? '' : 'disabled'}>Enviar fotos</button></div>
    ${photoErr ? `<p class="ph-err">Não foi possível carregar as fotos: ${esc(photoErr)}</p>` : ''}
    ${photoLoading && !list.length ? '<p class="ph-empty">Carregando fotos…</p>' : ''}
    ${weekly.length ? `<section class="ph-day ph-week"><h3>Repetidas na semana toda <small>${qty(weekly.length, 'foto', 'fotos')}, aparecem na TV todos os dias desta semana</small></h3><div class="ph-grid">${weekly.map(card).join('')}</div></section>` : ''}
    ${days.map((x) => `<section class="ph-day"><h3>${WD[x.d]}, ${shortDate(store.week, x.d)} <small>${qty(x.items.length, 'foto', 'fotos')}</small></h3>
      ${x.items.length ? `<div class="ph-grid">${x.items.map(card).join('')}</div>` : '<p class="ph-empty">Nenhuma foto neste dia.</p>'}
    </section>`).join('')}`;
  const add = $('#btnPhotoAdd', el); if (add) add.onclick = () => $('#photoInput').click();
  $$('.ph-card', el).forEach((c) => { c.onclick = () => editPhoto(photos.list.find((p) => p.path === c.dataset.photo)); });
}
function frontOptions(sel) { return frontsIn().map((f) => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join(''); }
function dayOptions(selDate) {
  return [0, 1, 2, 3, 4, 5, 6].map((d) => { const v = iso(dayDate(store.week, d)); return `<option value="${v}" ${v === selDate ? 'selected' : ''}>${WD[d]}, ${shortDate(store.week, d)}</option>`; }).join('');
}
function photoDialog(title, inner, okLabel) {
  return new Promise((res) => {
    const d = $('#dlg');
    d.innerHTML = `<h2>${esc(title)}</h2><div class="ph-form">${inner}</div><div class="dlg-actions"><button id="dlgDel" class="danger" hidden>Apagar foto</button><button id="dlgNo">Cancelar</button><button id="dlgOk" class="primary">${esc(okLabel)}</button></div>`;
    const end = (v) => { d.close(); res(v); };
    $('#dlgNo', d).onclick = () => end(null);
    $('#dlgOk', d).onclick = () => end({ data: $('#phDay', d).value, frente: $('#phFront', d).value, legenda: $('#phCap', d).value.trim(), semana: $('#phWeek', d).checked });
    d.querySelector('#dlgDel').onclick = () => end({ apagar: true });
    d.showModal();
  });
}
async function onPhotoFiles(files) {
  files = [...files].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  if (!files.length) return;
  const today = iso(new Date());
  const [a, b] = weekRange(store.week);
  const def = today >= a && today <= b ? today : iso(dayDate(store.week, store.day));
  const sideFront = ui.side?.type === 'front' ? ui.side.id : (frontsIn()[0]?.id || '');
  const urls = files.slice(0, 6).map((f) => URL.createObjectURL(f));
  const r = await photoDialog(qty(files.length, 'foto para enviar', 'fotos para enviar'), `
    <div class="ph-thumbs">${urls.map((u) => `<img src="${u}" alt="">`).join('')}${files.length > 6 ? `<span>+${files.length - 6}</span>` : ''}</div>
    <label>Dia<select id="phDay">${dayOptions(def)}</select></label>
    <label>Frente de serviço<select id="phFront">${frontOptions(sideFront)}</select></label>
    <label>Legenda (opcional)<input id="phCap" maxlength="120" placeholder="Ex.: assentamento de piso no corredor"></label>
    <label class="ph-check"><input type="checkbox" id="phWeek"> Repetir na semana toda (aparece na TV de segunda a sexta)</label>`, 'Enviar');
  urls.forEach((u) => URL.revokeObjectURL(u));
  $('#photoInput').value = '';
  if (!r) return;
  let ok = 0, fail = 0, lastErr = '';
  for (const f of files) {
    toast(`Enviando foto ${ok + fail + 1} de ${files.length}…`, [], 60000);
    try { await uploadPhoto(f, r); ok++; } catch (e) { fail++; lastErr = e?.message || String(e); console.error(e); }
  }
  toast(fail ? `${qty(ok, 'foto enviada', 'fotos enviadas')}, ${fail} com erro (${lastErr}).` : qty(ok, 'foto enviada.', 'fotos enviadas.'), [], fail ? 15000 : 6500);
  await ensurePhotos(true);
}
async function editPhoto(p) {
  if (!p) return;
  const r = await (async () => {
    const pr = photoDialog('Foto', `<img class="ph-big" src="${esc(p.url)}" alt="">
      <label>Dia<select id="phDay">${dayOptions(p.data)}</select></label>
      <label>Frente de serviço<select id="phFront">${frontOptions(p.frente)}</select></label>
      <label>Legenda<input id="phCap" maxlength="120" value="${esc(p.legenda || '')}"></label>
      <label class="ph-check"><input type="checkbox" id="phWeek" ${p.semana ? 'checked' : ''}> Repetir na semana toda (aparece na TV de segunda a sexta)</label>`, 'Salvar');
    $('#dlgDel').hidden = false;
    return pr;
  })();
  if (!r) return;
  try {
    if (r.apagar) {
      if (!(await ask({ title: 'Apagar esta foto?', text: 'Ela some do painel e da TV.', ok: 'Apagar', danger: true }))) return;
      await deletePhoto(p); toast('Foto apagada.');
    } else { await updatePhoto(p, r); toast('Foto atualizada.'); }
  } catch (e) { toast(`Não foi possível salvar: ${e?.message || 'erro'}`); }
  await ensurePhotos(true);
}
// Etapa de fotos do modo TV: as de hoje; se ainda não houver, as do último dia com fotos (até 7 dias).
async function tvPhotoList() {
  const now = new Date(); const from = new Date(now); from.setDate(from.getDate() - 7);
  const to = new Date(now); to.setDate(to.getDate() + 6);
  let list = [];
  try { list = await loadPhotos(iso(from), iso(to)); } catch { return null; }
  if (!list.length) return null;
  const today = iso(now), wk = mondayOf(now);
  const weekly = list.filter((p) => p.semana && mondayOf(new Date(`${p.data}T12:00:00`)) === wk);
  const daily = list.filter((p) => !p.semana && p.data <= iso(now));
  let date = today, items = daily.filter((p) => p.data === today);
  if (!items.length && !weekly.length && daily.length) { date = daily[daily.length - 1].data; items = daily.filter((p) => p.data === date); }
  items = [...items, ...weekly];
  if (!items.length) return null;
  return { date, today: date === today, items: items.slice(-15) };
}
function preload(url) { return new Promise((res) => { const i = new Image(); i.onload = () => res(true); i.onerror = () => res(false); i.src = url; setTimeout(() => res(false), 15000); }); }
async function tvShowPhotos(alive, wait) {
  let set = null;
  try { set = await tvPhotoList(); } catch (e) { console.error(e); }
  if (!set || !alive()) return true;
  const el = $('#tvPhotos');
  const dt = new Date(`${set.date}T12:00:00`); const wd = (dt.getDay() + 6) % 7;
  const head = `${set.today ? 'Fotos de hoje' : 'Últimas fotos'}: ${lower(WD[wd])}, ${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
  el.innerHTML = `<div class="tvp-head">${esc(head)}</div><div class="tvp-stage"></div><div class="tvp-cap"></div><div class="tvp-dots">${set.items.map(() => '<i></i>').join('')}</div>`;
  el.hidden = false;
  const stage = $('.tvp-stage', el), cap = $('.tvp-cap', el), dots = $$('.tvp-dots i', el);
  try {
    for (let i = 0; i < set.items.length; i++) {
      const p = set.items[i];
      if (!(await preload(p.url))) continue;
      if (!alive()) return false;
      const im = document.createElement('img'); im.src = p.url; im.alt = '';
      stage.appendChild(im);
      requestAnimationFrame(() => im.classList.add('on'));
      [...stage.children].slice(0, -1).forEach((o) => { o.classList.remove('on'); setTimeout(() => o.remove(), 900); });
      cap.innerHTML = `<b>${esc(frontName(p.frente))}</b>${p.legenda ? `<span>${esc(p.legenda)}</span>` : ''}<small>${i + 1} de ${set.items.length}</small>`;
      dots.forEach((d, k) => d.classList.toggle('on', k === i));
      if (!(await wait(7000))) return false;
    }
    return true;
  } finally { el.hidden = true; el.innerHTML = ''; }
}

function renderAll() {
  $('#wkLabel').textContent = weekLabel(store.week);
  $('#dailyLabel').textContent = `Planilha diária para a 2A: ${lower(DAYS[store.day])}, ${shortDate(store.week, store.day)}`;
  $('#exampleBar').hidden = !store.state.example;
  renderDays(); renderSide();
  if (ui.view === 'board') renderBoard();
  if (ui.view === 'charts') renderCharts();
  if (ui.view === 'team') renderTeam();
  if (ui.view === 'photos') renderPhotos();
  renderStatus();
}
function doUndo() { const l = undo(); if (l === null) toast('Nada para desfazer.'); }
function doRedo() { redo(); }

// ---- Eventos ----------------------------------------------------------------------------------------
function bindEvents() {
  $('#photoInput').addEventListener('change', (e) => onPhotoFiles(e.target.files));
  $$('.tabs button').forEach((b) => { b.onclick = () => switchView(b.dataset.view); });
  $('#wkPrev').onclick = () => setWeek(addWeeks(store.week, -1));
  $('#wkNext').onclick = () => setWeek(addWeeks(store.week, 1));
  $('#wkLabel').onclick = () => setWeek(mondayOf(new Date()));
  $('#undo').onclick = doUndo; $('#redo').onclick = doRedo;
  $('#btnImport').onclick = dialogImport; $('#exImport').onclick = dialogImport;
  $('#exClear').onclick = async () => {
    if (await ask({ title: 'Começar do zero?', text: 'A equipe e as alocações de exemplo serão apagadas. As 10 frentes do modelo continuam.', ok: 'Apagar exemplo', danger: true })) {
      commit((s) => { Object.assign(s, emptyState()); });
      toast('Pronto. Cadastre a equipe na aba Equipe ou importe a planilha.', [['Abrir Equipe', () => switchView('team')]]);
    }
  };
  $('#fileInput').onchange = (e) => { handleFile(e.target.files[0]); e.target.value = ''; };
  const btnExp = $('#btnExport'), menu = $('#exportMenu');
  btnExp.onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; btnExp.setAttribute('aria-expanded', !menu.hidden); };
  document.addEventListener('click', () => { menu.hidden = true; btnExp.setAttribute('aria-expanded', false); });
  menu.onclick = (e) => {
    const k = e.target.closest('[data-export]')?.dataset.export; if (!k) return;
    if (k === 'week') download(`2A_semana_${store.week}.csv`, weekCsv());
    if (k === 'db') download(`2A_banco_completo_${new Date().toISOString().slice(0, 10)}.csv`, databaseCsv());
    if (k === 'tidy') download(`2A_base_analise_${new Date().toISOString().slice(0, 10)}.csv`, tidyCsv());
    if (k === 'template') download('modelo_alocacao_2A.csv', templateCsv());
    if (k === 'daily') downloadDaily();
  };
  $('#btnPdf').onclick = doPdf;
  $('#btnTv').onclick = () => { location.hash = 'tv'; enterTv(); };
  $('#tvExit').onclick = exitTv;
  $('#tvFull').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { toast('Use F11 no navegador para tela cheia.'); } keepAwake(); };
  addEventListener('hashchange', () => { if (location.hash === '#tv') enterTv(); else if (ui.tv) exitTv(); });
  addEventListener('pointermove', () => { if (ui.tv) poke(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });
  $('#btnPlay').onclick = playWeek; $('#btnTour').onclick = tourFronts;
  $('#btnHome').onclick = () => { stopPlay(false); ui.side = { type: 'day' }; site?.select(null); renderSide(); vizHome(); };
  $('#btnTowers').onclick = (e) => { ui.towers = !ui.towers; e.currentTarget.setAttribute('aria-pressed', ui.towers); site?.setTowers(ui.towers); };
  $('#btnAddPro').onclick = dialogAddPro;
  $('#btnAddFront').onclick = () => {
    const n = frontsIn().filter((f) => f.type === 'adequacao').length + 1;
    commit((s) => { s.fronts.push({ id: uid('f'), name: `Adequação ${String(n).padStart(2, '0')}`, type: 'adequacao', manager: '', model: 'auto', since: null, until: null }); });
    toast('Frente adicionada. Ajuste o nome e o tipo na lista.', [['Desfazer', doUndo]]);
  };

  // Delegação de cliques
  document.addEventListener('click', (e) => {
    const t = e.target;
    const dBtn = t.closest('[data-d]'); if (dBtn) { setDay(+dBtn.dataset.d); return; }
    if (t.closest('[data-back]')) { ui.side = { type: 'day' }; site?.select(null); renderSide(); return; }
    const rm = t.closest('[data-rm]');
    if (rm) {
      e.stopPropagation();
      const td = rm.closest('td[data-cell]');
      const day = td ? +td.dataset.day : store.day;
      commit((s) => assign(s, store.week, day, rm.dataset.rm, null));
      return;
    }
    const pro = t.closest('[data-pro]'); if (pro) { openSidePro(pro.dataset.pro); site?.waveAgent(pro.dataset.pro); return; }
    const fo = t.closest('[data-front-open]'); if (fo) { openSideFront(fo.dataset.frontOpen); vizFocus(fo.dataset.frontOpen); return; }
    const fg = t.closest('[data-front-go]'); if (fg) { switchView('site'); openSideFront(fg.dataset.frontGo); vizFocus(fg.dataset.frontGo); return; }
    const add = t.closest('[data-add]'); if (add) { e.stopPropagation(); openPicker(add, +add.dataset.day, add.dataset.add); return; }
    const rf = t.closest('[data-role-focus]'); if (rf) { switchView('team'); lineup?.perform(rf.dataset.roleFocus); return; }
    const mark = t.closest('.vm');
    if (mark) {
      if (mark.dataset.week) { setWeek(mark.dataset.week); return; }
      if (mark.dataset.front) { if (mark.dataset.day !== undefined) store.day = +mark.dataset.day; setSky(store.day); moveSun(store.day); site?.setDay(store.day); switchView('site'); syncScene(); openSideFront(mark.dataset.front); vizFocus(mark.dataset.front); return; }
      if (mark.dataset.day !== undefined) setDay(+mark.dataset.day);
    }
    const step = t.closest('[data-step]');
    if (step) { const list = prosIn().filter((p) => p.role === step.dataset.role); changeQty(step.dataset.role, list.length + +step.dataset.step); return; }
    const del = t.closest('[data-del]'); if (del) { deletePro(proById(del.dataset.del)); return; }
    const fdel = t.closest('[data-fdel]');
    if (fdel) {
      const f = frontById(fdel.dataset.fdel);
      ask({ title: `Excluir ${f.name}?`, text: 'A frente sai da semana aberta e das seguintes, com as alocações dessas semanas. Semanas anteriores não mudam.', ok: 'Excluir frente', danger: true }).then((yes) => {
        if (yes) { commit((s) => removeFront(s, f.id, store.week)); toast(`${f.name} foi excluída.`, [['Desfazer', doUndo]]); }
      });
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.qty) changeQty(t.dataset.qty, parseInt(t.value, 10) || 0);
    if (t.dataset.name) commit((s) => { s.professionals.find((p) => p.id === t.dataset.name).name = t.value.trim(); });
    if (t.dataset.fname) { const v = t.value.trim(); if (v) commit((s) => { s.fronts.find((f) => f.id === t.dataset.fname).name = v; }); else renderTeam(); }
    if (t.dataset.ftype) commit((s) => { s.fronts.find((f) => f.id === t.dataset.ftype).type = t.value; });
    if (t.dataset.fmgr) setManager(t.dataset.fmgr, t.value);
    if (t.dataset.fmodel) commit((s) => { s.fronts.find((f) => f.id === t.dataset.fmodel).model = t.value; });
  });

  // Arrastar chips no quadro
  const board = $('#view-board');
  board.addEventListener('dragstart', (e) => {
    const c = e.target.closest('[data-drag]'); if (!c) return;
    e.dataTransfer.setData('text/plain', c.dataset.drag); e.dataTransfer.effectAllowed = 'move';
  });
  board.addEventListener('dragover', (e) => { const td = e.target.closest('td[data-cell]'); if (td) { e.preventDefault(); $$('td.over', board).forEach((x) => x !== td && x.classList.remove('over')); td.classList.add('over'); } });
  board.addEventListener('dragleave', (e) => { const td = e.target.closest('td[data-cell]'); if (td && !td.contains(e.relatedTarget)) td.classList.remove('over'); });
  board.addEventListener('drop', (e) => {
    const td = e.target.closest('td[data-cell]'); if (!td) return;
    e.preventDefault(); td.classList.remove('over');
    const id = e.dataTransfer.getData('text/plain'); if (!proById(id)) return;
    commit((s) => { if (!td.dataset.cell) setAbsence(s, store.week, +td.dataset.day, id, null); assign(s, store.week, +td.dataset.day, id, td.dataset.cell || null); });
  });

  // Soltar arquivo CSV em qualquer lugar
  let dragDepth = 0;
  const isFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragenter', (e) => { if (isFile(e)) { dragDepth++; $('#filedrop').hidden = false; } });
  addEventListener('dragleave', (e) => { if (isFile(e) && --dragDepth <= 0) { dragDepth = 0; $('#filedrop').hidden = true; } });
  addEventListener('dragover', (e) => { if (isFile(e)) e.preventDefault(); });
  addEventListener('drop', (e) => { if (isFile(e)) { e.preventDefault(); dragDepth = 0; $('#filedrop').hidden = true; handleFile(e.dataTransfer.files[0]); } });

  // Dicas dos gráficos
  const tip = $('#tip');
  document.addEventListener('mousemove', (e) => {
    const m = e.target.closest?.('.vm[data-tip]');
    if (!m) { if (!tip.dataset.scene) tip.hidden = true; return; }
    tip.textContent = m.dataset.tip; tip.hidden = false; placeTip(e.clientX, e.clientY);
  });

  // Teclado
  addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('[data-pro]')) { e.target.click(); return; }
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { if (typing) return; e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { if (typing) return; e.preventDefault(); doRedo(); return; }
    if (typing || $('#dlg').open) return;
    if (e.key === 'Escape') { if (ui.tv) { exitTv(); return; } closePicker(); stopPlay(); }
    if (e.key === 'ArrowLeft' && store.day > 0 && ui.view !== 'team') setDay(store.day - 1);
    if (e.key === 'ArrowRight' && store.day < 4 && ui.view !== 'team') setDay(store.day + 1);
  });
  addEventListener('beforeunload', () => { flushSave(); });
}
function placeTip(x, y) {
  const tip = $('#tip'); const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(innerWidth - w - 8, x + 14)}px`;
  tip.style.top = `${y + h + 22 > innerHeight ? y - h - 12 : y + 16}px`;
}

function initScene() {
  try {
    site = new SiteScene($('#siteCanvas'), {
      onInterrupt: () => { if (ui.playing || ui.tour) stopPlay(false); },
      onSelectPro: openSidePro,
      onSelectFront: (id, onLabel) => { if (onLabel) ui.focusManager = true; openSideFront(id); },
      onSelectNone: () => { ui.side = { type: 'day' }; site.select(null); renderSide(); },
      onHover: (id, fid, e) => {
        const tip = $('#tip');
        if (id) {
          const p = proById(id); const f = frontOf(store.week, store.day, id);
          tip.dataset.scene = '1'; tip.innerHTML = `<b>${esc(proFull(p))}</b><br>${esc(ROLE[p.role].name)}, ${f ? esc(frontById(f)?.name) : 'no pátio'}`;
          tip.hidden = false; placeTip(e.clientX, e.clientY);
        } else if (fid) {
          const f = frontById(fid); const n = cell(store.week, store.day, fid).length;
          tip.dataset.scene = '1'; tip.innerHTML = `<b>${esc(f.name)}</b><br>Gestor: ${f.manager ? esc(f.manager) : 'a definir'}<br>${qty(n, 'profissional', 'profissionais')} ${dayPrep(store.day)}. Clique para ver a equipe ou editar o gestor.`;
          tip.hidden = false; placeTip(e.clientX, e.clientY);
        } else if (tip.dataset.scene) { delete tip.dataset.scene; tip.hidden = true; }
      },
      onDragStart: () => { $('#tip').hidden = true; delete $('#tip').dataset.scene; },
      onDragOver: (fid, yard, x, y) => {
        const tag = $('#dropTag');
        if (fid || yard) { tag.textContent = fid ? `Soltar em ${frontById(fid).name}` : 'Soltar no pátio'; tag.hidden = false; tag.style.left = `${x + 16}px`; tag.style.top = `${y + 14}px`; } else tag.hidden = true;
      },
      onDragEnd: (id, target) => {
        $('#dropTag').hidden = true;
        if (target === undefined) return;
        const cur = frontOf(store.week, store.day, id);
        if ((target || null) === (cur || null)) { syncScene(); return; }
        const p = proById(id);
        commit((s) => assign(s, store.week, store.day, id, target));
        site.waveAgent(id);
        hideHint();
        const where = target ? frontById(target).name : 'o pátio';
        const acts = [['Desfazer', doUndo]];
        if (target) acts.unshift(['Manter a semana toda', () => { commit((s) => { for (let d = 0; d < 5; d++) assign(s, store.week, d, id, target); }); toast(`${proLabel(p)} ficou em ${where} a semana toda.`, [['Desfazer', doUndo]]); }]);
        toast(`${proLabel(p)} foi para ${where} ${dayPrep(store.day)}.`, acts);
      },
    });
    lineup = new Lineup($('#lineupCanvas'));
  } catch (err) {
    console.error(err); webgl = false; site = null; lineup = null;
    // Sem 3D (navegador de TV, por exemplo): mostra a planta 2D no mesmo lugar.
    $('#siteCanvas').style.display = 'none';
    $('#btnTowers').hidden = true; $('#hint').hidden = true;
    $('#lineupWrap').style.display = 'none';
    const tab = document.querySelector('.tabs [data-view="site"]'); if (tab) tab.textContent = 'Canteiro';
    const plan = document.createElement('div'); plan.className = 'plan2d'; plan.id = 'plan2d';
    plan.innerHTML = '<div class="plan-art" id="planArt"></div><div class="plan-tiles" id="planTiles"></div>';
    $('#stage').insertBefore(plan, $('#stage').firstChild);
    plan2d = new Plan2D($('#planArt'), {
      padTop: () => (ui.tv ? 16 : 56), padBottom: () => (ui.tv ? 16 : 96),
      onSelectFront: (id, onLabel) => { if (ui.tv) return; if (onLabel) ui.focusManager = true; openSideFront(id); vizFocus(id); },
      onSelectPro: (id) => { if (!ui.tv) openSidePro(id); },
      onSelectNone: () => { if (ui.tv) return; ui.side = { type: 'day' }; renderSide(); vizHome(); },
    });
    plan2d.load().then(() => { plan2dOk = true; plan2d.start(); syncScene(true); }).catch(() => { plan2dOk = false; syncScene(true); });
    $('#planTiles').addEventListener('click', (e) => {
      const t = e.target.closest('[data-plan]'); if (!t || ui.tv) return;
      if (t.dataset.plan) { openSideFront(t.dataset.plan); renderPlan(); }
    });
  }
}
function hideHint() { ui.hintDone = true; $('#hint').hidden = true; try { localStorage.setItem('2a-dica', '1'); } catch { /* opcional */ } }

async function boot() {
  installFonts();
  await fontsReady().catch(() => {});
  if (initCloud()) cloud.role = 'editor';   // sem login: quem tem o link vê e edita
  await loadState();
  if (cloud.configured) { let pt = null; subscribe((p) => { if (ui.view !== 'photos') return; if (p && !String(p.new?.caminho || p.old?.caminho || '').startsWith('fotos/') && p.new) return; clearTimeout(pt); pt = setTimeout(() => ensurePhotos(true), 500); }); }
  document.body.classList.toggle('ro', !!store.readOnly);
  try { if (localStorage.getItem('2a-dica')) $('#hint').hidden = true; } catch { /* opcional */ }
  try { portraits = renderPortraits(ROLES.map((r) => r.key)); } catch { portraits = {}; }
  initScene();
  bindEvents();
  store.listeners.add((k) => {
    if (k === 'status') { renderStatus(); return; }
    if (k === 'remote') markUpdated();
    if (k === 'readonly') { toast('O modo TV só exibe o painel. Saia do modo TV para editar.'); return; }
    const tip = $('#tip'); if (tip.dataset.scene) { delete tip.dataset.scene; tip.hidden = true; }
    syncScene(); renderAll();
  });
  setSky(store.day); moveSun(store.day);
  site?.applySky(store.day); site && (site.dayState = { from: store.day, to: store.day, t: 1 });
  syncScene(true); site?.applySky(store.day); site?.home(true); site?.start();
  renderAll();
  if (location.hash === '#tv') enterTv();
  // Para testes automatizados e ajustes
  window.__painel = { store, get site() { return site; }, setDay, setWeek, switchView, playWeek, handleFile };
}
boot();
