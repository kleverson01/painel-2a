// Planilha diária: a 2A recebe a lista da equipe, informa a frente e a situação de cada um
// e devolve toda manhã. A plataforma lê o arquivo de volta e reprograma só aquele dia.
import ExcelJS from 'exceljs';
import { ROLES, ROLE, DAYS, ABSENCES, FRONT_TYPES, prosIn, frontsIn, frontOf, absenceOf, assign, setAbsence, makePro, dayDate, mondayOf, iso, addWeeks, uid } from './data.js';
import { norm, ROLE_ALIASES, inferType, parseCsv } from './csv.js';

const NAVY = 'FF17303A', AMBER = 'FFFFB000', GREY = 'FFEEF1EE', NEWROW = 'FFFFF6E0', WHITE = 'FFFFFFFF', LINE = 'FFCFD6D2';
const PATIO = 'PÁTIO (sem frente)';
const pad = (n) => String(n).padStart(2, '0');
const br = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
const NEW_ROWS = 15;

function sourceDay(s, week, day) {
  const has = (w, d) => Object.values(s.weeks[w]?.[d] || {}).some((ids) => ids.length);
  if (has(week, day)) return { week, day, same: true };
  for (let k = 1; k <= 10; k++) {
    let w = week, d = day - k;
    while (d < 0) { w = addWeeks(w, -1); d += 5; }
    if (has(w, d)) return { week: w, day: d, same: false };
  }
  return null;
}
const thin = { style: 'thin', color: { argb: LINE } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

export async function buildDailyWorkbook(s, week, day) {
  const date = dayDate(week, day);
  const src = sourceDay(s, week, day);
  const fronts = frontsIn(week, s);
  const pros = prosIn(week, s).slice().sort((a, b) => ROLES.findIndex((r) => r.key === a.role) - ROLES.findIndex((r) => r.key === b.role) || a.code.localeCompare(b.code));
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Painel de alocação 2A Engenharia'; wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // Listas usadas nas caixas de seleção
  const L = wb.addWorksheet('Listas', { state: 'veryHidden' });
  const frontList = [PATIO, ...fronts.map((f) => f.name)];
  frontList.forEach((v, i) => { L.getCell(i + 1, 1).value = v; });
  ['Presente', ...ABSENCES].forEach((v, i) => { L.getCell(i + 1, 2).value = v; });
  ROLES.forEach((r, i) => { L.getCell(i + 1, 3).value = r.name; });
  const listRef = (col, n) => `Listas!$${col}$1:$${col}$${n}`;

  // ---- Programação
  const P = wb.addWorksheet('Programação', { views: [{ state: 'frozen', ySplit: 6 }], pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  P.columns = [{ width: 11 }, { width: 30 }, { width: 15 }, { width: 7 }, { width: 30 }, { width: 13 }, { width: 34 }];
  P.mergeCells('A1:G1');
  Object.assign(P.getCell('A1'), { value: 'Programação diária de equipes da 2A Engenharia', font: { bold: true, size: 15, color: { argb: WHITE } }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }, alignment: { vertical: 'middle', indent: 1 } });
  P.getRow(1).height = 28;
  P.getCell('A2').value = 'Data'; P.getCell('A2').font = { bold: true };
  const dc = P.getCell('B2');
  dc.value = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  dc.numFmt = 'dd/mm/yyyy'; dc.font = { bold: true, size: 13 };
  dc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NEWROW } }; dc.border = border; dc.protection = { locked: false };
  P.getCell('C2').value = { formula: 'IF(B2="","",CHOOSE(WEEKDAY(B2),"Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"))', result: DAYS[day] }; P.getCell('C2').font = { color: { argb: 'FF5B6C72' } };
  P.getCell('E2').value = 'Responsável pelo preenchimento'; P.getCell('E2').alignment = { horizontal: 'right' };
  P.mergeCells('F2:G2');
  Object.assign(P.getCell('F2'), { border, protection: { locked: false }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: NEWROW } } });
  P.mergeCells('A3:G4');
  const from = src && !src.same ? `${DAYS[src.day].toLowerCase()}, ${br(dayDate(src.week, src.day))}` : null;
  P.getCell('A3').value = `${from ? `Já vem preenchida com a programação de ${from}. ` : src ? 'Já vem preenchida com a programação atual. ' : ''}Para cada profissional, escolha a frente de serviço e a situação do dia. Funcionário novo vai nas linhas amarelas, com nome e função. Devolva até as 7h30.`;
  P.getCell('A3').alignment = { wrapText: true, vertical: 'top' }; P.getCell('A3').font = { color: { argb: 'FF33505B' } };
  P.getRow(3).height = 18; P.getRow(4).height = 18;
  const head = ['Código', 'Nome', 'Função', 'Sigla', 'Frente de serviço', 'Situação', 'Observação'];
  const H = P.getRow(6); H.values = head; H.height = 22;
  H.eachCell((c) => { c.font = { bold: true, color: { argb: WHITE } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { vertical: 'middle' }; c.border = border; });
  const first = 7;
  const frontName = (id) => fronts.find((f) => f.id === id)?.name;
  pros.forEach((p, i) => {
    const r = P.getRow(first + i);
    const fid = src ? frontOf(src.week, src.day, p.id, s) : null;
    const abs = absenceOf(week, day, p.id, s);
    r.values = [p.code, p.name || '', ROLE[p.role].name, p.role, abs ? '' : (fid && frontName(fid)) || PATIO, abs || 'Presente', ''];
    for (let c = 1; c <= 4; c++) { r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREY } }; }
    if (!p.name) { r.getCell(2).protection = { locked: false }; r.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: WHITE } }; }
  });
  const last = first + pros.length + NEW_ROWS - 1;
  for (let i = 0; i < NEW_ROWS; i++) {
    const r = P.getRow(first + pros.length + i);
    r.values = ['', '', '', '', '', '', ''];
    for (const c of [2, 3]) r.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NEWROW } };
    r.getCell(2).protection = { locked: false }; r.getCell(3).protection = { locked: false };
    r.getCell(3).dataValidation = { type: 'list', allowBlank: true, formulae: [listRef('C', ROLES.length)], showErrorMessage: true, errorTitle: 'Função', error: 'Escolha uma função da lista.' };
    r.getCell(4).value = { formula: `IFERROR(INDEX({${ROLES.map((x) => `"${x.key}"`).join(',')}},MATCH(C${first + pros.length + i},{${ROLES.map((x) => `"${x.name}"`).join(',')}},0)),"")` };
  }
  for (let rr = first; rr <= last; rr++) {
    const r = P.getRow(rr);
    for (let c = 1; c <= 7; c++) r.getCell(c).border = border;
    for (const c of [5, 6, 7]) r.getCell(c).protection = { locked: false };
    r.getCell(5).dataValidation = { type: 'list', allowBlank: true, formulae: [listRef('A', frontList.length)], showErrorMessage: true, errorStyle: 'warning', errorTitle: 'Frente de serviço', error: 'Esta frente não está cadastrada. Confirme o nome com a fiscalização.' };
    r.getCell(6).dataValidation = { type: 'list', allowBlank: true, formulae: [listRef('B', ABSENCES.length + 1)], showErrorMessage: true, errorTitle: 'Situação', error: 'Escolha uma situação da lista.' };
  }
  P.addConditionalFormatting({ ref: `F${first}:F${last}`, rules: [{ type: 'expression', formulae: [`AND(F${first}<>"",F${first}<>"Presente")`], style: { font: { color: { argb: 'FFB3301C' }, bold: true } } }] });
  P.addConditionalFormatting({ ref: `E${first}:E${last}`, rules: [{ type: 'expression', formulae: [`AND(B${first}<>"",F${first}="Presente",OR(E${first}="",E${first}="${PATIO}"))`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFE2A3' } } } }] });
  P.autoFilter = { from: { row: 6, column: 1 }, to: { row: last, column: 7 } };
  P.protect('', { selectLockedCells: true, selectUnlockedCells: true, autoFilter: true, formatColumns: true, formatRows: true });

  // ---- Resumo no formato do quadro: frentes nas linhas, funções nas colunas
  const R = wb.addWorksheet('Resumo', { views: [{ state: 'frozen', ySplit: 2, xSplit: 1 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  R.columns = [{ width: 30 }, ...ROLES.map(() => ({ width: 12 })), { width: 10 }];
  R.mergeCells(1, 1, 1, ROLES.length + 2);
  R.getCell('A1').value = { formula: `"Quantitativo do dia "&TEXT(Programação!B2,"dd/mm/yyyy")` };
  R.getCell('A1').font = { bold: true, size: 14 };
  const rh = R.getRow(2); rh.values = ['Frente de serviço', ...ROLES.map((r) => r.name), 'Total'];
  rh.eachCell((c) => { c.font = { bold: true, color: { argb: WHITE } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.border = border; c.alignment = { horizontal: 'center', wrapText: true }; });
  rh.getCell(1).alignment = { horizontal: 'left' };
  const rng = (col) => `Programação!$${col}$${first}:$${col}$${last}`;
  const present = (crit) => `(COUNTIFS(${crit},${rng('F')},"Presente")+COUNTIFS(${crit},${rng('F')},""))`;
  const colL = (n) => String.fromCharCode(64 + n);
  frontList.forEach((name, i) => {
    const rr = 3 + i; const row = R.getRow(rr);
    row.getCell(1).value = name;
    ROLES.forEach((r, j) => {
      const col = colL(j + 2);
      const crit = `${rng('E')},$A${rr},${rng('C')},${col}$2`;
      row.getCell(j + 2).value = { formula: `IF(${present(crit)}=0,"",${present(crit)})` };
      row.getCell(j + 2).alignment = { horizontal: 'center' };
    });
    row.getCell(ROLES.length + 2).value = { formula: `SUM(B${rr}:${colL(ROLES.length + 1)}${rr})` };
    row.getCell(ROLES.length + 2).font = { bold: true }; row.getCell(ROLES.length + 2).alignment = { horizontal: 'center' };
    row.eachCell({ includeEmpty: true }, (c) => { c.border = border; });
    if (i === 0) row.eachCell({ includeEmpty: true }, (c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREY } }; });
  });
  const tr = 3 + frontList.length;
  R.getRow(tr).getCell(1).value = 'Total em obra';
  for (let j = 2; j <= ROLES.length + 2; j++) R.getRow(tr).getCell(j).value = { formula: `SUM(${colL(j)}4:${colL(j)}${tr - 1})` };
  R.getRow(tr).eachCell({ includeEmpty: true }, (c) => { c.font = { bold: true }; c.border = border; c.alignment = { horizontal: c.col === 1 ? 'left' : 'center' }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER } }; });
  R.getRow(tr + 2).getCell(1).value = 'Ausentes no dia';
  R.getRow(tr + 2).getCell(2).value = { formula: `COUNTIFS(${rng('B')},"<>",${rng('F')},"<>Presente",${rng('F')},"<>")` };
  R.getRow(tr + 2).font = { bold: true };

  // ---- Frentes e gestores, para consulta
  const F = wb.addWorksheet('Frentes');
  F.columns = [{ header: 'Frente de serviço', width: 32 }, { header: 'Gestor', width: 30 }, { header: 'Tipo', width: 14 }];
  F.getRow(1).eachCell((c) => { c.font = { bold: true, color: { argb: WHITE } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; });
  fronts.forEach((f) => F.addRow([f.name, f.manager || 'a definir', FRONT_TYPES[f.type]]));

  // ---- Instruções
  const I = wb.addWorksheet('Instruções');
  I.getColumn(1).width = 110;
  [
    ['Como preencher', true],
    ['1. Abra a aba Programação e confira a data no alto.'],
    ['2. Para cada profissional, escolha a frente de serviço na lista. Quem ficar sem frente, escolha PÁTIO (sem frente).'],
    ['3. Na coluna Situação, troque Presente por Falta, Atestado, Férias, Folga ou Afastado quando for o caso. Ausentes não precisam de frente.'],
    ['4. Funcionário novo: use uma linha amarela, com nome e função. O código é criado pela fiscalização.'],
    ['5. Use a coluna Observação para avisos do dia, como material faltando ou serviço interrompido.'],
    ['6. Confira a aba Resumo, que soma quantas pessoas de cada função estão em cada frente.'],
    ['7. Salve e devolva o arquivo até as 7h30 do mesmo dia, sem mudar o nome das abas nem das colunas.'],
    [''],
    ['As colunas cinza (código, nome, função) são travadas para evitar erros. Para liberar, use Revisão > Desproteger planilha, sem senha.'],
  ].forEach(([t, b], i) => { const c = I.getCell(i + 1, 1); c.value = t; c.font = b ? { bold: true, size: 14 } : { size: 11 }; c.alignment = { wrapText: true }; });

  wb.views = [{ activeTab: 1 }];
  const buf = await wb.xlsx.writeBuffer();
  return { blob: new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), date };
}

// ---- Leitura de .xlsx em linhas de texto -----------------------------------------
function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'object') {
    if ('result' in v) return cellText(v.result);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if ('text' in v) return String(v.text);
    if (v.error) return '';
  }
  return String(v);
}
export async function readXlsx(buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const sheets = [];
  wb.eachSheet((ws) => {
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals = []; for (let c = 1; c <= Math.max(ws.columnCount, 8); c++) vals.push(cellText(row.getCell(c).value).trim());
      rows[n - 1] = vals;
    });
    for (let i = 0; i < rows.length; i++) rows[i] ??= [];
    sheets.push({ name: ws.name, hidden: ws.state !== 'visible', rows });
  });
  return sheets;
}

// ---- Reconhecimento e importação da planilha diária ---------------------------------
function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const n = (rows[i] || []).map(norm);
    const code = n.findIndex((c) => c === 'CODIGO' || c === 'COD'), front = n.findIndex((c) => c.startsWith('FRENTE'));
    if (code >= 0 && front >= 0) {
      const at = (f) => n.findIndex(f);
      return { row: i, code, front, name: at((c) => c === 'NOME' || c.startsWith('NOME ')), func: at((c) => c.startsWith('FUNCAO') || c.startsWith('PROFISS')), sigla: at((c) => c === 'SIGLA'), sit: at((c) => c.startsWith('SITUACAO') || c === 'PRESENCA'), obs: at((c) => c.startsWith('OBS')) };
    }
  }
  return null;
}
export const isDailyRows = (rows) => !!findHeader(rows);
export const pickDailySheet = (sheets) => sheets.find((s) => !s.hidden && isDailyRows(s.rows)) || null;
export const textRows = (text) => parseCsv(text);

function parseDate(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) return new Date(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) { const d = new Date(Math.round((+s - 25569) * 864e5)); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); }
  return null;
}
function findDate(rows, headerRow) {
  for (let i = 0; i < headerRow; i++) {
    const r = rows[i] || [];
    for (let c = 0; c < r.length; c++) {
      if (norm(r[c]).replace(/[:\s]/g, '') === 'DATA') {
        for (let k = c + 1; k < r.length; k++) if (String(r[k] || '').trim()) return { raw: r[k], date: parseDate(r[k]) };
        return { raw: '', date: null };
      }
    }
  }
  return null;
}

export function planDailyImport(rows, base) {
  const h = findHeader(rows);
  if (!h) return { ok: false, error: 'Não encontrei as colunas Código e Frente de serviço.' };
  const found = findDate(rows, h.row);
  if (!found || !found.date) return { ok: false, error: found?.raw ? `A data "${found.raw}" não foi reconhecida. Use o formato dd/mm/aaaa.` : 'A planilha está sem data. Preencha a célula ao lado de "Data" e importe de novo.' };
  const wd = found.date.getDay();
  if (wd === 0 || wd === 6) return { ok: false, error: `A data ${br(found.date)} cai num fim de semana. O painel programa de segunda a sexta.` };
  const week = mondayOf(found.date), day = wd - 1;
  const next = JSON.parse(JSON.stringify(base));
  next.example = false; next.absences ??= {};
  next.weeks[week] ??= {}; next.weeks[week][day] = {};
  if (next.absences[week]) delete next.absences[week][day];
  const warnings = [], notes = [];
  const sum = { weeks: [week], day, allocations: 0, absent: 0, pros: 0, fronts: 0, renamed: 0, managers: 0, daily: true };
  const active = () => next.professionals.filter((p) => (!p.since || week >= p.since) && (!p.until || week < p.until));
  const seen = new Set();
  const get = (r, i) => (i >= 0 ? String(r[i] ?? '').trim() : '');
  const absenceKey = new Map(ABSENCES.map((a) => [norm(a), a]));
  for (let i = h.row + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const code = get(r, h.code), name = get(r, h.name), func = get(r, h.func), sigla = get(r, h.sigla), frontTxt = get(r, h.front), sitTxt = get(r, h.sit), obs = get(r, h.obs);
    if (!code && !name) continue;
    const label = name || code;
    let p = code ? active().find((x) => norm(x.code) === norm(code)) : null;
    if (!p && name) p = active().find((x) => x.name && norm(x.name) === norm(name));
    if (!p) {
      const role = ROLE_ALIASES.get(norm(sigla)) || ROLE_ALIASES.get(norm(func));
      if (!role) { warnings.push(`${label}: informe a função para cadastrar este profissional. A linha foi ignorada.`); continue; }
      p = makePro(next, role, name, week); sum.pros++;
      if (code && /^[A-Z]{2,3}-\d+$/i.test(code) && !next.professionals.some((x) => x !== p && norm(x.code) === norm(code))) p.code = code.toUpperCase();
    } else if (name && !p.name) { p.name = name; sum.renamed++; }
    if (seen.has(p.id)) { warnings.push(`${label} aparece mais de uma vez. Valeu a primeira linha.`); continue; }
    seen.add(p.id);
    if (obs) notes.push(`${p.name || p.code}: ${obs}`);
    const sit = norm(sitTxt);
    if (sit && sit !== 'PRESENTE') {
      const reason = absenceKey.get(sit) || sitTxt;
      setAbsence(next, week, day, p.id, reason); sum.absent++;
      continue;
    }
    const fn = norm(frontTxt);
    if (!fn || fn.startsWith('PATIO') || fn.startsWith('SEM FRENTE')) continue;
    let f = next.fronts.find((x) => (!x.until || week < x.until) && norm(x.name) === fn);
    if (!f) {
      f = { id: uid('f'), name: frontTxt, type: inferType(frontTxt), manager: '', model: 'auto', since: null, until: null };
      next.fronts.push(f); sum.fronts++;
      warnings.push(`Frente "${frontTxt}" não existia e foi criada.`);
    }
    assign(next, week, day, p.id, f.id); sum.allocations++;
  }
  const missing = active().filter((p) => !seen.has(p.id));
  if (missing.length) warnings.push(`${missing.length === 1 ? '1 profissional cadastrado não veio' : `${missing.length} profissionais cadastrados não vieram`} na planilha e ${missing.length === 1 ? 'ficou' : 'ficaram'} sem frente: ${missing.slice(0, 12).map((p) => p.name || p.code).join(', ')}${missing.length > 12 ? '…' : ''}.`);
  return { ok: true, daily: true, next, warnings, notes, week, day, date: found.date, summary: sum };
}
