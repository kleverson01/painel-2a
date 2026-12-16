// Leitura e escrita de CSV no modelo da planilha de alocação.
import { ROLES, ROLE, DAYS, FRONT_TYPES, store, prosIn, frontsIn, cell, statsFor, mondayOf, parseIso, dayDate, iso, makePro, proLabel, setCell, emptyState, uid } from './data.js';

export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toUpperCase().replace(/\s+/g, ' ');
const DAY_KEYS = ['SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA'];
export const ROLE_ALIASES = new Map();
ROLES.forEach((r) => { ROLE_ALIASES.set(r.key, r.key); ROLE_ALIASES.set(norm(r.name), r.key); ROLE_ALIASES.set(norm(r.plural), r.key); });

export function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  const score = { ';': 0, '\t': 0, ',': 0 };
  for (const l of lines) { let q = false; for (const c of l) { if (c === '"') q = !q; else if (!q && c in score) score[c]++; } }
  if (score[';'] >= score['\t'] && score[';'] >= score[',']  && score[';'] > 0) return ';';
  return score['\t'] >= score[','] && score['\t'] > 0 ? '\t' : ',';
}
export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const delim = detectDelimiter(text);
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
    } else if (c === '"' && cur === '') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function parseWeekCell(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return mondayOf(new Date(+m[1], +m[2] - 1, +m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return mondayOf(new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]));
  return null;
}
const isPlaceholder = (s) => /^\(.*\)$/.test(String(s).trim());
const tokens = (s) => (isPlaceholder(s) ? [] : String(s ?? '').split(/\s*[+|,;/\n]\s*/).map((t) => t.trim()).filter(Boolean));

export function readWorkbook(rows) {
  const blocks = []; const roster = [];
  let block = null, colMap = null, mode = null, rosterCols = null, gestorCol = -1;
  const ensureBlock = () => { if (!block) { block = { week: null, rows: [] }; blocks.push(block); } return block; };
  for (const raw of rows) {
    const r = raw.map((c) => String(c ?? '').trim());
    if (!r.some(Boolean)) continue;
    const first = norm(r[0]);
    if (first === 'SEMANA') { block = { week: parseWeekCell(r[1]), rows: [], badWeek: !r[1] || parseWeekCell(r[1]) ? null : r[1] }; blocks.push(block); colMap = null; mode = null; continue; }
    const nr = r.map(norm);
    const dayIdx = DAY_KEYS.map((d) => nr.findIndex((c) => c === d || c.startsWith(`${d}-`) || c.startsWith(`${d} `)));
    if (dayIdx.filter((i) => i >= 0).length >= 3) {
      colMap = dayIdx; mode = 'grid'; gestorCol = nr.findIndex((c) => c === 'GESTOR' || c.startsWith('GESTOR'));
      if (block && block.rows.length) { block = { week: null, rows: [] }; blocks.push(block); }
      ensureBlock();
      continue;
    }
    if (first.startsWith('FRENTE DE SERVICO')) { mode = 'grid'; continue; }
    if (first.startsWith('PROFISSIONAIS') || first === 'PROFISSAO' || first === 'PROFISSOES') {
      mode = 'roster';
      rosterCols = { sigla: nr.indexOf('SIGLA'), qty: nr.findIndex((c) => c.startsWith('QUANT') || c === 'QTD'), names: nr.findIndex((c) => c.startsWith('NOME')) };
      continue;
    }
    if (mode === 'grid' && colMap && r[0]) {
      ensureBlock().rows.push({ front: r[0], gestor: gestorCol >= 0 ? r[gestorCol] ?? '' : '', cells: colMap.map((i) => (i >= 0 ? r[i] ?? '' : '')) });
    } else if (mode === 'roster' && r[0]) {
      const c = rosterCols;
      roster.push({ roleName: r[0], sigla: c.sigla >= 0 ? r[c.sigla] : r[1], qty: c.qty >= 0 ? r[c.qty] : '', names: c.names >= 0 ? r[c.names] : '' });
    }
  }
  return { blocks: blocks.filter((b) => b.rows.length), roster };
}

export function inferType(name) { const n = norm(name); if (n.includes('MANUT')) return 'manutencao'; if (n.includes('OBRA')) return 'obra'; return 'adequacao'; }

// Monta um plano aplicável: nada muda até o usuário confirmar a pré-visualização.
export function planImport(text, { currentWeek = store.week, base = store.state } = {}) {
  const wb = readWorkbook(Array.isArray(text) ? text : parseCsv(text));
  const warnings = [];
  if (!wb.blocks.length && !wb.roster.length) {
    return { ok: false, error: 'Não encontrei a tabela no arquivo. A planilha precisa ter uma linha com SEGUNDA, TERÇA, QUARTA, QUINTA e SEXTA, ou uma seção PROFISSIONAIS.' };
  }
  const startFresh = base.example;
  const next = startFresh ? emptyState() : JSON.parse(JSON.stringify(base));
  next.example = false;
  const created = { pros: 0, fronts: 0, renamed: 0, managers: 0 };
  const byNorm = (name) => next.professionals.find((p) => norm(p.name) === norm(name) || norm(p.code) === norm(name));
  const byCode = (code) => next.professionals.find((p) => norm(p.code) === norm(code));
  const addPro = (role, name, code) => {
    const p = makePro(next, role, name || '');
    if (code && !byCode(code)) p.code = code;
    created.pros++;
    return p;
  };
  function interpret(tok) {
    const n = norm(tok);
    let m = n.match(/^(\d+)\s*[X×-]?\s*([A-Z ]+)$/);
    if (m && ROLE_ALIASES.has(m[2].trim())) return { auto: +m[1], role: ROLE_ALIASES.get(m[2].trim()) };
    if (ROLE_ALIASES.has(n)) return { auto: 1, role: ROLE_ALIASES.get(n) };
    m = tok.match(/^([A-Za-z]{2,3})[- ]?(\d{1,3})(?:\s+(.+))?$/);
    if (m && ROLE_ALIASES.has(norm(m[1]))) {
      const role = ROLE_ALIASES.get(norm(m[1])); const code = `${role}-${m[2].padStart(2, '0')}`;
      return { code, role, name: m[3]?.trim() || '' };
    }
    m = tok.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (m && ROLE_ALIASES.has(norm(m[2]))) return { name: m[1].trim(), role: ROLE_ALIASES.get(norm(m[2])) };
    m = tok.match(/^([^:]+):\s*(.+)$/);
    if (m && ROLE_ALIASES.has(norm(m[1]))) return { name: m[2].trim(), role: ROLE_ALIASES.get(norm(m[1])) };
    return { name: tok.trim() };
  }
  function resolveExplicit(it) {
    if (it.code) {
      let p = byCode(it.code);
      if (!p) p = addPro(it.role, it.name, it.code);
      else if (it.name && p.name !== it.name) { p.name = it.name; created.renamed++; }
      return p;
    }
    const p = byNorm(it.name);
    if (p) return p;
    if (it.role) return addPro(it.role, it.name);
    return null;
  }

  // Seção de profissionais
  for (const row of wb.roster) {
    const key = ROLE_ALIASES.get(norm(row.sigla)) || ROLE_ALIASES.get(norm(row.roleName));
    if (!key) { warnings.push(`Profissão não reconhecida: "${row.roleName}". A linha foi ignorada.`); continue; }
    for (const tok of tokens(row.names)) {
      const it = interpret(tok);
      if (it.auto) continue;
      it.role = it.role || key;
      if (it.code) { resolveExplicit(it); continue; }
      if (byNorm(it.name)) continue;
      const blank = next.professionals.find((p) => p.role === key && !p.name && !p.until);
      if (blank) { blank.name = it.name; created.renamed++; } else addPro(key, it.name);
    }
    const qty = parseInt(row.qty, 10);
    if (Number.isFinite(qty)) {
      const count = () => next.professionals.filter((p) => p.role === key && !p.until).length;
      while (count() < qty) addPro(key, '');
      if (count() > qty) warnings.push(`${ROLE[key].plural}: o arquivo pede ${qty}, mas há ${count()} cadastrados. Nenhum foi excluído; use a aba Equipe se quiser reduzir.`);
    }
  }

  // Grades semanais
  const weeksTouched = [];
  let allocations = 0;
  for (const b of wb.blocks) {
    if (b.badWeek) warnings.push(`Data de semana inválida: "${b.badWeek}". Usei a semana aberta na tela.`);
    const week = b.week || currentWeek;
    if (!weeksTouched.includes(week)) { weeksTouched.push(week); next.weeks[week] = {}; }
    const parsedRows = b.rows.map((row) => {
      let f = next.fronts.find((x) => norm(x.name) === norm(row.front));
      if (!f) {
        f = { id: uid('f'), name: row.front.trim(), type: inferType(row.front), manager: '', model: 'auto', since: null, until: null };
        next.fronts.push(f); created.fronts++;
      }
      const g = String(row.gestor || '').trim();
      if (g && !isPlaceholder(g) && g !== f.manager) { f.manager = g; created.managers++; }
      return { f, cells: row.cells };
    });
    for (let d = 0; d < 5; d++) {
      const used = new Map();
      const autos = [];
      for (const { f, cells } of parsedRows) {
        const ids = [];
        for (const tok of tokens(cells[d])) {
          const it = interpret(tok);
          if (it.auto) { autos.push({ f, ...it }); continue; }
          const p = resolveExplicit(it);
          if (!p) { warnings.push(`${DAYS[d]}, ${f.name}: "${tok}" não está cadastrado. Informe a sigla, como "${tok} (PD)".`); continue; }
          if (used.has(p.id)) { warnings.push(`${DAYS[d]}: ${proLabel(p)} aparece em ${used.get(p.id)} e ${f.name}. Mantive só em ${used.get(p.id)}.`); continue; }
          used.set(p.id, f.name); ids.push(p.id); allocations++;
        }
        if (ids.length) setCell(next, week, d, f.id, ids);
      }
      for (const a of autos) {
        for (let i = 0; i < a.auto; i++) {
          let p = next.professionals.find((x) => x.role === a.role && !x.until && !used.has(x.id));
          if (!p) p = addPro(a.role, '');
          used.set(p.id, a.f.name);
          setCell(next, week, d, a.f.id, [...cell(week, d, a.f.id, next), p.id]);
          allocations++;
        }
      }
    }
  }
  return { ok: true, next, startFresh, warnings, summary: { weeks: weeksTouched, allocations, ...created, rosterRows: wb.roster.length } };
}

// ---- Escrita -------------------------------------------------------------------
const esc = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const line = (arr) => arr.map(esc).join(';');
const proToken = (p) => (p.name ? `${p.code} ${p.name}` : p.code);
const HEAD = ['FRENTE DE SERVIÇO', 'GESTOR', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA'];
const up = (s) => s.toLocaleUpperCase('pt-BR');
function gridLines(s, week) {
  const byId = new Map(s.professionals.map((p) => [p.id, p]));
  const out = [line(['SEMANA', week]), line(HEAD)];
  for (const f of frontsIn(week, s)) {
    out.push(line([up(f.name), f.manager || '', ...DAYS.map((_, d) => cell(week, d, f.id, s).map((id) => byId.get(id)).filter(Boolean).map(proToken).join(' + '))]));
  }
  return out;
}
function rosterLines(pros) {
  const out = [line(['PROFISSIONAIS', 'SIGLA', 'QUANTIDADE', 'NOMES'])];
  for (const r of ROLES) {
    const list = pros.filter((p) => p.role === r.key);
    out.push(line([up(r.name), r.key, list.length, list.map(proToken).join(' + ')]));
  }
  return out;
}
const BOM = '﻿';
export function weekCsv(s = store.state, week = store.week) {
  return BOM + [...gridLines(s, week), '', ...rosterLines(prosIn(week, s))].join('\r\n') + '\r\n';
}
export function databaseCsv(s = store.state) {
  const weeks = Object.keys(s.weeks).sort();
  const blocks = weeks.flatMap((w) => [...gridLines(s, w), '']);
  const pros = s.professionals.filter((p) => !p.until);
  return BOM + [...blocks, ...rosterLines(pros)].join('\r\n') + '\r\n';
}
export function tidyCsv(s = store.state) {
  const byId = new Map(s.professionals.map((p) => [p.id, p]));
  const fronts = new Map(s.fronts.map((f) => [f.id, f]));
  const out = [line(['SEMANA', 'DATA', 'DIA', 'FRENTE', 'TIPO', 'GESTOR', 'SIGLA', 'PROFISSAO', 'CODIGO', 'NOME'])];
  for (const w of Object.keys(s.weeks).sort()) for (let d = 0; d < 5; d++) {
    for (const [fid, ids] of Object.entries(s.weeks[w][d] || {})) {
      const f = fronts.get(fid); if (!f) continue;
      for (const id of ids) {
        const p = byId.get(id); if (!p) continue;
        out.push(line([w, iso(dayDate(w, d)), DAYS[d], f.name, FRONT_TYPES[f.type], f.manager || '', p.role, ROLE[p.role].name, p.code, p.name]));
      }
    }
  }
  return BOM + out.join('\r\n') + '\r\n';
}
export function templateCsv() {
  const fronts = ['ADEQUAÇÃO 01', 'ADEQUAÇÃO 02', 'ADEQUAÇÃO 03', 'ADEQUAÇÃO 04', 'ADEQUAÇÃO 05', 'ADEQUAÇÃO 06', 'ADEQUAÇÃO 07', 'ADEQUAÇÃO 08', 'ADEQUAÇÃO 09', 'MANUTENÇÃO'];
  const out = [line(['SEMANA', mondayOf(new Date())]), line(HEAD)];
  fronts.forEach((f) => out.push(line([f, '', '', '', '', '', ''])));
  out.push('', line(['PROFISSIONAIS', 'SIGLA', 'QUANTIDADE', 'NOMES']));
  ROLES.forEach((r) => out.push(line([up(r.name), r.key, '', ''])));
  return BOM + out.join('\r\n') + '\r\n';
}
// A página hospedada não baixa arquivos direto: entrega pelo recurso de downloads da plataforma.
let dl;
export async function download(name, content) {
  dl ??= globalThis.claude?.use ? globalThis.claude.use('downloads').catch(() => null) : Promise.resolve(null);
  const api = await dl;
  if (!api) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(content instanceof Blob ? content : new Blob([content]));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return 'saved';
  }
  try { await api.save({ filename: name, data: content }); return 'saved'; }
  catch (e) { if (e?.code === 'declined') return 'declined'; throw e; }
}
