// Verbo Gestão — Fornecedores e Clientes (CNPJ/CPF com busca automática, endereço, dados bancários, boleto e prazo)
'use strict';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const CATEG_FORN = ['Posto de combustível', 'Oficina / mecânica', 'Peças', 'Pneus', 'Borracharia', 'Loja / material', 'Prestador de serviço', 'Transportadora / agregado',
  'Aluguel / imóvel', 'Locação de equipamentos', 'Concessionária (energia, água, internet)', 'Hotel / alimentação', 'EPI / segurança', 'Contabilidade / jurídico', 'Outro'];
const CATEG_CLI = ['Indústria', 'Agronegócio / florestal', 'Comércio', 'Transportadora', 'Pessoa física', 'Outro'];
const TIPOS_PIX = ['CNPJ', 'CPF', 'E-mail', 'Telefone', 'Chave aleatória'];
const PARC = {
  fornecedores: { titulo: 'Fornecedores', um: 'fornecedor', nome: 'razao_social', categorias: CATEG_FORN, boleto: 'Emite boleto',
    edita: () => tem('administrador', 'financeiro', 'comprador') },
  clientes: { titulo: 'Clientes', um: 'cliente', nome: 'nome', categorias: CATEG_CLI, boleto: 'Cobrança por boleto (a empresa emite)',
    edita: () => tem('administrador', 'financeiro', 'operacao') },
};

// ---------- Vínculos comerciais: cada forma de prestação de serviço com o cliente/fornecedor tem a sua regra de fechamento e cobrança ----------
const VINC_MOD = { frete_viagem: 'Frete por viagem', contrato_fixo: 'Contrato com valor fixo mensal', diaria: 'Diária (valor por dia trabalhado)', sob_demanda: 'Serviço sob demanda (por atendimento)' };
const VINC_FIXO = m => m === 'contrato_fixo' || m === 'diaria';
const VINC_FECH = { diario: 'Diário', semanal: 'Semanal', quinzenal: 'Quinzenal', mensal: 'Mensal', por_servico: 'A cada serviço prestado' };
const VINC_CONTA = { fechamento: 'Uma conta por fechamento', documento: 'Uma conta por documento (CT-e, nota ou OS)' };
const VINC_BASE = { entrega: 'dias após a entrega / execução', fechamento: 'dias após o fechamento', dia_fixo: 'dia fixo do mês' };
const vincEdita = () => tem('administrador', 'financeiro');
const vincPrazo = v => v.prazo_base === 'dia_fixo' ? (v.dia_vencimento ? `Todo dia ${v.dia_vencimento}` : '—') : v.prazo_dias != null ? `${v.prazo_dias} ${VINC_BASE[v.prazo_base]}` : '—';
async function vincRender(tabela, x) {
  const box = $('#vinc-box'); if (!box) return;
  const col = tabela === 'clientes' ? 'cliente_id' : 'fornecedor_id';
  const vs = await api.listar('vinculos_comerciais', `${col}=eq.${x.id}&order=ativo.desc,padrao.desc,criado_em`).catch(() => []);
  const recs = tabela === 'fornecedores' && vs.length ? await api.listar('contas_recorrentes', `vinculo_id=in.(${vs.map(v => v.id).join(',')})&select=id,vinculo_id,tipo,dias_semana,responsavel_id,ativo,encerrado_em`).catch(() => []) : [];
  const REC = Object.fromEntries(recs.map(r => [r.vinculo_id, r]));
  box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><h2 style="margin:0">Vínculos comerciais</h2>${vincEdita() ? '<button class="btn prim" id="vinc-novo">+ Novo vínculo</button>' : ''}</div>
    <p class="muted" style="margin:6px 0 10px">Cada forma de prestação de serviço tem a sua regra: como é fechada, como gera a conta e o prazo. Ex.: um contrato de locação com valor fixo mensal e, com o mesmo fornecedor, atendimentos de SOS pagos por serviço.</p>
    ${vs.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Vínculo</th><th>Modalidade</th><th>Fechamento</th><th>Conta gerada</th><th>Prazo</th><th>Vigência</th><th>Situação</th></tr></thead><tbody>
      ${vs.map(v => `<tr${vincEdita() ? ` class="clicavel" data-vinc="${v.id}"` : ''}><td data-r="Vínculo"><b>${esc(v.descricao)}</b> <span class="muted">${esc(v.numero || '')}</span>${v.padrao ? ' <span class="tag azul">Padrão</span>' : ''}${REC[v.id] ? ' <a class="tag" href="#/financeiro/pagar?aba=fixas" onclick="event.stopPropagation()">Conta fixa</a>' : ''}${v.observacoes ? `<div class="muted" style="font-size:12px">${esc(v.observacoes)}</div>` : ''}</td>
        <td data-r="Modalidade">${esc(VINC_MOD[v.modalidade])}${v.valor_fixo ? `<div class="muted">${brl(v.valor_fixo)} ${v.modalidade === 'diaria' ? 'por dia' : 'por mês'}${REC[v.id]?.dias_semana?.length ? ' · ' + REC[v.id].dias_semana.map(d => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d]).join(', ') : ''}</div>` : ''}</td><td data-r="Fechamento">${esc(VINC_FECH[v.fechamento])}</td>
        <td data-r="Conta gerada">${esc(VINC_CONTA[v.gera_conta])}</td><td data-r="Prazo">${esc(vincPrazo(v))}</td>
        <td data-r="Vigência">${v.inicio ? dataBR(v.inicio) : 'Desde o início'}${v.fim ? ' a ' + dataBR(v.fim) : ''}</td><td data-r="Situação">${v.ativo ? '<span class="tag verde">Ativo</span>' : '<span class="tag">Inativo</span>'}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="vazio">Nenhum vínculo cadastrado.${tabela === 'clientes' ? ' Sem vínculo, o fechamento de viagens segue o padrão quinzenal com uma conta por fechamento.' : ''}</div>`}`;
  $('#vinc-novo')?.addEventListener('click', () => vincForm(tabela, x));
  $$('[data-vinc]', box).forEach(tr => tr.onclick = () => vincForm(tabela, x, vs.find(v => v.id === tr.dataset.vinc), REC[tr.dataset.vinc]));
}
async function vincForm(tabela, x, v = null, rec = null) {
  const forn = tabela === 'fornecedores', ccs = forn ? await centros().catch(() => []) : [], us = forn ? (await usuarios().catch(() => [])).filter(u => u.ativo) : [];
  const op = (o, sel) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const r = await modal(`<form><h2>${v ? 'Editar vínculo ' + esc(v.numero || '') : 'Novo vínculo comercial'}</h2><p class="muted">${esc(x[PARC[tabela].nome])}</p><div class="form">
    <label class="campo largo">Serviço prestado<input name="descricao" required value="${esc(v?.descricao || '')}" placeholder="Ex.: Transporte de madeira – frete por viagem; Locação de veículo com compressor; Atendimento de SOS"></label>
    <label class="campo">Modalidade<select name="modalidade">${op(VINC_MOD, v?.modalidade || (tabela === 'clientes' ? 'frete_viagem' : 'sob_demanda'))}</select></label>
    <label class="campo">Fechamento<select name="fechamento">${op(VINC_FECH, v?.fechamento || 'mensal')}</select></label>
    <label class="campo">Conta gerada<select name="gera_conta">${op(VINC_CONTA, v?.gera_conta || 'fechamento')}</select></label>
    <label class="campo">Vencimento contado a partir de<select name="prazo_base">${op({ entrega: 'Data da entrega / execução', fechamento: 'Data do fechamento', dia_fixo: 'Dia fixo do mês' }, v?.prazo_base || 'fechamento')}</select></label>
    <label class="campo">Prazo (dias)<input type="number" name="prazo_dias" min="0" max="180" value="${v?.prazo_dias ?? ''}"></label>
    <label class="campo">Dia fixo de vencimento<input type="number" name="dia_vencimento" min="1" max="31" value="${v?.dia_vencimento ?? ''}"></label>
    <label class="campo"><span id="vc-lbl-valor">Valor fixo mensal (contrato)</span><input type="number" step="0.01" min="0" name="valor_fixo" value="${v?.valor_fixo ?? ''}"></label>
    ${forn ? `<label class="campo vc-fixo">Centro de custo<select name="centro_custo_id">${opcoes(ccs.filter(c => c.ativo || c.id === v?.centro_custo_id), null, c => c.nome, v?.centro_custo_id || null, 'Selecione…')}</select></label>
    <div class="largo vc-dia"><div class="muted" style="margin-bottom:4px">Dias de trabalho (deixe todos desmarcados se for todos os dias)</div><div class="chips">
      ${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((n, i) => `<label class="chip"><input type="checkbox" name="dow_${i}" ${rec?.dias_semana?.includes(i) ? 'checked' : ''}> ${n}</label>`).join('')}</div></div>
    <label class="campo vc-dia">Quem confere os dias no fechamento<select name="resp"><option value="">Financeiro</option>${us.map(u => `<option value="${u.id}" ${u.id === rec?.responsavel_id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>
    <p class="largo muted vc-fixo" style="margin:0">Contrato fixo e diária geram as contas sozinhos em <b>Contas a pagar › Contas fixas</b> (vencimento no dia fixo). Para encerrar, informe o fim da vigência ou desmarque "Ativo": as contas dos meses seguintes são canceladas.</p>` : ''}
    <label class="campo">Início da vigência<input type="date" name="inicio" value="${v?.inicio || ''}"></label>
    <label class="campo">Fim da vigência<input type="date" name="fim" value="${v?.fim || ''}"></label>
    <label class="campo largo">Observações<textarea name="observacoes" rows="2">${esc(v?.observacoes || '')}</textarea></label>
    <label class="campo"><span><input type="checkbox" name="padrao" ${v?.padrao ? 'checked' : ''}> Vínculo padrão</span></label>
    ${v ? `<label class="campo"><span><input type="checkbox" name="ativo" ${v.ativo ? 'checked' : ''}> Ativo</span></label>` : ''}</div>
    <p class="muted">O vínculo padrão de frete define o fechamento de viagens do cliente. Alterações valem para os próximos fechamentos; os já abertos mantêm a regra com que foram criados.</p>
    <div class="rodape"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn prim">Salvar</button></div></form>`,
    { aoAbrir: fundo => { const f = $('form', fundo), sync = () => { const m = f.modalidade.value, fx = forn && VINC_FIXO(m);
        $$('.vc-fixo', f).forEach(el => (el.hidden = !fx)); $$('.vc-dia', f).forEach(el => (el.hidden = !(forn && m === 'diaria')));
        $('#vc-lbl-valor', f).textContent = m === 'diaria' ? 'Valor da diária' : 'Valor fixo mensal (contrato)';
        if (fx) { f.fechamento.value = 'mensal'; f.gera_conta.value = 'fechamento'; f.prazo_base.value = 'dia_fixo'; } };
      f.modalidade.addEventListener('change', sync); sync(); },
      validar: d => forn && VINC_FIXO(d.modalidade) && (!d.valor_fixo || !d.dia_vencimento) ? 'Contrato fixo ou diária: informe o valor e o dia fixo de vencimento.' : d.prazo_base === 'dia_fixo' ? (!d.dia_vencimento ? 'Informe o dia fixo de vencimento.' : null) : d.prazo_dias === '' ? 'Informe o prazo em dias.' : d.modalidade === 'contrato_fixo' && !d.valor_fixo ? 'Informe o valor fixo mensal do contrato.' : d.fim && d.inicio && d.fim < d.inicio ? 'O fim da vigência é antes do início.' : null });
  if (!r) return;
  const num = k => r[k] === '' ? null : Number(r[k]);
  const dados = { descricao: r.descricao, modalidade: r.modalidade, fechamento: r.fechamento, gera_conta: r.gera_conta, prazo_base: r.prazo_base, prazo_dias: num('prazo_dias'), dia_vencimento: num('dia_vencimento'),
    valor_fixo: num('valor_fixo'), inicio: r.inicio || null, fim: r.fim || null, observacoes: r.observacoes || null, padrao: !!r.padrao };
  if (v) dados.ativo = !!r.ativo;
  try {
    if (forn && VINC_FIXO(r.modalidade)) {   // contrato fixo / diária: a conta fixa é a fonte (gera as contas a pagar) e mantém o vínculo atualizado
      const enc = v && !r.ativo;
      const res = await api.rpc('salvar_conta_fixa', { p_fornecedor: x.id, p_dados: enc ? { cobranca: 'variavel', recorrente_id: rec?.id || null, fim: r.fim || null, motivo: 'Vínculo encerrado' }
        : { cobranca: r.modalidade === 'diaria' ? 'diaria' : 'fixa_mensal', ...(rec ? { recorrente_id: rec.id } : { novo: true }), descricao: r.descricao, valor: Number(r.valor_fixo), dia: Number(r.dia_vencimento),
            inicio: r.inicio || null, fim: r.fim || null, centro_custo_id: r.centro_custo_id || null, conta_id: x.conta_padrao_id || null,
            dias_semana: r.modalidade === 'diaria' ? [0, 1, 2, 3, 4, 5, 6].filter(i => r['dow_' + i]) : [], responsavel_id: r.resp || null } });
      const vid = (await api.um('contas_recorrentes', `id=eq.${res.id || rec?.id}&select=vinculo_id`).catch(() => null))?.vinculo_id;
      if (vid) await api.alterar('vinculos_comerciais', `id=eq.${vid}`, { observacoes: r.observacoes || null, padrao: !!r.padrao, ...(enc ? { ativo: false } : {}) });
      aviso(enc ? 'Contrato encerrado: as contas dos meses seguintes foram canceladas.' : 'Vínculo salvo e contas fixas atualizadas.'); return vincRender(tabela, x);
    }
    if (v) await api.alterar('vinculos_comerciais', `id=eq.${v.id}`, dados);
    else await api.inserir('vinculos_comerciais', { ...dados, parte: tabela === 'clientes' ? 'cliente' : 'fornecedor', [tabela === 'clientes' ? 'cliente_id' : 'fornecedor_id']: x.id });
    aviso('Vínculo salvo.'); vincRender(tabela, x);
  } catch (err) { falha(err); }
}

function cnpjValido(c) {
  c = soDigitos(c);
  if (c.length !== 14 || /^(\d)\1+$/.test(c)) return false;
  const dv = n => { const w = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = w.reduce((s, p, i) => s + Number(c[i]) * p, 0) % 11; return r < 2 ? 0 : 11 - r; };
  return dv(12) === Number(c[12]) && dv(13) === Number(c[13]);
}
const fmtCNPJ = c => { c = soDigitos(c); return c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c; };
const fmtDoc = d => { d = soDigitos(d); return d.length === 14 ? fmtCNPJ(d) : d.length === 11 ? fmtCPF(d) : d; };
const fmtCEP = c => { c = soDigitos(c); return c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c; };
function mascaraDoc(v) {
  const d = soDigitos(v).slice(0, 14);
  if (d.length <= 11) return d.length > 9 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d.length > 6 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}` : d.length > 3 ? `${d.slice(0, 3)}.${d.slice(3)}` : d;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}${d.length > 12 ? '-' + d.slice(12) : ''}`;
}

// Consulta pública da Receita (BrasilAPI) e dos Correios (ViaCEP)
// Consulta de CNPJ: tenta várias bases públicas da Receita, uma depois da outra (se uma estiver fora do ar ou limitar, vai para a próxima).
// Todas são devolvidas no mesmo formato (o da BrasilAPI).
async function _getJSON(url, ms = 8000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (r.status === 404) return { _404: true }; if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const _FONTES_CNPJ = [
  ['BrasilAPI', d => _getJSON('https://brasilapi.com.br/api/cnpj/v1/' + d), j => j],
  ['Minha Receita', d => _getJSON('https://minhareceita.org/' + d), j => j],
  ['CNPJ.ws', d => _getJSON('https://publica.cnpj.ws/cnpj/' + d), j => { const e = j.estabelecimento || {};
    return { razao_social: j.razao_social, nome_fantasia: e.nome_fantasia, email: e.email, ddd_telefone_1: (e.ddd1 || '') + (e.telefone1 || ''), ddd_telefone_2: (e.ddd2 || '') + (e.telefone2 || ''),
      cep: e.cep, descricao_tipo_de_logradouro: e.tipo_logradouro, logradouro: e.logradouro, numero: e.numero, complemento: e.complemento, bairro: e.bairro,
      municipio: e.cidade?.nome, uf: e.estado?.sigla, descricao_situacao_cadastral: (e.situacao_cadastral || '').toUpperCase(), cnae_fiscal_descricao: e.atividade_principal?.descricao, _fonte: 'CNPJ.ws' }; }],
  ['CNPJá', d => _getJSON('https://open.cnpja.com/office/' + d), j => { const a = j.address || {}, f = (j.phones || [])[0], f2 = (j.phones || [])[1];
    return { razao_social: j.company?.name, nome_fantasia: j.alias, email: (j.emails || [])[0]?.address, ddd_telefone_1: f ? f.area + f.number : '', ddd_telefone_2: f2 ? f2.area + f2.number : '',
      cep: a.zip, logradouro: a.street, numero: a.number, complemento: a.details, bairro: a.district, municipio: a.city, uf: a.state,
      descricao_situacao_cadastral: (j.status?.text || '').toUpperCase(), cnae_fiscal_descricao: j.mainActivity?.text, _fonte: 'CNPJá' }; }],
];
async function consultarCNPJ(cnpj) {
  const d = soDigitos(cnpj); let naoAchou = 0;
  for (const [nome, buscar, converter] of _FONTES_CNPJ) {
    try { const j = await buscar(d); if (j?._404) { naoAchou++; continue; } const r = converter(j); if (r?.razao_social) return { _fonte: nome, ...r }; }
    catch { /* fora do ar ou limite de consultas: tenta a próxima */ }
  }
  throw new Error(naoAchou ? 'CNPJ não encontrado nas bases da Receita (confira os números; se a empresa é muito nova, pode ainda não constar). Preencha manualmente.'
                           : 'As consultas de CNPJ não responderam agora (estão fora do ar ou sem internet). Preencha manualmente ou tente de novo em alguns minutos.');
}
async function consultarCEP(cep) {
  const r = await fetch(`https://viacep.com.br/ws/${soDigitos(cep)}/json/`);
  const j = await r.json();
  if (j.erro) throw new Error('CEP não encontrado.');
  return j;
}
let _bancos = null;
async function listaBancos() {
  if (_bancos) return _bancos;
  try { _bancos = (await fetch('https://brasilapi.com.br/api/banks/v1').then(r => r.json())).filter(b => b.code).sort((a, b) => a.code - b.code); }
  catch { _bancos = []; }
  return _bancos;
}
const nomeBanco = (cod, bancos) => { const b = (bancos || _bancos || []).find(x => String(x.code) === String(cod).replace(/^0+/, '')); return b ? `${String(b.code).padStart(3, '0')} · ${b.name}` : cod; };

// Texto dos dados para pagamento (usado na conta a pagar)
function dadosPagamento(p) {
  if (!p) return '';
  const contas = Array.isArray(p.dados_bancarios) ? p.dados_bancarios : [];
  const c = contas.find(x => x.principal) || contas[0];
  const linhas = [];
  if (p.boleto) linhas.push('Emite boleto');
  if (c?.pix_chave) linhas.push(`Pix (${c.pix_tipo || 'chave'}): ${c.pix_chave}`);
  if (c?.banco || c?.conta) linhas.push([c.banco && nomeBanco(c.banco), c.agencia && `Ag. ${c.agencia}`, c.conta && `${c.tipo_conta || 'Conta'} ${c.conta}`, c.titular && `Titular: ${c.titular}`].filter(Boolean).join(' · '));
  if (!linhas.length && p.chave_pix) linhas.push('Pix: ' + p.chave_pix);
  return linhas.join('\n');
}

// ---------- Lista ----------
function rotasParceiros(tabela) {
  const P = PARC[tabela];
  rota('/cadastros/' + tabela, async tela => {
    const inativos = estado.params.get('inativos') === '1';
    const busca = (estado.params.get('q') || '').toLowerCase();
    let ls = await api.listar(tabela, `select=*&order=${P.nome}${inativos ? '' : '&ativo=eq.true'}`);
    if (busca) ls = ls.filter(x => casaBusca([x[P.nome], x.nome_fantasia, x.cidade, (x.categorias || []).join(' '), x.documento].join(' '), busca));
    tela.innerHTML = `
      <div class="topo"><div><h1>${P.titulo}</h1><p class="sub">${ls.length} cadastro(s)</p></div>
        <div class="acoes"><a class="btn" href="#/cadastros/${tabela}${inativos ? '' : '?inativos=1'}">${inativos ? 'Ocultar inativos' : 'Mostrar inativos'}</a>
        <button type="button" class="btn" id="parcXls" title="Excel com todos os dados do cadastro, todas as contas bancárias e chaves Pix (respeita a busca e o filtro de inativos)">⬇ Excel completo</button><button type="button" class="btn" id="parcPdf">⬇ PDF da tela</button>
        ${P.edita() ? `<a class="btn prim" href="#/cadastros/${tabela}/novo">+ Novo ${P.um}</a>` : ''}</div></div>
      <form class="filtros" id="filtros"><input name="q" value="${esc(estado.params.get('q') || '')}" placeholder="Buscar por nome, CNPJ/CPF, cidade ou categoria" style="min-width:280px"><button class="btn">Buscar</button></form>
      <div class="cartao">${ls.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Razão social / nome</th><th>CNPJ / CPF</th><th>Cidade</th><th>Pagamento</th><th></th></tr></thead><tbody>
        ${ls.map(x => `<tr class="clicavel" onclick="location.hash='#/cadastros/${tabela}/ver/${x.id}'">
          <td data-r="Nome"><b>${esc(x[P.nome])}</b>${x.nome_fantasia ? `<div class="muted">${esc(x.nome_fantasia)}</div>` : ''}${(x.categorias || []).length ? `<div class="muted">${esc(x.categorias.join(', '))}</div>` : ''}</td>
          <td data-r="CNPJ / CPF" class="nowrap">${esc(fmtDoc(x.documento) || '—')}</td>
          <td data-r="Cidade">${esc([x.cidade, x.uf].filter(Boolean).join('/') || '—')}</td>
          <td data-r="Pagamento">${x.cobranca === 'fixa_mensal' ? '<span class="tag amarelo">Fixo mensal</span> ' : x.cobranca === 'diaria' ? '<span class="tag amarelo">Diária</span> ' : ''}${x.boleto ? '<span class="tag azul">Boleto</span> ' : ''}${x.prazo_faturamento_dias != null ? (x.prazo_faturamento_dias === 0 ? 'À vista' : `${x.prazo_faturamento_dias} dias`) : ''}${(x.dados_bancarios || []).some(c => c.pix_chave) ? ' <span class="tag">Pix</span>' : ''}</td>
          <td>${x.ativo ? '' : '<span class="tag">Inativo</span>'}${x.situacao_cadastral && x.situacao_cadastral !== 'ATIVA' ? ` <span class="tag vermelho">${esc(x.situacao_cadastral)}</span>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="vazio">Nenhum cadastro encontrado.</div>'}</div>`;
    $('#parcXls').onclick = e => ocupado(e.currentTarget, async () => { try { await parcExportar(tabela, ls); } catch (err) { falha(err); } });
    $('#parcPdf').onclick = e => ocupado(e.currentTarget, async () => { try { await exportarTelaPDF(tela); } catch (err) { falha(err); } });
    $('#filtros').onsubmit = e => { e.preventDefault(); const q = formDados(e.target).q;
      location.hash = `#/cadastros/${tabela}?${new URLSearchParams({ ...(q ? { q } : {}), ...(inativos ? { inativos: 1 } : {}) })}`; };
  });

  // ---------- Detalhe ----------
  rota(`/cadastros/${tabela}/ver/:id`, async (tela, id) => {
    const x = await api.um(tabela, `id=eq.${id}&select=*`);
    if (!x) { tela.innerHTML = '<div class="cartao vazio">Cadastro não encontrado.</div>'; return; }
    const bancos = await listaBancos();
    const cbs = x.dados_bancarios || [];
    const conta = x.conta_padrao_id ? (await contas()).find(c => c.id === x.conta_padrao_id) : null;
    const ctV = tabela === 'fornecedores' ? await api.um('contas_recorrentes', `fornecedor_id=eq.${id}&ativo=eq.true&order=criado_em.desc&limit=1`).catch(() => null) : null;
    const end = [x.logradouro, x.numero, x.complemento, x.bairro, [x.cidade, x.uf].filter(Boolean).join('/'), x.cep && 'CEP ' + fmtCEP(x.cep)].filter(Boolean).join(', ');
    tela.innerHTML = `
      <div class="topo"><div><h1>${esc(x[P.nome])}</h1><p class="sub">${esc(x.nome_fantasia || '')}${x.nome_fantasia ? ' · ' : ''}${esc(fmtDoc(x.documento) || 'sem CNPJ/CPF')}${x.ativo ? '' : ' · <span class="tag">Inativo</span>'}</p></div>
        <div class="acoes">${P.edita() ? `<a class="btn prim" href="#/cadastros/${tabela}/editar/${id}">Editar</a>` : ''}<a class="btn" href="#/cadastros/${tabela}">Voltar</a></div></div>
      ${x.situacao_cadastral && x.situacao_cadastral !== 'ATIVA' ? `<div class="cartao alerta-obs"><b>Situação na Receita: ${esc(x.situacao_cadastral)}</b> — confira antes de comprar ou pagar.</div>` : ''}
      <div class="cartao"><h2>Dados cadastrais</h2><div class="form">
        <div><div class="muted">Tipo</div><b>${x.tipo_pessoa === 'PF' ? 'Pessoa física (CPF)' : x.tipo_pessoa === 'PJ' ? 'Empresa (CNPJ)' : '—'}</b></div>
        <div><div class="muted">Inscrição estadual</div><b>${esc(x.inscricao_estadual || '—')}</b></div>
        <div><div class="muted">Contato</div><b>${esc(x.contato || '—')}</b></div>
        <div><div class="muted">Telefone</div><b>${esc([x.telefone, x.telefone2].filter(Boolean).map(fmtTel).join(' · ') || '—')}</b></div>
        <div><div class="muted">E-mail</div><b>${esc(x.email || '—')}</b></div>
        <div><div class="muted">Categorias</div><b>${esc((x.categorias || []).join(', ') || '—')}</b></div>
        <div class="largo"><div class="muted">Endereço</div><b>${esc(end || '—')}</b></div>
        ${x.atividade_principal ? `<div class="largo"><div class="muted">Atividade (Receita)</div>${esc(x.atividade_principal)}${x.consultado_em ? ` <span class="muted">· consultado em ${dataBR(x.consultado_em)}</span>` : ''}</div>` : ''}
      </div></div>
      <div class="cartao"><h2>Pagamento e faturamento</h2><div class="form">
        <div><div class="muted">${esc(P.boleto)}</div><b>${x.boleto ? 'Sim' : 'Não'}</b></div>
        ${tabela === 'fornecedores' ? `<div class="largo"><div class="muted">Cobrança</div><b>${ctV ? (ctV.tipo === 'diaria' ? `Diária: ${brl(ctV.valor)} por dia${ctV.dias_semana?.length ? ' (' + ctV.dias_semana.map(d => ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d]).join(', ') + ')' : ''}, fechamento mensal, vence todo dia ${ctV.dia_vencimento} do mês seguinte — ${esc(ctV.descricao)}` : `Valor fixo mensal: ${brl(ctV.valor)} todo dia ${ctV.dia_vencimento} — ${esc(ctV.descricao)}`) : 'Variável (cada despesa com seu valor)'}</b>
          ${ctV ? `<div class="muted">Desde ${dataBR(ctV.inicio)}${ctV.fim ? ' · até ' + dataBR(ctV.fim) : ' · sem data de término'} · <a href="#/financeiro/pagar?aba=fixas">ver contas fixas</a></div>` : ''}</div>` : ''}
        <div><div class="muted">Prazo de faturamento</div><b>${x.prazo_faturamento_dias == null ? '—' : x.prazo_faturamento_dias === 0 ? 'À vista' : x.prazo_faturamento_dias + ' dias'}</b></div>
        <div><div class="muted">Condição combinada</div><b>${esc(x.condicao_padrao || '—')}</b></div>
        ${tabela === 'fornecedores' ? `<div><div class="muted">Conta padrão do plano</div><b>${esc(conta ? conta.codigo + ' ' + conta.nome : '—')}</b></div>` : ''}
      </div>
      <h2 style="margin-top:16px">Dados bancários</h2>
      ${cbs.length ? `<ul class="lista-simples">${cbs.map(c => `<li style="flex-wrap:wrap"><span>${c.principal ? '<span class="tag verde">Principal</span> ' : ''}<b>${esc(nomeBanco(c.banco, bancos) || '—')}</b>
          ${c.agencia ? ` · Ag. ${esc(c.agencia)}` : ''}${c.conta ? ` · ${esc(c.tipo_conta || 'Conta')} ${esc(c.conta)}` : ''}
          ${c.titular ? `<br><span class="muted">Titular: ${esc(c.titular)}${c.titular_documento ? ' · ' + esc(fmtDoc(c.titular_documento)) : ''}</span>` : ''}</span>
          ${c.pix_chave ? `<span>Pix (${esc(c.pix_tipo || 'chave')}): <b class="mono">${esc(c.pix_chave)}</b></span>` : ''}</li>`).join('')}</ul>` : '<div class="vazio">Nenhuma conta cadastrada.</div>'}
      </div>
      <div class="cartao" id="vinc-box"><h2>Vínculos comerciais</h2><div class="muted">Carregando…</div></div>
      ${x.observacoes ? `<div class="cartao"><h2>Observações</h2><div style="white-space:pre-line">${esc(x.observacoes)}</div></div>` : ''}`;
    vincRender(tabela, x);
  });

  rota(`/cadastros/${tabela}/novo`, tela => formParceiro(tela, tabela));
  rota(`/cadastros/${tabela}/editar/:id`, async (tela, id) => formParceiro(tela, tabela, await api.um(tabela, `id=eq.${id}&select=*`)));
}

// ---------- Formulário ----------
async function formParceiro(tela, tabela, x = null) {
  const P = PARC[tabela];
  if (!P.edita()) { tela.innerHTML = '<div class="cartao vazio">Sem permissão para editar.</div>'; return; }
  const bancos = await listaBancos();
  const linhaConta = (c = {}, i = 0) => `<div class="cartao conta-banc" style="margin:8px 0;padding:12px"><div class="form">
      <label class="campo largo">Banco<input name="b_banco" list="lista-bancos" value="${esc(c.banco ? nomeBanco(c.banco, bancos) : '')}" placeholder="Digite o código ou o nome do banco"></label>
      <label class="campo">Agência<input name="b_agencia" value="${esc(c.agencia || '')}"></label>
      <label class="campo">Conta (com dígito)<input name="b_conta" value="${esc(c.conta || '')}"></label>
      <label class="campo">Tipo de conta<select name="b_tipo">${['Corrente', 'Poupança', 'Pagamento'].map(t => `<option ${t === c.tipo_conta ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Titular<input name="b_titular" value="${esc(c.titular || '')}" placeholder="Se for diferente do cadastro"></label>
      <label class="campo">CPF/CNPJ do titular<input name="b_titdoc" value="${esc(fmtDoc(c.titular_documento || ''))}"></label>
      <label class="campo">Tipo de chave Pix<select name="b_pixtipo"><option value=""></option>${TIPOS_PIX.map(t => `<option ${t === c.pix_tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo largo">Chave Pix<input name="b_pix" value="${esc(c.pix_chave || '')}"></label>
      <label class="opcao"><input type="radio" name="b_principal" value="${i}" ${c.principal ? 'checked' : ''}> <span>Conta principal</span></label>
      <div style="text-align:right"><button type="button" class="btn peq perigo rem-conta">Remover conta</button></div></div></div>`;
  const contasIni = (x?.dados_bancarios || []).length ? x.dados_bancarios : [{ principal: true }];
  const ct = tabela === 'fornecedores' && x ? await api.um('contas_recorrentes', `fornecedor_id=eq.${x.id}&ativo=eq.true&order=criado_em.desc&limit=1`).catch(() => null) : null;
  const ccsP = tabela === 'fornecedores' ? await centros().catch(() => []) : [];
  const usP = tabela === 'fornecedores' ? (await usuarios().catch(() => [])).filter(u => u.ativo) : [];
  const cats = x?.categorias || [];
  tela.innerHTML = `
    <div class="topo"><div><h1>${x ? 'Editar ' + P.um : 'Novo ' + P.um}</h1><p class="sub">Digite o CNPJ: os dados da Receita são preenchidos sozinhos e você pode alterar o que quiser. Para pessoa física, use o CPF (dados de CPF não são públicos, preencha à mão).</p></div></div>
    <datalist id="lista-bancos">${bancos.map(b => `<option value="${String(b.code).padStart(3, '0')} · ${esc(b.name)}">`).join('')}</datalist>
    <form id="f-parc">
      <div class="cartao"><h2>Identificação</h2><div class="form">
        <label class="campo">CNPJ ou CPF<input name="documento" value="${esc(fmtDoc(x?.documento || ''))}" inputmode="numeric" placeholder="00.000.000/0000-00 ou 000.000.000-00"></label>
        <div class="campo" style="justify-content:flex-end"><button type="button" class="btn" id="buscar-doc">Buscar na Receita</button></div>
        <div class="largo muted" id="doc-msg"></div>
        <label class="campo largo"><span><span id="rot-nome">${x?.tipo_pessoa === 'PF' ? 'Nome completo' : 'Razão social'}</span> *</span><input name="nome" required value="${esc(x?.[P.nome] || '')}"></label>
        <label class="campo largo">Nome fantasia<input name="nome_fantasia" value="${esc(x?.nome_fantasia || '')}"></label>
        <label class="campo">Inscrição estadual<input name="inscricao_estadual" value="${esc(x?.inscricao_estadual || '')}" placeholder="ou ISENTO"></label>
        <label class="campo">Situação na Receita<input name="situacao_cadastral" value="${esc(x?.situacao_cadastral || '')}" readonly></label>
        <div class="largo"><div class="muted" style="margin-bottom:4px">Categorias</div><div class="chips">${P.categorias.map(c => { const extra = c === 'Outro' ? cats.filter(x => !P.categorias.includes(x)) : [];
          return `<label class="chip"><input type="checkbox" name="cat_${esc(c)}" ${cats.includes(c) || extra.length ? 'checked' : ''} ${extra.length ? `data-valor="${esc(extra.join(', '))}"` : ''}> ${esc(c)}</label>`; }).join('')}</div></div>
        ${tabela === 'fornecedores' ? `<label class="check largo" style="padding:8px 10px;border:1px solid var(--borda, #D7DBDE);border-radius:8px"><input type="checkbox" name="referencia_comercial" ${x?.referencia_comercial ? 'checked' : ''}> Usar como <b>referência comercial</b> da Verbo (aparece em Financeiro › Ficha cadastral e referências)</label>` : ''}
        ${tabela === 'fornecedores' ? `<div class="largo form" id="box-posto" style="padding:10px;border-left:4px solid var(--ouro);background:var(--cinza-claro);border-radius:8px">
          <label class="check largo"><input type="checkbox" name="app_motorista" ${x?.app_motorista === false ? '' : 'checked'}> Aparece na lista de postos do app dos motoristas</label>
          <label class="campo largo">Outros nomes do posto (separados por vírgula)<input name="apelidos" value="${esc((x?.apelidos || []).join(', '))}" placeholder="Como os motoristas chamam o posto. Ex.: Posto do Trevo, Bichim"></label>
          <p class="muted largo" style="margin:0">Os abastecimentos com esses nomes ficam ligados a este cadastro e entram na fatura e no fechamento deste posto.</p></div>` : ''}
      </div></div>
      <div class="cartao"><h2>Contato e endereço</h2><div class="form">
        <label class="campo">Pessoa de contato<input name="contato" value="${esc(x?.contato || '')}"></label>
        <label class="campo">E-mail<input name="email" type="email" value="${esc(x?.email || '')}"></label>
        <label class="campo">Telefone<input name="telefone" value="${esc(fmtTel(x?.telefone || ''))}"></label>
        <label class="campo">Telefone 2 / WhatsApp<input name="telefone2" value="${esc(fmtTel(x?.telefone2 || ''))}"></label>
        <label class="campo">CEP<input name="cep" value="${esc(fmtCEP(x?.cep || ''))}" inputmode="numeric"></label>
        <label class="campo largo">Logradouro<input name="logradouro" value="${esc(x?.logradouro || '')}"></label>
        <label class="campo">Número<input name="numero" value="${esc(x?.numero || '')}"></label>
        <label class="campo">Complemento<input name="complemento" value="${esc(x?.complemento || '')}"></label>
        <label class="campo">Bairro<input name="bairro" value="${esc(x?.bairro || '')}"></label>
        <label class="campo">Cidade<input name="cidade" value="${esc(x?.cidade || '')}"></label>
        <label class="campo">UF<select name="uf"><option value=""></option>${UFS.map(u => `<option ${u === x?.uf ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
      </div></div>
      <div class="cartao"><h2>Pagamento e faturamento</h2><div class="form">
        <label class="check largo"><input type="checkbox" name="boleto" ${x?.boleto ? 'checked' : ''}> ${esc(P.boleto)}</label>
        ${tabela === 'fornecedores' ? `<div class="largo"><div class="muted" style="margin-bottom:6px">Como este fornecedor cobra?</div><div class="chips">
          <label class="chip"><input type="radio" name="cobranca" value="variavel" ${!['fixa_mensal', 'diaria'].includes(x?.cobranca) ? 'checked' : ''}> Cada despesa tem seu valor (faturamento por prazo)</label>
          <label class="chip"><input type="radio" name="cobranca" value="fixa_mensal" ${x?.cobranca === 'fixa_mensal' ? 'checked' : ''}> Valor fixo mensal, em data fixa (aluguel, internet, contador…)</label>
          <label class="chip"><input type="radio" name="cobranca" value="diaria" ${x?.cobranca === 'diaria' ? 'checked' : ''}> Diária fixa, fechamento pela contagem de dias do mês</label></div></div>
        <div class="largo cartao" id="box-fixo" style="margin:4px 0;padding:12px;border-left:4px solid var(--ouro)"><div class="form">
          <label class="campo largo">Serviço / descrição *<input name="fx_desc" value="${esc(ct?.descricao || '')}" placeholder="Ex.: Aluguel do galpão, Internet, Honorários contábeis"></label>
          <label class="campo"><span id="lbl-fx-valor">Valor mensal (R$) *</span><input name="fx_valor" inputmode="decimal" value="${ct ? Number(ct.valor).toFixed(2).replace('.', ',') : ''}"></label>
          <label class="campo"><span id="lbl-fx-dia">Vence todo dia *</span><input name="fx_dia" type="number" min="1" max="31" value="${ct?.dia_vencimento ?? ''}" placeholder="1 a 31"></label>
          <label class="campo"><span id="lbl-fx-ini">Cobrar a partir de *</span><input type="date" name="fx_inicio" value="${ct?.inicio || hojeISO().slice(0, 8) + '01'}"></label>
          <label class="campo">Serviço até (cancelamento)<input type="date" name="fx_fim" value="${ct?.fim || ''}"></label>
          <label class="campo">Centro de custo<select name="fx_cc">${opcoes((ccsP || []).filter(c => c.ativo || c.id === ct?.centro_custo_id), null, c => c.nome, ct?.centro_custo_id || null, 'Selecione…')}</select></label>
          <div class="largo fx-diaria"><div class="muted" style="margin-bottom:4px">Dias de trabalho (deixe todos desmarcados se for todos os dias)</div><div class="chips">
            ${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((n, i) => `<label class="chip"><input type="checkbox" name="fx_dow_${i}" ${ct?.dias_semana?.includes(i) ? 'checked' : ''}> ${n}</label>`).join('')}</div></div>
          <label class="campo fx-diaria">Quem confere os dias no fechamento<select name="fx_resp"><option value="">Financeiro</option>${usP.map(u => `<option value="${u.id}" ${u.id === ct?.responsavel_id ? 'selected' : ''}>${esc(u.nome)}</option>`).join('')}</select></label>
          <p class="largo muted fx-diaria" style="margin:0">Todo mês o sistema lança a previsão (valor da diária × dias de trabalho do mês). No fim do mês, quem confere desmarca os dias sem serviço (com motivo) e soma extras; a conta passa a valer o total real e vence no dia informado do mês seguinte.</p>
          <p class="largo muted fx-mensal" style="margin:0">O sistema lança sozinho a conta de cada mês (desde "Cobrar a partir de" até o mês que vem) em <b>Contas a pagar › Contas fixas mensais</b>, até a data de cancelamento. O Financeiro só confirma o pagamento.
            Quando o serviço for cancelado, preencha "Serviço até": as contas dos meses seguintes são canceladas sozinhas.</p></div></div>` : ''}
        <label class="campo" id="campo-prazo">Prazo de faturamento<select name="prazo_sel">${[['', 'Não informado'], ['0', 'À vista'], ...[7, 10, 14, 15, 21, 28, 30, 35, 45, 60, 90, 120].map(n => [String(n), n + ' dias']), ['outro', 'Outro…']]
          .map(([v, t]) => `<option value="${v}" ${(x?.prazo_faturamento_dias == null ? '' : [0, 7, 10, 14, 15, 21, 28, 30, 35, 45, 60, 90, 120].includes(x.prazo_faturamento_dias) ? String(x.prazo_faturamento_dias) : 'outro') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo" id="campo-prazo-outro">Prazo (dias)<input name="prazo" type="number" min="0" max="365" value="${x?.prazo_faturamento_dias ?? ''}" placeholder="Ex.: 40"></label>
        <label class="campo">Condição combinada<input name="condicao_padrao" value="${esc(x?.condicao_padrao || '')}" placeholder="Ex.: quinzenal, fechamento dia 15"></label>
        ${tabela === 'fornecedores' ? `<label class="campo largo">Conta padrão do plano de contas<select name="conta_padrao_id">${await opcoesContas(x?.conta_padrao_id, ['custo', 'despesa', 'financeiro', 'investimento'])}</select></label>` : ''}
      </div>
      <h2 style="margin-top:16px">Dados bancários</h2><div id="contas">${contasIni.map(linhaConta).join('')}</div>
      <button type="button" class="btn peq" id="mais-conta">+ Adicionar conta</button></div>
      <div class="cartao"><h2>Observações</h2><textarea name="observacoes" rows="3" style="width:100%">${esc(x?.observacoes || '')}</textarea></div>
      <div class="acoes"><button class="btn prim" value="salvar">Salvar</button>
        ${x ? `<button class="btn ${x.ativo ? 'perigo' : ''}" value="${x.ativo ? 'desativar' : 'ativar'}">${x.ativo ? 'Desativar' : 'Reativar'}</button>` : ''}
        <a class="btn" href="javascript:history.back()">Cancelar</a></div>
    </form>`;
  const f = $('#f-parc');
  const boxPosto = $('#box-posto'), cbPosto = f.querySelector('[name="cat_Posto de combustível"]');
  if (boxPosto && cbPosto) { const sp = () => { boxPosto.hidden = !cbPosto.checked; }; cbPosto.addEventListener('change', sp); sp(); }
  let receita = null;
  const mostraCobranca = () => {
    const cob = $('[name=cobranca]:checked', f)?.value, fixo = ['fixa_mensal', 'diaria'].includes(cob), dia = cob === 'diaria';
    if ($('#box-fixo')) { $('#box-fixo').hidden = !fixo; $$('.fx-diaria', f).forEach(el => (el.hidden = !dia)); $$('.fx-mensal', f).forEach(el => (el.hidden = dia));
      $('#lbl-fx-valor').textContent = dia ? 'Valor da diária (R$) *' : 'Valor mensal (R$) *'; $('#lbl-fx-dia').textContent = dia ? 'Vence todo dia (do mês seguinte) *' : 'Vence todo dia *';
      $('#lbl-fx-ini').textContent = dia ? 'Início do serviço (1º dia de trabalho) *' : 'Primeiro vencimento a partir de *'; }
    $('#campo-prazo-outro').hidden = f.prazo_sel.value !== 'outro';
  };
  f.addEventListener('change', e => { if (['cobranca', 'prazo_sel'].includes(e.target.name)) { if (e.target.name === 'prazo_sel' && e.target.value !== 'outro') f.prazo.value = e.target.value; mostraCobranca(); } });
  mostraCobranca();
  const msg = (t, erro) => { $('#doc-msg').className = 'largo ' + (erro ? 'erro-txt' : 'muted'); $('#doc-msg').textContent = t; };
  const ligarContas = () => $$('.rem-conta', f).forEach(b => (b.onclick = () => { b.closest('.conta-banc').remove(); renumerar(); }));
  const renumerar = () => $$('[name=b_principal]', f).forEach((r, i) => (r.value = i));
  $('#mais-conta').onclick = () => { $('#contas').insertAdjacentHTML('beforeend', linhaConta({}, $$('.conta-banc', f).length)); ligarContas(); };
  ligarContas();
  f.documento.addEventListener('input', e => { e.target.value = mascaraDoc(e.target.value); const d = soDigitos(e.target.value);
    $('#rot-nome').textContent = d.length === 11 ? 'Nome completo' : 'Razão social';
    if (d.length === 14 && cnpjValido(d) && (!x || soDigitos(x.documento || '') !== d)) buscar(); });
  ['telefone', 'telefone2'].forEach(n => f[n].addEventListener('input', e => { const d = soDigitos(e.target.value).slice(0, 11); e.target.value = d.length > 9 ? fmtTel(d) : d; }));
  f.cep.addEventListener('input', async e => { const d = soDigitos(e.target.value).slice(0, 8); e.target.value = fmtCEP(d);
    if (d.length === 8 && !f.logradouro.value) try { const c = await consultarCEP(d); f.logradouro.value = c.logradouro || ''; f.bairro.value = c.bairro || ''; f.cidade.value = c.localidade || ''; f.uf.value = c.uf || ''; f.numero.focus(); } catch {} });
  const buscar = async () => {
    const d = soDigitos(f.documento.value);
    if (d.length === 11) { msg(cpfValido(d) ? 'CPF válido. Os dados de pessoa física não são públicos: preencha os campos abaixo.' : 'CPF inválido: confira os números.', !cpfValido(d)); return; }
    if (d.length !== 14 || !cnpjValido(d)) { msg('CNPJ inválido: confira os números.', true); return; }
    msg('Consultando a Receita…');
    try {
      receita = await consultarCNPJ(d);
      const r = receita, set = (n, v) => { if (v && f[n]) f[n].value = v; };
      set('nome', r.razao_social); set('nome_fantasia', r.nome_fantasia);
      set('email', (r.email || '').toLowerCase()); set('telefone', fmtTel(r.ddd_telefone_1)); set('telefone2', fmtTel(r.ddd_telefone_2));
      set('cep', fmtCEP(r.cep)); set('logradouro', [r.descricao_tipo_de_logradouro, r.logradouro].filter(Boolean).join(' ')); set('numero', r.numero);
      set('complemento', r.complemento); set('bairro', r.bairro); set('cidade', r.municipio); set('uf', r.uf);
      f.situacao_cadastral.value = r.descricao_situacao_cadastral || '';
      msg(`Dados da Receita preenchidos via ${r._fonte || 'consulta pública'} (${r.descricao_situacao_cadastral || 'situação não informada'}${r.cnae_fiscal_descricao ? ' · ' + r.cnae_fiscal_descricao : ''}). Confira e altere se precisar.`,
          r.descricao_situacao_cadastral && r.descricao_situacao_cadastral !== 'ATIVA');
    } catch (err) { msg(err.message, true); }
  };
  $('#buscar-doc').onclick = buscar;

  f.onsubmit = async e => {
    e.preventDefault();
    const d = formDados(f), acao = e.submitter?.value || 'salvar';
    const doc = soDigitos(d.documento);
    const fixo = tabela === 'fornecedores' && ['fixa_mensal', 'diaria'].includes(d.cobranca);
    if (fixo) {
      if (!editaFin()) return aviso('Só o Financeiro cadastra contrato de valor fixo mensal.', true);
      if (!d.fx_desc || !(num(d.fx_valor) > 0) || !(Number(d.fx_dia) >= 1 && Number(d.fx_dia) <= 31) || !d.fx_inicio) return aviso('Contrato fixo: informe o serviço, o valor, o dia do vencimento e a partir de quando cobrar.', true);
    }
    if (d.prazo_sel !== 'outro') d.prazo = d.prazo_sel;
    if (doc && !(doc.length === 11 ? cpfValido(doc) : doc.length === 14 ? cnpjValido(doc) : false)) return aviso('CNPJ/CPF inválido: confira os números.', true);
    const principal = Number($('[name=b_principal]:checked', f)?.value ?? 0);
    const contasBanc = $$('.conta-banc', f).map((el, i) => {
      const v = n => $(`[name=${n}]`, el).value.trim();
      const banco = v('b_banco').match(/^\d{1,3}/)?.[0] || v('b_banco');
      return { banco: banco || null, agencia: v('b_agencia') || null, conta: v('b_conta') || null, tipo_conta: v('b_tipo'), titular: v('b_titular') || null,
               titular_documento: soDigitos(v('b_titdoc')) || null, pix_tipo: v('b_pixtipo') || null, pix_chave: v('b_pix') || null, principal: i === principal };
    }).filter(c => c.banco || c.conta || c.pix_chave);
    if (contasBanc.length && !contasBanc.some(c => c.principal)) contasBanc[0].principal = true;
    const dados = {
      [P.nome]: d.nome, nome_fantasia: d.nome_fantasia || null, documento: doc || null, inscricao_estadual: d.inscricao_estadual || null,
      contato: d.contato || null, email: d.email || null, telefone: soDigitos(d.telefone) || null, telefone2: soDigitos(d.telefone2) || null,
      cep: soDigitos(d.cep) || null, logradouro: d.logradouro || null, numero: d.numero || null, complemento: d.complemento || null, bairro: d.bairro || null,
      cidade: d.cidade || null, uf: d.uf || null, situacao_cadastral: d.situacao_cadastral || null,
      categorias: P.categorias.filter(c => d['cat_' + c]).map(c => c === 'Outro' && d.cat_Outro_outro ? d.cat_Outro_outro : c), boleto: !!d.boleto, prazo_faturamento_dias: d.prazo === '' ? null : Number(d.prazo),
      condicao_padrao: d.condicao_padrao || null, dados_bancarios: contasBanc, observacoes: d.observacoes || null,
    };
    if (receita) Object.assign(dados, { atividade_principal: receita.cnae_fiscal_descricao || null, dados_receita: receita, consultado_em: new Date().toISOString() });
    if (tabela === 'fornecedores') {
      dados.app_motorista = !!d.app_motorista;
      dados.referencia_comercial = !!d.referencia_comercial;
      dados.apelidos = [...new Set((d.apelidos || '').split(',').map(t => t.trim()).filter(Boolean))];
      const pc = contasBanc.find(c => c.principal) || {};
      Object.assign(dados, { conta_padrao_id: d.conta_padrao_id || null, chave_pix: pc.pix_chave || null, banco: pc.banco || null, agencia: pc.agencia || null, conta: pc.conta || null,
                             categoria: dados.categorias[0] || null });
    }
    if (acao === 'desativar' || acao === 'ativar') dados.ativo = acao === 'ativar';
    await ocupado(e.submitter, async () => {
      try {
        let id = x?.id;
        if (x) await api.alterar(tabela, `id=eq.${id}`, dados); else [{ id }] = await api.inserir(tabela, dados);
        let extra = '';
        if (tabela === 'fornecedores' && (fixo || ['fixa_mensal', 'diaria'].includes(x?.cobranca)) && editaFin()) {
          const r = await api.rpc('salvar_conta_fixa', { p_fornecedor: id, p_dados: fixo
            ? { recorrente_id: ct?.id || null, cobranca: d.cobranca, dias_semana: [0, 1, 2, 3, 4, 5, 6].filter(i => d['fx_dow_' + i]), responsavel_id: d.fx_resp || null, descricao: d.fx_desc, valor: num(d.fx_valor), dia: Number(d.fx_dia), inicio: d.fx_inicio, fim: d.fx_fim || null, centro_custo_id: d.fx_cc || null, conta_id: d.conta_padrao_id || null }
            : { cobranca: 'variavel', recorrente_id: ct?.id || null, motivo: 'Fornecedor passou a cobrança variável' } });
          extra = fixo ? ` Contas fixas do contrato atualizadas${r.canceladas ? ` (${r.canceladas} conta(s) futura(s) cancelada(s) pelo encerramento)` : ''}.` : ' Contrato fixo encerrado.';
        }
        delete estado.cache[tabela]; aviso('Cadastro salvo.' + extra); location.hash = `#/cadastros/${tabela}/ver/${id}`;
      } catch (err) { falha(/duplicate|unique/i.test(err.message) ? new Error('Já existe um cadastro com esse CNPJ/CPF.') : err); }
    });
  };
}

rotasParceiros('fornecedores');
rotasParceiros('clientes');

/* Exportação completa de fornecedores/clientes: todos os campos do cadastro + todas as contas bancárias e chaves Pix */
async function parcExportar(tabela, ls) {
  const P = PARC[tabela];
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const bancos = await listaBancos();
  const plano = tabela === 'fornecedores' ? await contas().catch(() => []) : [];
  const ids = ls.map(x => x.id);
  const recs = tabela === 'fornecedores' && ids.length ? await api.listar('contas_recorrentes', 'select=fornecedor_id,descricao,valor,dia_vencimento,ativo&ativo=eq.true').catch(() => []) : [];
  const sn = v => v === true ? 'Sim' : v === false ? 'Não' : '';
  const dt = v => v ? dataHoraBR(v) : '';
  const bn = c => c ? (nomeBanco(c, bancos) || c) : '';
  const contasDe = x => { const cb = Array.isArray(x.dados_bancarios) ? x.dados_bancarios.filter(c => c && (c.banco || c.conta || c.pix_chave)) : [];
    if (!cb.length && (x.chave_pix || x.banco || x.conta)) return [{ banco: x.banco, agencia: x.agencia, conta: x.conta, pix_chave: x.chave_pix, principal: true, _antigo: true }];
    return cb; };
  const cobr = v => v === 'fixa_mensal' ? 'Fixo mensal' : v === 'diaria' ? 'Diária' : v || '';
  const conhecidos = [
    ['ativo', 'Ativo', sn], [P.nome, tabela === 'fornecedores' ? 'Razão social' : 'Nome'], ['nome_fantasia', 'Nome fantasia'], ['documento', 'CNPJ / CPF', fmtDoc],
    ['inscricao_estadual', 'Inscrição estadual'], ['situacao_cadastral', 'Situação na Receita'], ['atividade_principal', 'Atividade principal (CNAE)'],
    ['categorias', 'Categorias', v => (v || []).join(', ')], ['categoria', 'Categoria principal'], ['apelidos', 'Apelidos', v => (v || []).join(', ')],
    ['contato', 'Contato'], ['email', 'E-mail'], ['telefone', 'Telefone'], ['telefone2', 'Telefone 2'],
    ['cep', 'CEP', fmtCEP], ['logradouro', 'Logradouro'], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF'],
    ['cobranca', 'Cobrança', cobr], ['boleto', P.boleto, sn], ['prazo_faturamento_dias', 'Prazo de faturamento (dias)', v => v == null ? '' : v === 0 ? 'À vista' : v],
    ['condicao_padrao', 'Condição combinada'], ['conta_padrao_id', 'Conta padrão do plano', v => { const c = plano.find(p => p.id === v); return c ? c.codigo + ' ' + c.nome : ''; }],
    ['app_motorista', 'Aparece no app do motorista', sn], ['observacoes', 'Observações'],
    ['banco', 'Banco (campo antigo)', bn], ['agencia', 'Agência (campo antigo)'], ['conta', 'Conta (campo antigo)'], ['chave_pix', 'Chave Pix (campo antigo)'],
    ['consultado_em', 'Consultado na Receita em', dt], ['criado_em', 'Cadastrado em', dt], ['atualizado_em', 'Atualizado em', dt]];
  const fora = new Set(['id', 'dados_bancarios', 'dados_receita', ...conhecidos.map(c => c[0])]);
  const extras = [...new Set(ls.flatMap(x => Object.keys(x)))].filter(k => !fora.has(k) && !/_id$|_por$/.test(k));
  const cab = [...conhecidos.map(c => c[1]), ...extras.map(k => k.replace(/_/g, ' ')), 'Qtd. de contas',
    'Principal · Banco', 'Principal · Agência', 'Principal · Tipo', 'Principal · Conta', 'Principal · Titular', 'Principal · CPF/CNPJ titular', 'Principal · Tipo Pix', 'Principal · Chave Pix',
    'Todas as contas', 'Todas as chaves Pix'];
  if (tabela === 'fornecedores') cab.push('Conta fixa mensal ativa');
  const txtConta = c => [bn(c.banco), c.agencia && 'Ag. ' + c.agencia, c.conta && (c.tipo_conta || 'Conta') + ' ' + c.conta, c.titular && 'Titular: ' + c.titular + (c.titular_documento ? ' (' + fmtDoc(c.titular_documento) + ')' : '')].filter(Boolean).join(' · ');
  const linhas = ls.map(x => { const cb = contasDe(x), pc = cb.find(c => c.principal) || cb[0] || {};
    const l = [...conhecidos.map(([k, , f]) => { const v = x[k]; return f ? f(v) : v == null ? '' : v; }),
      ...extras.map(k => { const v = x[k]; return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : v; }), cb.length,
      bn(pc.banco), pc.agencia || '', pc.tipo_conta || '', pc.conta || '', pc.titular || '', pc.titular_documento ? fmtDoc(pc.titular_documento) : '', pc.pix_tipo || '', pc.pix_chave || '',
      cb.map(txtConta).filter(Boolean).join('\n'), cb.filter(c => c.pix_chave).map(c => (c.pix_tipo ? c.pix_tipo + ': ' : '') + c.pix_chave).join('\n')];
    if (tabela === 'fornecedores') l.push(recs.filter(r => r.fornecedor_id === x.id).map(r => [r.descricao, r.valor != null && brl(r.valor), r.dia_vencimento && 'dia ' + r.dia_vencimento].filter(Boolean).join(' · ')).join('\n'));
    return l; });
  const cabC = [tabela === 'fornecedores' ? 'Razão social' : 'Nome', 'CNPJ / CPF', 'Ativo', 'Principal', 'Banco', 'Agência', 'Tipo de conta', 'Conta', 'Titular', 'CPF/CNPJ do titular', 'Titular diferente do cadastro?', 'Tipo de chave Pix', 'Chave Pix', 'Origem'];
  const linC = ls.flatMap(x => contasDe(x).map(c => [x[P.nome] || '', fmtDoc(x.documento) || '', sn(x.ativo), sn(!!c.principal), bn(c.banco), c.agencia || '', c.tipo_conta || '', c.conta || '', c.titular || '',
    c.titular_documento ? fmtDoc(c.titular_documento) : '', c.titular_documento && x.documento && soDigitos(c.titular_documento) !== soDigitos(x.documento) ? 'SIM — conferir' : '', c.pix_tipo || '', c.pix_chave || '',
    c._antigo ? 'Cadastro antigo (sem lista de contas)' : 'Dados bancários']));
  const aba = (cab, lin) => { const ws = XLSX.utils.aoa_to_sheet([cab, ...lin]);
    ws['!cols'] = cab.map((h, i) => ({ wch: Math.min(50, Math.max(String(h).length, ...lin.map(l => String(l[i] ?? '').split('\n').reduce((m, s) => Math.max(m, s.length), 0))) + 2) }));
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { c: 0, r: 0 }, e: { c: cab.length - 1, r: lin.length } }) }; return ws; };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, aba(cab, linhas), P.titulo);
  XLSX.utils.book_append_sheet(wb, aba(cabC, linC), 'Contas e Pix');
  const fil = [estado.params?.get('q') && 'Busca: ' + estado.params?.get('q'), estado.params?.get('inativos') === '1' ? 'Inclui inativos' : 'Somente ativos'].filter(Boolean).join(' · ');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[P.titulo + ' — exportação completa'], ['Gerado em ' + dataHoraBR(new Date().toISOString()) + ' por ' + (estado.usuario?.nome || '')], [fil],
    [ls.length + ' cadastro(s) · ' + linC.length + ' conta(s)/chave(s) Pix'], [], ['Aviso: contém dados bancários e chaves Pix. Compartilhe só com quem precisa.']]), 'Sobre');
  XLSX.writeFile(wb, `${P.titulo} completo ${hojeISO()}.xlsx`);
}
