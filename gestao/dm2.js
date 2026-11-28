// Verbo Gestão — DM das frotas pela manutenção (OS com equipamento parado), com o Creare conferindo, e relatório D-1.
// A análise antiga, só pelos apontamentos do Creare, continua em #/operacao/dm/creare ("Uso do tempo pelo Creare").
'use strict';

if (ROTAS['/operacao/dm'] && !ROTAS['/operacao/dm/creare']) ROTAS['/operacao/dm/creare'] = ROTAS['/operacao/dm'];
const D2_META = 96;
// painéis da torre: DM é da manutenção (sai daqui); ordem pedida: Segurança, Jornada, Status da frota (cavalos e carretas), Viagens e metas, Gestão operacional
if (typeof PL_HUB !== 'undefined') { const ord = ['seguranca', 'jornada', 'logistico', 'cavalos', 'carretas', 'viagens', 'operacional'];
  if (!PL_HUB.some(h => h[0] === 'jornada')) PL_HUB.push(['jornada', 'Controle de jornada', '#/operacao/jornadas/creare', 0]);
  const novo = PL_HUB.filter(h => h[0] !== 'dm').sort((a, b) => (ord.indexOf(a[0]) + 1 || 99) - (ord.indexOf(b[0]) + 1 || 99)); PL_HUB.splice(0, PL_HUB.length, ...novo); }
const d2P = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
const d2H = v => v == null ? '—' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' h';
const d2Dia = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const D2_SEM = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const d2Ontem = () => { const d = new Date(hojeISO() + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };
const d2Mes1 = d => d.slice(0, 8) + '01';

(() => { if (document.getElementById('d2-css')) return; const s = document.createElement('style'); s.id = 'd2-css'; s.textContent = `
.d2-svg text { font: 11px system-ui, sans-serif; fill:#6B7378 } .d2-svg .gr { stroke:#E3E8EC } .d2-svg .mt { stroke:#10241C; stroke-dasharray:4 3; stroke-width:1.2 }
.d2-svg rect.c { fill:#00684A } .d2-svg rect.c.ab { fill:#C62828 } .d2-svg rect.c:hover { opacity:.8 }
.d2-tag-ab { color:#C62828; font-weight:700 } .d2-tag-ok { color:#00684A; font-weight:700 }
.d2-div td.alerta { color:#8E1B1B; font-weight:700 }`; document.head.append(s); })();

// colunas por dia com linha da meta (tela)
function d2Colunas(dias, meta = D2_META) {
  if (!dias.length) return '<p class="muted">Sem dados no período.</p>';
  const W = 900, H = 230, L = 46, R = 10, T = 18, B = 30, vs = dias.map(d => d.dm).filter(v => v != null);
  const mn = Math.max(0, Math.floor(Math.min(meta, ...vs) - 2)), mx = 100, y = v => T + (H - T - B) * (1 - (v - mn) / (mx - mn));
  const bw = (W - L - R) / dias.length, gap = Math.min(4, bw * 0.25);
  const grid = [mn, (mn + mx) / 2, mx].map(v => `<line class="gr" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}%</text>`).join('');
  const cols = dias.map((d, i) => { const v = d.dm ?? 100, x = L + i * bw + gap / 2, ab = v < meta;
    return `<rect class="c ${ab ? 'ab' : ''}" x="${x}" y="${y(v)}" width="${bw - gap}" height="${Math.max(1, y(mn) - y(v))}" rx="3"><title>${d2Dia(d.dia)}: ${d2P(v)} · ${d2H(d.hp)} parados${ab ? ' · abaixo da meta' : ''}</title></rect>
      ${dias.length <= 16 || i % 2 === 0 ? `<text x="${x + (bw - gap) / 2}" y="${H - 10}" text-anchor="middle">${d.dia.slice(8, 10)}</text>` : ''}`; }).join('');
  return `<svg class="d2-svg" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="DM por dia">${grid}${cols}<line class="mt" x1="${L}" x2="${W - R}" y1="${y(meta)}" y2="${y(meta)}"/>
    <text x="${W - R}" y="${y(meta) - 5}" text-anchor="end" style="fill:#10241C;font-weight:700">meta ${meta}%</text></svg>`;
}

// ===================== Gráficos no PDF (desenho direto, sem sobreposição) =====================
const VGP = {
  C: { texto: [37, 46, 53], cinza: [107, 115, 120], verde: [0, 104, 74], borda: [215, 219, 222], trilho: [236, 241, 239], alerta: [198, 40, 40], fundo: [243, 247, 245] },
  txt(doc, t, x, y, { sz = 8, cor, b = false, al = 'left' } = {}) { doc.setFont('helvetica', b ? 'bold' : 'normal'); doc.setFontSize(sz); doc.setTextColor(...(cor || VGP.C.texto)); doc.text(String(t), x, y, { align: al }); },
  corta(doc, t, w, sz) { doc.setFontSize(sz); let s = String(t); while (s.length > 3 && doc.getTextWidth(s) > w) s = s.slice(0, -2); return s === String(t) ? s : s.replace(/.$/, '…'); },
  // barras horizontais: [{rot, v}] — rótulo à esquerda, valor à direita, linha de meta opcional
  barrasH(doc, { x, y, w, itens, fmt, min = 0, max = null, meta = null, rotW = 40, lh = 6.4, abaixo = null }) {
    const mx = max ?? (Math.max(...itens.map(i => +i.v || 0)) || 1), bx = x + rotW, bw = w - rotW - 20, px = v => bx + Math.max(0, Math.min(1, ((+v || 0) - min) / (mx - min))) * bw;
    itens.forEach((it, k) => { const yy = y + k * lh;
      VGP.txt(doc, VGP.corta(doc, it.rot, rotW - 2, 7.5), x, yy + 3.6, { sz: 7.5 });
      doc.setFillColor(...VGP.C.trilho); doc.roundedRect(bx, yy + 1, bw, 3.4, 0.8, 0.8, 'F');
      const ab = abaixo != null && +it.v < abaixo; doc.setFillColor(...(ab ? VGP.C.alerta : VGP.C.verde));
      const ww = Math.max(0.8, px(it.v) - bx); doc.roundedRect(bx, yy + 1, ww, 3.4, 0.8, 0.8, 'F');
      VGP.txt(doc, fmt(it.v), bx + bw + 2, yy + 3.6, { sz: 7.5, b: true, cor: ab ? VGP.C.alerta : VGP.C.texto }); });
    if (meta != null) { const mxp = px(meta); doc.setDrawColor(...VGP.C.texto); doc.setLineWidth(0.25); doc.setLineDashPattern([1, 0.8], 0); doc.line(mxp, y - 1, mxp, y + itens.length * lh); doc.setLineDashPattern([], 0);
      VGP.txt(doc, 'meta ' + fmt(meta), mxp, y - 2, { sz: 6.5, cor: VGP.C.cinza, al: 'center' }); }
    return y + itens.length * lh + 3;
  },
  // colunas: [{rot, v}] com eixo à esquerda e meta opcional
  colunas(doc, { x, y, w, h, serie, fmt, min = 0, max = null, meta = null, abaixo = null, cada = 1 }) {
    const vs = serie.map(s => +s.v).filter(v => !isNaN(v)), mx = max ?? (Math.max(...vs, meta || 0) * 1.1 || 1), AX = 11, bx = x + AX, bw = w - AX - (meta != null ? 17 : 0), n = serie.length || 1;
    const py = v => y + h - Math.max(0, Math.min(1, ((+v || 0) - min) / (mx - min))) * h, cw = bw / n, g = Math.min(1.6, cw * 0.25);
    doc.setLineWidth(0.15); [min, (min + mx) / 2, mx].forEach(v => { doc.setDrawColor(...VGP.C.borda); doc.line(bx, py(v), bx + bw, py(v)); VGP.txt(doc, fmt(v), bx - 1.5, py(v) + 1.2, { sz: 6.5, cor: VGP.C.cinza, al: 'right' }); });
    serie.forEach((s, i) => { if (s.v == null || isNaN(+s.v)) return; const ab = abaixo != null && +s.v < abaixo; doc.setFillColor(...(ab ? VGP.C.alerta : VGP.C.verde));
      const top = py(s.v); doc.rect(bx + i * cw + g / 2, top, cw - g, Math.max(0.4, y + h - top), 'F');
      if (i % cada === 0) VGP.txt(doc, s.rot, bx + i * cw + cw / 2, y + h + 3.6, { sz: 6.3, cor: VGP.C.cinza, al: 'center' }); });
    if (meta != null) { doc.setDrawColor(...VGP.C.texto); doc.setLineWidth(0.25); doc.setLineDashPattern([1, 0.8], 0); doc.line(bx, py(meta), bx + bw, py(meta)); doc.setLineDashPattern([], 0);
      VGP.txt(doc, 'meta ' + fmt(meta), bx + bw + 1.5, py(meta) + 1.2, { sz: 6.5, b: true }); }
    return y + h + 10;
  },
  // linha simples com pontos e o último valor rotulado
  linha(doc, { x, y, w, h, serie, fmt, min = null, max = null }) {
    const vs = serie.map(s => s.v).filter(v => v != null).map(Number); if (!vs.length) { VGP.txt(doc, 'Sem dados.', x, y + 5, { cor: VGP.C.cinza }); return y + 10; }
    let mn = min ?? Math.min(...vs), mx = max ?? Math.max(...vs); if (mn === mx) { mn = mn * 0.9; mx = mx * 1.1 || 1; } const pad = (mx - mn) * 0.12; if (min == null) mn = Math.max(0, mn - pad); if (max == null) mx += pad;
    const AX = 11, bx = x + AX, bw = w - AX, n = serie.length, px = i => bx + (n === 1 ? bw / 2 : bw * i / (n - 1)), py = v => y + h - ((v - mn) / (mx - mn)) * h;
    doc.setLineWidth(0.15); [mn, (mn + mx) / 2, mx].forEach(v => { doc.setDrawColor(...VGP.C.borda); doc.line(bx, py(v), bx + bw, py(v)); VGP.txt(doc, fmt(v), bx - 1.5, py(v) + 1.2, { sz: 6.5, cor: VGP.C.cinza, al: 'right' }); });
    doc.setDrawColor(...VGP.C.verde); doc.setLineWidth(0.6); let ant = null;
    serie.forEach((s, i) => { if (s.v == null) { ant = null; return; } const p = [px(i), py(+s.v)]; if (ant) doc.line(ant[0], ant[1], p[0], p[1]); ant = p; });
    serie.forEach((s, i) => { VGP.txt(doc, s.rot, px(i), y + h + 4.8, { sz: 6.3, cor: VGP.C.cinza, al: 'center' }); if (s.v == null) return; doc.setFillColor(...VGP.C.verde); doc.circle(px(i), py(+s.v), 0.8, 'F'); });
    const li = serie.map(s => s.v).lastIndexOf(serie.filter(s => s.v != null).slice(-1)[0]?.v); if (li >= 0) VGP.txt(doc, fmt(serie[li].v), px(li), py(+serie[li].v) - 2, { sz: 7, b: true, al: 'center' });
    return y + h + 11;
  },
  cards(doc, x, y, w, cards, por = 4) {
    const cw = (w - (por - 1) * 3) / por;
    cards.forEach((c, i) => { const cx = x + (i % por) * (cw + 3), cy = y + Math.floor(i / por) * 22;
      doc.setFillColor(...VGP.C.fundo); doc.setDrawColor(...VGP.C.borda); doc.setLineWidth(0.15); doc.roundedRect(cx, cy, cw, 19, 2, 2, 'FD');
      doc.setFillColor(...(c.alerta ? VGP.C.alerta : VGP.C.verde)); doc.rect(cx, cy, 1.4, 19, 'F');
      VGP.txt(doc, VGP.corta(doc, c.r.toUpperCase(), cw - 6, 6.5), cx + 4, cy + 5.5, { sz: 6.5, cor: VGP.C.cinza, b: true });
      VGP.txt(doc, c.v, cx + 4, cy + 12.5, { sz: 14, b: true, cor: c.alerta ? VGP.C.alerta : VGP.C.texto });
      if (c.s) VGP.txt(doc, VGP.corta(doc, c.s, cw - 6, 6.5), cx + 4, cy + 16.8, { sz: 6.5, cor: VGP.C.cinza }); });
    return y + Math.ceil(cards.length / por) * 22 + 3;
  },
};

// ===================== Tela =====================
rota('/operacao/dm', async tela => {
  const p = k => estado.params.get(k) || '', per = p('per') || 'mes', hj = hojeISO();
  let ini = d2Mes1(hj), fim = hj;
  if (per === 'mes_ant') { const d = new Date(hj.slice(0, 8) + '01T12:00:00'); d.setDate(0); fim = d.toISOString().slice(0, 10); ini = d2Mes1(fim); }
  if (per === 'personalizado' && p('de') && p('ate')) { ini = p('de'); fim = p('ate'); }
  tela.innerHTML = '<div class="cartao vazio">Calculando a DM…</div>';
  const D = await api.rpc('dm_manut', { p_ini: ini, p_fim: fim });
  const T = D.total || {}, cl = Object.fromEntries((D.por_classe || []).map(c => [c.classe, c])), fr = D.frotas || [], ab = fr.filter(f => f.dm != null && f.dm < D2_META);
  const div = fr.filter(f => f.h_sem_os > 0.2 || f.km_com_os > 5);
  tela.innerHTML = `<div class="topo"><div><h1>DM das frotas</h1><p class="sub">Disponibilidade mecânica pela manutenção (OS com equipamento parado) · o Creare confere · ${dataBR(ini)} a ${dataBR(fim)} · meta ${D2_META}%</p></div>
    <div class="acoes"><label class="campo" style="margin:0">Dia do relatório<input type="date" id="d2-dia" value="${d2Ontem()}" max="${hj}"></label><button class="btn prim" id="d2-pdf">⬇ Relatório D-1</button><a class="btn" href="#/operacao/dm/creare">Uso do tempo pelo Creare</a></div></div>
    <form class="filtros cartao" id="d2-f" style="margin-bottom:12px"><select name="per">${[['mes', 'Mês atual'], ['mes_ant', 'Mês anterior'], ['personalizado', 'Período…']].map(([k, t]) => `<option value="${k}" ${k === per ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <input type="date" name="de" value="${ini}" ${per === 'personalizado' ? '' : 'hidden'}><input type="date" name="ate" value="${fim}" ${per === 'personalizado' ? '' : 'hidden'}><button class="btn">Aplicar</button></form>
    <div class="mk-hero">
      <div class="mk-t"><div class="r">DM da frota</div><div class="n ${T.dm < D2_META ? 'd2-tag-ab' : ''}">${d2P(T.dm)}</div><div class="s">${T.dm < D2_META ? 'abaixo' : 'dentro'} da meta de ${D2_META}% · ${T.frotas || 0} frotas</div></div>
      <div class="mk-t"><div class="r">DM dos cavalos</div><div class="n">${d2P(cl.cavalo?.dm)}</div><div class="s">${cl.cavalo?.frotas || 0} cavalos</div></div>
      <div class="mk-t"><div class="r">DM das composições</div><div class="n">${d2P(cl.reboque?.dm)}</div><div class="s">${cl.reboque?.frotas || 0} composições</div></div>
      <div class="mk-t"><div class="r">Frotas abaixo da meta</div><div class="n ${ab.length ? 'd2-tag-ab' : ''}">${ab.length}</div><div class="s">de ${fr.length}</div></div>
      <div class="mk-t"><div class="r">Horas paradas em manutenção</div><div class="n">${d2H(T.hp)}</div><div class="s">${(D.os || []).length} OS com equipamento parado</div></div>
      <div class="mk-t"><div class="r">Creare × manutenção</div><div class="n ${div.length ? 'd2-tag-ab' : ''}">${div.length}</div><div class="s">frota(s) com divergência para conferir</div></div></div>
    <div class="cartao"><h2>DM por dia</h2><p class="muted" style="margin-top:0">Vermelho = abaixo da meta. Passe o mouse para ver o dia.</p>${d2Colunas(D.dias || [])}</div>
    <div class="mk-grid">
      <div class="cartao"><h2>Frotas abaixo da meta</h2>${ab.length ? mkBarras(ab.map(f => ({ rot: f.frota, v: f.dm })), d2P) : '<p class="muted">Todas as frotas dentro da meta no período.</p>'}</div>
      <div class="cartao"><h2>O que mais parou (componentes)</h2>${mkBarras((D.componentes || []).map(c => ({ rot: c.componente, v: c.n })), v => v + 'x', 'Nenhum problema lançado nas OS do período.')}</div></div>
    ${div.length ? `<div class="cartao d2-div"><h2>Creare × manutenção: conferir</h2><p class="muted" style="margin-top:0">Manutenção apontada pelo motorista no Creare sem OS aberta (falta abrir a OS) e caminhão rodando com OS aberta (OS não liberada no sistema).</p>
      <div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th class="num">Manutenção no Creare sem OS</th><th class="num">Km rodados com OS aberta</th></tr></thead><tbody>
      ${div.map(f => `<tr><td data-r="Frota"><b>${esc(f.frota)}</b> <span class="muted">${esc(f.placas || '')}</span></td><td class="num ${f.h_sem_os > 0.2 ? 'alerta' : ''}" data-r="Creare sem OS">${d2H(f.h_sem_os)}</td><td class="num ${f.km_com_os > 5 ? 'alerta' : ''}" data-r="Km com OS">${Number(f.km_com_os).toLocaleString('pt-BR')} km</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="cartao"><h2>DM por frota</h2><div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th>Placas</th><th>Tipo</th><th class="num">DM</th><th class="num">Horas paradas</th><th class="num">Horas no período</th></tr></thead><tbody>
      ${fr.map(f => `<tr><td data-r="Frota"><b>${esc(f.frota)}</b></td><td data-r="Placas">${esc(f.placas || '')}</td><td data-r="Tipo">${f.classe === 'reboque' ? 'Composição' : 'Cavalo'}</td>
        <td class="num ${f.dm < D2_META ? 'd2-tag-ab' : ''}" data-r="DM">${d2P(f.dm)}</td><td class="num" data-r="Horas paradas">${d2H(f.hp)}</td><td class="num" data-r="Horas">${d2H(f.h)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="cartao"><h2>OS que pararam equipamento no período</h2>${(D.os || []).length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>OS</th><th>Frota</th><th>Tipo</th><th>Abertura</th><th>Liberação</th><th class="num">Horas paradas no período</th><th>Problema</th></tr></thead><tbody>
      ${D.os.map(o => `<tr><td data-r="OS"><a href="#/manut/os/ver/${o.id}">${esc(o.numero || 'OS')}</a></td><td data-r="Frota"><b>${esc(o.frota || '')}</b></td><td data-r="Tipo">${esc((MK_TIPO[o.tipo] || o.tipo) + (o.atendimento === 'sos' ? ' · SOS' : ''))}</td>
        <td data-r="Abertura">${dataHoraBR(o.inicio)}</td><td data-r="Liberação">${o.fim ? dataHoraBR(o.fim) : `<span class="tag amarelo">em aberto</span>${o.previsao ? ' prev. ' + dataHoraBR(o.previsao) : ''}`}</td>
        <td class="num" data-r="Horas">${d2H(o.hp)}</td><td data-r="Problema">${esc(o.problema || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Nenhuma OS parou equipamento no período.</p>'}</div>
    <div class="cartao mk-def"><b>Como a DM é calculada</b><br>DM = 1 − horas com o equipamento parado em OS de manutenção ÷ horas em que o equipamento esteve na frota no período. A frota é a da data (troca de placa entre frotas respeita o histórico).
      Se duas OS do mesmo equipamento se sobrepõem, as horas contam uma vez só. OS em aberto contam até agora. O Creare não entra na conta: ele confere (manutenção apontada sem OS e caminhão rodando com OS aberta).</div>`;
  const f = $('#d2-f'); f.per.onchange = () => { const pz = f.per.value === 'personalizado'; f.de.hidden = f.ate.hidden = !pz; };
  f.onsubmit = e => { e.preventDefault(); const d = formDados(f); location.hash = '#/operacao/dm?' + new URLSearchParams({ per: d.per, ...(d.per === 'personalizado' ? { de: d.de, ate: d.ate } : {}) }).toString(); };
  $('#d2-pdf').onclick = e => ocupado(e.target, () => d2Pdf($('#d2-dia').value || d2Ontem()).catch(falha));
});

// ===================== Relatório D-1 (papel timbrado) =====================
async function d2Pdf(dia) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const [Dd, Dm, E, IMG] = await Promise.all([api.rpc('dm_manut', { p_ini: dia, p_fim: dia }), api.rpc('dm_manut', { p_ini: d2Mes1(dia), p_fim: dia }), empresasL().then(x => x[0] || {}).catch(() => ({})), imagensTimbrado(false)]);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, TOPO = 40, BASE = 268, W = MR - ML, C = VGP.C;
  const feitas = new Set(), moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  let y = 46; const precisa = h => { if (y + h > BASE) { doc.addPage(); moldura(); y = TOPO + 6; } };
  const sec = (t, sub) => { precisa(18); doc.setFillColor(...C.verde); doc.rect(ML, y - 3.8, 1.4, 5, 'F'); VGP.txt(doc, t, ML + 3.5, y, { sz: 10.5, b: true, cor: C.verde }); if (sub) VGP.txt(doc, sub, MR, y, { sz: 7, cor: C.cinza, al: 'right' }); y += 5; };
  const tab = (head, body, extra = {}) => { doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 6, bottom: 297 - BASE }, theme: 'grid', head: [head], body, willDrawPage: moldura,
    styles: { font: 'helvetica', fontSize: 7.8, textColor: C.texto, lineColor: C.borda, lineWidth: 0.15, cellPadding: 1.5, overflow: 'linebreak' }, headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold' }, ...extra }); y = doc.lastAutoTable.finalY + 7; };
  const dt = new Date(dia + 'T12:00:00'), Td = Dd.total || {}, Tm = Dm.total || {}, frD = Dd.frotas || [], abD = frD.filter(f => f.dm != null && f.dm < D2_META), abM = (Dm.frotas || []).filter(f => f.dm != null && f.dm < D2_META);
  moldura();
  VGP.txt(doc, 'Disponibilidade mecânica · D-1', ML, y, { sz: 16, b: true }); y += 6;
  VGP.txt(doc, `${dataBR(dia)} (${D2_SEM[dt.getDay()]}) · acumulado de ${dataBR(d2Mes1(dia))} a ${dataBR(dia)} · meta ${D2_META}% · gerado em ${dataHoraBR(new Date().toISOString())}`, ML, y, { sz: 8, cor: C.cinza }); y += 6;
  y = VGP.cards(doc, ML, y, W, [
    { r: 'DM do dia', v: d2P(Td.dm), s: Td.dm < D2_META ? 'abaixo da meta' : 'dentro da meta', alerta: Td.dm < D2_META },
    { r: 'DM acumulada no mês', v: d2P(Tm.dm), s: Tm.dm < D2_META ? 'abaixo da meta' : 'dentro da meta', alerta: Tm.dm < D2_META },
    { r: 'Abaixo da meta no dia', v: `${abD.length} de ${frD.length}`, s: abD.length ? abD.slice(0, 4).map(f => f.frota).join(', ') : 'nenhuma', alerta: abD.length > 0 },
    { r: 'Horas paradas no dia', v: d2H(Td.hp), s: `${(Dd.os || []).length} OS com equipamento parado` }]);
  const cl = Object.fromEntries((Dd.por_classe || []).map(c => [c.classe, c])), clm = Object.fromEntries((Dm.por_classe || []).map(c => [c.classe, c]));
  VGP.txt(doc, `Cavalos: ${d2P(cl.cavalo?.dm)} no dia · ${d2P(clm.cavalo?.dm)} no mês     Composições: ${d2P(cl.reboque?.dm)} no dia · ${d2P(clm.reboque?.dm)} no mês`, ML, y, { sz: 8 }); y += 4;
  { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...C.cinza); const ln = doc.splitTextToSize('Como se calcula: DM = 1 - (horas com o equipamento parado em OS de manutenção / horas em que o equipamento esteve na frota). A frota é a da data (respeita a troca de placas entre frotas). OS sobrepostas do mesmo equipamento contam uma vez; OS em aberto contam até a hora do relatório. O Creare não entra no cálculo: aparece só para conferência.', W); doc.text(ln, ML, y); y += ln.length * 2.9 + 4; }
  sec('DM por dia no mês', 'vermelho = abaixo da meta');
  const dias = Dm.dias || [], vs = dias.map(d => +d.dm).filter(v => !isNaN(v)), mn = Math.max(0, Math.floor(Math.min(D2_META, ...vs) - 2));
  y = VGP.colunas(doc, { x: ML, y: y + 2, w: W, h: 38, serie: dias.map(d => ({ rot: d.dia.slice(8, 10), v: d.dm })), fmt: v => Math.round(v) + '%', min: mn, max: 100, meta: D2_META, abaixo: D2_META, cada: dias.length > 16 ? 2 : 1 });
  sec('Frotas abaixo da meta no dia');
  if (abD.length) { precisa(abD.length * 6.4 + 8); y = VGP.barrasH(doc, { x: ML, y: y + 3, w: W, itens: abD.map(f => ({ rot: `${f.frota} · ${f.placas || ''}`, v: f.dm })), fmt: d2P, min: 0, max: 100, meta: D2_META, abaixo: D2_META, rotW: 52 }); }
  else { VGP.txt(doc, `Todas as ${frD.length} frotas ficaram dentro da meta no dia.`, ML, y + 2, { sz: 8.5 }); y += 8; }
  sec('Ordens de serviço que pararam equipamento no dia');
  if ((Dd.os || []).length) tab(['OS', 'Frota', 'Tipo', 'Abertura', 'Liberação / previsão', 'Horas paradas no dia', 'Problema'], Dd.os.map(o => [o.numero || '', o.frota || '', (MK_TIPO[o.tipo] || o.tipo) + (o.atendimento === 'sos' ? ' · SOS' : ''),
    dataHoraBR(o.inicio), o.fim ? 'liberada ' + dataHoraBR(o.fim) : 'em aberto' + (o.previsao ? ' · prev. ' + dataHoraBR(o.previsao) : ''), d2H(o.hp), o.problema || '']),
    { columnStyles: { 0: { cellWidth: 17 }, 1: { cellWidth: 16, fontStyle: 'bold' }, 2: { cellWidth: 20 }, 3: { cellWidth: 22 }, 4: { cellWidth: 30 }, 5: { cellWidth: 15, halign: 'right' } } });
  else { VGP.txt(doc, 'Nenhuma OS parou equipamento no dia.', ML, y + 2, { sz: 8.5 }); y += 8; }
  if (abM.length) { sec('Frotas abaixo da meta no acumulado do mês'); precisa(abM.length * 6.4 + 8); y = VGP.barrasH(doc, { x: ML, y: y + 3, w: W, itens: abM.map(f => ({ rot: `${f.frota} · ${f.placas || ''}`, v: f.dm })), fmt: d2P, min: 0, max: 100, meta: D2_META, abaixo: D2_META, rotW: 52 }); }
  const div = (Dm.frotas || []).filter(f => f.h_sem_os > 0.2 || f.km_com_os > 5);
  if (div.length) { sec('Creare × manutenção: conferir', 'acumulado do mês');
    tab(['Frota', 'Placas', 'Manutenção apontada no Creare sem OS', 'Km rodados com OS aberta'], div.map(f => [f.frota, f.placas || '', d2H(f.h_sem_os), Number(f.km_com_os).toLocaleString('pt-BR') + ' km']), { columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' } } }); }
  if ((Dm.componentes || []).length) { sec('O que mais parou no mês (componentes)'); precisa(Dm.componentes.length * 6.4 + 8); y = VGP.barrasH(doc, { x: ML, y: y + 3, w: W * 0.7, itens: Dm.componentes.map(c => ({ rot: c.componente, v: c.n })), fmt: v => v + 'x', rotW: 52 }); }
  paginarTimbrado(doc, false);
  doc.save(`DM D-1 ${dataBR(dia).replace(/\//g, '-')}.pdf`);
}
