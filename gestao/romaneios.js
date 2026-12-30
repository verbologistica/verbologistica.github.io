// Verbo Gestão — Romaneios de entrada e saída de materiais (Ana, 30/12/2026)
// Qualquer usuário emite; numeração automática (ROM-0001…); PDF no papel timbrado em duas vias (portaria e portador).
// Todo romaneio fica em aberto até a via da portaria assinada (imagem ou PDF) ser anexada por quem o emitiu ou pela portaria; com item a retornar, fica "Aguardando retorno".
'use strict';

const ST_ROM = { emitido: ['Aguardando via da portaria', 'amarelo'], aguardando_retorno: ['Aguardando retorno', 'amarelo'], concluido: ['Concluído', 'verde'], cancelado: ['Cancelado', ''] };
const FIN_ROM = [['manutencao', 'Manutenção'], ['emprestimo', 'Empréstimo'], ['transferencia', 'Transferência entre bases'], ['devolucao', 'Devolução'], ['descarte', 'Descarte'], ['venda', 'Venda'], ['outra', 'Outra']];
const UNID_ROM = ['un', 'pç', 'kg', 'm', 'L', 'cx', 'jg'];
const VIAS_ROM = ['1ª via – Portaria', '2ª via – Portador'];
const tagRom = s => `<span class="tag ${ST_ROM[s]?.[1] || ''}">${ST_ROM[s]?.[0] || s}</span>`;
const finRom = r => r.finalidade === 'outra' ? `Outra: ${r.finalidade_outra || '—'}` : (FIN_ROM.find(f => f[0] === r.finalidade)?.[1] || r.finalidade);
const itensRom = r => Array.isArray(r.itens) ? r.itens : [];
const abertoRom = r => ['emitido', 'aguardando_retorno'].includes(r.status);
const vencidoRom = r => r.status === 'aguardando_retorno' && itensRom(r).some(i => i.retorna && i.retorno_previsto && i.retorno_previsto < hojeISO());
const qtdRom = v => v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

// ---------- lista ----------
rota('/romaneios', async tela => {
  const ABAS = [['todos', 'Todos'], ['abertos', 'Em aberto'], ['meus', 'Emitidos por mim'], ['encerrados', 'Encerrados']];
  const aba = ABAS.some(a => a[0] === estado.params.get('aba')) ? estado.params.get('aba') : 'todos';
  const filtro = { todos: 'status=neq.cancelado', abertos: 'status=in.(emitido,aguardando_retorno)', meus: `criado_por=eq.${estado.usuario.id}`, encerrados: 'status=in.(concluido,cancelado)' }[aba];
  const [ls, us, todosAg] = await Promise.all([api.listar('romaneios', `${filtro}&order=criado_em.desc&limit=1000`), usuarios(),
    api.listar('romaneios', 'status=in.(emitido,aguardando_retorno)&select=id,itens,status,criado_por').catch(() => [])]);
  const nomes = porId(us);
  const venc = todosAg.filter(vencidoRom), meusAg = todosAg.filter(r => r.criado_por === estado.usuario.id);
  tela.innerHTML = `
    <div class="topo"><div><h1>Romaneios</h1><p class="sub">Controle de entrada e saída de materiais da base, com ciência dos responsáveis e acompanhamento do retorno</p></div>
      <a class="btn prim" href="#/romaneios/novo">+ Emitir romaneio</a></div>
    <div class="grade" style="margin-bottom:14px;grid-template-columns:repeat(auto-fit,minmax(105px,1fr))">
      <div class="cartao kpi"><div class="n">${todosAg.length}</div><div class="r">em aberto (aguardando via da portaria ou retorno)</div></div>
      <div class="cartao kpi ${venc.length ? 'alerta' : ''}"><div class="n">${venc.length}</div><div class="r">com retorno previsto vencido</div></div>
      <div class="cartao kpi ${meusAg.length ? 'alerta' : ''}"><div class="n">${meusAg.length}</div><div class="r">emitidos por mim em aberto</div></div></div>
    <div class="abas" style="margin:0 0 12px">${ABAS.map(([k, t]) => `<a href="#/romaneios?aba=${k}" class="${aba === k ? 'ativa' : ''}">${t}</a>`).join('')}</div>
    <div class="cartao" id="rom-lista">${ls.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Nº</th><th>Emissão</th><th>Movimentação</th><th>Finalidade</th><th>Remetente → Destinatário</th><th>Itens</th><th>Emitido por</th><th>Situação</th></tr></thead><tbody>
      ${ls.map(r => { const it = itensRom(r), nRet = it.filter(i => i.retorna).length, quem = nomes[r.criado_por]?.nome || '—';
        return `<tr class="clicavel" data-rom="${r.id}" onclick="location.hash='#/romaneios/ver/${r.id}'"${fAttr('quem', quem)}${fAttr('sit', ST_ROM[r.status]?.[0])}${fAttr('mov', r.movimentacao === 'saida' ? 'Saída' : 'Entrada')}${fAttr('data', r.data_emissao)}${fAttr('busca', [r.numero, r.remetente, r.destinatario, r.portador_nome, r.placa_frota, quem, ...it.map(i => i.descricao + ' ' + (i.codigo || ''))].join(' '))}>
          <td data-r="Nº" class="nowrap"><b>${esc(r.numero)}</b></td><td data-r="Emissão" class="nowrap">${dataBR(r.data_emissao)}</td>
          <td data-r="Movimentação">${r.movimentacao === 'saida' ? 'Saída' : 'Entrada'}</td><td data-r="Finalidade">${esc(finRom(r))}</td>
          <td data-r="Remetente → Destinatário">${esc(r.remetente || '—')} → ${esc(r.destinatario || '—')}</td>
          <td data-r="Itens">${it.length}${nRet ? ` <span class="muted">· ${nRet} a retornar</span>` : ''}</td><td data-r="Emitido por">${esc(quem)}</td>
          <td data-r="Situação">${tagRom(r.status)}${vencidoRom(r) ? ' <span class="tag vermelho">Retorno vencido</span>' : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="vazio">Nenhum romaneio nesta guia.</div>'}</div>`;
  filtroLocal(tela, { itens: 'tbody tr[data-rom]', antes: '#rom-lista', campos: [{ k: 'mov', rotulo: 'Movimentação' }, { k: 'sit', rotulo: 'Situação' }, { k: 'quem', rotulo: 'Emitido por' }], periodo: true, rotuloPeriodo: 'Emissão' });
});

// ---------- emitir ----------
rota('/romaneios/novo', async tela => {
  const linha = (i, x = {}) => `<tr data-it>
      <td class="num muted">${String(i).padStart(2, '0')}</td>
      <td><input name="codigo" value="${esc(x.codigo || '')}" placeholder="Código ou patrimônio" style="width:100%;min-width:130px"></td>
      <td><input name="descricao" value="${esc(x.descricao || '')}" placeholder="Descrição do material" style="width:100%;min-width:280px"></td>
      <td><input name="qtd" type="number" step="any" min="0" value="${esc(x.qtd ?? '')}" style="width:80px"></td>
      <td><select name="unid">${UNID_ROM.map(u => `<option ${u === (x.unid || 'un') ? 'selected' : ''}>${u}</option>`).join('')}</select></td>
      <td><select name="retorna"><option value="nao">Não</option><option value="sim" ${x.retorna ? 'selected' : ''}>Sim</option></select></td>
      <td><input name="retorno_previsto" type="date" value="${esc(x.retorno_previsto || '')}" ${x.retorna ? '' : 'disabled'}></td>
      <td><button type="button" class="btn peq" data-rem title="Remover linha">×</button></td></tr>`;
  tela.innerHTML = `
    <div class="topo"><div><h1>Emitir romaneio</h1><p class="sub">O número é atribuído automaticamente na emissão. O PDF é gerado em duas vias: a da portaria, que registra o retorno e deve ser anexada para o encerramento, e a do portador.</p></div></div>
    <form class="cartao form" id="f-rom">
      <h2 class="largo" style="margin:0">Identificação</h2>
      <label class="campo">Movimentação *<select name="movimentacao" required><option value="saida">Saída</option><option value="entrada">Entrada</option></select></label>
      <label class="campo">Finalidade *<select name="finalidade" required><option value="">Selecione</option>${FIN_ROM.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <h2 class="largo" style="margin:8px 0 0">Movimentação</h2>
      <label class="campo">Remetente (empresa ou setor) *<input name="remetente" required maxlength="120"></label>
      <label class="campo">Destinatário (empresa ou setor) *<input name="destinatario" required maxlength="120"></label>
      <label class="campo">Responsável pela solicitação *<input name="responsavel_solicitacao" required maxlength="120" value="${esc(estado.usuario?.nome || '')}"></label>
      <label class="campo">Endereço de destino<input name="endereco_destino" maxlength="200"></label>
      <label class="campo">Portador (nome completo) *<input name="portador_nome" required maxlength="120"></label>
      <label class="campo">Documento do portador (CPF ou RG)<input name="portador_documento" maxlength="30"></label>
      <label class="campo">Empresa do portador<input name="portador_empresa" maxlength="120"></label>
      <label class="campo">Placa ou frota<input name="placa_frota" maxlength="30"></label>
      <div class="largo"><h2 style="margin:8px 0 4px">Relação de materiais</h2><p class="muted" style="margin:0 0 8px">Informe o patrimônio ou o número de série quando houver. Para itens que retornam, a data de retorno previsto é obrigatória.</p>
        <div style="overflow-x:auto"><table class="tabela" id="rom-itens" style="min-width:900px"><thead><tr><th>Nº</th><th>Código / patrimônio</th><th>Descrição do material *</th><th>Qtd. *</th><th>Unid.</th><th>Retorna?</th><th>Retorno previsto</th><th></th></tr></thead>
          <tbody>${[1, 2, 3].map(i => linha(i)).join('')}</tbody></table></div>
        <button type="button" class="btn peq" id="rom-mais" style="margin-top:8px">+ Adicionar item</button></div>
      <label class="campo largo">Observações<textarea name="observacoes" rows="3" maxlength="600"></textarea></label>
      <div class="largo acoes"><button class="btn prim">Emitir romaneio e gerar PDF</button><a class="btn" href="#/romaneios">Cancelar</a></div>
    </form>`;
  const f = $('#f-rom'), tb = $('#rom-itens tbody');
  const renumera = () => $$('tr[data-it]', tb).forEach((tr, k) => { tr.cells[0].textContent = String(k + 1).padStart(2, '0'); });
  $('#rom-mais').onclick = () => { tb.insertAdjacentHTML('beforeend', linha($$('tr[data-it]', tb).length + 1)); };
  tb.addEventListener('click', e => { const b = e.target.closest('[data-rem]'); if (!b) return; if ($$('tr[data-it]', tb).length > 1) { b.closest('tr').remove(); renumera(); } else b.closest('tr').querySelectorAll('input').forEach(i => { i.value = ''; }); });
  tb.addEventListener('change', e => { if (e.target.name !== 'retorna') return; const d = e.target.closest('tr').querySelector('[name=retorno_previsto]'); d.disabled = e.target.value !== 'sim'; d.required = e.target.value === 'sim'; if (d.disabled) d.value = ''; });
  f.onsubmit = async e => {
    e.preventDefault();
    const g = (tr, n) => tr.querySelector(`[name=${n}]`).value.trim();
    const itens = $$('tr[data-it]', tb).map(tr => ({ codigo: g(tr, 'codigo') || null, descricao: g(tr, 'descricao'), qtd: g(tr, 'qtd') === '' ? null : Number(g(tr, 'qtd')), unid: g(tr, 'unid'),
      retorna: g(tr, 'retorna') === 'sim', retorno_previsto: g(tr, 'retorna') === 'sim' ? g(tr, 'retorno_previsto') || null : null })).filter(i => i.descricao || i.codigo || i.qtd != null);
    if (!itens.length) return aviso('Informe ao menos um item na relação de materiais.', true);
    const inc = itens.findIndex(i => !i.descricao || !(i.qtd > 0)); if (inc >= 0) return aviso(`Item ${inc + 1}: informe a descrição e a quantidade.`, true);
    const semData = itens.findIndex(i => i.retorna && !i.retorno_previsto); if (semData >= 0) return aviso(`Item ${semData + 1}: informe a data de retorno previsto.`, true);
    const d = formDados(f);
    if (d.finalidade === 'outra' && !d.finalidade_outro) return aviso('Especifique a finalidade.', true);
    await ocupado(e.submitter, async () => {
      try {
        const campos = ['movimentacao', 'finalidade', 'remetente', 'destinatario', 'responsavel_solicitacao', 'endereco_destino', 'portador_nome', 'portador_documento', 'portador_empresa', 'placa_frota', 'observacoes'];
        const reg = Object.fromEntries(campos.map(k => [k, d[k] || null]));
        reg.finalidade_outra = d.finalidade === 'outra' ? d.finalidade_outro : null; reg.itens = itens;
        const [r] = await api.inserir('romaneios', reg);
        aviso(`Romaneio ${r.numero} emitido.`);
        await pdfRomaneio(r).catch(err => falha(err));
        location.hash = '#/romaneios/ver/' + r.id;
      } catch (err) { falha(err); }
    });
  };
});

// ---------- detalhe ----------
rota('/romaneios/ver/:id', async (tela, id) => {
  const r = await api.um('romaneios', `id=eq.${id}`);
  if (!r) { tela.innerHTML = '<div class="cartao vazio">Romaneio não encontrado.</div>'; return; }
  const [us, anx] = await Promise.all([usuarios(), htmlAnexos('romaneio', id)]);
  const nomes = porId(us), dono = r.criado_por === estado.usuario.id || tem('administrador'), encerra = abertoRom(r) && (r.criado_por === estado.usuario.id || tem('portaria'));
  const it = itensRom(r), hoje = hojeISO();
  const campo = (rot, v) => `<div><div class="muted">${rot}</div><b>${esc(v || '—')}</b></div>`;
  tela.innerHTML = `
    <div class="topo"><div><h1>Romaneio ${esc(r.numero)}</h1><p class="sub">${tagRom(r.status)}${vencidoRom(r) ? ' <span class="tag vermelho">Retorno vencido</span>' : ''} · emitido em ${dataBR(r.data_emissao)} por ${esc(nomes[r.criado_por]?.nome || '—')}${r.concluido_em ? ' · encerrado em ' + dataHoraBR(r.concluido_em) + ' por ' + esc(nomes[r.concluido_por]?.nome || '—') + (r.porteiro_nome ? ' (porteiro: ' + esc(r.porteiro_nome) + ')' : '') : ''}${r.cancelado_em ? ' · cancelado em ' + dataHoraBR(r.cancelado_em) : ''}</p></div>
      <div class="acoes"><button class="btn" id="rom-pdf">⬇ PDF em duas vias</button>
        ${encerra ? '<button class="btn prim" id="rom-concluir">Anexar via da portaria e encerrar</button>' : ''}
        ${dono && !['concluido', 'cancelado'].includes(r.status) ? '<button class="btn perigo" id="rom-cancelar">Cancelar romaneio</button>' : ''}
        <a class="btn" href="#/romaneios">Voltar</a></div></div>
    ${abertoRom(r) ? `<div class="cartao" style="border-left:4px solid var(--amarelo, #E2B93B)"><b>Romaneio em aberto.</b> ${r.status === 'aguardando_retorno' ? 'Há itens com retorno previsto. ' : ''}O romaneio permanece em aberto até que o emitente ou a portaria anexe a via da portaria assinada (imagem ou PDF), com o controle de retorno preenchido, e encerre o registro.</div>` : ''}
    ${r.status === 'cancelado' ? `<div class="cartao" style="border-left:4px solid #9AA3A8"><b>Motivo do cancelamento:</b> ${esc(r.motivo_cancelamento || '—')}</div>` : ''}
    <div class="cartao"><h2>Identificação e movimentação</h2><div class="form">
      ${campo('Movimentação', r.movimentacao === 'saida' ? 'Saída' : 'Entrada')}${campo('Finalidade', finRom(r))}${campo('Data de emissão', dataBR(r.data_emissao))}
      ${campo('Remetente', r.remetente)}${campo('Destinatário', r.destinatario)}${campo('Responsável pela solicitação', r.responsavel_solicitacao)}${campo('Endereço de destino', r.endereco_destino)}
      ${campo('Portador', r.portador_nome)}${campo('Documento do portador', r.portador_documento)}${campo('Empresa do portador', r.portador_empresa)}${campo('Placa ou frota', r.placa_frota)}
      ${r.observacoes ? `<div class="largo"><div class="muted">Observações</div><div style="white-space:pre-line">${esc(r.observacoes)}</div></div>` : ''}</div></div>
    <div class="cartao"><h2>Relação de materiais</h2><div class="tabela-wrap"><table class="tabela"><thead><tr><th>Nº</th><th>Código / patrimônio</th><th>Descrição do material</th><th class="num">Qtd.</th><th>Unid.</th><th>Retorna?</th><th>Retorno previsto</th></tr></thead><tbody>
      ${it.map((i, k) => `<tr><td>${String(k + 1).padStart(2, '0')}</td><td>${esc(i.codigo || '—')}</td><td>${esc(i.descricao)}</td><td class="num">${qtdRom(i.qtd)}</td><td>${esc(i.unid || '')}</td><td>${i.retorna ? 'Sim' : 'Não'}</td>
        <td>${i.retorno_previsto ? dataBR(i.retorno_previsto) + (r.status === 'aguardando_retorno' && i.retorno_previsto < hoje ? ' <span class="tag vermelho">vencido</span>' : '') : '—'}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="cartao"><h2>Vias assinadas e anexos</h2>${anx}${r.status === 'concluido' && (dono || tem('portaria')) ? ' <button class="btn peq" id="rom-anexar" style="margin-top:6px">+ Anexar</button>' : ''}</div>`;
  const anexar = async arquivos => { for (const f of arquivos || []) { const caminho = `romaneio/${id}/${Date.now()}-${nomeArquivo(f.name)}`; await api.enviarArquivo(caminho, f);
    await api.inserir('anexos', { entidade: 'romaneio', entidade_id: id, caminho_arquivo: caminho, nome_original: f.name, tipo_mime: f.type || 'application/octet-stream', tamanho_bytes: f.size, enviado_por: estado.usuario.id }); } };
  $('#rom-pdf').onclick = e => ocupado(e.currentTarget, () => pdfRomaneio(r).catch(falha));
  $('#rom-anexar')?.addEventListener('click', async () => {
    const x = await modal(`<form><h2>Anexar ao romaneio ${esc(r.numero)}</h2><div class="form"><label class="campo largo">Arquivos (PDF ou foto)<input type="file" name="arquivos" multiple accept="application/pdf,image/*"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Anexar</button></div></form>`, { validar: d => !d.arquivos?.length ? 'Escolha um arquivo.' : null });
    if (!x) return; try { await anexar(x.arquivos); aviso('Anexado.'); navegar(); } catch (err) { falha(err); }
  });
  const pelaPortaria = tem('portaria') && r.criado_por !== estado.usuario.id;
  $('#rom-concluir')?.addEventListener('click', async () => {
    const x = await modal(`<form><h2>Encerrar o romaneio ${esc(r.numero)}</h2>
      <p class="muted">Anexe a 1ª via (via da portaria) assinada, em imagem ou PDF${r.status === 'aguardando_retorno' ? ', com o controle de retorno preenchido' : ''}. Após o anexo, o romaneio é encerrado.</p>
      <div class="form">${pelaPortaria ? '<label class="campo largo">Porteiro responsável (nome completo) *<input name="porteiro" required maxlength="120" autocomplete="off"></label>' : ''}
        <label class="campo largo">Via da portaria assinada *<input type="file" name="arquivos" multiple accept="application/pdf,image/*" required></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Anexar e encerrar</button></div></form>`,
      { validar: d => pelaPortaria && String(d.porteiro || '').trim().split(/\s+/).length < 2 ? 'Informe o nome completo do porteiro responsável.' : !d.arquivos?.length ? 'Anexe a via da portaria assinada.' : null });
    if (!x) return;
    try { await anexar(x.arquivos); await api.rpc('romaneio_concluir', { p_id: id, p_porteiro: pelaPortaria ? x.porteiro : null }); aviso(`Romaneio ${r.numero} encerrado.`); navegar(); } catch (err) { falha(err); }
  });
  $('#rom-cancelar')?.addEventListener('click', async () => {
    const m = await confirmar(`Cancelar o romaneio ${r.numero}? Informe o motivo: fica registrado.`, { comMotivo: true, botao: 'Cancelar romaneio' });
    if (!m) return;
    try { await api.rpc('romaneio_cancelar', { p_id: id, p_motivo: m.motivo || m }); aviso('Romaneio cancelado.'); navegar(); } catch (err) { falha(err); }
  });
});

// ---------- PDF no papel timbrado, em duas vias ----------
async function pdfRomaneio(r) {
  const E = (await empresasL().catch(() => []))[0] || {};
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const IMG = await imagensTimbrado(false);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
  const ML = 20, MR = 190, LW = MR - ML, TOPO = 40, BASE = 268;
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], ouro: [221, 169, 54], verde: [0, 104, 74], borda: [201, 211, 207], zebra: [242, 245, 244] };
  const it = itensRom(r);
  const espacado = (t, x, y, esp, dir = false) => { let w = [...t].reduce((a, ch) => a + doc.getTextWidth(ch) + esp, 0) - esp, px = dir ? x - w : x; for (const ch of t) { doc.text(ch, px, y); px += doc.getTextWidth(ch) + esp; } return w; };
  const caixa = (x, y, w, h) => { doc.setDrawColor(...C.borda); doc.setLineWidth(0.25); doc.rect(x, y, w, h); };
  const rotulo = (t, x, y) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.setTextColor(...C.cinza); espacado(t.toUpperCase(), x, y, 0.35); };
  const valor = (t, x, y, w, max = 1) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...C.texto); doc.text(doc.splitTextToSize(String(t || ''), w).slice(0, max), x, y); };
  const marca = (x, y, on, t) => { doc.setDrawColor(...C.ouro); doc.setLineWidth(0.3); doc.rect(x, y - 2.5, 2.8, 2.8);
    if (on) { doc.setDrawColor(...C.verde); doc.setLineWidth(0.5); doc.line(x + 0.5, y - 1.1, x + 1.2, y - 0.2); doc.line(x + 1.2, y - 0.2, x + 2.4, y - 2.1); }
    doc.setFont('helvetica', on ? 'bold' : 'normal'); doc.setFontSize(8); doc.setTextColor(...C.texto); doc.text(t, x + 4, y); return x + 4 + doc.getTextWidth(t) + 5; };
  const linhaCampos = (y, h, cols) => { let x = ML; cols.forEach(c => { caixa(x, y, c.w, h); rotulo(c.r, x + 2, y + 3.6); if (c.fn) c.fn(x + 2, y + 8, c.w - 4); else valor(c.v, x + 2, y + 8, c.w - 4, h > 11 ? 2 : 1); x += c.w; }); return y + h; };
  const secao = (t, y, nota) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.setTextColor(...C.ouro); const w = espacado(t.toUpperCase(), ML, y, 0.9);
    if (nota) { doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...C.cinza); doc.text('|  ' + nota, ML + w + 2.5, y); } return y + 2.5; };
  let y, usada = false, viaAtual = '';
  const molduradas = new Set();
  const moldura = via => { const pg = doc.getCurrentPageInfo().pageNumber; if (molduradas.has(pg)) return; molduradas.add(pg); molduraTimbrado(doc, E, IMG);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...C.ouro); espacado('CONTROLE DE PORTARIA', MR, 36, 1.5, true);
    doc.setFontSize(7.5); doc.setTextColor(...C.verde); doc.text(via.toUpperCase(), ML, 36); };
  const novaPagina = via => { if (usada) doc.addPage(); usada = true; moldura(via); y = TOPO + 4; };
  const garante = (h, via) => { if (y + h > BASE) { novaPagina(via + ' (continuação)'); } };

  for (const via of VIAS_ROM) {
    viaAtual = via; novaPagina(via);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...C.texto); doc.text('ROMANEIO DE ENTRADA E SAÍDA DE MATERIAIS', ML, y);
    doc.setTextColor(...C.verde); doc.text(r.numero || '', MR, y, { align: 'right' });
    y += 4.5; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.cinza);
    doc.text('Registro de movimentação de materiais na portaria da base, com ciência dos responsáveis e controle de retorno.', ML, y);
    y += 2; doc.setDrawColor(213, 221, 218); doc.line(ML, y, MR, y); y += 5;

    y = secao('Identificação', y);
    y = linhaCampos(y, 10, [{ r: 'Nº do romaneio', v: r.numero, w: 42 }, { r: 'Data de emissão', v: dataBR(r.data_emissao), w: 42 },
      { r: 'Movimentação', w: LW - 84, fn: (x, yy) => { x = marca(x, yy, r.movimentacao === 'saida', 'Saída'); marca(x, yy, r.movimentacao === 'entrada', 'Entrada'); } }]);
    const espec = r.finalidade === 'outra' && r.finalidade_outra ? r.finalidade_outra : '';
    y = linhaCampos(y, espec ? 14 : 10, [{ r: 'Finalidade', w: LW, fn: (x, yy, w) => { FIN_ROM.forEach(([k, t]) => { x = marca(x, yy, r.finalidade === k, t); });
      if (espec) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...C.cinza); doc.text('Especificação: ', ML + 2, yy + 4.2);
        const xx = ML + 2 + doc.getTextWidth('Especificação: '); doc.setTextColor(...C.texto); doc.text(doc.splitTextToSize(espec, ML + LW - 2 - xx)[0], xx, yy + 4.2); } } }]);
    y += 4;
    y = secao('Movimentação', y);
    y = linhaCampos(y, 10, [{ r: 'Remetente (empresa ou setor)', v: r.remetente, w: 70 }, { r: 'Destinatário (empresa ou setor)', v: r.destinatario, w: LW - 70 }]);
    y = linhaCampos(y, 10, [{ r: 'Responsável pela solicitação', v: r.responsavel_solicitacao, w: 70 }, { r: 'Endereço de destino', v: r.endereco_destino, w: LW - 70 }]);
    y = linhaCampos(y, 10, [{ r: 'Portador (nome completo)', v: r.portador_nome, w: 70 }, { r: 'Documento (CPF ou RG)', v: r.portador_documento, w: 40 }, { r: 'Empresa', v: r.portador_empresa, w: 30 }, { r: 'Placa ou frota', v: r.placa_frota, w: LW - 140 }]);
    y += 4;
    y = secao('Relação de materiais', y, 'Informar patrimônio ou número de série quando houver');
    const corpo = it.map((i, k) => [String(k + 1).padStart(2, '0'), i.codigo || '', i.descricao || '', qtdRom(i.qtd), i.unid || '', i.retorna ? 'Sim' : 'Não', i.retorno_previsto ? dataBR(i.retorno_previsto) : '']);
    for (let k = corpo.length; k < 10; k++) corpo.push([String(k + 1).padStart(2, '0'), '', '', '', '', '', '']);
    doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 4, bottom: 297 - BASE }, head: [['Nº', 'Código / patrimônio', 'Descrição do material', 'Qtd.', 'Unid.', 'Retorna?', 'Retorno previsto']], body: corpo,
      theme: 'grid', styles: { font: 'helvetica', fontSize: 8, textColor: C.texto, lineColor: C.borda, lineWidth: 0.2, cellPadding: { top: 1.3, bottom: 1.3, left: 1.6, right: 1.6 }, minCellHeight: 5.6, valign: 'middle' },
      headStyles: { fillColor: C.verde, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 6.8, halign: 'center' }, alternateRowStyles: { fillColor: C.zebra },
      columnStyles: { 0: { cellWidth: 9, halign: 'center', textColor: C.cinza }, 1: { cellWidth: 28 }, 2: { cellWidth: 'auto' }, 3: { cellWidth: 13, halign: 'right' }, 4: { cellWidth: 12, halign: 'center' }, 5: { cellWidth: 17, halign: 'center' }, 6: { cellWidth: 22, halign: 'center' } },
      willDrawPage: () => moldura(viaAtual + ' (continuação)') });
    y = doc.lastAutoTable.finalY + 3.2;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...C.cinza);
    doc.text('Unidades: un (unidade), pç (peça), kg (quilograma), m (metro), L (litro), cx (caixa), jg (jogo).', ML, y); y += 4.5;

    garante(17, via); y = secao('Observações', y);
    caixa(ML, y, LW, 10); valor(r.observacoes || '', ML + 2, y + 4.3, LW - 4, 2); y += 13.5;

    garante(28, via); y = secao('Autorização e ciência', y);
    const aw = LW / 3;
    [['Gestor responsável pela liberação', 'Nome legível e setor'], ['Portaria', 'Nome legível'], ['Portador', 'Nome legível e setor']].forEach(([t, s], k) => {
      const x = ML + k * aw; caixa(x, y, aw, 22.5); doc.setDrawColor(...C.cinza); doc.setLineWidth(0.2); doc.line(x + 6, y + 10, x + aw - 6, y + 10);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...C.texto); doc.text(t, x + aw / 2, y + 13.3, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...C.cinza); doc.text(s, x + aw / 2, y + 16.5, { align: 'center' });
      doc.text('Data: ___/___/_____   Hora: ___:___', x + aw / 2, y + 20.2, { align: 'center' }); });
    y += 26.5;

    garante(26, via); y = secao('Controle de retorno', y, 'Preenchimento pela portaria');
    y = linhaCampos(y, 10, [{ r: 'Data e hora do retorno', v: '___/___/_____   ___:___', w: 42 }, { r: 'Conferido por', v: '', w: 42 },
      { r: 'Situação do retorno', w: LW - 84, fn: (x, yy) => { ['Completo', 'Parcial', 'Com avaria', 'Não retornou'].forEach(t => { x = marca(x, yy, false, t); }); } }]);
    y = linhaCampos(y, 10, [{ r: 'Divergências encontradas e providências', v: '', w: LW }]);
    y += 4;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...C.cinza);
    doc.text(doc.splitTextToSize('Emissão em duas vias: 1ª via – Portaria (registra o retorno e é anexada ao sistema para o encerramento)  ·  2ª via – Portador. Materiais com retorno previsto e não devolvidos na data devem ser comunicados ao responsável pela liberação.', LW), ML, y);
  }
  paginarTimbrado(doc, false);
  doc.save(`Romaneio ${r.numero}.pdf`);
}
