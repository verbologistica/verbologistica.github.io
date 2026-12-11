// ===================== Km rodados (Creare): painel com cards, gráficos e tabelas =====================
// Soma a distância dos apontamentos do Creare (E09) no período (data e hora inicial/final). Só leitura.
// Três painéis (motorista, caminhão, empresa por dia), cada um com os próprios filtros e a tabela de detalhe abaixo.
const KM_SEMID = /n[aã]o se identificou|sem identifica/i;
const kmF = n => Number(n || 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
// mesmo padrão do sistema (rotUni): "VER-001 (SIP6G65)"
const kmFrota = (frota, placa) => frota && frota !== placa ? `${frota} (${placa || 's/ placa'})` : (placa || frota || '—');
const KM_DIA_SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const KM_TOP = 15;
function kmPresets() {
  const h = hojeISO(), d = +h.slice(8, 10), ym = h.slice(0, 7), mesAnt = somaDias(ym + '-01', -1).slice(0, 7), mesSeg = somaDias(ym + '-28', 5).slice(0, 7);
  const perAtual = d >= 21 ? [ym + '-21', mesSeg + '-05'] : d <= 5 ? [mesAnt + '-21', ym + '-05'] : [ym + '-06', ym + '-20'];
  const perAnt = d >= 21 ? [ym + '-06', ym + '-20'] : d <= 5 ? [mesAnt + '-06', mesAnt + '-20'] : [mesAnt + '-21', ym + '-05'];
  return { atual: ['Período de fechamento atual', ...perAtual], anterior: ['Período de fechamento anterior', ...perAnt],
    mes: ['Mês atual', ym + '-01', h], mes_ant: ['Mês anterior', mesAnt + '-01', somaDias(ym + '-01', -1)] };
}
// linhas: [motorista, frota, placa, dia, km, apontamentos, km descartado]
function kmAgg(rows) {
  const M = new Map(), V = new Map(), D = new Map(), erro = new Set(); let descartado = 0;
  for (const [nome, frota, placa, dia, km, , desc] of rows) {
    let k = Number(km || 0); const fk = kmFrota(frota, placa), semId = KM_SEMID.test(nome); descartado += Number(desc || 0);
    if (k < 0) { descartado += -k; k = 0; }   // proteção: km negativo nunca é km rodado
    if (Number(desc || 0) > 0.5 || Number(km || 0) < 0) erro.add(fk);
    const m = M.get(nome) || { nome, km: 0, dias: new Map(), frotas: new Map(), semId }; M.set(nome, m);
    m.km += k; m.dias.set(dia, (m.dias.get(dia) || 0) + k); m.frotas.set(fk, (m.frotas.get(fk) || 0) + k);
    const v = V.get(fk) || { nome: fk, km: 0, dias: new Map(), mots: new Map() }; V.set(fk, v);
    v.km += k; v.dias.set(dia, (v.dias.get(dia) || 0) + k); v.mots.set(nome, (v.mots.get(nome) || 0) + k);
    const d = D.get(dia) || { km: 0, mots: new Set(), placas: new Set() }; D.set(dia, d);
    d.km += k; if (k > 0.5) { if (!semId) d.mots.add(nome); d.placas.add(fk); }
  }
  const ms = [...M.values()].filter(m => m.km > 0.5).sort((a, b) => a.semId - b.semId || b.km - a.km);
  const vs = [...V.values()].filter(v => v.km > 0.5).sort((a, b) => b.km - a.km);
  const ds = [...D].filter(([, d]) => d.km > 0.5).sort((a, b) => a[0].localeCompare(b[0]));
  const ident = ms.filter(m => !m.semId);
  return { ms, vs, ds, ident, descartado, comErro: [...erro].sort(), total: ms.reduce((a, m) => a + m.km, 0), semIdKm: ms.filter(m => m.semId).reduce((a, m) => a + m.km, 0) };
}
const kmDias = x => [...x.dias.values()].filter(v => v > 0.5).length;
const kmLista = mp => [...mp].filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
const kmListaHtml = mp => kmLista(mp).map(([f, v]) => `<span class="nowrap">${esc(f)} <span class="muted">(${kmF(v)})</span></span>`).join('<br>');
const KM_CSS = `<style>
  .km-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin-bottom:14px}
  .km-card{background:#fff;border:1px solid #e3e7ea;border-radius:12px;padding:14px 16px;border-top:4px solid #02654D}
  .km-card .r{font-size:12px;color:#6b7378;text-transform:uppercase;letter-spacing:.4px}
  .km-card .n{font-size:24px;font-weight:700;color:#252e35;margin-top:4px;line-height:1.15}
  .km-card .s{font-size:13px;color:#252e35;margin-top:4px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .km-card.alerta{border-top-color:#E2B93B}
  .km-dash{margin-bottom:14px}
  .km-dash .km-cab{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}
  .km-dash .km-cab h2{margin:0}
  .km-dash form.filtros{margin:0}
  .km-barras{display:flex;flex-direction:column;gap:6px;margin:6px 0 14px}
  .km-bl{display:grid;grid-template-columns:minmax(120px,230px) 1fr 70px;align-items:center;gap:10px;font-size:13px;padding:2px 4px;border-radius:6px}
  .km-bl[data-k]{cursor:pointer}.km-bl:hover{background:#f6f8f7}
  .km-rot{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .km-tr{height:14px;background:#eef0f1;border-radius:4px;overflow:hidden}
  .km-tr i{display:block;height:100%;background:#02654D;border-radius:0 4px 4px 0}
  .km-v{text-align:right;font-variant-numeric:tabular-nums}
  .km-cols{display:flex;gap:4px;height:230px;margin:6px 0 10px;overflow-x:auto;overflow-y:hidden}
  .km-c{flex:1 0 30px;display:flex;flex-direction:column;align-items:center;height:100%}
  .km-c .km-area{flex:1;width:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border-bottom:1px solid #d7dbde}
  .km-c i{display:block;width:70%;max-width:38px;background:#02654D;border-radius:4px 4px 0 0;min-height:2px}
  .km-c:hover i{background:#0b7d61}
  .km-c b{font-size:11px;color:#252e35;margin-bottom:3px;white-space:nowrap}
  .km-c span{font-size:11px;color:#6b7378;white-space:nowrap;padding-top:4px}
  .km-nota{font-size:12px;color:#6b7378;margin:-6px 0 12px}
  @media (max-width:640px){.km-bl{grid-template-columns:110px 1fr 56px}}
</style>`;
rota('/operacao/jornadas/km', async tela => {
  const P = estado.params, PR = kmPresets(), pre = PR[P.get('per')] ? P.get('per') : (P.get('ini') ? '' : 'atual');
  const ini = pre ? PR[pre][1] : P.get('ini'), fim = pre ? PR[pre][2] : P.get('fim') || hojeISO();
  const hora = (v, pad) => /^\d\d:\d\d$/.test(v || '') ? v : pad;
  const hi = hora(P.get('hi'), '00:00'), hf = hora(P.get('hf'), '23:59');
  let todas;
  try { todas = await api.rpc('km_motoristas', { p_ini: new Date(`${ini}T${hi}:00-03:00`).toISOString(), p_fim: new Date(`${fim}T${hf}:59.999-03:00`).toISOString() }); }
  catch (err) { falha(err); return; }
  if (todas == null) { tela.innerHTML = '<div class="cartao vazio">Sem permissão para ver os km rodados.</div>'; return; }
  const periodo = `${dataBR(ini)} ${hi} a ${dataBR(fim)} ${hf}`;
  const G = kmAgg(todas);
  const ordena = arr => [...new Set(arr)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const nomes = ordena(G.ms.map(m => m.nome)), placas = ordena(G.vs.map(v => v.nome));
  const topV = G.vs[0], topM = G.ident[0], topD = [...G.ds].sort((a, b) => b[1].km - a[1].km)[0];
  const card = (r, n, s = '', cls = '') => `<div class="km-card ${cls}"><div class="r">${r}</div><div class="n">${n}</div>${s ? `<div class="s" title="${esc(s)}">${esc(s)}</div>` : ''}</div>`;
  const selMot = nm => `<select name="${nm}"><option value="">Todos os motoristas</option>${nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>`;
  const selPla = nm => `<select name="${nm}"><option value="">Todas as placas</option>${placas.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>`;
  const dash = (id, titulo, filtros) => `<div class="cartao km-dash" id="km-${id}"><div class="km-cab"><h2>${titulo}</h2>
      <form class="filtros" data-dash="${id}">${filtros}</form></div><div class="km-corpo"></div></div>`;
  tela.innerHTML = `${KM_CSS}
    <div class="topo"><div><h1>Km rodados</h1><p class="sub">${periodo} · distância dos apontamentos do Creare</p></div>
      <div class="acoes"><a class="btn" href="#/operacao/jornadas/creare">Controle de jornada</a></div></div>
    <form class="filtros" id="km-f">
      <select name="per" data-unico><option value="">Datas e horas escolhidas</option>${Object.entries(PR).map(([k, [t, a, b]]) => `<option value="${k}" ${k === pre ? 'selected' : ''}>${t} (${dataBR(a).slice(0, 5)} a ${dataBR(b).slice(0, 5)})</option>`).join('')}</select>
      <label>De <input type="date" name="ini" value="${ini}" required> <input type="time" name="hi" value="${hi}" required></label>
      <label>Até <input type="date" name="fim" value="${fim}" required> <input type="time" name="hf" value="${hf}" required></label>
      <button class="btn prim">Ver</button></form>
    <div class="km-cards">
      ${card('Km rodado total', kmF(G.total) + ' km', `${G.ds.length} dia(s) com km`)}
      ${card('Caminhão que mais rodou', topV ? kmF(topV.km) + ' km' : '—', topV?.nome || '')}
      ${card('Motorista que mais rodou', topM ? kmF(topM.km) + ' km' : '—', topM?.nome || '')}
      ${card('Dia com mais km', topD ? kmF(topD[1].km) + ' km' : '—', topD ? `${dataBR(topD[0])} (${KM_DIA_SEM[new Date(topD[0] + 'T12:00:00').getDay()]})` : '')}
      ${card('Média por motorista', kmF(G.ident.length ? G.ident.reduce((a, m) => a + m.km, 0) / G.ident.length : 0) + ' km', `${G.ident.length} motorista(s) com km`)}
      ${card('Média por caminhão', kmF(G.vs.length ? G.total / G.vs.length : 0) + ' km', `${G.vs.length} caminhão(ões) com km`)}
      ${card('Sem motorista identificado', kmF(G.semIdKm) + ' km', G.semIdKm > 0.5 ? 'conta para a placa, não para motorista' : 'todos identificados', G.semIdKm > 0.5 ? 'alerta' : '')}
      ${card('Caminhões com erro de odômetro', G.comErro.length, G.comErro.length ? G.comErro.join(', ') : 'nenhum no período', G.comErro.length ? 'alerta' : '')}
    </div>
    ${dash('mot', 'Km por motorista', selMot('mot_m') + selPla('mot_p'))}
    ${dash('pla', 'Km por caminhão', selPla('pla_p') + selMot('pla_m'))}
    ${dash('dia', 'Km da empresa por dia', selPla('dia_p') + selMot('dia_m'))}
    <div class="cartao"><h2>Como é calculado</h2><ul class="muted" style="margin:0;padding-left:18px;line-height:1.55">
      <li>Soma a distância de cada apontamento do Creare (E09), no nome do motorista que estava identificado no caminhão naquele momento.</li>
      <li>Entra o apontamento que <b>começou</b> entre a data/hora inicial e a final escolhidas; ele é contado no dia em que começou.</li>
      <li>Apontamento com distância impossível (acima de 150 km/h) ou negativa (odômetro do Creare "voltando") é descartado; o caminhão aparece no card "Caminhões com erro de odômetro".</li>
      <li>Se o motorista não se identificar, o km vai para "Motorista não se identificou": conta para o caminhão e para a empresa, não para um motorista.</li>
      <li>Os filtros de cada painel valem só para ele. Clique na barra ou na linha do motorista/caminhão para ver o km dia a dia.</li></ul></div>`;
  // ---- filtro geral (período): recarrega a tela
  const f = $('#km-f', tela);
  f.per.onchange = () => { if (f.per.value) { f.ini.value = PR[f.per.value][1]; f.fim.value = PR[f.per.value][2]; } };
  f.ini.oninput = f.fim.oninput = () => { f.per.value = ''; };
  f.onsubmit = e => {
    e.preventDefault(); const d = formDados(f);
    const q = d.per ? { per: d.per } : { ini: d.ini, fim: d.fim };
    if (d.hi && d.hi !== '00:00') q.hi = d.hi; if (d.hf && d.hf !== '23:59') q.hf = d.hf;
    location.hash = '#/operacao/jornadas/km?' + new URLSearchParams(q);
  };
  // ---- painéis: cada um filtra as linhas e redesenha só o próprio corpo
  const lerFiltro = (fm, nome) => { const v = new FormData(fm).get(nome) || ''; return v ? String(v).split(',').filter(Boolean) : []; };
  const filtrar = (mots, pls) => todas.filter(r => (!mots.length || mots.includes(r[0])) && (!pls.length || pls.includes(kmFrota(r[1], r[2]))));
  const estadoDash = {};
  const barras = (itens, max) => `<div class="km-barras">${itens.map(it => `<div class="km-bl" data-k="${it.k}" title="${esc(it.dica)}"><span class="km-rot">${esc(it.rot)}</span>
      <span class="km-tr"><i style="width:${(it.v / Math.max(1, max) * 100).toFixed(1)}%"></i></span><b class="km-v">${kmF(it.v)}</b></div>`).join('')}</div>`;
  const notaTop = n => n > KM_TOP ? `<p class="km-nota">Gráfico com os ${KM_TOP} maiores; a tabela abaixo mostra todos.</p>` : '';
  const totalLinha = (cols, total) => `<tr style="background:#F6EFDC"><td><b>Total</b></td>${'<td></td>'.repeat(cols - 2)}<td class="num"><b>${kmF(total)}</b></td></tr>`;
  const desenhar = {
    mot: (A, corpo) => {
      const ms = A.ms; if (!ms.length) return '<div class="vazio">Nenhum km com esses filtros.</div>';
      const graf = ms.filter(m => !m.semId).slice(0, KM_TOP);
      return `${barras(graf.map(m => ({ k: ms.indexOf(m), rot: m.nome, v: m.km, dica: `${m.nome}: ${kmF(m.km)} km · ${kmDias(m)} dia(s) · ${kmLista(m.frotas).map(([f, v]) => `${f} ${kmF(v)} km`).join('; ')}` })), graf[0]?.km || 1)}${notaTop(ms.filter(m => !m.semId).length)}
        <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Motorista</th><th>Placas em que logou (km)</th><th class="num">Dias com km</th><th class="num">Média por dia</th><th class="num">Km no período</th></tr></thead><tbody>
        ${ms.map((m, k) => `<tr data-k="${k}" style="cursor:pointer${m.semId ? ';background:#FFF8E6' : ''}"><td><b>${esc(m.nome)}</b></td><td>${kmListaHtml(m.frotas)}</td>
          <td class="num">${kmDias(m)}</td><td class="num">${kmF(m.km / Math.max(1, kmDias(m)))}</td><td class="num"><b>${kmF(m.km)}</b></td></tr>`).join('')}${totalLinha(5, A.total)}</tbody></table></div>`;
    },
    pla: (A) => {
      const vs = A.vs; if (!vs.length) return '<div class="vazio">Nenhum km com esses filtros.</div>';
      const graf = vs.slice(0, KM_TOP);
      return `${barras(graf.map((v, k) => ({ k, rot: v.nome, v: v.km, dica: `${v.nome}: ${kmF(v.km)} km · ${kmDias(v)} dia(s) · ${kmLista(v.mots).map(([n, x]) => `${n} ${kmF(x)} km`).join('; ')}` })), graf[0]?.km || 1)}${notaTop(vs.length)}
        <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Caminhão</th><th>Motoristas (km)</th><th class="num">Dias com km</th><th class="num">Média por dia</th><th class="num">Km no período</th></tr></thead><tbody>
        ${vs.map((v, k) => `<tr data-k="${k}" style="cursor:pointer"><td><b>${esc(v.nome)}</b></td><td>${kmListaHtml(v.mots)}</td>
          <td class="num">${kmDias(v)}</td><td class="num">${kmF(v.km / Math.max(1, kmDias(v)))}</td><td class="num"><b>${kmF(v.km)}</b></td></tr>`).join('')}${totalLinha(5, A.total)}</tbody></table></div>`;
    },
    dia: (A) => {
      const ds = A.ds; if (!ds.length) return '<div class="vazio">Nenhum km com esses filtros.</div>';
      const max = Math.max(1, ...ds.map(([, d]) => d.km)), rotulo = ds.length <= 16;
      const media = A.total / ds.length;
      return `<div class="km-cols">${ds.map(([dia, d]) => `<div class="km-c" title="${dataBR(dia)} (${KM_DIA_SEM[new Date(dia + 'T12:00:00').getDay()]}): ${kmF(d.km)} km · ${d.mots.size} motorista(s) · ${d.placas.size} caminhão(ões)">
          <div class="km-area">${rotulo || d.km === max ? `<b>${kmF(d.km)}</b>` : ''}<i style="height:calc((100% - 18px) * ${(d.km / max).toFixed(4)})"></i></div><span>${dataBR(dia).slice(0, 5)}</span></div>`).join('')}</div>
        <p class="km-nota" style="margin-top:4px">Média de ${kmF(media)} km por dia com km. Passe o mouse na coluna para ver o detalhe do dia.</p>
        <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Dia</th><th class="num">Motoristas</th><th class="num">Caminhões</th><th class="num">Km no dia</th></tr></thead><tbody>
        ${ds.map(([dia, d]) => `<tr><td><b>${dataBR(dia)}</b> <span class="muted">${KM_DIA_SEM[new Date(dia + 'T12:00:00').getDay()]}</span></td>
          <td class="num">${d.mots.size}</td><td class="num">${d.placas.size}</td><td class="num"><b>${kmF(d.km)}</b></td></tr>`).join('')}
        <tr style="background:#F6EFDC"><td><b>Total</b></td><td class="num">${A.ident.length}</td><td class="num">${A.vs.length}</td><td class="num"><b>${kmF(A.total)}</b></td></tr></tbody></table></div>`;
    },
  };
  const filtrosDe = id => { const fm = $(`#km-${id} form`, tela); const mots = lerFiltro(fm, id + '_m'), pls = lerFiltro(fm, id + '_p'); return { mots, pls, rows: filtrar(mots, pls) }; };
  const render = id => {
    const { mots, pls, rows } = filtrosDe(id), A = kmAgg(rows); estadoDash[id] = { A, rows, mots, pls };
    const corpo = $(`#km-${id} .km-corpo`, tela); corpo.innerHTML = desenhar[id](A);
    $$('[data-k]', corpo).forEach(el => el.onclick = () => {
      if (id === 'mot') { const m = A.ms[+el.dataset.k]; if (!m) return;
        diaADia(m.nome, m.km, m.dias, 'Caminhão(ões)', d => [...new Set(rows.filter(r => r[0] === m.nome && r[3] === d && Number(r[4]) > 0.5).map(r => kmFrota(r[1], r[2])))]); }
      else if (id === 'pla') { const v = A.vs[+el.dataset.k]; if (!v) return;
        diaADia(v.nome, v.km, v.dias, 'Motorista(s)', d => [...new Set(rows.filter(r => kmFrota(r[1], r[2]) === v.nome && r[3] === d && Number(r[4]) > 0.5).map(r => r[0]))]); }
    });
  };
  const diaADia = (titulo, km, dias, col, valores) => modal(`<div><h2>${esc(titulo)} · ${kmF(km)} km</h2><p class="muted">${periodo}</p>
    <div class="tabela-wrap" style="max-height:60vh;overflow:auto"><table class="tabela compacta"><thead><tr><th>Dia</th><th>${col}</th><th class="num">Km</th></tr></thead><tbody>
    ${[...dias].filter(([, v]) => v > 0.5).sort((a, b) => a[0].localeCompare(b[0])).map(([d, v]) => `<tr><td>${dataBR(d)}</td><td>${esc(valores(d).join(', ') || '—')}</td><td class="num">${kmF(v)}</td></tr>`).join('')}
    </tbody></table></div><div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`);
  for (const id of ['mot', 'pla', 'dia']) {
    const fm = $(`#km-${id} form`, tela);
    fm.onsubmit = e => { e.preventDefault(); render(id); };
    fm.addEventListener('change', e => { if (e.target.tagName === 'SELECT') render(id); });   // select comum (quando não vira lista de marcar)
    render(id);
  }
});
