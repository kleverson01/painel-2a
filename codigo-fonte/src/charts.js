// Gráficos em SVG com cores literais, para servirem à tela e ao PDF sem conversão.
import { ROLES, STACK_ROLES, ROLE, FRONT_TYPES, DAYS, shortDate, weekLabel } from './data.js';
const INK = '#17303a', MUTED = '#5b6c72', GRID = '#dfe4e1', SURF = '#ffffff', BAR = '#2a78d6';
const TYPE_COLOR = { adequacao: '#2a78d6', obra: '#eb6834', manutencao: '#1baf7a' };
export const HEAT = ['#eaf2fb', '#c7dcf4', '#98c0ea', '#649fde', '#2a78d6', '#1c5ca6'];
const DS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = `font-family="Barlow, sans-serif"`;
const CFONT = `font-family="'Barlow Condensed', sans-serif"`;

function svg(w, h, body, label) {
  return `<svg class="chart" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
}
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" fill="${o.fill || MUTED}" font-size="${o.size || 13}" text-anchor="${o.anchor || 'start'}" ${o.cond ? CFONT : FONT} font-weight="${o.weight || 400}" style="font-variant-numeric:tabular-nums">${esc(s)}</text>`;
const roundTop = (x, y, w, h, r = 4) => {
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};
const roundEnd = (x, y, w, h, r = 4) => {
  if (w <= 0) return '';
  r = Math.min(r, w, h / 2);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
};
function niceMax(v) { if (v <= 5) return 5; const steps = [10, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000]; return steps.find((s) => s >= v) || Math.ceil(v / 100) * 100; }
function gridY(x0, x1, y0, yH, max, ticks = 4, fmt = (v) => v) {
  let o = '';
  for (let i = 0; i <= ticks; i++) {
    const v = (max * i) / ticks; const y = y0 - (yH * i) / ticks;
    o += `<line x1="${x0}" x2="${x1}" y1="${y}" y2="${y}" stroke="${i ? GRID : '#aeb8b4'}" stroke-width="1"/>`;
    o += text(x0 - 8, y + 4, fmt(v), { anchor: 'end', size: 12 });
  }
  return o;
}
const legendRow = (items, y, x = 0, w = 640) => {
  let cx = x, cy = y, o = '';
  for (const it of items) {
    const tw = 22 + it.label.length * 6.6;
    if (cx + tw > w) { cx = x; cy += 20; }
    o += `<rect x="${cx}" y="${cy - 10}" width="12" height="12" rx="3" fill="${it.color}"/>` + text(cx + 17, cy, it.label, { size: 12.5, fill: INK });
    cx += tw + 10;
  }
  return { svg: o, bottom: cy };
};

export function utilByDay(st, selected) {
  const W = 420, H = 230, L = 46, R = 8, T = 22, B = 38;
  const yH = H - T - B, y0 = H - B;
  const slot = (W - L - R) / 5, bw = Math.min(46, slot * 0.6);
  let o = gridY(L, W - R, y0, yH, 100, 4, (v) => `${v}%`);
  st.perDay.forEach((d, i) => {
    const h = yH * Math.min(1, d.util), x = L + i * slot + (slot - bw) / 2;
    const dim = false;
    o += `<g class="vm" data-day="${i}" data-tip="${esc(`${d.name}: ${Math.round(d.util * 100)}% da equipe (${d.allocated} de ${d.available})`)}"><rect x="${L + i * slot}" y="${T}" width="${slot}" height="${yH + 26}" fill="transparent"/>`;
    o += `<path d="${roundTop(x, y0 - h, bw, h)}" fill="${BAR}" opacity="${dim ? 0.42 : 1}"/>`;
    o += text(x + bw / 2, y0 - h - 6, `${Math.round(d.util * 100)}%`, { anchor: 'middle', fill: INK, weight: 600, size: 13 });
    o += text(x + bw / 2, y0 + 19, DS[i], { anchor: 'middle', fill: selected === i ? INK : MUTED, weight: selected === i ? 700 : 400 }) + '</g>';
  });
  return svg(W, H, o, 'Utilização da equipe em cada dia da semana');
}
export function utilByRole(st) {
  const W = 420, rowH = 25, T = 4, L = 96, R = 88;
  const H = T + ROLES.length * rowH + 2;
  let o = '';
  st.perRole.forEach((r, i) => {
    const y = T + i * rowH; const bw = (W - L - R) * Math.min(1, r.util);
    o += `<g class="vm" data-tip="${esc(`${r.role.plural}: ${r.manDays} de ${r.capacity} homens-dia`)}"><rect x="0" y="${y}" width="${W}" height="${rowH}" fill="transparent"/>`;
    o += text(0, y + 16, r.role.name, { fill: INK, size: 13 });
    o += `<rect x="${L}" y="${y + 5}" width="${W - L - R}" height="13" rx="3" fill="#edf0ee"/>`;
    o += `<path d="${roundEnd(L, y + 5, bw, 13, 3)}" fill="${BAR}"/>`;
    o += text(W - R + 8, y + 16, `${Math.round(r.util * 100)}%`, { fill: INK, weight: 600 });
    o += text(W, y + 16, `${r.manDays}/${r.capacity}`, { anchor: 'end', size: 12 }) + '</g>';
  });
  return svg(W, H, o, 'Utilização por profissão na semana');
}
export function obraHistogram(st, selected) {
  const W = 640, L = 34, R = 8, T = 24, B = 34, plotH = 372;
  const H0 = T + plotH + B;
  const legend = legendRow(STACK_ROLES.map((r) => ({ label: `${r.key} ${r.name}`, color: r.color })), H0 + 12, 0, W);
  const H = legend.bottom + 8;
  const y0 = T + plotH;
  const max = niceMax(Math.max(1, ...st.perDay.map((d) => d.allocated)));
  const ticks = max <= 5 ? max : 5;
  let o = gridY(L, W - R, y0, plotH, max, ticks, (v) => Math.round(v));
  const slot = (W - L - R) / 5, bw = Math.min(70, slot * 0.56);
  st.perDay.forEach((d, i) => {
    const x = L + i * slot + (slot - bw) / 2; let y = y0;
    const dim = false;
    o += `<g class="vm" data-day="${i}" data-tip="${esc(`${d.name}: ${d.allocated} em obra. ${STACK_ROLES.filter((r) => d.byRole[r.key]).map((r) => `${d.byRole[r.key]} ${r.key}`).join(', ')}`)}"><rect x="${L + i * slot}" y="${T}" width="${slot}" height="${plotH + 26}" fill="transparent"/><g opacity="${dim ? 0.42 : 1}">`;
    const present = STACK_ROLES.filter((r) => d.byRole[r.key]);
    present.forEach((r, k) => {
      const h = (d.byRole[r.key] / max) * plotH;
      const last = k === present.length - 1;
      const inner = Math.max(0, h - 2);
      o += last ? `<path d="${roundTop(x, y - h, bw, h)}" fill="${r.color}"/>` : `<rect x="${x}" y="${y - inner}" width="${bw}" height="${inner}" fill="${r.color}"/>`;
      y -= h;
    });
    o += '</g>';
    o += text(x + bw / 2, y - 7, d.allocated, { anchor: 'middle', fill: INK, weight: 700, size: 15, cond: true });
    o += text(x + bw / 2, y0 + 20, `${DS[i]} ${shortDate(st.week, i)}`, { anchor: 'middle', fill: selected === i ? INK : MUTED, weight: selected === i ? 700 : 400, size: 12.5 }) + '</g>';
  });
  return svg(W, H, o + legend.svg, 'Efetivo em obra por dia, dividido por profissão');
}
export function adequacaoHeat(st, selected) {
  const rows = st.perFront.filter((f) => f.front.type === 'adequacao');
  if (!rows.length) return '';
  const W = 640, L = 104, cellH = 27, gap = 3, R = 64, T = 24;
  const cw = (W - L - R - gap * 4) / 5;
  const H = T + rows.length * (cellH + gap) + 26;
  const max = Math.max(1, ...rows.flatMap((r) => r.perDay));
  let o = '';
  DS.forEach((d, i) => { o += text(L + i * (cw + gap) + cw / 2, T - 8, d, { anchor: 'middle', fill: selected === i ? INK : MUTED, weight: selected === i ? 700 : 400 }); });
  o += text(W, T - 8, 'Homens-dia', { anchor: 'end', size: 11.5 });
  rows.forEach((r, ri) => {
    const y = T + ri * (cellH + gap);
    o += text(0, y + 18, r.front.name, { fill: INK, size: 13 });
    r.perDay.forEach((v, i) => {
      const idx = v ? Math.min(HEAT.length - 1, Math.ceil((v / max) * (HEAT.length - 1))) : -1;
      const fill = v ? HEAT[idx] : '#f3f5f3';
      const dark = idx >= 3;
      const x = L + i * (cw + gap);
      o += `<g class="vm" data-front="${r.front.id}" data-day="${i}" data-tip="${esc(`${r.front.name}, ${DAYS[i]}: ${v ? `${v} profissionais` : 'sem equipe'}`)}"><rect x="${x}" y="${y}" width="${cw}" height="${cellH}" rx="3" fill="${fill}"/>`;
      o += text(x + cw / 2, y + 18, v || '', { anchor: 'middle', fill: dark ? '#fff' : INK, weight: 600 }) + '</g>';
    });
    o += text(W, y + 18, r.manDays, { anchor: 'end', fill: INK, weight: 700, size: 15, cond: true });
  });
  // Escala
  const sy = H - 13;
  o += text(L, sy + 9, 'Menos', { size: 11.5 });
  HEAT.forEach((c, i) => { o += `<rect x="${L + 40 + i * 22}" y="${sy}" width="20" height="10" rx="2" fill="${c}"/>`; });
  o += text(L + 40 + HEAT.length * 22 + 4, sy + 9, `Mais (${max} no maior dia)`, { size: 11.5 });
  return svg(W, H, o, 'Profissionais em cada adequação, por dia');
}
export function frontsByDay(st, selected) {
  const W = 420, L = 30, R = 8, T = 22, B = 34, plotH = 170;
  const legend = legendRow(Object.entries(FRONT_TYPES).map(([k, label]) => ({ label, color: TYPE_COLOR[k] })), T + plotH + B + 12, 0, W);
  const H = legend.bottom + 8;
  const y0 = T + plotH;
  const total = st.fronts.length || 1;
  const max = Math.max(5, total);
  let o = gridY(L, W - R, y0, plotH, max, Math.min(5, max), (v) => Math.round(v));
  const slot = (W - L - R) / 5, bw = Math.min(46, slot * 0.6);
  st.perDay.forEach((d, i) => {
    const x = L + i * slot + (slot - bw) / 2; let y = y0;
    const dim = false;
    const present = Object.keys(FRONT_TYPES).filter((k) => d.byType[k]);
    o += `<g class="vm" data-day="${i}" data-tip="${esc(`${d.name}: ${d.activeFronts} de ${st.fronts.length} frentes com equipe`)}"><rect x="${L + i * slot}" y="${T}" width="${slot}" height="${plotH + 26}" fill="transparent"/><g opacity="${dim ? 0.42 : 1}">`;
    present.forEach((k, idx) => {
      const h = (d.byType[k] / max) * plotH; const inner = Math.max(0, h - 2);
      o += idx === present.length - 1 ? `<path d="${roundTop(x, y - h, bw, h)}" fill="${TYPE_COLOR[k]}"/>` : `<rect x="${x}" y="${y - inner}" width="${bw}" height="${inner}" fill="${TYPE_COLOR[k]}"/>`;
      y -= h;
    });
    o += '</g>' + text(x + bw / 2, y - 6, d.activeFronts, { anchor: 'middle', fill: INK, weight: 700, size: 15, cond: true });
    o += text(x + bw / 2, y0 + 20, DS[i], { anchor: 'middle', fill: selected === i ? INK : MUTED, weight: selected === i ? 700 : 400 }) + '</g>';
  });
  return svg(W, H, o + legend.svg, 'Frentes com equipe em cada dia, por tipo');
}
export function frontsRanking(st) {
  const rows = [...st.perFront].sort((a, b) => b.manDays - a.manDays);
  const W = 1120, rowH = 25, L = 104, R = 40, T = 2;
  const legend = legendRow(STACK_ROLES.map((k) => ({ label: `${k.key} ${k.name}`, color: k.color })), T + rows.length * rowH + 18, 0, W);
  const H = legend.bottom + 6;
  const max = Math.max(1, ...rows.map((r) => r.manDays));
  let o = '';
  rows.forEach((r, i) => {
    const y = T + i * rowH; let x = L;
    o += `<g class="vm" data-front="${r.front.id}" data-tip="${esc(`${r.front.name}: ${r.manDays} homens-dia em ${r.daysActive} dias. ${STACK_ROLES.filter((k) => r.byRole[k.key]).map((k) => `${r.byRole[k.key]} ${k.key}`).join(', ')}`)}"><rect x="0" y="${y}" width="${W}" height="${rowH}" fill="transparent"/>`;
    o += text(0, y + 16, r.front.name, { fill: INK, size: 13 });
    const present = STACK_ROLES.filter((k) => r.byRole[k.key]);
    present.forEach((k, idx) => {
      const w = (r.byRole[k.key] / max) * (W - L - R); const inner = Math.max(1, w - 2);
      o += idx === present.length - 1 ? `<path d="${roundEnd(x, y + 5, w, 14, 3)}" fill="${k.color}"/>` : `<rect x="${x}" y="${y + 5}" width="${inner}" height="14" fill="${k.color}"/>`;
      x += w;
    });
    o += text(x + 7, y + 17, r.manDays, { fill: INK, weight: 700, size: 15, cond: true }) + '</g>';
  });
  return svg(W, H, o + legend.svg, 'Homens-dia por frente de serviço na semana');
}
export function weeksHistory(hist, current) {
  const W = 1120, H = 170, L = 34, R = 8, T = 20, B = 30;
  const shown = hist.slice(-12); const y0 = H - B, yH = H - T - B;
  const max = niceMax(Math.max(1, ...shown.map((h) => h.manDays)));
  let o = gridY(L, W - R, y0, yH, max, 3, (v) => Math.round(v));
  const slot = (W - L - R) / Math.max(shown.length, 6), bw = Math.min(46, slot * 0.6);
  shown.forEach((h, i) => {
    const x = L + i * slot + (slot - bw) / 2, bh = (h.manDays / max) * yH;
    const [, m, d] = h.week.split('-');
    o += `<g class="vm" data-week="${h.week}" data-tip="${esc(`Semana de ${weekLabel(h.week)}: ${h.manDays} homens-dia, ${Math.round(h.util * 100)}% de utilização`)}"><rect x="${L + i * slot}" y="${T}" width="${slot}" height="${yH + 24}" fill="transparent"/>`;
    o += `<path d="${roundTop(x, y0 - bh, bw, bh)}" fill="${BAR}" opacity="${h.week === current ? 1 : 0.42}"/>`;
    o += text(x + bw / 2, y0 - bh - 5, h.manDays, { anchor: 'middle', fill: INK, weight: 600 });
    o += text(x + bw / 2, y0 + 18, `${d}/${m}`, { anchor: 'middle', fill: h.week === current ? INK : MUTED, weight: h.week === current ? 700 : 400, size: 12 }) + '</g>';
  });
  return svg(W, H, o, 'Homens-dia por semana registrada');
}
