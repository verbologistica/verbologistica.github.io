// Almoxarifado › Compras a receber (v286): pedidos a receber · conferência das notas · compras sem pedido (nota lançada direto no contas a pagar)
// Os itens de cada nota já faturada são lidos do documento anexado (XML, PDF ou foto) e ficam em rascunho.
// A conferência (Ana / administrador) classifica cada linha — estoque, consumo direto ou serviço —, vincula ao item do cadastro
// e, quando a peça já foi aplicada, informa a OS. Ao confirmar: entrada no estoque e saída na OS (lançamento retroativo).
const NF_DEST = { pendente: ['A classificar', ''], estoque: ['Estoque', 'verde'], consumo: ['Consumo direto', 'azul'], servico: ['Serviço', 'cinza'] };
const NF_ST = { rascunho: ['Em conferência', 'amarelo'], confirmada: ['Confirmada', 'verde'], sem_estoque: ['Sem entrada no estoque', 'cinza'] };
const nfQ = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const nfCss = () => { if (document.getElementById('nf-css')) return; document.head.insertAdjacentHTML('beforeend', `<style id="nf-css">
  .nf-itens td{vertical-align:middle}.nf-itens select,.nf-itens input{font-size:13px;padding:5px 6px;max-width:100%}.nf-itens .nf-desc{min-width:240px}
  .nf-itens tr.off td{opacity:.45;text-decoration:line-through}.nf-res{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#33454F;margin:6px 0 10px}
  .nf-res b{font-size:15px;color:#0E2A33}.nf-doc{display:flex;flex-wrap:wrap;gap:6px}.nf-hint{font-size:12px;color:#6B7B83;margin-top:2px}</style>`); };

const RC_PERFIS = ['administrador', 'almoxarifado', 'manutencao', 'comprador', 'diretoria', 'financeiro'];
const rcTopo = (at, sub) => `<div class="topo"><div><h1>Compras a receber</h1><p class="sub">${sub}</p></div></div>
  <div class="abas" style="margin:0 0 12px">${[['pedidos', 'Pedidos a receber'], ['notas', 'Conferência das notas'], ['sem-pedido', 'Compras sem pedido']].map(([k, t]) => `<a href="#/almox/receber?aba=${k}" class="${at === k ? 'ativa' : ''}">${t}</a>`).join('')}</div>`;
rota('/almox/receber', async tela => {
  const aba = estado.params.get('aba') || 'pedidos';
  if (aba === 'notas') return ROTAS['/almox/notas'](tela);
  if (aba === 'sem-pedido') return ROTAS['/almox/sem-pedido'](tela);
  if (!estado.params.get('status')) estado.params.set('status', 'a_receber');
  await ROTAS['/compras/pedidos'](tela);
  tela.insertAdjacentHTML('afterbegin', rcTopo('pedidos', 'Pedidos emitidos aguardando a chegada do material.'));
});
// endereços antigos (Entrada de material / Entrada por nota fiscal) caem na tela única
rota('/almox/entrada', () => { location.hash = '#/almox/receber?aba=sem-pedido'; });
// leitura automática dos itens a partir dos anexos (XML da NF-e ou PDF do DANFE)
async function nfLerDocs(entidade, id) {
  const an = await api.listar('anexos', `entidade=eq.${entidade}&entidade_id=eq.${id}&cancelado_em=is.null`);
  const num = s => { s = String(s); return +(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); };
  for (const a of an.filter(x => /xml/i.test(x.tipo_mime) || /\.xml$/i.test(x.nome_original))) {
    const d = new DOMParser().parseFromString(await (await blobAnexo(a)).text(), 'text/xml'), g = (e, t) => e.getElementsByTagName(t)[0]?.textContent || '';
    const it = [...d.getElementsByTagName('det')].map((e, k) => ({ linha: k + 1, codigo_fornecedor: g(e, 'cProd'), descricao_nf: g(e, 'xProd'), ncm: g(e, 'NCM'), unidade: g(e, 'uCom'), quantidade: +g(e, 'qCom'), valor_unitario: +g(e, 'vUnCom'), valor_total: +g(e, 'vProd') }));
    if (it.length) return { leitura: 'xml', nf: g(d, 'nNF'), emissao: g(d, 'dhEmi').slice(0, 10), chave: (d.getElementsByTagName('infNFe')[0]?.getAttribute('Id') || '').replace('NFe', ''), itens: it };
  }
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const re = /^(\S+)\s+(?:(.+?)\s+)?(\d{8})\s+(?:(\d{3,4})\s+)?(\d\.?\d{3})\s+([^\s\d,]{1,5})\s+([\d.]+,\d+)\s+([\d.]+,\d+)\s+([\d.]+,\d+)(?:\s+([\d.]+,\d+))?/;
  for (const a of an.filter(x => /pdf/i.test(x.tipo_mime))) {
    const doc = await pdfjsLib.getDocument({ data: await (await blobAnexo(a)).arrayBuffer() }).promise; let t = '';
    for (let p = 1; p <= Math.min(doc.numPages, 6); p++) { const c = await (await doc.getPage(p)).getTextContent(), L = {};
      c.items.forEach(i => { const y = Math.round(i.transform[5]); (L[y] = L[y] || []).push([i.transform[4], i.str]); });
      t += Object.keys(L).sort((a, b) => b - a).map(y => L[y].sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ').replace(/\s+/g, ' ').trim()).join('\n') + '\n'; }
    if (!/DANFE|DOCUMENTO AUXILIAR DA NOTA/i.test(t)) continue;
    const it = [], Ls = t.split('\n');
    Ls.forEach((l, k) => { const m = l.match(re); if (!m) return; let q = num(m[7]), vu = num(m[8]), vt = num(m[9]);
      if (Math.abs(q * vu - vt) > 0.05 && m[10] && Math.abs(q * vu - num(m[10])) <= 0.05) vt = num(m[10]);
      it.push({ linha: it.length + 1, codigo_fornecedor: m[1], descricao_nf: (m[2] || Ls[k - 1] || '').trim(), ncm: m[3], unidade: m[6], quantidade: q, valor_unitario: vu, valor_total: vt }); });
    if (it.length) { const ch = (t.replace(/[ .\-\/]/g, '').match(/(?<!\d)(\d{44})(?!\d)/) || [])[1]; return { leitura: 'pdf', chave: ch || null, itens: it }; }
  }
  return null;
}

rota('/almox/notas', async tela => {
  nfCss(); if (typeof plCss !== 'undefined' && !document.getElementById('pl-css')) document.head.insertAdjacentHTML('beforeend', plCss);
  document.body.classList.add('pl-largo'); if (typeof vgCardsCss === 'function') vgCardsCss();
  const P = estado.params, st = P.get('status') || 'rascunho';
  let E, I, F, FT;
  try { [E, I, F, FT] = await Promise.all([
    api.listar('almox_nf_entradas', 'select=*,pedidos(numero),pedido_faturamentos(numero,tipo_documento),titulos(numero)&order=criado_em&limit=1000'),
    api.listar('almox_nf_entrada_itens', 'ativo=is.true&select=entrada_id,destino,valor_total&limit=10000'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social'),
    api.listar('pedido_faturamentos', 'cancelado_em=is.null&status=neq.cancelado&select=id,pedido_id,numero_documento,valor,data_emissao,pedidos(fornecedor_id)&limit=2000').catch(() => [])]); } catch (err) { falha(err); return; }
  // todo faturamento registrado no compras vira uma nota a conferir (sem itens: "Ler itens do documento" na conferência)
  const falt = FT.filter(f => !E.some(e => e.faturamento_id === f.id));
  if (falt.length && tem('administrador')) { try {
    await api.inserir('almox_nf_entradas', falt.map(f => ({ faturamento_id: f.id, pedido_id: f.pedido_id, fornecedor_id: f.pedidos?.fornecedor_id || null, nf_numero: f.numero_documento || null, valor_nf: f.valor, data_emissao: f.data_emissao, status: 'rascunho' })));
    return ROTAS['/almox/notas'](tela); } catch (err) { console.warn(err); } }
  const forn = id => { const f = F.find(x => x.id === id); return f ? (f.nome_fantasia || f.razao_social) : '—'; };
  E.sort((a, b) => String(a.pedido_faturamentos?.numero).localeCompare(String(b.pedido_faturamentos?.numero)));
  const cont = (e, d) => I.filter(i => i.entrada_id === e.id && i.destino === d).length;
  const n = s => E.filter(e => e.status === s).length;
  const lista = E.filter(e => st === 'todas' || e.status === st), lote = tem('administrador') && st === 'rascunho';
  const card = (cor, ic, t, v, sub) => `<div class="pl-c vg-card" style="--cor:${cor}"><h3>${(typeof VG_IC !== 'undefined' && VG_IC[ic]) || ''}<span>${t}</span></h3><div class="pl-n">${v}</div><div class="pl-pct" style="text-transform:none;letter-spacing:.2px">${sub}</div></div>`;
  const vEst = I.filter(i => i.destino === 'estoque' && E.find(e => e.id === i.entrada_id)?.status === 'rascunho').reduce((s, i) => s + (+i.valor_total || 0), 0);
  tela.innerHTML = `<div class="pl-wrap">
    ${rcTopo('notas', 'Conferência pela nota fiscal ou documento anexado (não pelo pedido). Confirmar lança a entrada no estoque e, quando informada, a baixa na OS.')}
    <div class="pl-l4" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-bottom:12px">
      ${card('#E2B93B', 'ampulheta', 'Em conferência', n('rascunho'), `${brl(vEst)} em itens de estoque a lançar`)}
      ${card('#1E8E57', 'relogio', 'Confirmadas', n('confirmada'), 'entrada lançada no estoque')}
      ${card('#9AA5B1', 'alerta', 'Sem entrada no estoque', n('sem_estoque'), 'só serviço ou consumo direto')}</div>
    <div class="abas" style="margin-bottom:10px">${[['rascunho', 'Em conferência'], ['confirmada', 'Confirmadas'], ['sem_estoque', 'Sem estoque'], ['todas', 'Todas']].map(([k, t]) => `<a class="aba${st === k ? ' ativa' : ''}" href="#/almox/receber?aba=notas&status=${k}">${t}</a>`).join('')}</div>
    ${lote && lista.length ? `<div class="cartao" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;border-left:4px solid #0B8457"><div style="flex:1;min-width:260px"><b>Confirmar várias de uma vez</b><div class="muted" style="font-size:13px">Marque as notas (ou todas) e confirme. Itens de estoque ainda sem cadastro são cadastrados automaticamente com a descrição da nota; o que já existe com a mesma descrição é reaproveitado.</div></div><button type="button" class="btn prim" id="nf-lote" disabled>Confirmar selecionadas</button></div>` : ''}
    <div class="cartao">${lista.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr>${lote ? '<th style="width:34px"><input type="checkbox" id="nf-todas" title="Selecionar todas"></th>' : ''}<th>Faturamento</th><th>Nota</th><th>Fornecedor</th><th>Pedido</th><th>Emissão</th><th class="num">Valor</th><th>Linhas</th><th>Lida de</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lista.map(e => { const s = NF_ST[e.status] || [e.status, '']; return `<tr>${lote ? `<td><input type="checkbox" data-sel="${e.id}"${cont(e, 'pendente') ? ' disabled title="Tem linha a classificar: abra a nota"' : ''}></td>` : ''}<td class="nowrap"><b>${esc(e.pedido_faturamentos?.numero || e.titulos?.numero || '—')}</b></td><td class="nowrap">${esc(e.pedido_faturamentos?.tipo_documento || 'NF')} ${esc(e.nf_numero || '—')}</td><td>${esc(forn(e.fornecedor_id))}</td><td class="nowrap">${esc(e.pedidos?.numero || '—')}</td>
        <td class="nowrap">${e.data_emissao ? dataBR(e.data_emissao) : '—'}</td><td class="num nowrap">${brl(e.valor_nf)}</td>
        <td class="nowrap">${['estoque', 'consumo', 'servico', 'pendente'].filter(d => cont(e, d)).map(d => `<span class="tag ${NF_DEST[d][1]}">${cont(e, d)} ${NF_DEST[d][0].toLowerCase()}</span>`).join(' ')}</td>
        <td class="muted">${esc(e.leitura || '—')}</td><td><span class="tag ${s[1]}">${s[0]}</span></td><td><a class="btn peq${e.status === 'rascunho' ? ' prim' : ''}" href="#/almox/notas/ver?id=${e.id}">${e.status === 'rascunho' ? 'Conferir' : 'Ver'}</a></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma nota nesta situação.</div>'}</div></div>`;
  if (!lote || !lista.length) return;
  const bt = $('#nf-lote'), sel = () => $$('[data-sel]:checked', tela).map(c => c.dataset.sel);
  const atual = () => { const n = sel().length; bt.disabled = !n; bt.textContent = n ? `Confirmar ${n} nota(s)` : 'Confirmar selecionadas'; };
  $$('[data-sel]', tela).forEach(c => c.onchange = atual);
  $('#nf-todas').onchange = ev => { $$('[data-sel]:not(:disabled)', tela).forEach(c => { c.checked = ev.target.checked; }); atual(); };
  bt.onclick = async () => {
    const ids = sel(), es = E.filter(e => ids.includes(e.id)), li = I.filter(i => ids.includes(i.entrada_id));
    const est = li.filter(i => i.destino === 'estoque'), vEst = est.reduce((t, i) => t + (+i.valor_total || 0), 0);
    const r = await modal(`<form><h2>Confirmar ${ids.length} nota(s)</h2>
      <p><b>${est.length}</b> linha(s) entram no estoque (${brl(vEst)}), com a data de emissão de cada nota. ${li.length - est.length} linha(s) de consumo direto ou serviço só ficam registradas.</p>
      <p class="muted">Itens ainda sem cadastro no almoxarifado são cadastrados com a descrição da nota (categoria sugerida: EPI, uniforme, material de segurança, óleos, pneus ou peças) — dá para ajustar depois em Itens e estoque. Notas confirmadas não podem ser alteradas aqui.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Confirmar ${ids.length} nota(s)</button></div></form>`);
    if (!r) return;
    bt.disabled = true; bt.textContent = 'Confirmando…';
    try { const x = await api.rpc('almox_nf_confirmar_lote', { p_entradas: ids }); estado.cache.almox_itens = null;
      await modal(`<div><h2>Pronto</h2><p><b>${x.confirmadas}</b> nota(s) confirmada(s) · <b>${x.linhas_estoque}</b> linha(s) lançadas no estoque · <b>${x.itens_novos}</b> item(ns) cadastrado(s) · <b>${x.itens_existentes}</b> vinculada(s) a item já existente.</p>
        ${x.erros.length ? `<p style="color:#C0392B"><b>${x.erros.length} nota(s) não foram confirmadas:</b></p><ul>${x.erros.map(e => `<li><b>${esc(e.nota)}</b>: ${esc(e.erro)}</li>`).join('')}</ul>` : ''}
        <div class="rodape"><button type="button" class="btn prim" data-fechar>Fechar</button></div></div>`);
      ROTAS['/almox/notas'](tela); } catch (err) { falha(err); atual(); } };
});

rota('/almox/notas/ver', async tela => {
  nfCss(); document.body.classList.add('pl-largo');
  const id = estado.params.get('id'), adm = tem('administrador');
  let e, L, its, os, F;
  try { [[e], L, its, os, F] = await Promise.all([
    api.listar('almox_nf_entradas', `id=eq.${id}&select=*,pedidos(numero),pedido_faturamentos(numero,tipo_documento,numero_documento,valor),titulos(numero,descricao)`),
    api.listar('almox_nf_entrada_itens', `entrada_id=eq.${id}&order=linha,criado_em`),
    itensAlmox(true), api.listar('manut_os', 'select=id,numero,status,equipamento_id,abertura:criado_em&order=criado_em.desc&limit=300').catch(() => []),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social')]); } catch (err) { falha(err); return; }
  if (!e) { tela.innerHTML = '<div class="cartao vazio">Nota não encontrada.</div>'; return; }
  const edita = adm && e.status === 'rascunho', f = F.find(x => x.id === e.fornecedor_id), s = NF_ST[e.status] || [e.status, ''];
  const ativos = L.filter(l => l.ativo), soma = d => ativos.filter(l => !d || l.destino === d).reduce((t, l) => t + (+l.valor_total || 0), 0);
  const ent = e.faturamento_id ? ['faturamento', e.faturamento_id] : ['titulo', e.titulo_id];
  const anexos = await htmlAnexos(ent[0], ent[1]).catch(() => '');
  const optItem = l => `<option value="">— escolha o item do cadastro —</option>${its.filter(i => i.ativo || i.id === l.almox_item_id).map(i => `<option value="${i.id}"${i.id === l.almox_item_id ? ' selected' : ''}>${esc((i.codigo ? i.codigo + ' · ' : '') + i.descricao)} (${esc(i.unidade)})</option>`).join('')}`;
  const optOS = l => `<option value="">— não aplicada —</option>${os.filter(o => o.status !== 'cancelada' || o.id === l.os_id).map(o => `<option value="${o.id}"${o.id === l.os_id ? ' selected' : ''}>${esc(o.numero)} · ${esc(o.status)}</option>`).join('')}`;
  const linha = l => { const it = its.find(i => i.id === l.almox_item_id), o = os.find(x => x.id === l.os_id);
    return `<tr data-l="${l.id}" class="${l.ativo ? '' : 'off'}"><td class="num">${l.linha || ''}</td>
      <td class="nf-desc"><b>${esc(l.descricao_nf)}</b><div class="nf-hint">${esc([l.codigo_fornecedor && 'cód. ' + l.codigo_fornecedor, l.ncm && 'NCM ' + l.ncm].filter(Boolean).join(' · '))}</div></td>
      <td class="num nowrap">${nfQ(l.quantidade)} ${esc(l.unidade || '')}</td><td class="num nowrap">${l.valor_unitario == null ? '—' : brl(l.valor_unitario)}</td><td class="num nowrap">${l.valor_total == null ? '—' : brl(l.valor_total)}</td>
      ${edita && l.ativo ? `<td><select data-c="destino">${Object.entries(NF_DEST).map(([k, v]) => `<option value="${k}"${k === l.destino ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></td>
        <td>${l.destino === 'estoque' ? `<select data-c="almox_item_id" style="min-width:220px">${optItem(l)}</select><div><button type="button" class="btn peq" data-novo>+ cadastrar item com esta descrição</button></div>` : '<span class="muted">—</span>'}</td>
        <td>${l.destino === 'estoque' ? `<select data-c="os_id">${optOS(l)}</select>${l.os_id ? `<div class="nf-hint">qtd usada <input data-c="qtd_os" inputmode="decimal" value="${l.qtd_os ?? ''}" style="width:70px"></div>` : ''}` : '<span class="muted">—</span>'}</td>
        <td><button type="button" class="btn peq" data-rem title="Linha lida errada: tirar da nota">✕</button></td>`
      : `<td><span class="tag ${NF_DEST[l.destino]?.[1] || ''}">${NF_DEST[l.destino]?.[0] || l.destino}</span></td><td>${it ? esc((it.codigo ? it.codigo + ' · ' : '') + it.descricao) : '<span class="muted">—</span>'}</td>
        <td>${o ? esc(o.numero) + (l.qtd_os ? ' · ' + nfQ(l.qtd_os) : '') : '<span class="muted">—</span>'}</td><td>${edita && !l.ativo ? '<button type="button" class="btn peq" data-volta>Voltar</button>' : ''}</td>`}</tr>`; };
  tela.innerHTML = `<div class="pl-wrap">
    <a href="#/almox/receber?aba=${e.titulo_id ? 'sem-pedido' : 'notas'}" class="btn peq" style="margin-bottom:8px">← Compras a receber</a>
    <div class="topo"><div><h1>${esc(e.pedido_faturamentos?.tipo_documento || 'NF')} ${esc(e.nf_numero || '—')} · ${esc(f ? (f.nome_fantasia || f.razao_social) : '—')}</h1>
      <p class="sub">${e.titulo_id ? `compra sem pedido · título ${esc(e.titulos?.numero || '')}${e.titulos?.descricao ? ' (' + esc(e.titulos.descricao) + ')' : ''}` : `${esc(e.pedido_faturamentos?.numero || '')} · pedido ${esc(e.pedidos?.numero || '—')}`} · emissão ${e.data_emissao ? dataBR(e.data_emissao) : '—'} · ${brl(e.valor_nf)} · itens lidos de: ${esc(e.leitura || '—')}</p></div>
      <div class="acoes">${adm && e.status === 'sem_estoque' ? '<button type="button" class="btn" id="nf-reabrir">Reabrir para conferir</button>' : ''}<span class="tag ${s[1]}" style="font-size:14px">${s[0]}</span></div></div>
    ${e.observacao ? `<div class="cartao" style="border-left:4px solid #E2B93B">${esc(e.observacao)}</div>` : ''}
    <div class="cartao"><h2>Documentos anexados</h2>${anexos}${e.nf_chave ? `<p class="muted" style="margin-top:6px">Chave: ${esc(e.nf_chave)}</p>` : ''}</div>
    <div class="cartao"><h2>Itens da nota</h2>
      <div class="nf-res"><span>Total das linhas <b>${brl(soma())}</b></span><span>Estoque <b>${brl(soma('estoque'))}</b></span><span>Consumo direto <b>${brl(soma('consumo'))}</b></span><span>Serviço <b>${brl(soma('servico'))}</b></span>
        ${Math.abs(soma() - (+e.valor_nf || 0)) > 0.05 ? `<span class="tag amarelo">diferença para o valor do faturamento: ${brl((+e.valor_nf || 0) - soma())} (frete, IPI ou desconto)</span>` : '<span class="tag verde">confere com o valor do faturamento</span>'}</div>
      ${edita && ativos.some(l => l.destino === 'pendente') ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px"><span class="muted">Linhas "A classificar" (${ativos.filter(l => l.destino === 'pendente').length}): marcar todas como</span><button type="button" class="btn peq" data-todas="estoque">Estoque</button><button type="button" class="btn peq" data-todas="consumo">Consumo direto</button><button type="button" class="btn peq" data-todas="servico">Serviço</button></div>` : ''}<div class="tabela-wrap"><table class="tabela compacta nf-itens"><thead><tr><th>#</th><th>Descrição na nota</th><th class="num">Qtd</th><th class="num">Unit.</th><th class="num">Total</th><th>Destino</th><th>Item do cadastro</th><th>Já aplicada na OS</th><th></th></tr></thead>
        <tbody>${L.map(linha).join('')}</tbody></table></div>
      ${edita ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${ativos.length ? '' : '<button type="button" class="btn prim" id="nf-ler">Ler itens do documento</button>'}<button type="button" class="btn" id="nf-add">+ ${ativos.length ? 'Linha que faltou' : 'Incluir linha manualmente'}</button><span style="flex:1"></span>
        <button type="button" class="btn" id="nf-sem">Nota sem entrada no estoque</button><button type="button" class="btn prim" id="nf-ok">Confirmar entrada</button></div>
        <p class="muted" style="margin-top:8px">Estoque = entra no almoxarifado (e, se já foi usada, sai na OS informada). Consumo direto = usado na hora, sem passar pelo estoque (ex.: móveis, ferramentas, tinta). Serviço = mão de obra. Nada é apagado: linha errada fica riscada.</p>` : ''}
      ${e.status !== 'rascunho' && e.confirmado_em ? `<p class="muted" style="margin-top:8px">Confirmada em ${new Date(e.confirmado_em).toLocaleString('pt-BR')}.</p>` : ''}</div></div>`;
  $('#nf-reabrir')?.addEventListener('click', async () => {
    try { await api.alterar('almox_nf_entradas', `id=eq.${id}&status=eq.sem_estoque`, { status: 'rascunho', confirmado_por: null, confirmado_em: null, atualizado_em: new Date().toISOString() }); aviso('Nota reaberta: mude o destino das linhas que devem entrar no estoque e confirme de novo.'); ROTAS['/almox/notas/ver'](tela); } catch (err) { falha(err); } });
  if (!edita) return;
  const salvar = async (lid, dados) => { try { await api.alterar('almox_nf_entrada_itens', `id=eq.${lid}`, { ...dados, atualizado_em: new Date().toISOString() }); } catch (err) { falha(err); } };
  const recarregar = () => ROTAS['/almox/notas/ver'](tela);
  $$('[data-l]', tela).forEach(tr => { const lid = tr.dataset.l, l = L.find(x => x.id === lid);
    $$('[data-c]', tr).forEach(c => c.onchange = async () => { const k = c.dataset.c; let v = c.value || null;
      if (k === 'qtd_os') { v = num(v); if (v != null && (v <= 0 || v > +l.quantidade)) { aviso('Quantidade usada deve ser maior que zero e até ' + nfQ(l.quantidade) + '.'); c.value = l.qtd_os ?? ''; return; } }
      const d = { [k]: v }; if (k === 'destino' && v !== 'estoque') Object.assign(d, { almox_item_id: null, os_id: null, qtd_os: null });
      if (k === 'os_id') d.qtd_os = v ? (l.qtd_os || l.quantidade) : null;
      await salvar(lid, d); if (['destino', 'os_id'].includes(k)) recarregar(); else Object.assign(l, d); });
    tr.querySelector('[data-rem]')?.addEventListener('click', async () => { await salvar(lid, { ativo: false }); recarregar(); });
    tr.querySelector('[data-volta]')?.addEventListener('click', async () => { await salvar(lid, { ativo: true }); recarregar(); });
    tr.querySelector('[data-novo]')?.addEventListener('click', async () => {
      const cats = [...new Set(['Peças', 'EPI', 'Uniforme', 'Filtros', 'Óleos e lubrificantes', 'Pneus e rodas', 'Material de segurança', ...its.map(i => i.categoria)])];
      const r = await modal(`<form><h2>Cadastrar item no almoxarifado</h2><div class="form">
        <label class="campo largo">Descrição *<input name="descricao" required value="${esc(l.descricao_nf)}"></label>
        <label class="campo">Categoria *<select name="categoria" required>${cats.map(c => `<option${c === (/C\.?A\.? ?\d|LUVA|BOTINA|CAPACETE|OCULOS|ÓCULOS|ABAFADOR|PERNEIRA|CAPUZ/i.test(l.descricao_nf) ? 'EPI' : /CAL[ÇC]A|CAMISETA|CAMISA/i.test(l.descricao_nf) ? 'Uniforme' : 'Peças') ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="campo">Unidade *<input name="unidade" required value="${esc((l.unidade || 'un').toLowerCase())}"></label>
        <label class="campo">Referência do fornecedor<input name="referencia" value="${esc(l.codigo_fornecedor || '')}"></label></div>
        <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Cadastrar e vincular</button></div></form>`);
      if (!r) return;
      try { const [n] = await api.inserir('almox_itens', [{ descricao: r.descricao, categoria: r.categoria, unidade: r.unidade, referencia: r.referencia || null }]);
        estado.cache.almox_itens = null; await salvar(lid, { almox_item_id: n.id }); aviso('Item cadastrado' + (n.codigo ? ' (' + n.codigo + ')' : '') + ' e vinculado.'); recarregar(); } catch (err) { falha(err); } });
  });
  $$('[data-todas]', tela).forEach(b => b.onclick = async () => { try { await api.alterar('almox_nf_entrada_itens', `entrada_id=eq.${id}&ativo=is.true&destino=eq.pendente`, { destino: b.dataset.todas, atualizado_em: new Date().toISOString() }); recarregar(); } catch (err) { falha(err); } });
  $('#nf-ler')?.addEventListener('click', async ev => { ev.target.disabled = true; ev.target.textContent = 'Lendo…';
    try { const r = await nfLerDocs(ent[0], ent[1]);
      if (!r) { aviso('Não encontrei XML nem DANFE com texto nos anexos (foto ou PDF escaneado). Inclua as linhas manualmente.'); return recarregar(); }
      await api.inserir('almox_nf_entrada_itens', r.itens.map(i => ({ entrada_id: id, linha: i.linha, codigo_fornecedor: i.codigo_fornecedor || null, descricao_nf: i.descricao_nf || '(sem descrição)', ncm: i.ncm || null, unidade: i.unidade || null, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: i.valor_total, destino: 'pendente' })));
      await api.alterar('almox_nf_entradas', `id=eq.${id}`, { leitura: r.leitura, nf_chave: r.chave || e.nf_chave || null, ...(r.nf ? { nf_numero: r.nf } : {}), ...(r.emissao ? { data_emissao: r.emissao } : {}) });
      aviso(`${r.itens.length} linha(s) lidas do ${r.leitura.toUpperCase()}. Classifique o destino de cada uma.`); recarregar(); } catch (err) { falha(err); recarregar(); } });
  $('#nf-add').onclick = async () => {
    const r = await modal(`<form><h2>Linha que faltou na leitura</h2><div class="form">
      <label class="campo largo">Descrição como está na nota *<input name="descricao_nf" required></label>
      <label class="campo">Quantidade *<input name="quantidade" inputmode="decimal" required></label><label class="campo">Unidade<input name="unidade" value="UN"></label>
      <label class="campo">Valor unitário<input name="valor_unitario" inputmode="decimal"></label><label class="campo">Código no fornecedor<input name="codigo_fornecedor"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Incluir</button></div></form>`);
    if (!r) return; const q = num(r.quantidade), vu = num(r.valor_unitario);
    if (!(q > 0)) return aviso('Informe a quantidade.');
    try { await api.inserir('almox_nf_entrada_itens', [{ entrada_id: id, linha: Math.max(0, ...L.map(x => x.linha || 0)) + 1, descricao_nf: r.descricao_nf, quantidade: q, unidade: r.unidade || null, valor_unitario: vu, valor_total: vu == null ? null : +(q * vu).toFixed(2), codigo_fornecedor: r.codigo_fornecedor || null }]); recarregar(); } catch (err) { falha(err); } };
  const confirmarNota = async semEstoque => {
    const at = L.filter(x => x.ativo), pend = at.filter(x => x.destino === 'pendente'), est = at.filter(x => x.destino === 'estoque');
    if (semEstoque && est.length) return aviso('Há linhas marcadas como estoque. Mude o destino delas ou use "Confirmar entrada".');
    if (pend.length) return aviso(`Classifique ${pend.length} linha(s) ainda "A classificar".`);
    if (est.some(x => !x.almox_item_id)) return aviso('Vincule cada linha de estoque a um item do cadastro (ou cadastre o item).');
    const r = await modal(`<form><h2>${semEstoque ? 'Confirmar nota sem entrada no estoque' : 'Confirmar entrada pela nota'}</h2>
      <p>${est.length ? `<b>${est.length}</b> linha(s) entram no estoque (${brl(est.reduce((t, x) => t + (+x.valor_total || 0), 0))}) com data ${e.data_emissao ? dataBR(e.data_emissao) : 'de hoje'}${est.filter(x => x.os_id).length ? `; <b>${est.filter(x => x.os_id).length}</b> saem nas OS informadas` : ''}.` : 'Nenhuma linha entra no estoque (só consumo direto ou serviço).'}</p>
      <p class="muted">Depois de confirmada a nota não pode ser alterada aqui.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Confirmar</button></div></form>`);
    if (!r) return;
    try { const x = await api.rpc('almox_nf_confirmar', { p_entrada: id }); estado.cache.almox_itens = null;
      aviso(x.entradas ? `Entrada lançada: ${x.entradas} item(ns) no estoque${x.aplicadas_os ? `, ${x.aplicadas_os} baixado(s) na OS` : ''}.` : 'Nota registrada sem entrada no estoque.'); recarregar(); } catch (err) { falha(err); } };
  $('#nf-ok').onclick = () => confirmarNota(false);
  $('#nf-sem').onclick = () => confirmarNota(true);
});

// compras que não passaram pelo pedido: títulos lançados direto no contas a pagar com conta de material
rota('/almox/sem-pedido', async tela => {
  nfCss(); document.body.classList.add('pl-largo');
  const todos = estado.params.get('todos') === '1', adm = tem('administrador');
  let T, E, PC, F, FT;
  try { [T, E, PC, F, FT] = await Promise.all([
    api.listar('titulos', 'tipo=eq.pagar&status=neq.cancelado&cancelado_em=is.null&select=id,numero,origem,fornecedor_id,favorecido_nome,documento,descricao,data_emissao,valor_total,conta_id,status&order=data_emissao.desc&limit=2000'),
    api.listar('almox_nf_entradas', 'titulo_id=not.is.null&select=id,titulo_id,status'), api.listar('plano_contas', 'select=id,nome&order=nome'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social'), api.listar('pedido_faturamentos', 'select=titulo_id&titulo_id=not.is.null&limit=5000')]); } catch (err) { falha(err); return; }
  const doPedido = new Set(FT.map(x => x.titulo_id)), conta = id => PC.find(p => p.id === id)?.nome || '—';
  const MAT = /peças|pneus|EPI|máquinas|material de escrit|manutenção predial|outros custos operacionais/i;
  const lista = T.filter(t => !doPedido.has(t.id) && !['pedido', 'recorrente', 'fechamento', 'folha', 'reembolso', 'adiantamento'].includes(t.origem) && (todos || MAT.test(conta(t.conta_id)) || E.some(e => e.titulo_id === t.id)));
  const forn = t => { const f = F.find(x => x.id === t.fornecedor_id); return f ? (f.nome_fantasia || f.razao_social) : (t.favorecido_nome || '—'); };
  tela.innerHTML = `<div class="pl-wrap">${rcTopo('sem-pedido', 'Notas de peças, EPI e materiais lançadas direto no contas a pagar, sem pedido de compra. Confira os itens para dar entrada no estoque, como nas demais.')}
    <div class="cartao"><div class="filtros" style="margin:0 0 8px;display:flex;gap:12px;align-items:center"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="sp-todos"${todos ? ' checked' : ''}> mostrar todos os títulos avulsos (não só contas de material)</label></div>
    ${lista.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Título</th><th>Fornecedor</th><th>Documento</th><th>Descrição</th><th>Conta</th><th>Emissão</th><th class="num">Valor</th><th>Conferência</th><th></th></tr></thead><tbody>
      ${lista.map(t => { const e = E.find(x => x.titulo_id === t.id), s = e ? NF_ST[e.status] : null;
        return `<tr><td class="nowrap"><b>${esc(t.numero)}</b></td><td>${esc(forn(t))}</td><td class="nowrap">${esc(t.documento || '—')}</td><td>${esc(t.descricao || '')}</td><td class="muted">${esc(conta(t.conta_id))}</td>
          <td class="nowrap">${t.data_emissao ? dataBR(t.data_emissao) : '—'}</td><td class="num nowrap">${brl(t.valor_total)}</td><td>${s ? `<span class="tag ${s[1]}">${s[0]}</span>` : '<span class="muted">não conferida</span>'}</td>
          <td>${e ? `<a class="btn peq" href="#/almox/notas/ver?id=${e.id}">${e.status === 'rascunho' ? 'Continuar' : 'Ver'}</a>` : adm ? `<button type="button" class="btn peq prim" data-t="${t.id}">Conferir itens</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum título avulso de material.</div>'}</div></div>`;
  $('#sp-todos').onchange = ev => { location.hash = '#/almox/receber?aba=sem-pedido' + (ev.target.checked ? '&todos=1' : ''); };
  $$('[data-t]', tela).forEach(b => b.onclick = async () => { const t = T.find(x => x.id === b.dataset.t); b.disabled = true;
    try { const [n] = await api.inserir('almox_nf_entradas', [{ titulo_id: t.id, fornecedor_id: t.fornecedor_id || null, nf_numero: t.documento || null, valor_nf: t.valor_total, data_emissao: t.data_emissao, status: 'rascunho' }]);
      location.hash = '#/almox/notas/ver?id=' + n.id; } catch (err) { falha(err); b.disabled = false; } });
});

// menu do almoxarifado: uma entrada só — "Compras a receber" (sai "Entrada de material", que duplicava, e "Entrada por nota fiscal")
{ for (const h of ['#/almox/entrada', '#/almox/notas']) { const j = MENU.findIndex(m => m[1] === h); if (j >= 0) MENU.splice(j, 1); }
  const i = MENU.findIndex(m => m[1] === '#/compras/pedidos?status=a_receber');
  if (i >= 0) { MENU[i][1] = '#/almox/receber'; MENU[i][2] = RC_PERFIS; } }
