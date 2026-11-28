// Verbo Gestão — Manutenção › Indicadores (etapa 5) e painel ao vivo para a TV
// DM, MTTR, MTBF (h e km/falha pelo Creare), tempo por tipo de OS e por linha de serviço, corretiva depois de preventiva,
// preventiva x meta do plano, Pareto de componentes, frotas que mais pararam, tendência de 12 meses e relatório em PDF.
'use strict';

const MK_TIPO = { corretiva: 'Corretiva', preventiva: 'Preventiva', preditiva: 'Preditiva', inspecao: 'Inspeção' };
const mkH = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' h';
const mkN = (v, d = 0) => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: d });
const mkP = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
const MK_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

(() => { if (document.getElementById('mk-css')) return; const s = document.createElement('style'); s.id = 'mk-css'; s.textContent = `
.mk-hero { display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-bottom:14px }
.mk-t { background:#fff; border:1px solid #E3E8EC; border-radius:14px; padding:16px 18px }
.mk-t .r { font-size:12px; letter-spacing:.06em; text-transform:uppercase; color:#6B7378; font-weight:700 }
.mk-t .n { font-size:34px; font-weight:800; line-height:1.1; margin-top:6px; color:#10241C } .mk-t .s { font-size:12.5px; color:#6B7378; margin-top:4px }
.mk-grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap:12px; margin-bottom:12px }
.mk-grid .cartao { margin:0 }
.mk-bar { display:grid; grid-template-columns: minmax(90px, 34%) 1fr auto; gap:10px; align-items:center; padding:5px 0; font-size:13.5px }
.mk-bar .tr { height:12px; background:#EEF2F1; border-radius:4px; overflow:hidden } .mk-bar .fi { height:100%; background:#00684A; border-radius:0 4px 4px 0 }
.mk-bar .lb { overflow:hidden; text-overflow:ellipsis; white-space:nowrap } .mk-bar .vl { font-variant-numeric: tabular-nums; font-weight:700 }
.mk-svg text { font: 11px system-ui, sans-serif; fill:#6B7378 } .mk-svg .gr { stroke:#E3E8EC } .mk-svg .ln { fill:none; stroke:#00684A; stroke-width:2 }
.mk-svg .pt { fill:#00684A; stroke:#fff; stroke-width:2 } .mk-svg .pt:hover { r:6 }
.mk-def { font-size:12.5px; color:#6B7378; line-height:1.5 }
#ktv { position:fixed; inset:0; z-index:85; background:#081A14; color:#E8F2EE; overflow:auto; padding:18px 22px; font-family: system-ui, sans-serif }
#ktv .top { display:flex; align-items:center; gap:16px; margin-bottom:16px } #ktv .top h1 { margin:0; font-size:26px; flex:1; color:#fff } #ktv .top .rel { font-size:40px; font-weight:800; font-variant-numeric: tabular-nums }
#ktv .top button { background:#123A2E; color:#fff; border:1px solid #1F5A47; border-radius:10px; padding:8px 14px; font-weight:700; cursor:pointer }
#ktv .ti { display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-bottom:16px }
#ktv .ti > div { background:#0F2A21; border:1px solid #1C4A3B; border-radius:14px; padding:14px 16px } #ktv .ti .r { font-size:13px; text-transform:uppercase; letter-spacing:.06em; color:#9FC4B6; font-weight:700 }
#ktv .ti .n { font-size:46px; font-weight:800; line-height:1.05; margin-top:4px } #ktv .ti .s { font-size:13px; color:#9FC4B6 }
#ktv .ti .ok .n, #ktv .ti > div.ok .n { color:#5CD6A0 } #ktv .ti > div.al .n { color:#FFB4A8 }
#ktv .os { display:grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap:12px }
#ktv .c { background:#0F2A21; border:1px solid #1C4A3B; border-left:8px solid #2E8B6A; border-radius:12px; padding:12px 14px }
#ktv .c.at { border-left-color:#E5484D; animation: kPisca 1s steps(1) infinite } #ktv .c.pr { border-left-color:#F2B33D }
@keyframes kPisca { 0%,100% { background:#5A1414 } 50% { background:#0F2A21 } }
#ktv .c .f { font-size:30px; font-weight:800; color:#fff } #ktv .c .t { font-size:13px; color:#9FC4B6; text-transform:uppercase; letter-spacing:.05em; font-weight:700 }
#ktv .c .p { font-size:15px; margin:6px 0; color:#DCEBE5 } #ktv .c .l { display:flex; justify-content:space-between; gap:8px; font-size:15px; font-variant-numeric: tabular-nums }
#ktv .c .l b { font-size:20px } #ktv .vazio2 { font-size:22px; color:#9FC4B6; padding:30px; text-align:center }`; document.head.append(s); })();

// ---------- gráficos (uma série: sem legenda; o título nomeia) ----------
function mkLinha(serie, fmt) {
  const W = 600, H = 190, L = 44, R = 12, T = 14, B = 28, vs = serie.map(x => x.v).filter(v => v != null);
  if (!vs.length) return '<p class="muted">Sem dados no período.</p>';
  let mn = Math.min(...vs), mx = Math.max(...vs); if (mn === mx) { mn = mn * 0.9; mx = mx * 1.1 || 1; } const pad = (mx - mn) * 0.15; mn = Math.max(0, mn - pad); mx += pad;
  const x = i => L + (W - L - R) * (serie.length === 1 ? 0.5 : i / (serie.length - 1)), y = v => T + (H - T - B) * (1 - (v - mn) / (mx - mn));
  const grid = [0, 0.5, 1].map(k => { const v = mn + (mx - mn) * k; return `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; }).join('');
  let d = '', ab = false; serie.forEach((p, i) => { if (p.v == null) { ab = false; return; } d += (ab ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1) + ' '; ab = true; });
  const pts = serie.map((p, i) => p.v == null ? '' : `<circle class="pt" r="4" cx="${x(i)}" cy="${y(p.v)}"><title>${esc(p.rot)}: ${fmt(p.v)}</title></circle>`).join('');
  const xl = serie.map((p, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(p.curto)}</text>`).join('');
  const ult = [...serie].reverse().find(p => p.v != null);
  return `<svg class="mk-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="tendência">${grid}<path class="ln" d="${d}"/>${pts}${xl}
    ${ult ? `<text x="${x(serie.lastIndexOf(ult))}" y="${y(ult.v) - 10}" text-anchor="middle" style="fill:#10241C;font-weight:700">${fmt(ult.v)}</text>` : ''}</svg>`;
}
function mkBarras(itens, fmt, vazio = 'Sem dados no período.') {
  if (!itens.length) return `<p class="muted">${vazio}</p>`;
  const mx = Math.max(...itens.map(i => Number(i.v) || 0)) || 1;
  return itens.map(i => `<div class="mk-bar" title="${esc(i.rot)}: ${fmt(i.v)}"><div class="lb">${i.link ? `<a href="${i.link}">${esc(i.rot)}</a>` : esc(i.rot)}</div>
    <div class="tr"><div class="fi" style="width:${Math.max(2, (Number(i.v) || 0) / mx * 100)}%"></div></div><div class="vl">${fmt(i.v)}</div></div>`).join('');
}

const mkPeriodo = () => { const p = k => estado.params.get(k) || '', hj = hojeISO(), per = p('per') || 'mes';
  const d = new Date(hj + 'T12:00:00'), iso = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (per === 'personalizado' && p('de') && p('ate')) return { per, ini: p('de'), fim: p('ate') };
  if (per === 'mes_ant') return { per, ini: iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), fim: iso(new Date(d.getFullYear(), d.getMonth(), 0)) };
  if (per === '30d') return { per, ini: iso(new Date(d.getTime() - 29 * 864e5)), fim: hj };
  if (per === '90d') return { per, ini: iso(new Date(d.getTime() - 89 * 864e5)), fim: hj };
  if (per === 'ano') return { per, ini: `${d.getFullYear()}-01-01`, fim: hj };
  return { per: 'mes', ini: iso(new Date(d.getFullYear(), d.getMonth(), 1)), fim: hj }; };

// ===================== Indicadores =====================
rota('/manut/indicadores', async tela => {
  const P = mkPeriodo(), cl = (estado.params.get('cl') || 'cavalo,reboque').split(',').filter(Boolean);
  tela.innerHTML = '<div class="cartao vazio">Calculando indicadores…</div>';
  const K = await api.rpc('manut_kpis', { p_ini: P.ini, p_fim: P.fim, p_classes: cl });
  const R = K.resumo || {}, ap = K.apos_preventiva || {}, pm = K.preventiva_meta || {}, ct = K.carteira || {};
  const tend = (K.tendencia || []).map(t => ({ ...t, rot: MK_MES[+t.mes.slice(5) - 1] + '/' + t.mes.slice(2, 4), curto: MK_MES[+t.mes.slice(5) - 1] }));
  const razao = R.corretivas_encerradas ? (R.preventivas_encerradas / R.corretivas_encerradas) : null;
  tela.innerHTML = `<div class="topo"><div><h1>Indicadores da manutenção</h1><p class="sub">${dataBR(P.ini)} a ${dataBR(P.fim)} · ${mkN(R.equipamentos)} equipamento(s) (${cl.map(c => ({ cavalo: 'cavalos', reboque: 'composições', veiculo: 'outros veículos' }[c])).join(' e ')})</p></div>
    <div class="acoes"><a class="btn" href="#/manut/tv">📺 Painel da TV</a><button class="btn prim" id="mk-pdf">⬇ Relatório para a diretoria</button></div></div>
    <form class="filtros cartao" id="mk-f" style="margin-bottom:12px"><select name="per">${[['mes', 'Mês atual'], ['mes_ant', 'Mês anterior'], ['30d', 'Últimos 30 dias'], ['90d', 'Últimos 90 dias'], ['ano', 'Ano atual'], ['personalizado', 'Período…']].map(([k, t]) => `<option value="${k}" ${k === P.per ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input type="date" name="de" value="${P.ini}" ${P.per === 'personalizado' ? '' : 'hidden'}><input type="date" name="ate" value="${P.fim}" ${P.per === 'personalizado' ? '' : 'hidden'}>
      <label class="check"><input type="checkbox" name="cl_cavalo" ${cl.includes('cavalo') ? 'checked' : ''}> Cavalos</label><label class="check"><input type="checkbox" name="cl_reboque" ${cl.includes('reboque') ? 'checked' : ''}> Composições</label><label class="check"><input type="checkbox" name="cl_veiculo" ${cl.includes('veiculo') ? 'checked' : ''}> Outros veículos</label>
      <button class="btn">Aplicar</button></form>
    <div class="mk-hero">
      <div class="mk-t"><div class="r">Disponibilidade mecânica</div><div class="n">${mkP(R.dm)}</div><div class="s">${mkH(R.horas_paradas)} parados de ${mkH(R.horas_periodo * R.equipamentos)}</div></div>
      <div class="mk-t"><div class="r">MTTR (tempo médio de reparo)</div><div class="n">${mkH(R.mttr)}</div><div class="s">${mkN(R.corretivas_encerradas)} corretiva(s) encerrada(s)</div></div>
      <div class="mk-t"><div class="r">MTBF (tempo médio entre falhas)</div><div class="n">${mkH(R.mtbf)}</div><div class="s">${K.km_por_falha ? mkN(K.km_por_falha) + ' km por falha (Creare)' : 'km por falha: sem dados do Creare'}</div></div>
      <div class="mk-t"><div class="r">Preventiva : corretiva</div><div class="n">${razao == null ? '—' : mkN(razao, 2)}</div><div class="s">${mkN(R.preventivas_encerradas)} preventiva(s) × ${mkN(R.corretivas_encerradas)} corretiva(s)</div></div>
      <div class="mk-t"><div class="r">Preventiva dentro da meta</div><div class="n">${pm.com_meta ? mkP(pm.na_meta / pm.com_meta * 100) : '—'}</div><div class="s">${pm.com_meta ? `${mkN(pm.na_meta)} de ${mkN(pm.com_meta)} · média ${mkH(pm.media_h)} (meta ${mkH(pm.media_meta)})` : 'sem planos com meta no período'}</div></div>
      <div class="mk-t"><div class="r">Corretiva até 30 dias após preventiva</div><div class="n">${mkN(ap.ate_30_dias)}</div><div class="s">${ap.corretivas ? mkP(ap.ate_30_dias / ap.corretivas * 100) + ' das corretivas · ' + mkN(ap.ate_7_dias) + ' em até 7 dias' : 'sem corretivas'}${ap.media_dias != null ? ' · média ' + mkN(ap.media_dias, 1) + ' dias' : ''}</div></div>
      <div class="mk-t"><div class="r">OS em aberto agora</div><div class="n">${mkN(ct.abertas)}</div><div class="s">${mkN(ct.atrasadas)} atrasada(s) · idade média ${mkH(ct.idade_media_h)}</div></div></div>
    <div class="mk-grid">
      <div class="cartao"><h2>Disponibilidade mecânica · 12 meses</h2>${mkLinha(tend.map(t => ({ ...t, v: t.dm })), mkP)}</div>
      <div class="cartao"><h2>MTTR · 12 meses</h2>${mkLinha(tend.map(t => ({ ...t, v: t.mttr })), mkH)}</div>
      <div class="cartao"><h2>MTBF · 12 meses</h2>${mkLinha(tend.map(t => ({ ...t, v: t.mtbf })), mkH)}</div></div>
    <div class="mk-grid">
      <div class="cartao"><h2>Tempo médio por tipo de OS</h2>${mkBarras((K.por_tipo || []).map(x => ({ rot: `${MK_TIPO[x.tipo] || x.tipo} (${x.n})`, v: x.media_h })), mkH)}
        <h3 style="margin:14px 0 4px;font-size:14px">Corretivas: SOS × na base</h3>${mkBarras((K.por_atendimento || []).map(x => ({ rot: `${x.atendimento === 'sos' ? 'SOS' : x.atendimento === 'base' ? 'Na base' : 'Não informado'} (${x.n})`, v: x.media_h })), mkH)}</div>
      <div class="cartao"><h2>Componentes que mais falharam</h2>${mkBarras((K.componentes || []).map(x => ({ rot: x.componente, v: x.n })), v => mkN(v) + 'x')}</div>
      <div class="cartao"><h2>Frotas que mais ficaram paradas</h2>${mkBarras((K.frotas || []).slice(0, 12).map(x => ({ rot: x.frota || '—', v: x.horas })), mkH)}</div></div>
    <div class="cartao"><h2>Tempo por linha de serviço</h2><p class="muted" style="margin-top:0">Pelo componente do problema ligado ao serviço (ex.: troca de fueiro); sem componente, pela descrição. Do início ao fim de cada linha.</p>
      ${(K.linhas || []).length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Serviço</th><th class="num">Vezes</th><th class="num">Tempo médio</th><th class="num">Maior tempo</th><th class="num">Total</th></tr></thead><tbody>
      ${K.linhas.map(x => `<tr><td data-r="Serviço">${esc(x.servico)}</td><td class="num" data-r="Vezes">${mkN(x.n)}</td><td class="num" data-r="Tempo médio"><b>${mkH(x.media_h)}</b></td><td class="num" data-r="Maior tempo">${mkH(x.max_h)}</td><td class="num" data-r="Total">${mkH(x.total_h)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sem serviços encerrados no período.</p>'}</div>
    <div class="cartao"><h2>Indicadores por frota</h2>${(K.frotas || []).length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th class="num">DM</th><th class="num">Horas paradas</th><th class="num">OS</th><th class="num">Corretivas</th><th class="num">MTTR</th></tr></thead><tbody>
      ${K.frotas.map(x => `<tr><td data-r="Frota"><b>${esc(x.frota || '—')}</b></td><td class="num" data-r="DM">${mkP(x.dm)}</td><td class="num" data-r="Horas paradas">${mkH(x.horas)}</td><td class="num" data-r="OS">${mkN(x.os)}</td><td class="num" data-r="Corretivas">${mkN(x.corretivas)}</td><td class="num" data-r="MTTR">${mkH(x.mttr)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sem OS no período.</p>'}</div>
    <div class="cartao"><h2>Corretivas até 30 dias depois de uma preventiva</h2><p class="muted" style="margin-top:0">Sinal de preventiva mal feita ou incompleta: vale revisar o plano e o serviço.</p>
      ${(ap.casos || []).length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th>Corretiva</th><th>Preventiva anterior</th><th class="num">Dias depois</th></tr></thead><tbody>
      ${ap.casos.map(x => `<tr><td data-r="Frota"><b>${esc(x.frota || '')}</b></td><td data-r="Corretiva"><a href="#/manut/os/ver/${x.os_id}">${esc(x.os || 'OS')}</a></td><td data-r="Preventiva"><a href="#/manut/os/ver/${x.prev_id}">${esc(x.prev || 'OS')}</a></td><td class="num" data-r="Dias">${mkN(x.dias, 1)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma no período.</p>'}</div>
    <div class="cartao mk-def"><b>Como cada indicador é calculado</b><br>
      <b>DM</b> = 1 − horas paradas em OS (equipamento parado) ÷ (horas do período × equipamentos ativos). <b>MTTR</b> = média, nas corretivas encerradas no período, do tempo da abertura à liberação.
      <b>MTBF</b> = horas disponíveis (horas do período × equipamentos − horas paradas) ÷ corretivas abertas no período; em km, km rodados no Creare ÷ corretivas. <b>Preventiva na meta</b> = tempo da OS preventiva ≤ meta do plano.
      Usa o histórico de OS já registrado; OS antigas (antes da OS completa) entram pela data de abertura e de conclusão.</div>`;
  const f = $('#mk-f'); f.per.onchange = () => { const pz = f.per.value === 'personalizado'; f.de.hidden = f.ate.hidden = !pz; };
  f.onsubmit = e => { e.preventDefault(); const d = formDados(f), c = ['cavalo', 'reboque', 'veiculo'].filter(k => d['cl_' + k]);
    location.hash = '#/manut/indicadores?' + new URLSearchParams({ per: d.per, ...(d.per === 'personalizado' ? { de: d.de, ate: d.ate } : {}), cl: (c.length ? c : ['cavalo', 'reboque']).join(',') }).toString(); };
  $('#mk-pdf').onclick = e => ocupado(e.target, () => mkPdf(K, P, cl, tend).catch(falha));
});

// ===================== Relatório para a diretoria (papel timbrado) =====================
async function mkPdf(K, P, cl, tend) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, IMG = await imagensTimbrado(false);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, TOPO = 40, BASE = 268, W = MR - ML;
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], verde: [0, 104, 74], borda: [215, 219, 222], fundo: [243, 247, 245] };
  const feitas = new Set(), moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  let y = 44; const precisa = h => { if (y + h > BASE) { doc.addPage(); moldura(); y = TOPO + 4; } };
  const T = (t, sz, cor = C.texto, b = 'bold') => { doc.setFont('helvetica', b); doc.setFontSize(sz); doc.setTextColor(...cor); doc.text(t, ML, y); };
  const sec = t => { precisa(16); doc.setFillColor(...C.verde); doc.rect(ML, y - 4, 1.6, 6, 'F'); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...C.verde); doc.text(t, ML + 4, y); y += 4; };
  const tab = (head, body, extra = {}) => { doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 4, bottom: 297 - BASE }, theme: 'grid', head: [head], body, willDrawPage: moldura,
    styles: { font: 'helvetica', fontSize: 8.5, textColor: C.texto, lineColor: C.borda, lineWidth: 0.15, cellPadding: 1.6 }, headStyles: { fillColor: C.verde, textColor: 255 }, ...extra }); y = doc.lastAutoTable.finalY + 7; };
  const R = K.resumo || {}, ap = K.apos_preventiva || {}, pm = K.preventiva_meta || {}, ct = K.carteira || {};
  moldura();
  T('Indicadores da manutenção', 17); y += 6;
  T(`Período: ${dataBR(P.ini)} a ${dataBR(P.fim)} · ${R.equipamentos || 0} equipamento(s) · gerado em ${dataHoraBR(new Date().toISOString())}`, 9, C.cinza, 'normal'); y += 8;
  const cards = [['Disponibilidade mecânica', mkP(R.dm)], ['MTTR', mkH(R.mttr)], ['MTBF', mkH(R.mtbf)], ['Preventiva na meta', pm.com_meta ? mkP(pm.na_meta / pm.com_meta * 100) : '—'],
    ['Corretivas', mkN(R.corretivas_abertas)], ['Preventivas', mkN(R.preventivas_encerradas)], ['Corretiva até 30 dias após prev.', mkN(ap.ate_30_dias)], ['OS em aberto', `${mkN(ct.abertas)} (${mkN(ct.atrasadas)} atrasadas)`]];
  const cw = (W - 9) / 4; cards.forEach(([r, v], i) => { const cx = ML + (i % 4) * (cw + 3), cy = y + Math.floor(i / 4) * 21;
    doc.setFillColor(...C.fundo); doc.setDrawColor(...C.borda); doc.roundedRect(cx, cy, cw, 18, 2, 2, 'FD'); doc.setFillColor(...C.verde); doc.rect(cx, cy, cw, 1.2, 'F');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...C.cinza); doc.text(r.toUpperCase(), cx + 3, cy + 6);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...C.texto); doc.text(String(v), cx + 3, cy + 14); });
  y += 46;
  const dms = tend.map(t => +t.dm).filter(v => !isNaN(v));
  sec('Disponibilidade mecânica · 12 meses');
  y = VGP.colunas(doc, { x: ML, y: y + 3, w: W, h: 30, serie: tend.map(t => ({ rot: t.curto, v: t.dm })), fmt: v => Math.round(v) + '%', min: Math.max(0, Math.floor(Math.min(96, ...dms) - 2)), max: 100, meta: 96, abaixo: 96 });
  precisa(52); { const meio = ML + W / 2 + 4, wm = W / 2 - 4, y0 = y;
    VGP.txt(doc, 'MTTR por mês', ML, y0, { sz: 9, b: true, cor: C.verde }); VGP.txt(doc, 'MTBF por mês', meio, y0, { sz: 9, b: true, cor: C.verde });
    const y1 = VGP.linha(doc, { x: ML, y: y0 + 5, w: wm, h: 30, serie: tend.map(t => ({ rot: t.curto, v: t.mttr })), fmt: v => mkN(v) + ' h' });
    const y2 = VGP.linha(doc, { x: meio, y: y0 + 5, w: wm, h: 30, serie: tend.map(t => ({ rot: t.curto, v: t.mtbf })), fmt: v => mkN(v) + ' h' }); y = Math.max(y1, y2); }
  if ((K.componentes || []).length) { sec('Componentes que mais falharam'); precisa(K.componentes.length * 6.4 + 6); y = VGP.barrasH(doc, { x: ML, y: y + 3, w: W * 0.8, itens: K.componentes.map(x => ({ rot: x.componente, v: x.n })), fmt: v => mkN(v) + 'x', rotW: 55 }); }
  if ((K.frotas || []).some(x => +x.horas > 0)) { const fp = K.frotas.filter(x => +x.horas > 0).slice(0, 10); sec('Frotas que mais ficaram paradas'); precisa(fp.length * 6.4 + 6); y = VGP.barrasH(doc, { x: ML, y: y + 3, w: W * 0.8, itens: fp.map(x => ({ rot: x.frota || '—', v: x.horas })), fmt: mkH, rotW: 30 }); }
  sec('Tendência dos últimos 12 meses');
  tab(['Mês', 'DM', 'MTTR', 'MTBF', 'Corretivas', 'Preventivas', 'Horas paradas'], tend.map(t => [t.rot, mkP(t.dm), mkH(t.mttr), mkH(t.mtbf), mkN(t.corretivas_abertas), mkN(t.preventivas_encerradas), mkH(t.horas_paradas)]), { styles: { fontSize: 8, halign: 'center', lineColor: C.borda, lineWidth: 0.15 } });
  sec('Tempo médio por tipo de OS');
  tab(['Tipo', 'OS encerradas', 'Tempo médio', 'Tempo total'], (K.por_tipo || []).map(x => [MK_TIPO[x.tipo] || x.tipo, mkN(x.n), mkH(x.media_h), mkH(x.total_h)]));
  if ((K.linhas || []).length) { sec('Tempo por linha de serviço (15 maiores)'); tab(['Serviço', 'Vezes', 'Médio', 'Maior', 'Total'], K.linhas.slice(0, 15).map(x => [x.servico, mkN(x.n), mkH(x.media_h), mkH(x.max_h), mkH(x.total_h)])); }
  if ((K.frotas || []).length) { sec('Indicadores por frota'); tab(['Frota', 'DM', 'Horas paradas', 'OS', 'Corretivas', 'MTTR'], K.frotas.map(x => [x.frota || '—', mkP(x.dm), mkH(x.horas), mkN(x.os), mkN(x.corretivas), mkH(x.mttr)])); }
  if ((ap.casos || []).length) { sec('Corretivas até 30 dias após uma preventiva'); tab(['Frota', 'Corretiva', 'Preventiva anterior', 'Dias depois'], ap.casos.map(x => [x.frota || '', x.os || '', x.prev || '', mkN(x.dias, 1)])); }
  precisa(30); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...C.cinza);
  doc.text(doc.splitTextToSize('DM = 1 - horas paradas / (horas do período x equipamentos ativos). MTTR = tempo médio da abertura à liberação nas corretivas encerradas. MTBF = horas disponíveis / corretivas abertas no período. Preventiva na meta = tempo da OS até a meta do plano.', W), ML, y);
  paginarTimbrado(doc, false);
  doc.save(`Indicadores da manutenção ${P.ini} a ${P.fim}.pdf`);
}

// ===================== Painel ao vivo para a TV =====================
let _ktvT = null, _ktvR = null, _ktvD = null;
function ktvFechar() { clearInterval(_ktvT); clearInterval(_ktvR); _ktvT = _ktvR = null; $('#ktv')?.remove(); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); }
function ktvDur(ms) { const m = Math.max(0, Math.floor(ms / 6e4)); return m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); }
function ktvDesenhar() {
  const el = $('#ktv'), D = _ktvD; if (!el || !D) return; const ag = Date.now();
  const os = [...(D.os || [])].sort((a, b) => (a.previsao && new Date(a.previsao) < ag ? 0 : 1) - (b.previsao && new Date(b.previsao) < ag ? 0 : 1) || String(a.previsao || '9').localeCompare(String(b.previsao || '9')));
  const at = os.filter(o => o.previsao && new Date(o.previsao) < ag).length;
  el.querySelector('.rel').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  el.querySelector('.ti').innerHTML = `
    <div class="${D.dm_agora >= 90 ? 'ok' : 'al'}"><div class="r">DM agora</div><div class="n">${mkP(D.dm_agora)}</div><div class="s">${D.frota - D.parados} de ${D.frota} em operação</div></div>
    <div class="${D.parados ? 'al' : 'ok'}"><div class="r">Parados agora</div><div class="n">${D.parados}</div><div class="s">equipamento(s) na manutenção</div></div>
    <div class="${at ? 'al' : 'ok'}"><div class="r">OS atrasadas</div><div class="n">${at}</div><div class="s">de ${os.length} em aberto</div></div>
    <div class="${D.preventivas_vencidas ? 'al' : 'ok'}"><div class="r">Preventivas vencidas</div><div class="n">${D.preventivas_vencidas}</div><div class="s">sem OS aberta</div></div>
    <div><div class="r">DM ontem (D-1)</div><div class="n">${mkP(D.ontem?.dm)}</div><div class="s">${mkN(D.ontem?.corretivas_abertas)} corretiva(s) abertas</div></div>
    <div><div class="r">MTTR do mês</div><div class="n">${mkH(D.mes?.mttr)}</div><div class="s">${mkN(D.mes?.corretivas_encerradas)} corretiva(s) encerradas</div></div>
    <div><div class="r">MTBF do mês</div><div class="n">${mkH(D.mes?.mtbf)}</div><div class="s">DM do mês ${mkP(D.mes?.dm)}</div></div>`;
  el.querySelector('.os').innerHTML = os.length ? os.map(o => { const atr = o.previsao && new Date(o.previsao) < ag, pr = o.previsao && !atr && new Date(o.previsao) - ag < 2 * 36e5;
    return `<div class="c ${atr ? 'at' : pr ? 'pr' : ''}"><div class="t">${esc(MK_TIPO[o.tipo] || o.tipo)}${o.atendimento === 'sos' ? ' · SOS' : ''}${o.prioridade === 'urgente' ? ' · URGENTE' : ''} · ${esc(o.numero || '')}</div>
      <div class="f">${esc(o.frota || '—')}</div><div class="p">${esc(o.problema || '')}</div>
      <div class="l"><span>Parado há <b>${ktvDur(ag - new Date(o.aberta_em))}</b></span><span>${o.previsao ? (atr ? 'ATRASADA <b>' + ktvDur(ag - new Date(o.previsao)) + '</b>' : 'libera em <b>' + ktvDur(new Date(o.previsao) - ag) + '</b>') : 'sem previsão'}</span></div>
      ${o.mecanicos ? `<div class="s" style="margin-top:6px;color:#9FC4B6">🔧 ${esc(o.mecanicos)}</div>` : ''}</div>`; }).join('') : '<div class="vazio2">Nenhuma OS em aberto. Frota toda em operação.</div>';
}
async function ktvCarregar() { try { _ktvD = await api.rpc('manut_painel_tv'); const s = $('#ktv .atu'); if (s) s.textContent = 'atualizado ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); ktvDesenhar(); }
  catch (err) { const s = $('#ktv .atu'); if (s) s.textContent = 'sem conexão: ' + err.message; } }
rota('/manut/tv', async tela => {
  ktvFechar();
  tela.innerHTML = '<div class="cartao vazio">Painel da TV aberto. <a href="#/manut/indicadores">Voltar aos indicadores</a></div>';
  const el = document.createElement('div'); el.id = 'ktv';
  el.innerHTML = `<div class="top"><h1>Verbo Logística · Manutenção ao vivo <span class="atu" style="font-size:13px;font-weight:400;color:#9FC4B6;margin-left:8px"></span></h1><div class="rel"></div>
    <button id="ktv-tela">Tela cheia</button><button id="ktv-sair">Sair</button></div><div class="ti"></div><div class="os"></div>`;
  document.body.append(el);
  $('#ktv-sair').onclick = () => { ktvFechar(); location.hash = '#/manut/indicadores'; };
  $('#ktv-tela').onclick = () => document.documentElement.requestFullscreen?.().catch(() => {});
  await ktvCarregar();
  _ktvR = setInterval(ktvCarregar, 60000); _ktvT = setInterval(ktvDesenhar, 30000);
});
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/manut/tv')) ktvFechar(); });
