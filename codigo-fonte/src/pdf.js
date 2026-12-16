// Relatório em PDF: maquete de cada dia, quadro semanal e gráficos.
import { jsPDF } from 'jspdf';
import { download } from './csv.js';
import autoTable from 'jspdf-autotable';
import { store, statsFor, frontsIn, cell, proById, DAYS, ROLES, ROLE, STACK_ROLES, weekLabel, shortDate, proLabel, FRONT_TYPES, weekHistory , prosIn, absenceOf } from './data.js';
import * as C from './charts.js';
import { FONT_CSS } from './fonts.js';

const INK = [23, 48, 58], MUTED = [91, 108, 114], AMBER = [255, 176, 0], LINE = [207, 214, 210];
function svgImage(svgStr, scale = 3) {
  return new Promise((res, rej) => {
    const inj = svgStr.replace(/(<svg[^>]*>)/, `$1<style>${FONT_CSS}</style>`);
    const m = svgStr.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); const w = +m[1], h = +m[2];
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      res({ data: c.toDataURL('image/png'), ratio: h / w });
    };
    img.onerror = rej;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(inj)}`;
  });
}
function header(doc, title, week) {
  doc.setFillColor(...INK); doc.rect(0, 0, 297, 17, 'F');
  doc.setFillColor(...AMBER); doc.rect(10, 3.5, 11, 10, 'F');
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('2A', 15.5, 10.6, { align: 'center' });
  doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text(title, 25, 8.4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.text(`2A Engenharia. Semana de ${weekLabel(week)}`, 25, 13.2);
}
function footers(doc) {
  const n = doc.getNumberOfPages();
  const when = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(`Gerado em ${when}`, 10, 204); doc.text(`Página ${i} de ${n}`, 287, 204, { align: 'right' });
  }
}
function kpi(doc, x, y, value, label) {
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text(String(value), x, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED); doc.text(label, x, y + 4.6);
}
function sectionTitle(doc, s, x, y, sub) {
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(s, x, y);
  if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED); doc.text(sub, x, y + 4.4); }
}
function cellText(ids) {
  const groups = new Map();
  for (const id of ids) { const p = proById(id); if (!p) continue; if (!groups.has(p.role)) groups.set(p.role, []); groups.get(p.role).push(p); }
  return ROLES.filter((r) => groups.has(r.key)).map((r) => {
    const list = groups.get(r.key).map((p) => (p.name ? p.name : p.code.split('-')[1]));
    return `${r.key}: ${list.join(', ')}`;
  }).join('\n');
}

export async function exportPdf({ site, portraits }) {
  const week = store.week; const st = statsFor(week);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  // Página 1: panorama
  header(doc, 'Alocação semanal de equipes', week);
  const peakDay = st.perDay.reduce((a, b) => (b.allocated > a.allocated ? b : a), st.perDay[0]);
  const avgFronts = st.perDay.reduce((a, d) => a + d.activeFronts, 0) / 5;
  kpi(doc, 10, 27, `${Math.round(st.util * 100)}%`, 'Utilização na semana');
  kpi(doc, 58, 27, st.manDays, `Homens-dia de ${st.capacity} possíveis`);
  kpi(doc, 116, 27, st.available, 'Profissionais na equipe');
  kpi(doc, 164, 27, avgFronts.toLocaleString('pt-BR', { maximumFractionDigits: 1 }), `Frentes por dia, de ${st.fronts.length}`);
  kpi(doc, 216, 27, `${peakDay.allocated}`, `Pico de efetivo: ${peakDay.name.toLowerCase()}`);
  const shots = site?.captureWeek?.(store.day);
  const heroX = 10, heroY = 36, heroW = 192, heroH = 110;
  if (shots) {
    doc.addImage(shots.hero, 'JPEG', heroX, heroY, heroW, heroH);
    doc.setDrawColor(...INK); doc.setLineWidth(0.3); doc.rect(heroX, heroY, heroW, heroH);
    doc.setFillColor(...INK); doc.rect(heroX, heroY, 56, 7, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5);
    doc.text(`${DAYS[store.day]}, ${shortDate(week, store.day)}: ${st.perDay[store.day].allocated} em obra`, heroX + 2, heroY + 4.8);
    const w = (277 - 4 * 3) / 5, h = w / 2, y = heroY + heroH + 9;
    shots.days.forEach((d, i) => {
      const x = 10 + i * (w + 3);
      doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(`${DAYS[i]} ${shortDate(week, i)}`, x, y - 1.6);
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED); doc.text(`${st.perDay[i].allocated} em ${st.perDay[i].activeFronts} frentes`, x + w, y - 1.6, { align: 'right' });
      doc.addImage(d, 'JPEG', x, y, w, h); doc.setDrawColor(...LINE); doc.rect(x, y, w, h);
    });
  }
  // Legenda com os bonecos
  sectionTitle(doc, 'Equipe na semana', 208, 40);
  const lh = 13.2;
  st.perRole.forEach((r, i) => {
    const y = 44 + i * lh;
    if (portraits?.[r.role.key]) doc.addImage(portraits[r.role.key], 'PNG', 208, y - 0.5, 11, 11);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(`${r.role.name} (${r.role.key})`, 221, y + 4);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
    doc.text(`${r.count} ${r.count === 1 ? 'profissional' : 'profissionais'}, ${r.manDays} homens-dia`, 221, y + 8);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(`${Math.round(r.util * 100)}%`, 287, y + 6, { align: 'right' });
  });

  // Página 2: quadro semanal
  doc.addPage(); header(doc, 'Quadro semanal por frente de serviço', week);
  const fronts = frontsIn(week);
  const body = fronts.map((f) => [`${f.name}\nGestor: ${f.manager || 'a definir'}`, ...DAYS.map((_, d) => cellText(cell(week, d, f.id)))]);
  const absRow = DAYS.map((_, d) => prosIn(week).filter((p) => absenceOf(week, d, p.id)).map((p) => `${p.name || p.code} (${absenceOf(week, d, p.id).toLowerCase()})`).join('\n'));
  if (absRow.some(Boolean)) body.push(['Ausentes', ...absRow]);
  body.push(['Total em obra', ...st.perDay.map((d) => `${d.allocated} de ${d.available}`)]);
  autoTable(doc, {
    startY: 21, margin: { left: 10, right: 10, bottom: 12 },
    head: [['Frente de serviço', ...DAYS.map((d, i) => `${d} ${shortDate(week, i)}`)]], body,
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.2, lineColor: LINE, lineWidth: 0.2, textColor: INK, valign: 'middle', overflow: 'linebreak' },
    headStyles: { fillColor: INK, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9.5 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40, fontSize: 10 } },
    didParseCell: (d) => { if (d.section === 'body' && d.row.index === body.length - 1) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [238, 241, 238]; } },
  });
  let y = doc.lastAutoTable.finalY + 5;
  if (y > 196) { doc.addPage(); header(doc, 'Quadro semanal por frente de serviço', week); y = 24; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
  doc.text(`Siglas: ${ROLES.map((r) => `${r.key} ${r.name.toLowerCase()}`).join(', ')}. Sem nome cadastrado, aparece o número do profissional.`, 10, y);

  // Página 3: utilização e obra
  doc.addPage(); header(doc, 'Utilização e obra', week);
  const best = st.perDay.reduce((a, b) => (b.util > a.util ? b : a), st.perDay[0]);
  sectionTitle(doc, 'Utilização por dia', 10, 26, `Média de ${Math.round(st.util * 100)}%, com maior ocupação na ${best.name.toLowerCase()}.`);
  const u1 = await svgImage(C.utilByDay(st)); doc.addImage(u1.data, 'PNG', 10, 33, 118, 118 * u1.ratio);
  sectionTitle(doc, 'Utilização por profissão', 10, 106 + 5, 'Homens-dia alocados sobre os possíveis.');
  const u2 = await svgImage(C.utilByRole(st)); doc.addImage(u2.data, 'PNG', 10, 118, 118, 118 * u2.ratio);
  sectionTitle(doc, 'Obra: efetivo por dia e profissão', 138, 26, 'Quantos profissionais estão em obra e de quais ofícios.');
  const ob = await svgImage(C.obraHistogram(st)); doc.addImage(ob.data, 'PNG', 138, 33, 149, 149 * ob.ratio);

  // Página 4: adequação e frentes
  doc.addPage(); header(doc, 'Adequações e frentes de serviço', week);
  sectionTitle(doc, 'Adequação: profissionais por dia', 10, 26, 'Quanto mais escura a célula, maior a equipe no dia.');
  const heat = C.adequacaoHeat(st);
  if (heat) { const hm = await svgImage(heat); doc.addImage(hm.data, 'PNG', 10, 33, 142, 142 * hm.ratio); }
  sectionTitle(doc, 'Frentes com equipe por dia', 162, 26, `${st.fronts.length} frentes: ${Object.entries(FRONT_TYPES).map(([k, v]) => `${st.fronts.filter((f) => f.type === k).length} ${v.toLowerCase()}`).join(', ')}.`);
  const fd = await svgImage(C.frontsByDay(st)); const fdW = 78; doc.addImage(fd.data, 'PNG', 162, 33, fdW * 1.6, fdW * 1.6 * fd.ratio);
  const heatBottom = 33 + (heat ? 142 * 0.52 : 0);
  let ry = Math.max(heatBottom, 33 + fdW * 1.6 * fd.ratio) + 7;
  const fr = await svgImage(C.frontsRanking(st));
  let frW = 277; let frH = frW * fr.ratio;
  if (ry + 6 + frH > 198) { doc.addPage(); header(doc, 'Homens-dia por frente de serviço', week); ry = 26; }
  sectionTitle(doc, 'Homens-dia por frente', 10, ry);
  if (ry + 3 + frH > 198) { frW = (198 - ry - 3) / fr.ratio; frH = frW * fr.ratio; }
  doc.addImage(fr.data, 'PNG', 10, ry + 3, frW, frH);
  footers(doc);
  return await download(`2A_alocacao_semana_${week}.pdf`, doc.output('blob'));
}
