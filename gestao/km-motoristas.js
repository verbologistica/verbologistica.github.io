// ===================== Km rodados (Creare): por motorista, por placa e geral da empresa =====================
// Soma a distância dos apontamentos do Creare (E09) no período (data e hora inicial/final). Só leitura.
const KM_SEMID = /n[aã]o se identificou|sem identifica/i;
const kmF = n => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const KM_VIS = { motorista: 'Por motorista', placa: 'Por placa', geral: 'Geral da empresa' };
const kmFrota = (frota, placa) => `${frota || placa || '—'}${placa && placa !== frota ? ' · ' + placa : ''}`;
function kmPresets() {
  const h = hojeISO(), d = +h.slice(8, 10), ym = h.slice(0, 7), mesAnt = somaDias(ym + '-01', -1).slice(0, 7), mesSeg = somaDias(ym + '-28', 5).slice(0, 7);
  const perAtual = d >= 21 ? [ym + '-21', mesSeg + '-05'] : d <= 5 ? [mesAnt + '-21', ym + '-05'] : [ym + '-06', ym + '-20'];
  const perAnt = d >= 21 ? [ym + '-06', ym + '-20'] : d <= 5 ? [mesAnt + '-06', mesAnt + '-20'] : [mesAnt + '-21', ym + '-05'];
  return { atual: ['Período de fechamento atual', ...perAtual], anterior: ['Período de fechamento anterior', ...perAnt],
    mes: ['Mês atual', ym + '-01', h], mes_ant: ['Mês anterior', mesAnt + '-01', somaDias(ym + '-01', -1)] };
}
rota('/operacao/jornadas/km', async tela => {
  const P = estado.params, PR = kmPresets(), pre = PR[P.get('per')] ? P.get('per') : (P.get('ini') ? '' : 'atual');
  const ini = pre ? PR[pre][1] : P.get('ini'), fim = pre ? PR[pre][2] : P.get('fim') || hojeISO();
  const hora = (v, pad) => /^\d\d:\d\d$/.test(v || '') ? v : pad;
  const hi = hora(P.get('hi'), '00:00'), hf = hora(P.get('hf'), '23:59');
  const vis = KM_VIS[P.get('vis')] ? P.get('vis') : 'motorista', fMot = P.get('mot') || '', fPla = P.get('pla') || '';
  let todas;
  try { todas = await api.rpc('km_motoristas', { p_ini: new Date(`${ini}T${hi}:00-03:00`).toISOString(), p_fim: new Date(`${fim}T${hf}:59.999-03:00`).toISOString() }); }
  catch (err) { falha(err); return; }
  if (todas == null) { tela.innerHTML = '<div class="cartao vazio">Sem permissão para ver os km rodados.</div>'; return; }
  // linhas: [motorista, frota, placa, dia, km, apontamentos, km descartado]
  const ordena = arr => [...new Set(arr)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const nomesTodos = ordena(todas.filter(r => Number(r[4]) > 0.5).map(r => r[0])), placasTodas = ordena(todas.filter(r => Number(r[4]) > 0.5).map(r => kmFrota(r[1], r[2])));
  const rows = todas.filter(r => (!fMot || r[0] === fMot) && (!fPla || kmFrota(r[1], r[2]) === fPla));
  const M = new Map(), V = new Map(), D = new Map(); let descartado = 0;
  for (const [nome, frota, placa, dia, km, , desc] of rows) {
    let k = Number(km || 0); const fk = kmFrota(frota, placa), semId = KM_SEMID.test(nome); descartado += Number(desc || 0);
    if (k < 0) { descartado += -k; k = 0; }   // odômetro do Creare "voltando": km negativo não é km rodado
    const m = M.get(nome) || { nome, km: 0, dias: new Map(), frotas: new Map(), semId }; M.set(nome, m);
    m.km += k; m.dias.set(dia, (m.dias.get(dia) || 0) + k); m.frotas.set(fk, (m.frotas.get(fk) || 0) + k);
    const v = V.get(fk) || { nome: fk, km: 0, dias: new Map(), mots: new Map(), semId: 0 }; V.set(fk, v);
    v.km += k; v.dias.set(dia, (v.dias.get(dia) || 0) + k); v.mots.set(nome, (v.mots.get(nome) || 0) + k); if (semId) v.semId += k;
    const d = D.get(dia) || { km: 0, mots: new Set(), placas: new Set() }; D.set(dia, d);
    d.km += k; if (k > 0.5) { if (!semId) d.mots.add(nome); d.placas.add(fk); }
  }
  const ms = [...M.values()].filter(m => m.km > 0.5).sort((a, b) => a.semId - b.semId || b.km - a.km);
  const vs = [...V.values()].filter(v => v.km > 0.5).sort((a, b) => b.km - a.km);
  const ds = [...D].filter(([, d]) => d.km > 0.5).sort((a, b) => a[0].localeCompare(b[0]));
  const ident = ms.filter(m => !m.semId), semIdKm = ms.filter(m => m.semId).reduce((a, m) => a + m.km, 0);
  const total = ms.reduce((a, m) => a + m.km, 0);
  const diasKm = x => [...x.dias.values()].filter(v => v > 0.5).length;
  const lista = mp => [...mp].filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const listaHtml = mp => lista(mp).map(([f, v]) => `<span class="nowrap">${esc(f)} <span class="muted">(${kmF(v)})</span></span>`).join('<br>');
  const barra = (v, max) => `<div style="height:8px;border-radius:4px;background:#eef0f1"><i style="display:block;height:8px;border-radius:4px;width:${(v / Math.max(1, max) * 100).toFixed(1)}%;background:#DDA936"></i></div>`;
  const periodo = `${dataBR(ini)} ${hi} a ${dataBR(fim)} ${hf}`;
  const filtroTxt = [fMot && `motorista: ${fMot}`, fPla && `placa: ${fPla}`].filter(Boolean).join(' · ');
  const kpi = (n, r, cor = '') => `<div class="cartao kpi"${cor ? ` style="border-left:4px solid ${cor}"` : ''}><div class="n">${n}</div><div class="r">${r}</div></div>`;
  const totalLinha = cols => `<tr style="background:#F6EFDC"><td><b>Total</b></td>${'<td></td>'.repeat(cols - 3)}<td class="num"><b>${kmF(total)}</b></td><td></td></tr>`;
  let tabela = '<div class="vazio">Nenhum km registrado no período.</div>';
  if (vis === 'motorista' && ms.length) {
    const maior = Math.max(1, ...ident.map(m => m.km));
    tabela = `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Motorista</th><th>Placas em que logou (km)</th><th class="num">Dias com km</th><th class="num">Média por dia</th><th class="num">Km no período</th><th></th></tr></thead><tbody>
      ${ms.map((m, k) => `<tr data-k="${k}" style="cursor:pointer${m.semId ? ';background:#FFF8E6' : ''}"><td><b>${esc(m.nome)}</b></td><td>${listaHtml(m.frotas)}</td>
        <td class="num">${diasKm(m)}</td><td class="num">${kmF(m.km / Math.max(1, diasKm(m)))}</td><td class="num"><b>${kmF(m.km)}</b></td>
        <td style="min-width:120px">${m.semId ? '' : barra(m.km, maior)}</td></tr>`).join('')}${totalLinha(6)}</tbody></table></div>`;
  } else if (vis === 'placa' && vs.length) {
    const maior = Math.max(1, ...vs.map(v => v.km));
    tabela = `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Frota · placa</th><th>Motoristas (km)</th><th class="num">Dias com km</th><th class="num">Média por dia</th><th class="num">Km no período</th><th></th></tr></thead><tbody>
      ${vs.map((v, k) => `<tr data-k="${k}" style="cursor:pointer"><td><b>${esc(v.nome)}</b></td><td>${listaHtml(v.mots)}</td>
        <td class="num">${diasKm(v)}</td><td class="num">${kmF(v.km / Math.max(1, diasKm(v)))}</td><td class="num"><b>${kmF(v.km)}</b></td>
        <td style="min-width:120px">${barra(v.km, maior)}</td></tr>`).join('')}${totalLinha(6)}</tbody></table></div>`;
  } else if (vis === 'geral' && ds.length) {
    const maior = Math.max(1, ...ds.map(([, d]) => d.km));
    tabela = `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Dia</th><th class="num">Motoristas</th><th class="num">Placas</th><th class="num">Km no dia</th><th></th></tr></thead><tbody>
      ${ds.map(([dia, d]) => `<tr><td><b>${dataBR(dia)}</b> <span class="muted">${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][new Date(dia + 'T12:00:00').getDay()]}</span></td>
        <td class="num">${d.mots.size}</td><td class="num">${d.placas.size}</td><td class="num"><b>${kmF(d.km)}</b></td><td style="min-width:140px">${barra(d.km, maior)}</td></tr>`).join('')}
      <tr style="background:#F6EFDC"><td><b>Total</b></td><td class="num">${ident.length}</td><td class="num">${vs.length}</td><td class="num"><b>${kmF(total)}</b></td><td></td></tr></tbody></table></div>`;
  }
  const opt = (v, t, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
  tela.innerHTML = `
    <div class="topo"><div><h1>Km rodados</h1><p class="sub">${periodo} · ${KM_VIS[vis]}${filtroTxt ? ' · ' + esc(filtroTxt) : ''} · distância dos apontamentos do Creare</p></div>
      <div class="acoes"><a class="btn" href="#/operacao/jornadas/creare">Controle de jornada</a><button class="btn" id="km-pdf">PDF</button></div></div>
    <form class="filtros" id="km-f">
      <select name="per"><option value="">Datas e horas escolhidas</option>${Object.entries(PR).map(([k, [t, a, b]]) => `<option value="${k}" ${k === pre ? 'selected' : ''}>${t} (${dataBR(a).slice(0, 5)} a ${dataBR(b).slice(0, 5)})</option>`).join('')}</select>
      <label>De <input type="date" name="ini" value="${ini}" required> <input type="time" name="hi" value="${hi}" required></label>
      <label>Até <input type="date" name="fim" value="${fim}" required> <input type="time" name="hf" value="${hf}" required></label>
      <select name="vis">${Object.entries(KM_VIS).map(([k, t]) => opt(k, t, vis)).join('')}</select>
      <select name="mot">${opt('', 'Todos os motoristas', fMot)}${(fMot && !nomesTodos.includes(fMot) ? [fMot, ...nomesTodos] : nomesTodos).map(n => opt(n, n, fMot)).join('')}</select>
      <select name="pla">${opt('', 'Todas as placas', fPla)}${(fPla && !placasTodas.includes(fPla) ? [fPla, ...placasTodas] : placasTodas).map(n => opt(n, n, fPla)).join('')}</select>
      <button class="btn prim">Ver</button></form>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px">
      ${kpi(kmF(total) + ' km', 'rodados no período')}${kpi(ident.length, 'motoristas com km')}${kpi(vs.length, 'placas com km')}
      ${kpi(kmF(ident.length ? ident.reduce((a, m) => a + m.km, 0) / ident.length : 0) + ' km', 'média por motorista')}
      ${kpi(kmF(semIdKm) + ' km', 'sem motorista identificado', semIdKm > 0.5 ? '#E2B93B' : '#2BB673')}</div>
    ${descartado > 0.5 ? `<div class="cartao" style="border-left:4px solid #E2B93B"><b>${kmF(descartado)} km descartados por erro de odômetro do Creare</b> <span class="muted">(apontamento com distância impossível para o tempo dele, acima de 150 km/h). Não entram na conta.</span></div>` : ''}
    ${semIdKm > 0.5 ? `<div class="cartao" style="border-left:4px solid #E2B93B"><b>${kmF(semIdKm)} km sem motorista identificado.</b> <span class="muted">Esse km entra no total da empresa e da placa, mas não na conta de nenhum motorista. Oriente o motorista a se identificar no Creare ao assumir o caminhão.</span></div>` : ''}
    <div class="cartao">${tabela}</div>
    <div class="cartao"><h2>Como é calculado</h2><ul class="muted" style="margin:0;padding-left:18px;line-height:1.55">
      <li>Soma a distância de cada apontamento do Creare (E09), no nome do motorista que estava identificado no caminhão naquele momento.</li>
      <li>Entra o apontamento que <b>começou</b> entre a data/hora inicial e a final escolhidas; ele é contado no dia em que começou.</li>
      <li>Apontamento com distância impossível para o tempo dele (acima de 150 km/h, erro de odômetro do Creare) é descartado.</li>
      <li>Se o motorista não se identificar, o km vai para "Motorista não se identificou": conta para a placa e para a empresa, não para um motorista.</li>
      <li>Clique na linha do motorista ou da placa para ver o km dia a dia.</li></ul></div>`;
  const f = $('#km-f', tela);
  f.per.onchange = () => { if (f.per.value) { f.ini.value = PR[f.per.value][1]; f.fim.value = PR[f.per.value][2]; } };
  f.ini.oninput = f.fim.oninput = () => { f.per.value = ''; };
  f.onsubmit = e => {
    e.preventDefault(); const d = formDados(f);
    const q = d.per ? { per: d.per } : { ini: d.ini, fim: d.fim };
    if (d.hi && d.hi !== '00:00') q.hi = d.hi; if (d.hf && d.hf !== '23:59') q.hf = d.hf;
    if (d.vis && d.vis !== 'motorista') q.vis = d.vis; if (d.mot) q.mot = d.mot; if (d.pla) q.pla = d.pla;
    location.hash = '#/operacao/jornadas/km?' + new URLSearchParams(q);
  };
  const diaADia = (titulo, km, dias, col, valores) => modal(`<div><h2>${esc(titulo)} · ${kmF(km)} km</h2><p class="muted">${periodo}</p>
    <div class="tabela-wrap" style="max-height:60vh;overflow:auto"><table class="tabela compacta"><thead><tr><th>Dia</th><th>${col}</th><th class="num">Km</th></tr></thead><tbody>
    ${[...dias].filter(([, v]) => v > 0.5).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => `<tr><td>${dataBR(d)}</td><td>${esc(valores(d).join(', ') || '—')}</td><td class="num">${kmF(v)}</td></tr>`).join('')}
    </tbody></table></div><div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`);
  $$('[data-k]', tela).forEach(tr => tr.onclick = () => {
    if (vis === 'motorista') { const m = ms[+tr.dataset.k];
      diaADia(m.nome, m.km, m.dias, 'Placa(s)', d => [...new Set(rows.filter(r => r[0] === m.nome && r[3] === d && Number(r[4]) > 0.5).map(r => kmFrota(r[1], r[2])))]); }
    else { const v = vs[+tr.dataset.k];
      diaADia(v.nome, v.km, v.dias, 'Motorista(s)', d => [...new Set(rows.filter(r => kmFrota(r[1], r[2]) === v.nome && r[3] === d && Number(r[4]) > 0.5).map(r => r[0]))]); }
  });
  $('#km-pdf').onclick = e => ocupado(e.target, () => {
    const txtL = mp => lista(mp).map(([f, v]) => `${f} (${kmF(v)})`).join('\n');
    const cfg = vis === 'motorista' ? { head: ['Motorista', 'Placas em que logou (km)', 'Dias com km', 'Média por dia', 'Km no período'],
        body: ms.map(m => [m.nome, txtL(m.frotas), diasKm(m), kmF(m.km / Math.max(1, diasKm(m))), kmF(m.km)]) }
      : vis === 'placa' ? { head: ['Frota · placa', 'Motoristas (km)', 'Dias com km', 'Média por dia', 'Km no período'],
        body: vs.map(v => [v.nome, txtL(v.mots), diasKm(v), kmF(v.km / Math.max(1, diasKm(v))), kmF(v.km)]) }
      : { head: ['Dia', 'Motoristas', 'Placas', 'Km no dia'], body: ds.map(([dia, d]) => [dataBR(dia), d.mots.size, d.placas.size, kmF(d.km)]) };
    cfg.body.push(vis === 'geral' ? ['Total', ident.length, vs.length, kmF(total)] : ['Total', '', '', '', kmF(total)]);
    return kmPdf({ titulo: `Km rodados · ${KM_VIS[vis]}`, sub: `${periodo}${filtroTxt ? ' · ' + filtroTxt : ''}`, ...cfg, semIdKm,
      arquivo: `Km rodados ${KM_VIS[vis].toLowerCase()} ${ini} a ${fim}.pdf` }).catch(falha);
  });
});
async function kmPdf({ titulo, sub, head, body, semIdKm, arquivo }) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, IMG = await imagensTimbrado(false);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const ML = 20, MR = 190, TOPO = 40, BASE = 268, C = { texto: [37, 46, 53], cinza: [107, 115, 120], escuro: [37, 46, 53], creme: [246, 239, 220], borda: [215, 219, 222] };
  const feitas = new Set(), moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  moldura(); let y = 46;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...C.texto); doc.text(titulo, ML, y); y += 5;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...C.cinza);
  doc.text(doc.splitTextToSize(`${sub} · fonte: apontamentos do Creare · emitido em ${new Date().toLocaleString('pt-BR')}`, MR - ML), ML, y); y += 6;
  const nCol = head.length, colNum = {}; for (let c = 2; c < nCol; c++) colNum[c] = { halign: 'right' }; colNum[nCol - 1] = { halign: 'right', fontStyle: 'bold' };
  if (nCol === 4) colNum[1] = { halign: 'right' };
  doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 4, bottom: 297 - BASE }, theme: 'grid', head: [head], body,
    styles: { font: 'helvetica', fontSize: 8.4, textColor: C.texto, lineColor: C.borda, lineWidth: 0.15, cellPadding: 1.6, valign: 'top' },
    headStyles: { fillColor: C.escuro, textColor: 255, fontStyle: 'bold', fontSize: 7.8 }, columnStyles: colNum,
    didParseCell: c => { if (c.section === 'body' && c.row.index === body.length - 1) { c.cell.styles.fillColor = C.creme; c.cell.styles.fontStyle = 'bold'; } }, willDrawPage: moldura });
  y = doc.lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.cinza);
  const nota = doc.splitTextToSize(`Km somado pela distância de cada apontamento do Creare que começou no período, no nome do motorista identificado no caminhão.${semIdKm > 0.5 ? ` ${kmF(semIdKm)} km ficaram sem motorista identificado: contam para a placa e para a empresa, não para um motorista.` : ''}`, MR - ML);
  if (y + nota.length * 4 > BASE) { doc.addPage(); moldura(); y = TOPO + 4; } doc.text(nota, ML, y);
  paginarTimbrado(doc, false);
  doc.save(arquivo);
}
