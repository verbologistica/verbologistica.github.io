// Verbo Gestão — Frotas × placas: histórico de qual placa foi cada frota, e troca com data e hora.
'use strict';

rota('/frota/historico', async tela => {
  const [L, eqs] = await Promise.all([api.rpc('frota_historico', {}), api.listar('equipamentos', 'ativo=eq.true&select=id,codigo_frota,tipo,tipo_outro,marca,modelo,comps:veiculos(placa,ordem,ativo)&order=codigo_frota')]);
  const q = (estado.params.get('q') || '').toUpperCase(), ed = tem('administrador', 'operacao');
  const pl = e => (e.comps || []).filter(c => c.ativo).sort((a, b) => a.ordem - b.ordem).map(c => c.placa).join(' · ');
  const lista = (L || []).filter(x => /^(VER|VERT|CA)-/.test(x.frota) && (!q || x.frota.includes(q) || (x.placas || '').toUpperCase().includes(q)));
  const grupos = [...new Set(lista.map(x => x.frota))].sort();
  tela.innerHTML = `<div class="topo"><div><h1>Frotas × placas</h1><p class="sub">Qual placa foi cada frota, e desde quando. Relatórios e indicadores usam a frota da data. Para mudar uma placa de frota, registre a troca aqui com a data e a hora em que aconteceu.</p></div>
    <div class="acoes">${ed ? '<button class="btn prim" id="fh-troca">Registrar troca</button>' : ''}</div></div>
    <form class="filtros cartao" id="fh-f" style="margin-bottom:12px"><input name="q" placeholder="Frota ou placa" value="${esc(q)}"><button class="btn">Filtrar</button></form>
    <div class="cartao">${grupos.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th>Placa(s)</th><th>Desde</th><th>Até</th><th>Registro</th></tr></thead><tbody>
      ${grupos.map(g => lista.filter(x => x.frota === g).map((x, i, arr) => `<tr${i === 0 && arr.length > 1 ? ' style="border-top:2px solid #CFD8DE"' : ''}><td data-r="Frota">${i === 0 ? `<b>${esc(g)}</b>` : ''}</td>
        <td data-r="Placa(s)">${esc(x.placas || '—')}</td><td data-r="Desde">${dataHoraBR(x.inicio)}</td><td data-r="Até">${x.fim ? dataHoraBR(x.fim) : '<span class="tag verde">atual</span>'}</td>
        <td data-r="Registro"><span class="muted">${({ historico: 'pelo histórico do cadastro', automatico: 'troca no cadastro', manual: 'troca registrada com data', correcao_vert: 'cadastro corrigido' })[x.origem] || esc(x.origem)}</span></td></tr>`).join('')).join('')}</tbody></table></div>`
      : '<div class="vazio">Nada encontrado.</div>'}</div>`;
  $('#fh-f').onsubmit = e => { e.preventDefault(); location.hash = '#/frota/historico?q=' + encodeURIComponent(formDados(e.target).q); };
  $('#fh-troca')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Registrar troca de frota</h2><p class="muted">Ex.: a placa SIP6G65 passou a ser a frota VER-001 em 26/11 às 08:50. A frota sai da placa anterior e a placa sai da frota anterior na mesma data. Se outra placa estiver com esse código, ela fica sem código até você registrar a troca dela.</p><div class="form">
      <label class="campo largo">Placa (equipamento) *<select name="eq" required><option value="">Selecione…</option>${eqs.map(e => `<option value="${e.id}">${esc(pl(e) || '—')} · hoje ${esc(e.codigo_frota || 'sem código')}</option>`).join('')}</select></label>
      <label class="campo">Passa a ser a frota *<input name="cod" required placeholder="VER-001" style="text-transform:uppercase"></label>
      <label class="campo">Desde (data e hora) *<input type="datetime-local" name="em" required value="${agoraLocal()}"></label>
      <label class="campo largo">Observação<input name="obs" placeholder="Motivo da troca"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Registrar</button></div></form>`);
    if (!r) return;
    try { await api.rpc('frota_trocar', { p_eq: r.eq, p_codigo: r.cod.toUpperCase(), p_em: new Date(r.em).toISOString(), p_obs: r.obs || null }); aviso('Troca registrada.'); navegar(); } catch (err) { falha(err); }
  });
});
