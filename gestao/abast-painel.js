// Verbo Gestão — Abastecimentos › Consumo e custos: painel executivo (cards, gráficos, tabelas) com PDF timbrado e Excel com gráficos.
// km/L da frota no mesmo critério da tela Consumo: diesel, frotas VER-, km entre abastecimentos do mesmo veículo (até 6.000 km), faixa válida 1–4 km/L.
'use strict';
const ABP = { verde: '#02654D', verde2: '#2BB673', escuro: '#0C1D18', ouro: '#DDA936', cinza: '#5A6A77', claro: '#E2F0EB', borda: '#D7DFE5', verm: '#D64545', amar: '#E2B93B', zebra: '#F6F9F8' };
const ABP_PAL = ['#02654D', '#DDA936', '#2BB673', '#0C1D18', '#8FB9A8', '#B7791F', '#5A6A77', '#C9E4D8', '#7A5C12', '#3E8E74'];
const ABP_META = 2.0, ABP_CONTRATO = 1.8;
const ABP_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const abpN = (v, c = 0) => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const abpR = (v, c = 2) => 'R$ ' + abpN(v, c);
const abpRk = v => Math.abs(v) >= 1e6 ? 'R$ ' + abpN(v / 1e6, 2) + ' mi' : Math.abs(v) >= 1e4 ? 'R$ ' + abpN(v / 1e3, 1) + ' mil' : abpR(v);
const abpMes = m => `${ABP_MES[+m.slice(5, 7) - 1]}/${m.slice(2, 4)}`;
const abpX = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const abpCorte = (s, n) => (s = String(s || '—')).length > n ? s.slice(0, n - 1) + '…' : s;
const abpEhDiesel = c => /^diesel/i.test(c || '');

function abpCss() {
  if (document.getElementById('abp-css')) return;
  document.head.insertAdjacentHTML('beforeend', `<style id="abp-css">
  .abp{display:flex;flex-direction:column;gap:14px}
  .abp-faixa{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;background:linear-gradient(90deg,#0C1D18,#02654D);color:#fff;border-radius:14px;padding:14px 18px}
  .abp-faixa h2{margin:0;font-size:1.05rem;color:#fff;letter-spacing:.3px}.abp-faixa p{margin:2px 0 0;opacity:.85;font-size:.85rem}
  .abp-faixa .abp-sel{background:#DDA936;color:#0C1D18;border-radius:999px;padding:3px 10px;font-weight:700;font-size:.8rem}
  .abp-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
  .abp-k{background:#fff;border:1px solid #D7DFE5;border-radius:14px;padding:14px 16px;position:relative;overflow:hidden;box-shadow:0 1px 2px rgba(12,29,24,.05)}
  .abp-k::before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c,#02654D)}
  .abp-k .r{font-size:.72rem;text-transform:uppercase;letter-spacing:.6px;color:#5A6A77;font-weight:700}
  .abp-k .v{font-size:1.55rem;font-weight:800;color:#0C1D18;margin:4px 0 2px;white-space:nowrap}
  .abp-k .s{font-size:.78rem;color:#5A6A77}.abp-k .d{font-weight:700}.abp-k .d.bom{color:#1F8F5F}.abp-k .d.ruim{color:#D64545}.abp-k .d.neu{color:#5A6A77}
  .abp-g{display:grid;gap:14px}.abp-g2{grid-template-columns:repeat(auto-fit,minmax(520px,1fr))}.abp-g3{grid-template-columns:2fr 1fr}
  .abp-g3b{grid-template-columns:repeat(auto-fit,minmax(380px,1fr))}
  @media(max-width:1100px){.abp-g3{grid-template-columns:1fr}.abp-g2{grid-template-columns:1fr}}
  .abp-c{background:#fff;border:1px solid #D7DFE5;border-radius:14px;padding:14px 16px;min-width:0}
  .abp-c h3{margin:0 0 2px;font-size:.95rem;color:#0C1D18}.abp-c .abp-sub{margin:0 0 8px;font-size:.78rem;color:#5A6A77}
  .abp-c svg{width:100%;height:auto;display:block}
  .abp-vazio{color:#8A97A3;padding:24px;text-align:center}
  .abp .filtros{margin:0}
  .abp .tabela-wrap table td.num,.abp .tabela-wrap table th.num{text-align:right}
  </style>`);
}

const abpSvg = (w, h, corpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Arial, Helvetica, sans-serif"><rect width="${w}" height="${h}" fill="#fff"/>${corpo}</svg>`;
const abpT = (x, y, t, o = '') => `<text x="${x}" y="${y}" ${o}>${abpX(t)}</text>`;

function abpColunas(S, { val, fmt, linha, fmtL, corL = ABP.ouro, rotL = '' } = {}) {
  const W = 860, H = 320, L = 50, R = linha ? 56 : 20, T = 34, B = 40, n = S.length;
  if (!n) return abpSvg(W, 120, abpT(W / 2, 64, 'Sem dados no período', 'text-anchor="middle" fill="#8A97A3" font-size="14"'));
  const mx = Math.max(1, ...S.map(val)) * 1.15, cw = (W - L - R) / n, bw = Math.min(62, cw * 0.58);
  const y = v => T + (H - T - B) * (1 - v / mx);
  let g = '';
  for (let i = 0; i <= 4; i++) { const yy = T + (H - T - B) * i / 4; g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" stroke="#EEF2F4"/>`; }
  S.forEach((s, i) => { const v = val(s), x = L + cw * i + (cw - bw) / 2, yy = y(v);
    g += `<rect x="${x}" y="${yy}" width="${bw}" height="${H - B - yy}" rx="5" fill="${ABP.verde}"/>`;
    g += abpT(x + bw / 2, yy - 7, fmt(v), `text-anchor="middle" font-size="12" font-weight="700" fill="${ABP.escuro}"`);
    g += abpT(L + cw * i + cw / 2, H - B + 18, s.rot, `text-anchor="middle" font-size="12" fill="${ABP.cinza}"`); });
  if (linha) { const vs = S.map(linha).filter(v => v != null && isFinite(v)); if (vs.length) {
    const lo = Math.min(...vs) * 0.9, hi = Math.max(...vs) * 1.06, yl = v => T + 14 + (H - T - B - 60) * (1 - (v - lo) / ((hi - lo) || 1));
    const pts = S.map((s, i) => { const v = linha(s); return v == null || !isFinite(v) ? null : [L + cw * i + cw / 2, yl(v), v]; }).filter(Boolean);
    g += `<polyline points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}" fill="none" stroke="${corL}" stroke-width="3"/>`;
    pts.forEach(p => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="#fff" stroke="${corL}" stroke-width="3"/>` + `<rect x="${p[0] - 31}" y="${p[1] - 27}" width="62" height="17" rx="8" fill="${corL}"/>` + abpT(p[0], p[1] - 14.5, fmtL(p[2]), 'text-anchor="middle" font-size="11" font-weight="700" fill="#0C1D18"'); });
    g += abpT(W - 6, 18, rotL, `text-anchor="end" font-size="11" fill="${ABP.cinza}"`); } }
  return abpSvg(W, H, g);
}

function abpBarras(I, { val, rot, fmt, meta, cor, max = 10, larg = 620 } = {}) {
  const L0 = I.slice(0, max), W = larg, lh = 30, T = meta ? 26 : 8, H = T + Math.max(1, L0.length) * lh + 8, x0 = 190, xr = 92;
  if (!L0.length) return abpSvg(W, 110, abpT(W / 2, 60, 'Sem dados no período', 'text-anchor="middle" fill="#8A97A3" font-size="14"'));
  const mx = Math.max(meta ? meta * 1.25 : 0, ...L0.map(val)) * 1.02 || 1, sx = v => (W - x0 - xr) * v / mx;
  let g = '';
  if (meta) { const x = x0 + sx(meta); g += `<line x1="${x}" x2="${x}" y1="${T - 6}" y2="${H - 4}" stroke="${ABP.verde2}" stroke-width="2" stroke-dasharray="5 4"/>` + abpT(x, T - 10, `Meta ${abpN(meta, 1)}`, `text-anchor="middle" font-size="11" font-weight="700" fill="${ABP.verde2}"`); }
  L0.forEach((it, i) => { const y = T + i * lh, v = val(it), c = cor ? cor(it) : ABP.verde;
    g += abpT(x0 - 10, y + 19, abpCorte(rot(it), 28), `text-anchor="end" font-size="12" fill="${ABP.escuro}"`);
    g += `<rect x="${x0}" y="${y + 6}" width="${Math.max(2, sx(v))}" height="18" rx="5" fill="${c}"/>`;
    g += abpT(x0 + Math.max(2, sx(v)) + 6, y + 19.5, fmt(v), `font-size="12" font-weight="700" fill="${ABP.escuro}"`); });
  return abpSvg(W, H, g);
}

function abpDonut(I, { val, rot, fmt }) {
  const W = 620, H = 270, cx = 135, cy = 135, r = 112, ri = 66, tot = I.reduce((s, x) => s + val(x), 0);
  if (!tot) return abpSvg(W, 110, abpT(W / 2, 60, 'Sem dados no período', 'text-anchor="middle" fill="#8A97A3" font-size="14"'));
  let a0 = -Math.PI / 2, g = '';
  const pt = (a, rr) => [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
  I.forEach((it, i) => { const f = val(it) / tot, a1 = a0 + f * 2 * Math.PI, big = f > 0.5 ? 1 : 0, c = ABP_PAL[i % ABP_PAL.length];
    if (f >= 0.9999) g += `<circle cx="${cx}" cy="${cy}" r="${(r + ri) / 2}" fill="none" stroke="${c}" stroke-width="${r - ri}"/>`;
    else { const [x1, y1] = pt(a0, r), [x2, y2] = pt(a1, r), [x3, y3] = pt(a1, ri), [x4, y4] = pt(a0, ri);
      g += `<path d="M${x1},${y1} A${r},${r} 0 ${big} 1 ${x2},${y2} L${x3},${y3} A${ri},${ri} 0 ${big} 0 ${x4},${y4} Z" fill="${c}" stroke="#fff" stroke-width="2"/>`; }
    if (f >= 0.06) { const [tx, ty] = pt((a0 + a1) / 2, (r + ri) / 2); g += abpT(tx, ty + 4, abpN(f * 100, 0) + '%', `text-anchor="middle" font-size="12" font-weight="700" fill="${i === 1 || i === 7 ? '#0C1D18' : '#fff'}"`); }
    a0 = a1; });
  g += abpT(cx, cy - 4, fmt(tot), `text-anchor="middle" font-size="15" font-weight="800" fill="${ABP.escuro}"`) + abpT(cx, cy + 14, 'total', `text-anchor="middle" font-size="11" fill="${ABP.cinza}"`);
  I.slice(0, 8).forEach((it, i) => { const y = 34 + i * 28;
    g += `<rect x="290" y="${y - 11}" width="13" height="13" rx="3" fill="${ABP_PAL[i % ABP_PAL.length]}"/>` + abpT(310, y, abpCorte(rot(it), 24), `font-size="12.5" fill="${ABP.escuro}"`)
      + abpT(W - 10, y, `${fmt(val(it))} · ${abpN(val(it) / tot * 100, 1)}%`, `text-anchor="end" font-size="12" font-weight="700" fill="${ABP.escuro}"`); });
  return abpSvg(W, H, g);
}

function abpGauge(v, { meta = ABP_META, contrato = ABP_CONTRATO, max = 3 } = {}) {
  const W = 420, H = 270, cx = 210, cy = 190, r = 150, esp = 30;
  const ang = x => Math.PI * (1 - Math.min(max, Math.max(0, x)) / max);
  const arco = (a, b, c) => { const p = t => [cx + r * Math.cos(ang(t)), cy - r * Math.sin(ang(t))], [x1, y1] = p(a), [x2, y2] = p(b);
    return `<path d="M${x1},${y1} A${r},${r} 0 0 1 ${x2},${y2}" fill="none" stroke="${c}" stroke-width="${esp}"/>`; };
  let g = arco(0, contrato, '#F2C4C4') + arco(contrato, meta, '#F6E3A6') + arco(meta, max, '#BFE6D3');
  if (v != null) g += arco(0, v, v >= meta ? ABP.verde2 : v >= contrato ? ABP.amar : ABP.verm).replace(`stroke-width="${esp}"`, `stroke-width="${esp - 12}"`);
  [0, 1, contrato, meta, max].forEach(t => { const a = ang(t), x = cx + (r + 26) * Math.cos(a), y = cy - (r + 26) * Math.sin(a);
    g += abpT(x, y + 4, abpN(t, 1), `text-anchor="middle" font-size="11" fill="${ABP.cinza}" font-weight="${t === meta ? 700 : 400}"`); });
  if (v != null) { const a = ang(v), x = cx + (r - 42) * Math.cos(a), y = cy - (r - 42) * Math.sin(a);
    g += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${ABP.escuro}" stroke-width="5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="10" fill="${ABP.escuro}"/>`; }
  g += abpT(cx, cy + 48, v == null ? 'sem km' : abpN(v, 2) + ' km/L', `text-anchor="middle" font-size="26" font-weight="800" fill="${ABP.escuro}"`);
  g += abpT(cx, cy + 68, `Meta ${abpN(meta, 1)} · Contrato ${abpN(contrato, 1)}`, `text-anchor="middle" font-size="12" fill="${ABP.cinza}"`);
  return abpSvg(W, H + 10, g);
}

async function abpPng(svg, esc2 = 2) {
  const m = svg.match(/width="(\d+)" height="(\d+)"/), w = +m[1], h = +m[2];
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); await img.decode();
  const c = document.createElement('canvas'); c.width = w * esc2; c.height = h * esc2; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return { url: c.toDataURL('image/png'), w, h };
}

function abpCalc(ls, hist, ini, fim, iniAnt, F) {
  const frotaEm = a => { const t = new Date(a.data_hora || a.data + 'T12:00:00-03:00').getTime();
    const h = (hist || []).find(x => x.equipamento_id === a.equipamento_id && new Date(x.inicio).getTime() <= t && (!x.fim || new Date(x.fim).getTime() > t));
    return (h || (hist || []).find(x => x.equipamento_id === a.equipamento_id && !x.fim))?.frota || ''; };
  const porVei = {}; ls.forEach(a => (porVei[a.veiculo_id || a.placa] ||= []).push(a));
  Object.values(porVei).forEach(xs => xs.forEach((a, i) => { const p = xs.slice(0, i).reverse().find(b => +b.km >= 1000); const dk = p && +a.km ? +a.km - +p.km : null;
    a.kmInt = dk > 0 && dk <= 6000 ? dk : null; }));
  ls.forEach(a => { a.frota = frotaEm(a); a.vei = a.frota && a.frota !== a.placa ? `${a.frota} (${a.placa || 's/ placa'})` : (a.placa || '—');
    a.mot = a.motorista || a.motorista_nome || '—'; a.pos = a.posto || a.posto_nome || '—'; a.comb = a.combustivel || '—'; a.v = +a.valor_total || 0; a.l = +a.litros || 0;
    a.kml = a.kmInt && a.l > 0 && abpEhDiesel(a.comb) && /^VER-/.test(a.frota) ? a.kmInt / a.l : null; a.kmlOk = a.kml != null && a.kml >= 1 && a.kml <= 4; });
  const passa = a => (!F.comb.length || F.comb.includes(a.comb)) && (!F.placa.length || F.placa.includes(a.placa)) && (!F.mot.length || F.mot.includes(a.mot))
    && (!F.posto.length || F.posto.includes(a.pos)) && (!F.pag || a.forma_pagamento === F.pag);
  const V = ls.filter(a => a.data >= ini && a.data <= fim && passa(a)), VA = ls.filter(a => a.data >= iniAnt && a.data < ini && passa(a));
  const resumo = xs => { const d = xs.filter(a => abpEhDiesel(a.comb)), k = xs.filter(a => a.kmInt), kl = xs.filter(a => a.kmlOk);
    const s = (arr, f) => arr.reduce((t, a) => t + f(a), 0);
    return { n: xs.length, gasto: s(xs, a => a.v), lit: s(xs, a => a.l), gD: s(d, a => a.v), lD: s(d, a => a.l), km: s(k, a => a.kmInt), gKm: s(k, a => a.v),
      kmL: s(kl, a => a.kmInt), litL: s(kl, a => a.l), rmb: s(xs.filter(a => a.forma_pagamento === 'motorista'), a => a.v), fat: s(xs.filter(a => a.forma_pagamento !== 'motorista'), a => a.v),
      get pD() { return this.lD ? this.gD / this.lD : null; }, get rkm() { return this.km ? this.gKm / this.km : null; }, get kml() { return this.litL ? Math.round(this.kmL / this.litL * 100) / 100 : null; }, get tk() { return this.n ? this.gasto / this.n : null; } }; };
  const agrupa = (xs, chave) => { const m = new Map(); xs.forEach(a => { const k = chave(a) || '—'; (m.get(k) || m.set(k, []).get(k)).push(a); });
    return [...m].map(([k, arr]) => ({ k, ...resumo(arr), _xs: arr })).sort((a, b) => b.gasto - a.gasto); };
  const med = {}; agrupa(V, a => a.comb).forEach(g => { const ps = g._xs.filter(a => a.l > 0).map(a => a.v / a.l).sort((x, y) => x - y); med[g.k] = ps.length ? ps[Math.floor(ps.length / 2)] : null; });
  const alertas = [];
  V.forEach(a => { const p = a.l > 0 ? a.v / a.l : null, m = med[a.comb];
    if (p && m && !/lubrific|arla/i.test(a.comb) && Math.abs(p - m) / m > 0.25) alertas.push({ a, tipo: 'Preço por litro fora do comum', det: `${abpR(p, 3)}/L × mediana ${abpR(m, 3)}/L (${p > m ? '+' : ''}${abpN((p - m) / m * 100, 0)}%)` });
    if (a.kml != null && !a.kmlOk) alertas.push({ a, tipo: 'km/L fora da faixa (1 a 4)', det: `${abpN(a.kml, 2)} km/L — confira hodômetro ou litros` });
    if (a.alerta && !a.conferido_em) alertas.push({ a, tipo: 'Alerta do lançamento sem conferência', det: a.alerta }); });
  const meses = agrupa(V, a => a.data.slice(0, 7)).sort((a, b) => a.k.localeCompare(b.k)).map(g => ({ ...g, rot: abpMes(g.k) }));
  return { V, VA, R: resumo(V), RA: resumo(VA), meses, comb: agrupa(V, a => a.comb), postos: agrupa(V, a => a.pos), vei: agrupa(V, a => a.vei), mot: agrupa(V, a => a.mot), alertas, med };
}

function abpTabelas(D) {
  const pct = (v, t) => t ? v / t : null;
  return [
    { id: 'mes', nome: 'Evolução mensal', cab: ['Mês', 'Abast.', 'Litros', 'Gasto', 'Preço médio diesel (R$/L)', 'Km rodados', 'R$/km', 'km/L frota'], tp: ['t', 'n0', 'n2', 'r', 'r3', 'n0', 'r', 'n2'],
      ln: D.meses.map(g => [abpMes(g.k), g.n, g.lit, g.gasto, g.pD, g.km || null, g.rkm, g.kml]) },
    { id: 'vei', nome: 'Por veículo', cab: ['Veículo', 'Abast.', 'Litros', 'Gasto', '% do gasto', 'Km rodados', 'km/L', 'R$/km'], tp: ['t', 'n0', 'n2', 'r', 'p', 'n0', 'n2', 'r'],
      ln: D.vei.map(g => [g.k, g.n, g.lit, g.gasto, pct(g.gasto, D.R.gasto), g.km || null, g.kml, g.rkm]) },
    { id: 'mot', nome: 'Por motorista', cab: ['Motorista', 'Abast.', 'Litros', 'Gasto', 'km/L (diesel)', 'Pago pelo motorista', 'Ticket médio'], tp: ['t', 'n0', 'n2', 'r', 'n2', 'r', 'r'],
      ln: D.mot.map(g => [g.k, g.n, g.lit, g.gasto, g.kml, g.rmb || null, g.tk]) },
    { id: 'pos', nome: 'Por posto', cab: ['Posto', 'Abast.', 'Litros', 'Gasto', '% do gasto', 'Preço médio diesel (R$/L)', 'Preço médio geral (R$/L)'], tp: ['t', 'n0', 'n2', 'r', 'p', 'r3', 'r3'],
      ln: D.postos.map(g => [g.k, g.n, g.lit, g.gasto, pct(g.gasto, D.R.gasto), g.pD, g.lit ? g.gasto / g.lit : null]) },
    { id: 'comb', nome: 'Por combustível', cab: ['Combustível', 'Abast.', 'Litros', 'Gasto', '% do gasto', 'Preço médio (R$/L)', 'Mediana (R$/L)'], tp: ['t', 'n0', 'n2', 'r', 'p', 'r3', 'r3'],
      ln: D.comb.map(g => [g.k, g.n, g.lit, g.gasto, pct(g.gasto, D.R.gasto), g.lit ? g.gasto / g.lit : null, D.med[g.k]]) },
    { id: 'alr', nome: 'Pontos de atenção', cab: ['Nº', 'Data/hora', 'Veículo', 'Motorista', 'Posto', 'Combustível', 'Ocorrência', 'Detalhe'], tp: ['t', 't', 't', 't', 't', 't', 't', 't'],
      ln: D.alertas.map(x => [x.a.numero, dataHoraBR(x.a.data_hora).replace(',', ''), x.a.vei, x.a.mot, x.a.pos, x.a.comb, x.tipo, x.det]) },
    { id: 'lan', nome: 'Lançamentos do período', cab: ['Nº', 'Data/hora', 'Veículo', 'Motorista', 'Posto', 'Combustível', 'Litros', 'R$/L', 'Valor', 'Km rodado', 'km/L', 'Pagamento', 'Motivo'],
      tp: ['t', 't', 't', 't', 't', 't', 'n3', 'r3', 'r', 'n0', 'n2', 't', 't'],
      ln: [...D.V].reverse().map(a => [a.numero, dataHoraBR(a.data_hora).replace(',', ''), a.vei, a.mot, a.pos, a.comb, a.l, a.l ? a.v / a.l : null, a.v, a.kmInt, a.kml, a.forma_pagamento === 'motorista' ? 'Motorista (reembolso)' : 'Empresa', a.motivo || ''] ) }
  ];
}
const abpFmt = (v, tp) => v == null || v === '' || (typeof v === 'number' && !isFinite(v)) ? '—' : tp === 'r' ? abpR(v) : tp === 'r3' ? abpR(v, 3) : tp === 'n0' ? abpN(v) : tp === 'n2' ? abpN(v, 2) : tp === 'n3' ? abpN(v, 3) : tp === 'p' ? abpN(v * 100, 1) + '%' : String(v);

function abpGraficos(D) {
  const corKml = g => g.kml == null ? '#9AA5B1' : g.kml >= ABP_META ? ABP.verde2 : g.kml >= ABP_CONTRATO ? ABP.amar : ABP.verm;
  const kmlVei = D.vei.filter(g => g.kml != null).sort((a, b) => a.kml - b.kml);
  return {
    mensal: { t: 'Gasto mensal e preço médio do diesel', s: 'Colunas: gasto total (R$) · linha: preço médio do diesel (R$/L)',
      svg: abpColunas(D.meses, { val: g => g.gasto, fmt: abpRk, linha: g => g.pD, fmtL: v => 'R$ ' + abpN(v, 2), rotL: '● preço médio diesel R$/L' }) },
    gauge: { t: 'Consumo médio da frota', s: 'Caminhões (frotas VER-) a diesel, km entre abastecimentos ÷ litros', svg: abpGauge(D.R.kml) },
    comb: { t: 'Gasto por combustível', s: 'Participação de cada combustível no gasto', svg: abpDonut(D.comb, { val: g => g.gasto, rot: g => g.k, fmt: abpRk }) },
    postos: { t: 'Gasto por posto', s: 'Os 10 postos com maior gasto no período', svg: abpBarras(D.postos, { val: g => g.gasto, rot: g => g.k, fmt: abpRk }) },
    kml: { t: 'km/L por caminhão', s: 'Verde: na meta (2,0) · amarelo: entre contrato (1,8) e meta · vermelho: abaixo do contrato',
      svg: abpBarras(kmlVei, { val: g => g.kml, rot: g => g.k, fmt: v => abpN(v, 2) + ' km/L', meta: ABP_META, cor: corKml, max: 14 }) },
    mot: { t: 'Gasto por motorista', s: 'Os 12 motoristas com maior gasto', svg: abpBarras(D.mot, { val: g => g.gasto, rot: g => g.k, fmt: abpRk, cor: () => ABP.ouro, max: 12 }) },
    vei: { t: 'Gasto por veículo', s: 'Os 12 veículos com maior gasto', svg: abpBarras(D.vei, { val: g => g.gasto, rot: g => g.k, fmt: abpRk, max: 12 }) }
  };
}

function abpKpis(D) {
  const R = D.R, A = D.RA;
  const dl = (v, a, bomSobe) => { if (v == null || !a) return '<span class="d neu">sem base anterior</span>'; const p = (v - a) / a, c = bomSobe == null ? 'neu' : (p >= 0) === bomSobe ? 'bom' : 'ruim';
    return `<span class="d ${Math.abs(p) < 0.005 ? 'neu' : c}">${p >= 0 ? '▲' : '▼'} ${abpN(Math.abs(p) * 100, 1)}%</span> vs período anterior`; };
  return [
    { r: 'Gasto total', v: abpR(R.gasto), s: dl(R.gasto, A.gasto, false), c: ABP.verde, x: R.gasto, xa: A.gasto },
    { r: 'Litros abastecidos', v: abpN(R.lit, 0) + ' L', s: dl(R.lit, A.lit, null), c: ABP.escuro, x: R.lit, xa: A.lit },
    { r: 'Preço médio do diesel', v: R.pD ? abpR(R.pD, 3) + '/L' : '—', s: dl(R.pD, A.pD, false), c: ABP.ouro, x: R.pD, xa: A.pD },
    { r: 'Consumo da frota', v: R.kml ? abpN(R.kml, 2) + ' km/L' : '—', s: R.kml ? `<span class="d ${R.kml >= ABP_META ? 'bom' : 'ruim'}">${R.kml >= ABP_META ? 'na meta' : 'abaixo da meta'} ${abpN(ABP_META, 1)}</span> · ${dl(R.kml, A.kml, true).replace(' vs período anterior', '')}` : 'sem km informado',
      c: R.kml == null ? '#9AA5B1' : R.kml >= ABP_META ? ABP.verde2 : R.kml >= ABP_CONTRATO ? ABP.amar : ABP.verm, x: R.kml, xa: A.kml },
    { r: 'Km rodados (hodômetro)', v: abpN(R.km) + ' km', s: dl(R.km, A.km, null), c: ABP.verde, x: R.km, xa: A.km },
    { r: 'Custo por km', v: R.rkm ? abpR(R.rkm, 2) + '/km' : '—', s: dl(R.rkm, A.rkm, false), c: ABP.ouro, x: R.rkm, xa: A.rkm },
    { r: 'Abastecimentos', v: abpN(R.n), s: `ticket médio ${R.tk ? abpR(R.tk) : '—'} · ${dl(R.n, A.n, null).replace(' vs período anterior', '')}`, c: ABP.escuro, x: R.n, xa: A.n },
    { r: 'Pago pelo motorista', v: abpR(R.rmb), s: `${R.gasto ? abpN(R.rmb / R.gasto * 100, 1) : 0}% do gasto · faturado ${abpRk(R.fat)}`, c: ABP.verm, x: R.rmb, xa: A.rmb }
  ];
}

async function abPainelDash(tela, topo) {
  abpCss();
  const P = estado.params, hoje = hojeISO();
  const d6 = new Date(hoje + 'T12:00:00'); d6.setMonth(d6.getMonth() - 5);
  const ini = P.get('de') || d6.toISOString().slice(0, 7) + '-01', fim = P.get('ate') || hoje;
  const lista = k => (P.get(k) || '').split(',').map(s => s.trim()).filter(Boolean);
  const F = { comb: lista('comb'), placa: lista('placa'), mot: lista('mot'), posto: lista('posto'), pag: P.get('pag') || '' };
  const dias = Math.round((new Date(fim) - new Date(ini)) / 864e5) + 1, iniAnt = somaDias(ini, -dias);
  tela.innerHTML = `${topo}<div class="cartao vazio">Montando o painel de consumo e custos…</div>`;
  let ls, hist, mot;
  try { [ls, hist, mot] = await Promise.all([
    api.listar('v_abastecimentos', `data=gte.${somaDias(iniAnt, -60)}&data=lte.${fim}&status=neq.cancelado&order=data_hora.asc&limit=20000`),
    api.rpc('frota_historico', {}).catch(() => []),
    api.listar('abastecimentos', `data_hora=gte.${iniAnt}&motivo=not.is.null&select=id,motivo&limit=20000`).catch(() => [])]); }
  catch (err) { falha(err); return; }
  const mm = new Map((mot || []).map(x => [x.id, x.motivo])); ls.forEach(a => { a.motivo = mm.get(a.id) || null; });
  const D = abpCalc(ls, hist, ini, fim, iniAnt, F);
  const base = ls.filter(a => a.data >= ini && a.data <= fim), uniq = f => [...new Set(base.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const ops = (arr, sel, rot = x => x) => arr.map(v => `<option value="${esc(v)}" ${sel.includes(v) ? 'selected' : ''}>${esc(rot(v))}</option>`).join('');
  const filtrosTxt = [`Período: ${dataBR(ini)} a ${dataBR(fim)}`, F.comb.length && 'Combustível: ' + F.comb.join(', '), F.placa.length && 'Placa: ' + F.placa.join(', '), F.mot.length && 'Motorista: ' + F.mot.join(', '),
    F.posto.length && 'Posto: ' + F.posto.join(', '), F.pag && 'Pagamento: ' + (F.pag === 'motorista' ? 'motorista (reembolso)' : 'empresa')].filter(Boolean);
  D.ini = ini; D.fim = fim; D.iniAnt = iniAnt; D.filtrosTxt = filtrosTxt; D.K = abpKpis(D); D.G = abpGraficos(D); D.TB = abpTabelas(D);
  const card = g => `<div class="abp-c"><h3>${esc(g.t)}</h3><p class="abp-sub">${esc(g.s)}</p>${g.svg}</div>`;
  const tabela = T => `<div class="cartao"><h2>${esc(T.nome)}</h2>${T.ln.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr>${T.cab.map((c, i) => `<th class="${T.tp[i] === 't' ? '' : 'num'}">${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${T.ln.map((l, li) => `<tr>${l.map((v, i) => `<td data-r="${esc(T.cab[i])}" class="${T.tp[i] === 't' ? '' : 'num'}">${i === 0 && T.id === 'lan' ? `<a href="#/operacao/abastecimentos/ver/${esc(D.V[D.V.length - 1 - li]?.id || '')}">${esc(v)}</a>` : esc(abpFmt(v, T.tp[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="abp-vazio">Nada a mostrar no período.</p>'}</div>`;
  tela.innerHTML = `${topo}<div class="abp">
    <form class="filtros" id="abp-f">
      <label>De<input type="date" name="de" value="${ini}" max="${hoje}"></label><label>Até<input type="date" name="ate" value="${fim}" max="${hoje}"></label>
      <select name="comb"><option value="">Todos os combustíveis</option>${ops(uniq(a => a.combustivel), F.comb)}</select>
      <select name="placa"><option value="">Todas as placas</option>${ops(uniq(a => a.placa), F.placa)}</select>
      <select name="mot"><option value="">Todos os motoristas</option>${ops(uniq(a => a.motorista || a.motorista_nome), F.mot)}</select>
      <select name="posto"><option value="">Todos os postos</option>${ops(uniq(a => a.posto || a.posto_nome), F.posto)}</select>
      <select name="pag" data-unico class="filtro-local"><option value="">Empresa e motorista</option><option value="faturado" ${F.pag === 'faturado' ? 'selected' : ''}>Só empresa (faturado)</option><option value="motorista" ${F.pag === 'motorista' ? 'selected' : ''}>Só pago pelo motorista</option></select>
      <button class="btn prim">Aplicar</button><a class="btn" href="#/operacao/abastecimentos?aba=painel">Limpar</a></form>
    <div class="abp-faixa"><div><h2>Consumo e custos de combustível</h2><p>${esc(filtrosTxt.join(' · '))} · comparação com ${dataBR(iniAnt)} a ${dataBR(somaDias(ini, -1))}</p></div>
      <span class="abp-sel">${abpN(D.R.n)} abastecimentos · ${abpN(D.vei.length)} veículos · ${abpN(D.mot.length)} motoristas</span></div>
    <div class="abp-kpis">${D.K.map(k => `<div class="abp-k" style="--c:${k.c}"><div class="r">${esc(k.r)}</div><div class="v">${k.v}</div><div class="s">${k.s}</div></div>`).join('')}</div>
    <div class="abp-g abp-g3">${card(D.G.mensal)}${card(D.G.gauge)}</div>
    <div class="abp-g abp-g3b">${card(D.G.comb)}${card(D.G.postos)}</div>
    <div class="abp-g abp-g2">${card(D.G.kml)}${card(D.G.mot)}</div>
    <div class="abp-g abp-g2">${card(D.G.vei)}<div class="abp-c"><h3>Leitura rápida</h3><p class="abp-sub">Gerada a partir dos números do período</p>${abpLeitura(D)}</div></div>
    ${D.TB.map(tabela).join('')}
    <p class="muted">km/L = km rodados entre abastecimentos do mesmo caminhão (frotas VER-) ÷ litros de diesel; leituras fora de 1 a 4 km/L ficam fora da média e aparecem em "Pontos de atenção". Preço fora do comum = mais de 25% acima ou abaixo da mediana do combustível no período.</p></div>`;
  const f = $('#abp-f');
  if (typeof multiFiltro === 'function') $$('select:not([data-unico])', f).forEach(multiFiltro);
  f.onsubmit = e => { e.preventDefault(); const d = formDados(f), q = new URLSearchParams({ aba: 'painel' });
    ['de', 'ate', 'comb', 'placa', 'mot', 'posto', 'pag'].forEach(k => { if (d[k]) q.set(k, d[k]); }); location.hash = '#/operacao/abastecimentos?' + q.toString(); };
  const acoes = $('.topo .acoes', tela) || $('.topo', tela);
  if (acoes) { const b = document.createElement('span'); b.style.cssText = 'display:inline-flex;gap:6px;flex-wrap:wrap';
    b.innerHTML = '<button type="button" class="btn" id="abp-pdf" title="Relatório em papel timbrado com indicadores, gráficos e tabelas">⬇ PDF do painel</button><button type="button" class="btn" id="abp-xls" title="Excel com indicadores, gráficos com rótulos de dados e todas as tabelas">⬇ Excel do painel</button>';
    acoes.prepend(b);
    $('#abp-pdf').onclick = e => ocupado(e.currentTarget, async () => { try { await abpPDF(D); } catch (err) { falha(err); } });
    $('#abp-xls').onclick = e => ocupado(e.currentTarget, async () => { try { await abpExcel(D); } catch (err) { falha(err); } }); }
  if (typeof ligarLinkApp === 'function') ligarLinkApp();
}

function abpLeitura(D) {
  const R = D.R, L = [];
  if (!R.n) return '<p class="abp-vazio">Sem abastecimentos no período.</p>';
  const p1 = D.postos[0], v1 = D.vei[0], c1 = D.comb[0];
  if (p1) L.push(`<b>${esc(p1.k)}</b> concentra ${abpN(p1.gasto / R.gasto * 100, 0)}% do gasto (${abpRk(p1.gasto)}).`);
  if (v1) L.push(`Veículo com maior gasto: <b>${esc(v1.k)}</b> — ${abpRk(v1.gasto)} em ${v1.n} abastecimentos.`);
  if (c1) L.push(`<b>${esc(c1.k)}</b> responde por ${abpN(c1.gasto / R.gasto * 100, 0)}% do gasto.`);
  if (R.kml != null) { const abaixo = D.vei.filter(g => g.kml != null && g.kml < ABP_META);
    L.push(`Consumo médio da frota: <b>${abpN(R.kml, 2)} km/L</b> (${R.kml >= ABP_META ? 'dentro' : 'abaixo'} da meta ${abpN(ABP_META, 1)}). ${abaixo.length ? `${abaixo.length} caminhão(ões) abaixo da meta: ${abaixo.slice(0, 4).map(g => esc(g.k)).join(', ')}${abaixo.length > 4 ? '…' : ''}.` : 'Todos os caminhões na meta.'}`); }
  const pd = D.postos.filter(g => g.pD).sort((a, b) => a.pD - b.pD);
  if (pd.length > 1) L.push(`Diesel mais barato: <b>${esc(pd[0].k)}</b> (${abpR(pd[0].pD, 3)}/L) · mais caro: <b>${esc(pd[pd.length - 1].k)}</b> (${abpR(pd[pd.length - 1].pD, 3)}/L).`);
  if (D.RA.gasto) { const p = (R.gasto - D.RA.gasto) / D.RA.gasto; L.push(`Gasto ${p >= 0 ? 'subiu' : 'caiu'} <b>${abpN(Math.abs(p) * 100, 1)}%</b> em relação ao período anterior de mesma duração.`); }
  if (D.alertas.length) L.push(`<b>${D.alertas.length}</b> ponto(s) de atenção para conferir (preço fora do comum, km/L fora da faixa ou alerta sem conferência).`);
  D.leitura = L.map(x => x.replace(/<[^>]+>/g, ''));
  return `<ul style="margin:0;padding-left:18px;line-height:1.55;font-size:.9rem">${L.map(x => `<li>${x}</li>`).join('')}</ul>`;
}

async function abpPDF(D) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, I = await imagensTimbrado(true);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = 297, ML = 15, MR = W - 15, TOPO = 36, BASE = 182, LU = MR - ML;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const moldura = () => molduraTimbrado(doc, E, I);
  const titulo = (t, y, x = ML) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...hex(ABP.escuro)); doc.text(t, x, y);
    doc.setDrawColor(...hex(ABP.ouro)); doc.setLineWidth(0.6); doc.line(x, y + 1.8, x + 24, y + 1.8); };
  moldura();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...hex(ABP.escuro)); doc.text('Relatório de consumo e custos de combustível', ML, TOPO + 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...hex(ABP.cinza));
  doc.text(doc.splitTextToSize(`${D.filtrosTxt.join(' · ')} · Comparação com ${dataBR(D.iniAnt)} a ${dataBR(somaDias(D.ini, -1))} · Emitido em ${dataHoraBR(new Date().toISOString()).replace(',', '')} por ${estado.usuario?.nome || ''}`, LU), ML, TOPO + 10);
  const cw = (LU - 3 * 4) / 4, ch = 21; let y = TOPO + 17;
  D.K.forEach((k, i) => { const x = ML + (i % 4) * (cw + 4), yy = y + Math.floor(i / 4) * (ch + 4);
    doc.setFillColor(255, 255, 255); doc.setDrawColor(...hex(ABP.borda)); doc.setLineWidth(0.25); doc.roundedRect(x, yy, cw, ch, 2, 2, 'FD');
    doc.setFillColor(...hex(k.c)); doc.rect(x, yy, 1.4, ch, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...hex(ABP.cinza)); doc.text(k.r.toUpperCase(), x + 4, yy + 5.5);
    doc.setFontSize(14); doc.setTextColor(...hex(ABP.escuro)); doc.text(k.v.replace(/<[^>]+>/g, ''), x + 4, yy + 12.8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...hex(ABP.cinza)); doc.text(doc.splitTextToSize(k.s.replace(/<[^>]+>/g, ''), cw - 6)[0], x + 4, yy + 18); });
  y += 2 * (ch + 4) + 4;
  const hMax = BASE - y; { const w1 = LU * 0.64, w2 = LU - w1 - 6;
    const p1 = await abpPng(D.G.mensal.svg), h1 = Math.min(hMax - 8, w1 * p1.h / p1.w), w1b = h1 * p1.w / p1.h;
    titulo(D.G.mensal.t, y + 4); doc.addImage(p1.url, 'PNG', ML, y + 7, w1b, h1);
    const p2 = await abpPng(D.G.gauge.svg), h2 = Math.min(hMax - 8, w2 * p2.h / p2.w), w2b = h2 * p2.w / p2.h;
    titulo(D.G.gauge.t, y + 4, ML + w1 + 6); doc.addImage(p2.url, 'PNG', ML + w1 + 6 + (w2 - w2b) / 2, y + 7, w2b, h2); }
  const pares = [[D.G.comb, D.G.postos], [D.G.kml, D.G.mot], [D.G.vei, null]];
  for (const [a, b] of pares) { doc.addPage(); moldura(); const w = (LU - 8) / 2, yy = TOPO + 2;
    for (const [g, x] of [[a, ML], [b, ML + w + 8]]) { if (!g) continue; titulo(g.t, yy + 4, x); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...hex(ABP.cinza)); doc.text(doc.splitTextToSize(g.s, w)[0], x, yy + 9);
      const p = await abpPng(g.svg); let ww = w, hh = ww * p.h / p.w; if (hh > BASE - yy - 14) { hh = BASE - yy - 14; ww = hh * p.w / p.h; } doc.addImage(p.url, 'PNG', x, yy + 12, ww, hh); }
    if (!b && D.leitura?.length) { const x = ML + w + 8; titulo('Leitura rápida', yy + 4, x); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...hex(ABP.escuro));
      let ly = yy + 12; D.leitura.forEach(t => { const ls = doc.splitTextToSize('• ' + t, w); doc.text(ls, x, ly); ly += ls.length * 4.4 + 1.5; }); } }
  const alin = tp => tp === 't' ? 'left' : 'right';
  for (const T of D.TB) { if (!T.ln.length) continue; doc.addPage(); moldura(); titulo(T.nome, TOPO + 4);
    doc.autoTable({ startY: TOPO + 9, margin: { left: ML, right: W - MR, top: TOPO + 4, bottom: 210 - BASE }, head: [T.cab], body: T.ln.map(l => l.map((v, i) => abpFmt(v, T.tp[i]))),
      theme: 'grid', styles: { fontSize: T.id === 'lan' ? 6.6 : 7.8, cellPadding: 1.4, lineColor: hex(ABP.borda), lineWidth: 0.15, textColor: hex(ABP.escuro), overflow: 'linebreak' },
      headStyles: { fillColor: hex(ABP.escuro), textColor: [255, 255, 255], fontStyle: 'bold' }, alternateRowStyles: { fillColor: hex(ABP.zebra) },
      columnStyles: Object.fromEntries(T.tp.map((tp, i) => [i, { halign: alin(tp) }])),
      didParseCell: d => { if (d.section === 'head') d.cell.styles.halign = alin(T.tp[d.column.index]); },
      willDrawPage: d => { if (d.pageNumber > 1) moldura(); } }); }
  paginarTimbrado(doc, true);
  doc.save(`Consumo e custos de combustível ${D.ini} a ${D.fim}.pdf`);
}

async function abpExcel(D) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js');
  const E = (await empresasL().catch(() => []))[0] || {};
  const wb = new ExcelJS.Workbook(); wb.creator = estado.usuario?.nome || ''; wb.created = new Date();
  const argb = h => 'FF' + h.replace('#', '').toUpperCase(), fill = h => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(h) } });
  const fina = { style: 'thin', color: { argb: argb(ABP.borda) } }, borda = { top: fina, bottom: fina, left: fina, right: fina };
  const NF = { r: '"R$" #,##0.00', r3: '"R$" #,##0.000', n0: '#,##0', n2: '#,##0.00', n3: '#,##0.000', p: '0.0%' };
  let logo = null; try { logo = wb.addImage({ buffer: await (await fetch('logo.png')).arrayBuffer(), extension: 'png' }); } catch { /* sem logo */ }
  const cab = (ws, nome, ncol) => { ws.mergeCells(1, 1, 3, 2); if (logo != null) ws.addImage(logo, { tl: { col: 0.15, row: 0.2 }, ext: { width: 150, height: 44 } });
    ws.mergeCells(1, 3, 1, ncol); ws.getCell(1, 3).value = nome; ws.getCell(1, 3).font = { size: 16, bold: true, color: { argb: argb(ABP.escuro) } };
    ws.mergeCells(2, 3, 2, ncol); ws.getCell(2, 3).value = [E.razao_social || E.nome_fantasia || 'Verbo Logística', E.cnpj && 'CNPJ ' + fmtCNPJ(E.cnpj)].filter(Boolean).join(' · '); ws.getCell(2, 3).font = { size: 10, color: { argb: argb(ABP.cinza) } };
    ws.mergeCells(3, 3, 3, ncol); ws.getCell(3, 3).value = `${D.filtrosTxt.join(' · ')} · Gerado em ${dataHoraBR(new Date().toISOString()).replace(',', '')} por ${estado.usuario?.nome || ''}`; ws.getCell(3, 3).font = { size: 9, italic: true, color: { argb: argb(ABP.cinza) } };
    ws.getRow(1).height = 24; for (let c = 1; c <= ncol; c++) ws.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: argb(ABP.verde) } } }; };
  const ws = wb.addWorksheet('Painel', { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.columns = Array.from({ length: 12 }, () => ({ width: 13 })); cab(ws, 'Consumo e custos de combustível', 12);
  let lin = 6; ['Indicador', 'Período', 'Período anterior', 'Variação'].forEach((h, k) => { ws.getCell(lin, [1, 4, 6, 8][k]).value = h; });
  [[1, 3], [4, 5], [6, 7], [8, 9]].forEach(([a, b]) => { ws.mergeCells(lin, a, lin, b); const c = ws.getCell(lin, a); c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = fill(ABP.escuro); c.alignment = { horizontal: a === 1 ? 'left' : 'center' }; });
  const fmtK = ['r', 'n0', 'r3', 'n2', 'n0', 'r', 'n0', 'r'];
  D.K.forEach((k, i) => { lin++; const r = [[1, 3, k.r], [4, 5, k.x ?? null], [6, 7, k.xa ?? null], [8, 9, k.x != null && k.xa ? (k.x - k.xa) / k.xa : null]];
    r.forEach(([a, b, v], j) => { ws.mergeCells(lin, a, lin, b); const c = ws.getCell(lin, a); c.value = v; c.border = borda; if (i % 2) c.fill = fill(ABP.zebra);
      if (j === 1 || j === 2) c.numFmt = NF[fmtK[i]]; if (j === 3) c.numFmt = '+0.0%;-0.0%;0.0%'; if (j === 0) c.font = { bold: true }; c.alignment = { horizontal: j ? 'right' : 'left' }; }); });
  lin += 2;
  let col = 0, alt = 0;
  for (const k of ['mensal', 'gauge', 'comb', 'postos', 'kml', 'mot', 'vei']) { const g = D.G[k], p = await abpPng(g.svg), w = 560, h = Math.round(w * p.h / p.w);
    const id = wb.addImage({ base64: p.url, extension: 'png' });
    ws.getCell(lin, col ? 7 : 1).value = g.t; ws.getCell(lin, col ? 7 : 1).font = { bold: true, size: 12, color: { argb: argb(ABP.verde) } };
    ws.addImage(id, { tl: { col: col ? 6 : 0, row: lin }, ext: { width: w, height: h } }); alt = Math.max(alt, Math.ceil(h / 20) + 2);
    if (col) { lin += alt + 1; alt = 0; col = 0; } else col = 1; }
  if (col) lin += alt + 1;
  if (D.leitura?.length) { ws.getCell(lin, 1).value = 'Leitura rápida'; ws.getCell(lin, 1).font = { bold: true, size: 12, color: { argb: argb(ABP.verde) } };
    D.leitura.forEach(t => { lin++; ws.mergeCells(lin, 1, lin, 12); ws.getCell(lin, 1).value = '• ' + t; ws.getCell(lin, 1).alignment = { wrapText: true }; ws.getRow(lin).height = 30; }); }
  for (const T of D.TB) { const n = T.cab.length, wt = wb.addWorksheet(T.nome.slice(0, 31), { views: [{ showGridLines: false, state: 'frozen', ySplit: 6 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
    cab(wt, T.nome, Math.max(n, 4)); const r0 = 6, rc = wt.getRow(r0);
    T.cab.forEach((h, k) => { const c = rc.getCell(k + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 }; c.fill = fill(ABP.escuro); c.border = borda; c.alignment = { vertical: 'middle', wrapText: true, horizontal: T.tp[k] === 't' ? 'left' : 'right' }; });
    rc.height = 30;
    T.ln.forEach((l, i) => { const r = wt.getRow(r0 + 1 + i); l.forEach((v, k) => { const c = r.getCell(k + 1); c.value = v == null || (typeof v === 'number' && !isFinite(v)) ? null : v; c.border = borda;
      if (NF[T.tp[k]]) c.numFmt = NF[T.tp[k]]; if (i % 2) c.fill = fill(ABP.zebra); if (k === 0) c.font = { bold: true }; }); });
    if (T.ln.length && ['mes', 'vei', 'mot', 'pos', 'comb'].includes(T.id)) { const r = wt.getRow(r0 + 1 + T.ln.length); r.getCell(1).value = 'Total';
      T.tp.forEach((tp, k) => { if (k && ['n0', 'n2', 'r'].includes(tp) && !/R\$\/|km\/L|médio|Ticket/i.test(T.cab[k])) { const L = String.fromCharCode(65 + k); r.getCell(k + 1).value = { formula: `SUM(${L}${r0 + 1}:${L}${r0 + T.ln.length})` }; r.getCell(k + 1).numFmt = NF[tp]; } });
      r.eachCell(c => { c.font = { bold: true }; c.fill = fill(ABP.claro); c.border = borda; }); }
    wt.autoFilter = { from: { row: r0, column: 1 }, to: { row: r0, column: n } };
    T.cab.forEach((h, k) => { const m = Math.max(h.length, ...T.ln.slice(0, 300).map(l => String(abpFmt(l[k], T.tp[k])).length)); wt.getColumn(k + 1).width = Math.min(T.id === 'lan' && k === 12 ? 48 : 42, Math.max(10, m + 3)); }); }
  const buf = await wb.xlsx.writeBuffer();
  baixarArquivo(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Consumo e custos de combustível ${D.ini} a ${D.fim}.xlsx`);
}
