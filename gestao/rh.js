// Verbo Gestão — RH: painel, colaboradores, documentos com vencimento, dependentes e admissão
'use strict';

const editaRH = () => tem('administrador', 'rh', 'dp');
const STATUS_COLAB = { candidato: ['Candidato', ''], em_admissao: ['Em admissão', 'amarelo'], ativo: ['Ativo', 'verde'], ferias: ['Férias', 'azul'],
  afastado: ['Afastado', 'amarelo'], aviso_previo: ['Aviso prévio', 'vermelho'], desligado: ['Desligado', ''] };
const TIPOS_CONTRATO = { clt: 'CLT', experiencia: 'Experiência', temporario: 'Temporário', intermitente: 'Intermitente', aprendiz: 'Aprendiz', estagio: 'Estágio', pj: 'PJ', autonomo: 'Autônomo', agregado: 'Agregado' };
const CATEG_DOC_RH = { identificacao: 'Identificação', trabalhista: 'Trabalhista', pessoal: 'Pessoal', habilitacao: 'Habilitação', saude: 'Saúde', curso: 'Cursos e treinamentos', contrato: 'Contratos', outro: 'Outros' };
const tagColab = s => `<span class="tag ${STATUS_COLAB[s]?.[1] || ''}">${STATUS_COLAB[s]?.[0] || s}</span>`;
const idade = d => { if (!d) return null; const n = new Date(d + 'T12:00:00'), h = new Date(); let a = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) a--; return a; };
const setoresL = f => cad('setores', 'select=id,nome,sigla,ativo&order=nome', f);
const cargosL = f => cad('cargos', 'select=id,nome,cbo,setor_id,motorista,cnh_minima,exige_indivisiveis,exige_mopp,experiencia_dias,proximo_cargo_id,requisitos_promocao,salario_base,ativo&order=nome', f);
const tiposDocRH = f => cad('rh_tipos_documento', 'select=*&order=ordem,nome', f);
const exigidoPara = (t, motorista) => t.exigido_admissao === 'todos' || (t.exigido_admissao === 'motoristas' && motorista);

// ---------- Painel do RH ----------
rota('/rh', async tela => {
  const [cs, docs, adms, ss] = await Promise.all([
    api.listar('colaboradores', 'select=id,nome,status,setor_id,cargo_id,data_nascimento,data_admissao,tipo_contrato,experiencia_fim1,experiencia_fim2,data_desligamento&ativo=eq.true'),
    api.listar('v_docs_colaborador_vencimento', 'faixa=in.(vencido,vence_30)&order=vencimento').catch(() => []),
    api.listar('admissoes', 'select=*,colab:colaboradores(nome)&status=eq.em_andamento&order=data_prevista').catch(() => []),
    setoresL()]);
  const ativos = cs.filter(c => ['ativo', 'ferias', 'afastado', 'aviso_previo'].includes(c.status));
  const mes = hojeISO().slice(5, 7), ano = hojeISO().slice(0, 4);
  const aniv = ativos.filter(c => c.data_nascimento?.slice(5, 7) === mes).sort((a, b) => a.data_nascimento.slice(8) - b.data_nascimento.slice(8));
  const em = d => d && d >= hojeISO() && d <= somaDias(hojeISO(), 15);
  const exp = ativos.filter(c => ['clt', 'experiencia'].includes(c.tipo_contrato) && (em(c.experiencia_fim1) || em(c.experiencia_fim2)));
  const admMes = cs.filter(c => c.data_admissao?.startsWith(ano + '-' + mes)).length, deslMes = cs.filter(c => c.data_desligamento?.startsWith(ano + '-' + mes)).length;
  const porSetor = {}; ativos.forEach(c => (porSetor[c.setor_id || '-'] = (porSetor[c.setor_id || '-'] || 0) + 1));
  const turnover = ativos.length ? ((admMes + deslMes) / 2 / ativos.length * 100).toFixed(1) : '0.0';
  tela.innerHTML = `
    <div class="topo"><div><h1>Recursos Humanos</h1><p class="sub">Quadro de pessoal, admissões, documentos e prazos</p></div>
      <div class="acoes">${editaRH() ? '<a class="btn prim" href="#/rh/colaboradores/novo">+ Colaborador</a>' : ''}<a class="btn" href="#/modelos?setor=RH">Modelos do RH</a></div></div>
    <div class="grade" style="margin-bottom:16px">
      <a class="cartao kpi" href="#/rh/colaboradores"><div class="n">${ativos.length}</div><div class="r">colaboradores ativos</div></a>
      <a class="cartao kpi ${adms.length ? 'alerta' : ''}" href="#/rh/admissoes"><div class="n">${adms.length}</div><div class="r">admissões em andamento</div></a>
      <a class="cartao kpi ${docs.length ? 'alerta' : ''}" href="#/rh/documentos"><div class="n">${docs.length}</div><div class="r">documentos vencidos ou vencendo (30 dias)</div></a>
      <div class="cartao kpi ${exp.length ? 'alerta' : ''}"><div class="n">${exp.length}</div><div class="r">contratos de experiência vencendo (15 dias)</div></div>
      <div class="cartao kpi"><div class="n">${admMes} / ${deslMes}</div><div class="r">admissões / desligamentos no mês · turnover ${turnover.replace('.', ',')}%</div></div>
    </div>
    <div class="grade" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="cartao"><h2>Quadro por setor</h2>${Object.keys(porSetor).length ? `<div class="tabela-wrap"><table><thead><tr><th>Setor</th><th class="num">Pessoas</th></tr></thead><tbody>
        ${Object.entries(porSetor).sort((a, b) => b[1] - a[1]).map(([s, n]) => `<tr class="clicavel" onclick="location.hash='#/rh/colaboradores?setor=${s}'"><td>${esc(ss.find(x => x.id === s)?.nome || 'Sem setor')}</td><td class="num">${n}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum colaborador ativo.</div>'}</div>
      <div class="cartao"><h2>Experiência vencendo</h2>${exp.length ? `<ul class="lista-simples">${exp.map(c => `<li><a href="#/rh/colaboradores/ver/${c.id}">${esc(c.nome)}</a>
        <span class="muted">${em(c.experiencia_fim1) ? '1º período até ' + dataBR(c.experiencia_fim1) : 'termina em ' + dataBR(c.experiencia_fim2)}</span></li>`).join('')}</ul>` : '<div class="vazio">Nenhum nos próximos 15 dias.</div>'}</div>
      <div class="cartao"><h2>Aniversariantes do mês</h2>${aniv.length ? `<ul class="lista-simples">${aniv.map(c => `<li><a href="#/rh/colaboradores/ver/${c.id}">${esc(c.nome)}</a><span class="muted">${c.data_nascimento.slice(8)}/${mes}</span></li>`).join('')}</ul>` : '<div class="vazio">Nenhum aniversariante cadastrado.</div>'}</div>
    </div>
    ${docs.length ? `<div class="cartao"><h2>Documentos para renovar</h2>${tabelaDocsRH(docs)}</div>` : ''}
    <div class="cartao"><h2>Pendências do RH</h2><div class="grade">${[['#/rh/ferias', 'ferias_vencendo', 'períodos de férias vencidos ou vencendo'], ['#/rh/treinamentos?aba=matriz&sit=pendente', 'treinamentos_pendentes', 'treinamentos obrigatórios pendentes ou vencidos'],
      ['#/rh/desligamentos', 'desligamentos_andamento', 'desligamentos em andamento'], ['#/rh/recrutamento', 'vagas_abertas', 'vagas abertas'], ['#/rh/avaliacoes', 'experiencia_vencendo', 'avaliações de experiência a fazer']]
      .map(([h, k, t]) => `<a class="cartao kpi ${estado.pendencias?.[k] && k !== 'vagas_abertas' ? 'alerta' : ''}" href="${h}"><div class="n">${estado.pendencias?.[k] || 0}</div><div class="r">${t}</div></a>`).join('')}</div></div>`;
});
function tabelaDocsRH(ds) {
  return `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Colaborador</th><th>Cargo</th><th>Documento</th><th>Vencimento</th><th>Situação</th></tr></thead><tbody>
    ${ds.map(d => `<tr class="clicavel" onclick="location.hash='#/rh/colaboradores/ver/${d.colaborador_id}?aba=docs'"><td data-r="Colaborador">${esc(d.nome)}</td><td data-r="Cargo">${esc(d.cargo || '—')}</td>
      <td data-r="Documento">${esc(d.tipo)}</td><td data-r="Vencimento" class="nowrap">${dataBR(d.vencimento)}</td><td data-r="Situação">${tagDoc({ tem_validade: true, vencimento: d.vencimento })}</td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- Colaboradores ----------
rota('/rh/colaboradores', async tela => {
  const sts = pLista('status', 'todos'), st = sts[0], setores = pLista('setor').filter(s => s !== '-'), setor = setores[0] || '', q = (estado.params.get('q') || '').toLowerCase();
  const fCargos = pLista('cargo'), fNomes = pLista('nome'), fSups = pLista('sup'), adDe = estado.params.get('ad_de') || '', adAte = estado.params.get('ad_ate') || '';
  const supsDe = c => [c.gestor, ...(c.gestores_extra || [])].filter(g => g?.nome).map(g => g.nome);
  const mapaF = { quadro: 'status=in.(em_admissao,ativo,ferias,afastado,aviso_previo)', candidatos: 'status=eq.candidato', desligados: 'status=eq.desligado', todos: 'status=neq.x' };
  const filtro = filtroOu(sts.map(s => mapaF[s] ?? mapaF.todos)) || mapaF.todos;
  const [cs, ss, cgs, base] = await Promise.all([api.listar('colaboradores', `select=id,matricula,nome,cpf,status,setor_id,cargo_id,telefone,data_admissao,gestor,gestores_extra,usuario_id&ativo=eq.true&${filtro}${setores.length ? '&setor_id=in.(' + setores.join(',') + ')' : ''}${fCargos.length ? '&cargo_id=in.(' + fCargos.join(',') + ')' : ''}${adDe ? '&data_admissao=gte.' + adDe : ''}${adDe || adAte ? '&data_admissao=lte.' + (adAte || adDe) : ''}&order=nome`), setoresL(), cargosL(),
    api.listar('colaboradores', `select=id,nome,gestor,gestores_extra&ativo=eq.true&${filtro}&order=nome`).catch(() => [])]);
  const ls = cs.filter(c => (!q || [c.nome, c.matricula, c.cpf].join(' ').toLowerCase().includes(q.replace(/[.\-]/g, '')) || c.nome.toLowerCase().includes(q))
    && (!fNomes.length || fNomes.includes(c.id)) && (!fSups.length || supsDe(c).some(n => fSups.includes(n))));
  const supOps = [...new Set(base.flatMap(supsDe))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  tela.innerHTML = `
    <div class="topo"><div><h1>Colaboradores</h1><p class="sub">${ls.length} pessoa(s)${adDe ? ` · admitidos ${adAte && adAte !== adDe ? `de ${dataBR(adDe)} a ${dataBR(adAte)}` : `em ${dataBR(adDe)}`}` : adAte ? ` · admitidos até ${dataBR(adAte)}` : ''}</p></div><div class="acoes"><button type="button" class="btn" id="col-exp">⬇ Exportar lista</button>${editaRH() ? '<a class="btn prim" href="#/rh/colaboradores/novo">+ Colaborador</a>' : ''}</div></div>
    <form class="filtros" id="filtros"><select name="status">${[['quadro', 'Quadro atual'], ['candidatos', 'Candidatos'], ['desligados', 'Desligados'], ['todos', 'Todos']].map(([v, t]) => `<option value="${v}" ${v === st ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select name="setor"><option value="">Todos os setores</option>${ss.map(s => `<option value="${s.id}" ${s.id === setor ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select>
      <select name="cargo"><option value="">Todos os cargos</option>${cgs.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select>
      <select name="nome"><option value="">Todos os nomes</option>${base.map(c => `<option value="${c.id}">${esc(c.nome)}</option>`).join('')}</select>
      <select name="sup"><option value="">Todos os superiores</option>${supOps.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>
      <label title="Para uma data exata, preencha só o primeiro campo (ou os dois com a mesma data)">Admissão de <input type="date" name="ad_de" value="${esc(adDe)}"></label><label>até <input type="date" name="ad_ate" value="${esc(adAte)}"></label>
      <input name="q" value="${esc(estado.params.get('q') || '')}" placeholder="Nome, matrícula ou CPF"><button class="btn">Filtrar</button>${fCargos.length || fNomes.length || fSups.length || adDe || adAte || q || setores.length ? '<a class="btn" href="#/rh/colaboradores">Limpar filtros</a>' : ''}</form>
    <div class="cartao">${ls.length ? `<div class="exportar"><button type="button" class="btn peq" data-colx="xlsx" title="Escolha quais informações do cadastro vão na planilha">⬇ Excel</button><button type="button" class="btn peq" data-colx="pdf" title="Escolha quais informações do cadastro vão no PDF">⬇ PDF</button></div><div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Matrícula</th><th>Nome</th><th>Cargo</th><th>Setor</th><th>Admissão</th><th>Superior imediato</th><th>Situação</th></tr></thead><tbody>
      ${ls.map(c => `<tr class="clicavel" onclick="location.hash='#/rh/colaboradores/ver/${c.id}'"><td data-r="Matrícula" class="nowrap">${c.matricula ? esc(c.matricula) : '<span class="muted">sem matrícula</span>'}</td>
        <td data-r="Nome"><b>${esc(c.nome)}</b>${c.usuario_id ? ' <span class="tag azul" title="Tem acesso ao sistema">login</span>' : ''}</td>
        <td data-r="Cargo">${esc(cgs.find(x => x.id === c.cargo_id)?.nome || '—')}</td><td data-r="Setor">${esc(ss.find(x => x.id === c.setor_id)?.nome || '—')}</td>
        <td data-r="Admissão">${dataBR(c.data_admissao) || '—'}</td>
        <td data-r="Superior imediato">${esc([c.gestor, ...(c.gestores_extra || [])].filter(g => g?.nome).map(g => g.nome).join(', ')) || '<span class="muted">não definido</span>'}</td>
        <td data-r="Situação">${tagColab(c.status)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum colaborador encontrado.</div>'}</div>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); location.hash = '#/rh/colaboradores?' + new URLSearchParams(Object.entries(formDados(e.target)).filter(([, v]) => v)); };
  $('#col-exp').onclick = () => exportarColaboradores(ls.map(c => c.id), ss, cgs);
  $$('[data-colx]', tela).forEach(b => b.onclick = () => exportarColaboradores(ls.map(c => c.id), ss, cgs, { fmt: b.dataset.colx, quem: 'tela' }));
});

// ---------- Assinatura de e-mail (padrão Verbo): só dados corporativos; endereço e site iguais para todos ----------
const ASS_VERBO = { site: 'www.verbologistica.com.br', endereco: 'R. Tadashi Katayama - Guararapes, SP, 16700-000' };
async function assLogo() {
  const im = await new Promise((ok, er) => { const i = new Image(); i.onload = () => ok(i); i.onerror = er; i.src = 'logo.png?v=1'; });
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const mx = Math.max(p[i], p[i + 1], p[i + 2]), mn = Math.min(p[i], p[i + 1], p[i + 2]);
    if (p[i + 3] > 0 && mx > 170 && mx - mn < 40) { p[i] = 0; p[i + 1] = 104; p[i + 2] = 74; } } // texto branco do logo -> verde Verbo
  x.putImageData(d, 0, 0); return c;
}
async function assDesenhar(v) {
  const E = 3, W = 680, H = 124, cv = document.createElement('canvas'); cv.width = W * E; cv.height = H * E;
  const x = cv.getContext('2d'); x.scale(E, E); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  try { await Promise.all(['700 17px Inter', '600 11px Inter', '400 12px Inter', '800 12px Archivo'].map(f => document.fonts.load(f))); } catch (e) { }
  const lg = await assLogo(), lw = 160, lh = lw * lg.height / lg.width; x.drawImage(lg, 12, (H - lh) / 2, lw, lh);
  x.fillStyle = '#00684A'; x.fillRect(190, 12, 2, H - 24);
  const T = (t, px, py, font, cor, al = 'left') => { x.font = font; x.fillStyle = cor; x.textAlign = al; x.fillText(t, px, py); };
  T(v.nome, 206, 30, '700 17px Inter, Arial', '#1E2B26');
  T(String(v.cargo || '').toUpperCase(), 206, 47, '700 11px Inter, Arial', '#00684A');
  T(v.tel, 206, 66, '400 12px Inter, Arial', '#2E3A36'); T(v.email, 206, 82, '400 12px Inter, Arial', '#2E3A36');
  T(ASS_VERBO.site, 206, 98, '400 12px Inter, Arial', '#2E3A36'); T(ASS_VERBO.endereco, 206, 114, '400 12px Inter, Arial', '#2E3A36');
  T('MAIS QUE', W - 14, 50, '600 9.5px Inter, Arial', '#1E2B26', 'right'); T('TRANSPORTE,', W - 14, 62, '600 9.5px Inter, Arial', '#1E2B26', 'right');
  T('MOVEMOS', W - 14, 78, '800 13px Archivo, Arial', '#DDA936', 'right'); T('CONQUISTAS.', W - 14, 93, '800 13px Archivo, Arial', '#1E2B26', 'right');
  return cv;
}
async function assinaturaEmail(c, cargoNome, editavel = true) {
  // só dados corporativos: o que não estiver cadastrado aparece como aviso no lugar da informação
  const tel = c.telefone_corporativo ? fmtTel(c.telefone_corporativo) : 'Sem número corporativo cadastrado', email = (c.email_corporativo || '').trim() || 'Sem e-mail corporativo cadastrado';
  const falta = [!c.telefone_corporativo && 'telefone corporativo', !(c.email_corporativo || '').trim() && 'e-mail corporativo'].filter(Boolean);
  const m = modal(`<form><h2>Assinatura de e-mail</h2><p class="muted">Padrão Verbo. Telefone e e-mail vêm do cadastro (corporativos); endereço e site são os mesmos para todos.</p>
    <div class="form"><label class="campo">Nome na assinatura<input name="nome" value="${esc(c.nome)}" ${editavel ? '' : 'readonly'}></label><label class="campo">Cargo<input name="cargo_txt" value="${esc(cargoNome || '')}" ${editavel ? '' : 'readonly'}></label>
      <div><div class="muted">Telefone corporativo</div><b>${esc(tel)}</b></div><div><div class="muted">E-mail corporativo</div><b>${esc(email)}</b></div></div>
    ${falta.length ? `<div class="cartao" style="border-left:5px solid #DDA936;margin:10px 0 0;padding:8px 12px">Sem ${falta.join(' e ')} no cadastro: a assinatura sai com o aviso no lugar. ${editavel ? 'Para corrigir, cadastre em Editar → Contato e gere de novo.' : 'Peça ao RH para cadastrar e gere de novo.'}</div>` : ''}
    <div style="margin:12px 0;border:1px solid #E3E8EC;border-radius:8px;padding:8px;background:#fff;overflow:auto"><img id="ass-prev" style="width:100%;max-width:680px;display:block" alt="Prévia da assinatura"></div>
    <div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button><button type="button" class="btn prim" id="ass-baixar">⬇ Baixar assinatura (PNG)</button></div></form>`);
  const f = $('.modal form') || document.querySelector('form:has(#ass-prev)');
  let cv = null; const prev = async () => { cv = await assDesenhar({ nome: f.nome.value.trim(), cargo: f.cargo_txt.value.trim(), tel, email }); $('#ass-prev').src = cv.toDataURL('image/png'); };
  f.nome.oninput = f.cargo_txt.oninput = () => prev(); await prev();
  $('#ass-baixar').onclick = () => { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `Assinatura de e-mail - ${f.nome.value.trim() || c.nome}.png`; document.body.appendChild(a); a.click(); a.remove(); };
  return m;
}

// ---------- Exportar lista de colaboradores: a pessoa escolhe as informações e o formato ----------
// grupos sensíveis (documentos, banco/PIX, salário) só aparecem para RH/DP/administrador
const COL_EXP = [
  ['Identificação', false, [['matricula', 'Matrícula', 1], ['numero_registro', 'Nº ficha de registro'], ['nome', 'Nome', 1], ['nome_social', 'Nome social'], ['apelido', 'Apelido'], ['status', 'Situação', 1]]],
  ['Contrato', false, [['cargo', 'Cargo', 1], ['cbo', 'CBO'], ['setor', 'Setor', 1], ['centro_custo', 'Centro de custo'], ['tipo_contrato', 'Tipo de contrato'], ['data_admissao', 'Admissão', 1], ['experiencia_fim1', 'Fim da experiência (1º)'], ['experiencia_fim2', 'Fim da experiência (2º)'],
    ['jornada', 'Jornada'], ['escala', 'Escala'], ['horario_trabalho', 'Horário de trabalho'], ['horario_intervalo', 'Intervalo'], ['gestor', 'Superior imediato', 1], ['data_desligamento', 'Desligamento'], ['motivo_desligamento', 'Motivo do desligamento'], ['observacoes', 'Observações'], ['cracha_nome', 'Nome no crachá']]],
  ['Contato', false, [['telefone', 'Celular pessoal', 1], ['telefone2', 'Telefone 2 (pessoal)'], ['telefone_corporativo', 'Telefone corporativo'], ['email', 'E-mail pessoal'], ['email_corporativo', 'E-mail corporativo'], ['emergencia_nome', 'Contato de emergência'], ['emergencia_parentesco', 'Parentesco (emergência)'], ['emergencia_telefone', 'Telefone de emergência']]],
  ['Endereço', false, [['cep', 'CEP'], ['logradouro', 'Logradouro'], ['numero', 'Número'], ['complemento', 'Complemento'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['uf', 'UF']]],
  ['Dados pessoais', true, [['cpf', 'CPF'], ['data_nascimento', 'Nascimento'], ['idade', 'Idade'], ['sexo', 'Sexo'], ['estado_civil', 'Estado civil'], ['escolaridade', 'Escolaridade'], ['nacionalidade', 'Nacionalidade'], ['naturalidade', 'Naturalidade'],
    ['nome_mae', 'Nome da mãe'], ['nome_pai', 'Nome do pai'], ['raca_cor', 'Raça/cor'], ['pcd', 'PcD'], ['pcd_tipo', 'Tipo de deficiência']]],
  ['Documentos', true, [['rg', 'RG'], ['rg_orgao', 'Órgão emissor'], ['rg_uf', 'UF do RG'], ['rg_emissao', 'Emissão do RG'], ['pis', 'PIS'], ['pis_cadastro', 'PIS cadastro'], ['ctps_numero', 'CTPS nº'], ['ctps_serie', 'CTPS série'], ['ctps_uf', 'CTPS UF'], ['ctps_emissao', 'CTPS emissão'], ['titulo_eleitor', 'Título de eleitor'], ['titulo_zona', 'Zona'], ['titulo_secao', 'Seção'], ['reservista', 'Reservista']]],
  ['CNH, cursos e segurança', false, [['cnh_numero', 'CNH nº'], ['cnh_categoria', 'CNH categoria'], ['cnh_validade', 'CNH validade'], ['cnh_primeira', 'CNH 1ª habilitação'], ['cnh_emissao', 'CNH emissão'], ['cnh_uf', 'CNH UF'], ['cnh_ear', 'CNH com EAR'], ['curso_mopp', 'MOPP'], ['curso_mopp_validade', 'MOPP validade'], ['curso_indivisiveis', 'Cargas indivisíveis'], ['curso_indivisiveis_validade', 'Indivisíveis validade'],
    ['tipo_sanguineo', 'Tipo sanguíneo'], ['brigadista', 'Brigadista'], ['cipeiro', 'CIPA'], ['cipa_funcao', 'Função na CIPA']]],
  ['Bancário', true, [['banco', 'Banco'], ['agencia', 'Agência'], ['conta', 'Conta'], ['tipo_conta', 'Tipo de conta'], ['pix_tipo', 'Tipo de PIX'], ['pix_chave', 'Chave PIX']]],
  ['Remuneração', true, [['salario', 'Salário']]],
];
async function exportarColaboradores(idsTela, ss, cgs, pre = null) {
  const rhv = editaRH(), grupos = COL_EXP.filter(g => !g[1] || rhv);
  let lembra = null; try { lembra = JSON.parse(localStorage.getItem('col-exp') || 'null'); } catch (e) { }
  if (pre) lembra = { ...(lembra || {}), ...pre };
  const marc = k => lembra?.campos ? lembra.campos.includes(k) : !!grupos.flatMap(g => g[2]).find(c => c[0] === k)?.[2];
  const r = await modal(`<form><h2>Exportar lista de colaboradores</h2><div class="form">
    <label class="campo">Quem entra<select name="quem"><option value="ativos" ${lembra?.quem !== 'tela' && lembra?.quem !== 'quadro' ? 'selected' : ''}>Somente ativos</option><option value="quadro" ${lembra?.quem === 'quadro' ? 'selected' : ''}>Quadro atual (ativos, férias, afastados, aviso prévio, em admissão)</option><option value="tela" ${lembra?.quem === 'tela' ? 'selected' : ''}>Exatamente a lista da tela (${idsTela.length})</option></select></label>
    <label class="campo">Formato<select name="fmt">${[['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF'], ['csv', 'CSV (separado por ;)'], ['creare', 'CSV Creare (importação de motoristas)']].map(([v, t]) => `<option value="${v}" ${lembra?.fmt === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label class="campo" id="cx-grupo">Grupo no Creare<input name="grupo_creare" value="${esc(lembra?.grupo || '')}" placeholder="ex.: Grupo 1"></label>
    <p class="largo muted" id="cx-creare" style="margin:0">No <b>CSV Creare</b> as colunas já saem no modelo de importação de motoristas do Creare (nome, CPF, matrícula, CNH, contato, endereço e datas da CNH); as informações marcadas abaixo não se aplicam.</p>
    <div class="campo largo"><span>Informações <button type="button" class="btn peq" data-cx="1">Marcar tudo</button> <button type="button" class="btn peq" data-cx="0">Desmarcar tudo</button></span>
      ${grupos.map(([g, sens, cs]) => `<div style="margin:8px 0"><b>${g}</b>${sens ? ' <span class="tag amarelo" title="Dado pessoal sensível (LGPD): só RH/DP/administrador veem esta opção">sensível</span>' : ''}<div style="display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:4px">
        ${cs.map(([k, t]) => `<label class="check"><input type="checkbox" name="c_${k}" ${marc(k) ? 'checked' : ''}> ${t}</label>`).join('')}</div></div>`).join('')}</div></div>
    <p class="muted">Dados pessoais e bancários só devem ser enviados a quem precisa deles (LGPD). As escolhas ficam lembradas para a próxima vez.</p>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Exportar</button></div></form>`,
    { aoAbrir: m => { $$('[data-cx]', m).forEach(b => b.onclick = () => $$('input[name^=c_]', m).forEach(c => (c.checked = b.dataset.cx === '1')));
      const fs = $('[name=fmt]', m), ver = () => { const cr = fs.value === 'creare'; $('#cx-grupo', m).hidden = !cr; $('#cx-creare', m).hidden = !cr; }; fs.addEventListener('change', ver); ver(); } });
  if (!r) return;
  const campos = grupos.flatMap(g => g[2]).filter(([k]) => r['c_' + k]); if (!campos.length && r.fmt !== 'creare') return aviso('Marque ao menos uma informação.', true);
  try { localStorage.setItem('col-exp', JSON.stringify({ quem: r.quem, fmt: r.fmt, campos: campos.map(c => c[0]), grupo: r.grupo_creare || '' })); } catch (e) { }
  const filtro = r.quem === 'tela' ? `id=in.(${idsTela.join(',') || '00000000-0000-0000-0000-000000000000'})` : r.quem === 'ativos' ? 'status=eq.ativo' : 'status=in.(em_admissao,ativo,ferias,afastado,aviso_previo)';
  const [cs, ccs] = await Promise.all([api.listar('colaboradores', `select=*&ativo=eq.true&${filtro}&order=nome&limit=5000`), centros().catch(() => [])]);
  const cpf = c => { c = soDigitos(c || ''); return c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : c; };
  const sn = v => v == null ? '' : v ? 'Sim' : 'Não', dts = new Set(['data_admissao', 'experiencia_fim1', 'experiencia_fim2', 'data_desligamento', 'data_nascimento', 'rg_emissao', 'cnh_validade', 'curso_mopp_validade', 'curso_indivisiveis_validade']);
  const val = (c, k) => { const cg = cgs.find(x => x.id === c.cargo_id);
    switch (k) { case 'status': return (STATUS_COLAB[c.status] || [c.status])[0]; case 'cargo': return cg?.nome || ''; case 'cbo': return cg?.cbo || ''; case 'setor': return ss.find(x => x.id === c.setor_id)?.nome || '';
      case 'centro_custo': return ccs.find(x => x.id === c.centro_custo_id)?.nome || ''; case 'tipo_contrato': return TIPOS_CONTRATO[c.tipo_contrato] || c.tipo_contrato || '';
      case 'gestor': return [c.gestor, ...(c.gestores_extra || [])].filter(g => g?.nome).map(g => g.nome).join(', '); case 'cpf': return cpf(c.cpf);
      case 'idade': { if (!c.data_nascimento) return ''; const n = new Date(c.data_nascimento + 'T12:00:00'), h = new Date(); let i = h.getFullYear() - n.getFullYear(); if (h < new Date(h.getFullYear(), n.getMonth(), n.getDate())) i--; return i; }
      case 'salario': return c.salario != null ? Number(c.salario) : '';
      case 'telefone': case 'telefone2': case 'telefone_corporativo': case 'emergencia_telefone': return typeof fmtTel === 'function' ? fmtTel(c[k] || '') : (c[k] || '');
      case 'cep': { const d = soDigitos(c.cep || ''); return d.length === 8 ? d.slice(0, 5) + '-' + d.slice(5) : d; }
      case 'pcd': case 'cnh_ear': case 'curso_mopp': case 'curso_indivisiveis': case 'brigadista': case 'cipeiro': return sn(c[k]);
      default: return dts.has(k) || /^\d{4}-\d{2}-\d{2}$/.test(String(c[k] ?? '')) ? (c[k] ? dataBR(c[k]) : '') : (c[k] ?? ''); } };
  if (r.fmt === 'creare') { // modelo de importação de motoristas do Creare (import-template-drivers.csv)
    const CAB = ['primeiro_nome', 'segundo_nome', 'grupo', 'cpf', 'matricula', 'cnh', 'cracha', 'email', 'data_nascimento', 'celular', 'telefone', 'cep', 'numero', 'rua', 'bairro', 'cidade', 'estado', 'pais', 'complemento', 'codigo_pais', 'cnh_categoria', 'cnh_expiracao', 'cnh_emissao', 'cnh_primeira_emissao'];
    const q = v => { v = String(v ?? '').trim(); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }, d = v => soDigitos(v || ''), iso = v => v ? String(v).slice(0, 10) : '';
    const ls = cs.map(c => { const p = String(c.nome || '').trim().split(/\s+/);
      return [p[0] || '', p.slice(1).join(' '), r.grupo_creare || '', d(c.cpf), c.matricula || '', d(c.cnh_numero), '', (c.email_corporativo || c.email || '').trim(), iso(c.data_nascimento), d(c.telefone), d(c.telefone2),
        d(c.cep), c.numero || '', c.logradouro || '', c.bairro || '', c.cidade || '', c.uf || '', 'Brasil', c.complemento || '', 'br', c.cnh_categoria || '', iso(c.cnh_validade), iso(c.cnh_emissao), iso(c.cnh_primeira)]; });
    baixarArquivo([CAB, ...ls].map(l => l.map(q).join(',')).join('\r\n'), `Creare motoristas ${hojeISO()}.csv`, 'text/csv;charset=utf-8');
    const semCnh = cs.filter(c => !c.cnh_numero).length;
    return aviso(`${cs.length} colaborador(es) no modelo do Creare.${semCnh ? ` ${semCnh} sem CNH cadastrada.` : ''}`); }
  const linhas = cs.map(c => campos.map(([k]) => val(c, k))), cab = campos.map(c => c[1]);
  const quem = { ativos: 'ativos', quadro: 'quadro atual', tela: 'lista filtrada' }[r.quem], nome = `Colaboradores ${quem} ${hojeISO()}`;
  if (r.fmt === 'xlsx') { await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); const ws = XLSX.utils.aoa_to_sheet([cab, ...linhas]);
    ws['!cols'] = cab.map((t, i) => ({ wch: Math.min(45, Math.max(t.length, ...linhas.map(l => String(l[i] ?? '').length)) + 2) })); ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: cab.length - 1 } }) };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Colaboradores'); XLSX.writeFile(wb, nome + '.xlsx'); }
  else if (r.fmt === 'csv') { const q = v => { v = String(v ?? ''); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    baixarArquivo('\ufeff' + [cab, ...linhas.map(l => l.map(v => typeof v === 'number' ? String(v).replace('.', ',') : v))].map(l => l.map(q).join(';')).join('\r\n'), nome + '.csv', 'text/csv;charset=utf-8'); }
  else { await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
    const pdf = new jspdf.jsPDF({ orientation: cab.length > 5 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    pdf.setFontSize(13); pdf.text(`Verbo Logística · Colaboradores (${quem}) · ${cs.length} pessoa(s)`, 30, 32); pdf.setFontSize(8); pdf.text(`Gerado em ${dataHoraBR(new Date().toISOString())} por ${estado.usuario?.nome || ''}`, 30, 46);
    pdf.autoTable({ head: [cab], body: linhas.map(l => l.map(v => typeof v === 'number' && cab.includes('Salário') ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : String(v ?? ''))), startY: 56, styles: { fontSize: cab.length > 12 ? 6 : cab.length > 8 ? 7 : 8, cellPadding: 3 }, headStyles: { fillColor: [11, 107, 79] }, margin: { left: 30, right: 30 } });
    pdf.save(nome + '.pdf'); }
  aviso(`${cs.length} colaborador(es) exportado(s).`);
}

// ---------- Formulário ----------
rota('/rh/colaboradores/novo', tela => formColaborador(tela));
rota('/rh/colaboradores/editar/:id', async (tela, id) => formColaborador(tela, await api.um('colaboradores', `id=eq.${id}&select=*`)));

async function formColaborador(tela, c = null) {
  if (!editaRH()) { tela.innerHTML = '<div class="cartao vazio">Sem permissão.</div>'; return; }
  const [ss, cgs, ccs, us, bancos, cols] = await Promise.all([setoresL(), cargosL(), centros(), usuarios(), listaBancos(),
    api.listar('colaboradores', 'select=id,nome&ativo=eq.true&status=in.(ativo,ferias,afastado,aviso_previo,em_admissao)&order=nome')]);
  const v = k => esc(c?.[k] ?? '');
  const sel = (nome, ops, atual, vazio = '') => `<select name="${nome}" data-valor="${esc(atual ?? '')}"><option value="">${vazio}</option>${ops.map(([val, t]) => `<option value="${esc(val)}" ${String(val) === String(atual ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const campo = (rot, html, largo) => `<label class="campo ${largo ? 'largo' : ''}">${rot}${html}</label>`;
  const inp = (k, extra = '') => `<input name="${k}" value="${v(k)}" ${extra}>`;
  const dt = k => `<input type="date" name="${k}" value="${v(k)}">`;
  const fotosHtml = typeof htmlFotosColaborador === 'function' ? await htmlFotosColaborador(c, true).catch(() => '') : '';
  tela.innerHTML = `
    <div class="topo"><div><h1>${c ? 'Editar ' + esc(c.nome) : 'Novo colaborador'}</h1><p class="sub">Campos com * são obrigatórios. O restante pode ser completado durante a admissão.</p></div></div>
    <datalist id="lista-bancos">${bancos.map(b => `<option value="${String(b.code).padStart(3, '0')} · ${esc(b.name)}">`).join('')}</datalist>
    <form id="f-col">
      <div class="cartao"><h2>Situação e contrato</h2><div class="form">
        ${campo('Matrícula', inp('matricula', 'placeholder="Informe a matrícula" autocomplete="off" maxlength="20"'))}${campo('Nº da ficha de registro', inp('numero_registro', 'placeholder="Ex.: 000001" maxlength="20"'))}
        ${campo('Situação *', sel('status', Object.entries(STATUS_COLAB).map(([k, x]) => [k, x[0]]), c?.status || 'candidato'))}
        ${campo('Cargo', sel('cargo_id', cgs.filter(x => x.ativo).map(x => [x.id, x.nome]), c?.cargo_id, 'Selecione…'))}
        ${campo('Setor', sel('setor_id', ss.filter(x => x.ativo).map(x => [x.id, x.nome]), c?.setor_id, 'Selecione…'))}
        ${campo('Centro de custo', sel('centro_custo_id', ccs.filter(x => x.ativo).map(x => [x.id, x.nome]), c?.centro_custo_id, 'Selecione…'))}
        ${campo('Plano de contas (folha)', `<select name="conta_id">${await opcoesContas(c?.conta_id || null, ['custo', 'despesa'])}</select>`)}
        ${campo('Tipo de contrato', sel('tipo_contrato', Object.entries(TIPOS_CONTRATO), c?.tipo_contrato || 'clt'))}
        ${campo('Data de admissão', dt('data_admissao'))}
        ${campo('Jornada', inp('jornada', 'placeholder="Ex.: 44h semanais / 12x36"'))}${campo('Horário de trabalho', inp('horario_trabalho', 'placeholder="Ex.: das 07:30 às 17:18"'))}${campo('Horário de intervalo', inp('horario_intervalo', 'placeholder="Ex.: das 12:00 às 13:00"'))}
        ${campo('Escala', inp('escala', 'placeholder="Ex.: Turno A, 2MW"'))}
        ${campo('Salário (R$)', `<input name="salario" inputmode="decimal" value="${c?.salario != null ? Number(c.salario).toFixed(2).replace('.', ',') : ''}">`)}
        <div class="campo"><span id="rot-gestor">Gestor imediato</span>${htmlSelPessoas('gestor', [c?.gestor, ...(c?.gestores_extra || [])].filter(Boolean), 'Buscar colaborador, usuário ou fornecedor…', 1)}<span class="muted" id="dica-gestor" hidden>Motorista pode ter mais de um líder imediato (líderes de campo). O primeiro é o que aparece no organograma.</span></div>
        ${campo('Acesso ao sistema (usuário)', sel('usuario_id', us.filter(u => u.ativo).map(u => [u.id, u.nome + ' · ' + loginDe(u)]), c?.usuario_id, 'Sem acesso'))}
        ${c?.status === 'desligado' || c?.data_desligamento ? campo('Data do desligamento', dt('data_desligamento')) + campo('Motivo do desligamento', inp('motivo_desligamento'), true) : ''}
      </div></div>
      <div class="cartao"><h2>Dados pessoais</h2><div class="form">
        ${campo('Nome completo *', inp('nome', 'required'), true)}
        ${campo('Nome social', inp('nome_social'))}${campo('Apelido (como é chamado)', inp('apelido'))}
        ${campo('CPF', `<input name="cpf" value="${esc(fmtCPF(c?.cpf || ''))}" inputmode="numeric">`)}
        ${campo('Data de nascimento', dt('data_nascimento'))}
        ${campo('Tipo sanguíneo', sel('tipo_sanguineo', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(x => [x, x]), c?.tipo_sanguineo, 'Não informado'))}
        <div class="campo largo"><span>Segurança do trabalho (aparece no crachá)</span><div class="cr-seg">
          <label class="check"><input type="checkbox" name="brigadista" ${c?.brigadista ? 'checked' : ''}> Brigadista (brigada de emergência)</label>
          <label class="check"><input type="checkbox" name="cipeiro" id="f-cipeiro" ${c?.cipeiro ? 'checked' : ''}> Membro da CIPA (cipeiro)</label>
          <label class="campo" id="f-cipa-fn" ${c?.cipeiro ? '' : 'hidden'}>Função na CIPA${sel('cipa_funcao', ['Presidente', 'Vice-presidente', 'Secretário(a)', 'Titular', 'Suplente', 'Designado (NR-05)'].map(x => [x, x]), c?.cipa_funcao, 'Não informada')}</label></div></div>
        ${campo('RG', inp('rg'))}${campo('Órgão emissor', inp('rg_orgao'))}${campo('UF do RG', sel('rg_uf', UFS.map(u => [u, u]), c?.rg_uf))}${campo('Emissão do RG', dt('rg_emissao'))}
        ${campo('Sexo', sel('sexo', [['F', 'Feminino'], ['M', 'Masculino'], ['Outro', 'Outro']], c?.sexo))}
        ${campo('Estado civil', sel('estado_civil', ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'].map(x => [x, x]), c?.estado_civil))}
        ${campo('Raça/cor (eSocial)', sel('raca_cor', ['Branca', 'Preta', 'Parda', 'Amarela', 'Indígena', 'Não informada'].map(x => [x, x]), c?.raca_cor))}
        ${campo('Escolaridade', sel('escolaridade', ['Fundamental incompleto', 'Fundamental completo', 'Médio incompleto', 'Médio completo', 'Técnico', 'Superior incompleto', 'Superior completo', 'Pós-graduação'].map(x => [x, x]), c?.escolaridade))}
        ${campo('Nacionalidade', inp('nacionalidade'))}${campo('Naturalidade (cidade/UF)', inp('naturalidade'))}
        ${campo('Nome da mãe', inp('nome_mae'), true)}${campo('Nome do pai', inp('nome_pai'), true)}
        <label class="check largo"><input type="checkbox" name="pcd" ${c?.pcd ? 'checked' : ''}> Pessoa com deficiência (PcD)</label>${campo('Tipo de deficiência', inp('pcd_tipo'))}
      </div></div>
      <div class="cartao"><h2>Documentos trabalhistas e CNH</h2><div class="form">
        ${campo('PIS/PASEP/NIS', inp('pis', 'inputmode="numeric"'))}${campo('CTPS (número)', inp('ctps_numero'))}${campo('CTPS (série)', inp('ctps_serie'))}${campo('CTPS (UF)', sel('ctps_uf', UFS.map(u => [u, u]), c?.ctps_uf))}${campo('Expedição da CTPS', dt('ctps_emissao'))}${campo('PIS cadastrado em', dt('pis_cadastro'))}
        ${campo('Título de eleitor', inp('titulo_eleitor'))}${campo('Zona', inp('titulo_zona'))}${campo('Seção', inp('titulo_secao'))}${campo('Reservista', inp('reservista'))}
        ${campo('CNH (número)', inp('cnh_numero', 'inputmode="numeric"'))}
        ${campo('Categoria', sel('cnh_categoria', ['A', 'B', 'AB', 'C', 'AC', 'D', 'AD', 'E', 'AE'].map(x => [x, x]), c?.cnh_categoria))}
        ${campo('Validade da CNH', dt('cnh_validade'))}${campo('1ª habilitação', dt('cnh_primeira'))}${campo('Emissão da CNH', dt('cnh_emissao'))}${campo('UF da CNH', sel('cnh_uf', UFS.map(u => [u, u]), c?.cnh_uf))}
        <label class="check"><input type="checkbox" name="cnh_ear" ${c?.cnh_ear ? 'checked' : ''}> CNH com EAR (exerce atividade remunerada)</label>
        <label class="check"><input type="checkbox" name="curso_indivisiveis" ${c?.curso_indivisiveis ? 'checked' : ''}> Curso de transporte de cargas indivisíveis (consta na CNH)</label>${campo('Validade do curso de cargas indivisíveis', dt('curso_indivisiveis_validade'))}
        <label class="check"><input type="checkbox" name="curso_mopp" ${c?.curso_mopp ? 'checked' : ''}> MOPP — transporte de produtos perigosos (consta na CNH)</label>${campo('Validade do MOPP', dt('curso_mopp_validade'))}
        <div class="largo muted" id="aviso-cnh"></div>
      </div></div>
      <div class="cartao"><h2>Contato e endereço</h2><div class="form">
        ${campo('Celular pessoal', `<input name="telefone" value="${esc(fmtTel(c?.telefone || ''))}">`)}${campo('Outro telefone pessoal', `<input name="telefone2" value="${esc(fmtTel(c?.telefone2 || ''))}">`)}${campo('Telefone corporativo', `<input name="telefone_corporativo" value="${esc(fmtTel(c?.telefone_corporativo || ''))}" placeholder="usado na assinatura de e-mail">`)}
        ${campo('E-mail pessoal', inp('email', 'type="email"'))}${campo('E-mail corporativo', inp('email_corporativo', 'type="email" placeholder="usado na assinatura de e-mail"'))}
        ${campo('CEP', `<input name="cep" value="${esc(fmtCEP(c?.cep || ''))}" inputmode="numeric">`)}${campo('Logradouro', inp('logradouro'), true)}
        ${campo('Número', inp('numero'))}${campo('Complemento', inp('complemento'))}${campo('Bairro', inp('bairro'))}${campo('Cidade', inp('cidade'))}
        ${campo('UF', sel('uf', UFS.map(u => [u, u]), c?.uf))}
        ${campo('Contato de emergência', inp('emergencia_nome'))}${campo('Parentesco', inp('emergencia_parentesco'))}${campo('Telefone de emergência', `<input name="emergencia_telefone" value="${esc(fmtTel(c?.emergencia_telefone || ''))}">`)}
      </div></div>
      <div class="cartao"><h2>Dados bancários (salário e reembolsos)</h2><div class="form">
        ${campo('Banco', `<input name="banco" list="lista-bancos" value="${esc(c?.banco ? nomeBanco(c.banco, bancos) : '')}">`, true)}
        ${campo('Agência', inp('agencia'))}${campo('Conta', inp('conta'))}${campo('Tipo', sel('tipo_conta', ['Corrente', 'Poupança', 'Salário', 'Pagamento'].map(x => [x, x]), c?.tipo_conta))}
        ${campo('Tipo de chave Pix', sel('pix_tipo', TIPOS_PIX.map(x => [x, x]), c?.pix_tipo))}${campo('Chave Pix', inp('pix_chave'), true)}
      </div></div>
      ${fotosHtml ? `<div class="cartao"><h2>Fotos</h2><p class="muted" style="margin-top:0">São duas fotos: a da ficha de registro (3x4 formal) e a que o colaborador escolheu para o crachá. O crachá usa só a foto do crachá.</p>${fotosHtml}</div>` : ''}
      <div class="cartao"><h2>Observações</h2><textarea name="observacoes" rows="3" style="width:100%">${v('observacoes')}</textarea></div>
      <div class="acoes"><button class="btn prim">Salvar</button><a class="btn" href="javascript:history.back()">Cancelar</a></div>
    </form>`;
  const f = $('#f-col');
  f.cpf.addEventListener('input', e => { e.target.value = mascaraDoc(e.target.value.slice(0, 14)); });
  ['telefone', 'telefone2', 'telefone_corporativo', 'emergencia_telefone'].forEach(n => f[n].addEventListener('input', e => { const d = soDigitos(e.target.value).slice(0, 11); e.target.value = d.length > 9 ? fmtTel(d) : d; }));
  f.cep.addEventListener('input', async e => { const d = soDigitos(e.target.value).slice(0, 8); e.target.value = fmtCEP(d);
    if (d.length === 8 && !f.logradouro.value) try { const x = await consultarCEP(d); f.logradouro.value = x.logradouro || ''; f.bairro.value = x.bairro || ''; f.cidade.value = x.localidade || ''; f.uf.value = x.uf || ''; f.numero.focus(); } catch {} });
  ligarNovoCargo(f.cargo_id);
  pessoasOrg().then(ps => ligarSelPessoas(f, ps.filter(p => !c || p.colaborador_id !== c.id && !(c.usuario_id && p.usuario_id === c.usuario_id))));
  let _usCPF = null;
  f.cpf?.addEventListener('input', async () => { const d = soDigitos(f.cpf.value); if (d.length !== 11) return;
    _usCPF = _usCPF || await api.listar('usuarios', 'select=id,nome,email,cpf,telefone&ativo=eq.true').catch(() => []);
    const u = _usCPF.find(x => x.cpf === d);
    if (u && f.usuario_id && !f.usuario_id.value) { f.usuario_id.value = u.id; aviso(`Este CPF tem acesso ao sistema (${u.nome}): ligado ao colaborador.`); }
    if (u) { ['telefone', 'email'].forEach(n => { if (f[n] && !f[n].value && u[n]) { f[n].value = u[n]; f[n].dispatchEvent(new Event('input', { bubbles: true })); } }); } });
  f.cipeiro?.addEventListener('change', () => { $('#f-cipa-fn').hidden = !f.cipeiro.checked; if (!f.cipeiro.checked) f.cipa_funcao.value = ''; });
  f.cargo_id.addEventListener('change', () => { const cg = cgs.find(x => x.id === f.cargo_id.value); if (cg?.setor_id && !f.setor_id.value) f.setor_id.value = cg.setor_id; avisoCNH(); modoGestor(); });
  // motorista: mais de um líder imediato (líderes de campo)
  const ehMotorista = () => !!cgs.find(x => x.id === f.cargo_id.value)?.motorista;
  const modoGestor = () => { const box = $('[data-selpes="gestor"]', f), m = ehMotorista(); if (!box) return;
    if (m) delete box.dataset.max; else box.dataset.max = '1';
    $('#rot-gestor', f).textContent = m ? 'Líderes imediatos (líderes de campo)' : 'Gestor imediato'; $('#dica-gestor', f).hidden = !m; };
  modoGestor();
  const ordemCNH = { A: 0, B: 1, AB: 1, C: 2, AC: 2, D: 3, AD: 3, E: 4, AE: 4 };
  const cnhAtende = (cat, min) => { const nv = { B: 1, C: 2, D: 3, E: 4 }, alto = x => Math.max(0, ...[...String(x)].map(c => nv[c] || 0));
    return (!String(min).includes('A') || String(cat).includes('A')) && alto(cat) >= alto(min); };
  const avisoCNH = () => {
    const cg = cgs.find(x => x.id === f.cargo_id.value), cat = f.cnh_categoria.value, msgs = [];
    if (cg?.motorista) {
      if (!cat) msgs.push(`O cargo ${cg.nome} exige CNH ${cg.cnh_minima || ''}.`);
      else if (cg.cnh_minima && !cnhAtende(cat, cg.cnh_minima)) msgs.push(`⚠️ A CNH ${cat} não atende ao exigido para ${cg.nome} (${cg.cnh_minima}).`);
      if (!f.cnh_ear.checked) msgs.push('Motorista profissional precisa da observação EAR na CNH.');
      if (cg.exige_indivisiveis && !f.curso_indivisiveis.checked) msgs.push(`O cargo ${cg.nome} exige o curso de transporte de cargas indivisíveis na CNH.`);
      if (cg.exige_mopp && !f.curso_mopp.checked) msgs.push(`O cargo ${cg.nome} exige MOPP.`);
    }
    if (f.cnh_validade.value && f.cnh_validade.value < hojeISO()) msgs.push('⚠️ CNH vencida.');
    if (f.curso_indivisiveis.checked && f.curso_indivisiveis_validade.value && f.curso_indivisiveis_validade.value < hojeISO()) msgs.push('⚠️ Curso de cargas indivisíveis vencido.');
    if (f.curso_mopp.checked && f.curso_mopp_validade.value && f.curso_mopp_validade.value < hojeISO()) msgs.push('⚠️ MOPP vencido.');
    $('#aviso-cnh').innerHTML = msgs.map(esc).join('<br>');
  };
  ['cnh_categoria', 'cnh_validade', 'cnh_ear', 'curso_indivisiveis', 'curso_indivisiveis_validade', 'curso_mopp', 'curso_mopp_validade'].forEach(n => f[n].addEventListener('change', avisoCNH)); avisoCNH();
  f.onsubmit = async e => {
    e.preventDefault();
    const d = formDados(f);
    if (d.cpf && !cpfValido(d.cpf)) return aviso('CPF inválido: confira os números.', true);
    const dados = {};
    for (const [k, val] of Object.entries(d)) { if (k.startsWith('_')) continue; dados[k] = typeof val === 'boolean' ? val : (val === '' ? null : val); }
    Object.assign(dados, { matricula: String(d.matricula || '').trim() || null, cpf: soDigitos(d.cpf) || null, telefone: soDigitos(d.telefone) || null, telefone2: soDigitos(d.telefone2) || null, telefone_corporativo: soDigitos(d.telefone_corporativo) || null,
      emergencia_telefone: soDigitos(d.emergencia_telefone) || null, cep: soDigitos(d.cep) || null, salario: num(d.salario),
      banco: (d.banco || '').match(/^\d{1,3}/)?.[0] || d.banco || null, gestor: lerPessoas(d.gestor)[0] || null, gestores_extra: ehMotorista() ? lerPessoas(d.gestor).slice(1) : [] });
    await ocupado(e.submitter, async () => {
      try {
        let id = c?.id;
        if (c) await api.alterar('colaboradores', `id=eq.${id}`, dados); else [{ id }] = await api.inserir('colaboradores', dados);
        try { if (d._foto_ficha?.length) await salvarFotoColaborador(id, d._foto_ficha[0], 'ficha');
              if (d._foto_cracha?.length) await salvarFotoColaborador(id, d._foto_cracha[0], 'cracha'); }
        catch (err) { aviso('Colaborador salvo, mas a foto não foi enviada: ' + err.message, true); }
        aviso('Colaborador salvo.'); location.hash = '#/rh/colaboradores/ver/' + id;
      } catch (err) { falha(/matricula/i.test(err.message) ? new Error(`Já existe um colaborador com a matrícula ${dados.matricula}.`) : /duplicate|unique/i.test(err.message) ? new Error('Já existe um colaborador com esse CPF (ou esse usuário já está ligado a outro colaborador).') : err); }
    });
  };
}

// ---------- Ficha do colaborador ----------
rota('/rh/colaboradores/ver/:id', async (tela, id) => {
  const c = await api.um('colaboradores', `id=eq.${id}&select=*`);
  if (!c) { tela.innerHTML = '<div class="cartao vazio">Colaborador não encontrado ou sem acesso.</div>'; return; }
  const aba = estado.params.get('aba') || 'dados';
  const [ss, cgs, tipos, docs, deps, adms, gerados] = await Promise.all([setoresL(), cargosL(), tiposDocRH(),
    api.listar('colaborador_documentos', `colaborador_id=eq.${id}&ativo=eq.true&order=criado_em.desc`),
    api.listar('colaborador_dependentes', `colaborador_id=eq.${id}&ativo=eq.true&order=nome`),
    api.listar('admissoes', `colaborador_id=eq.${id}&order=criado_em.desc`).catch(() => []),
    api.listar('documentos_gerados', `colaborador_id=eq.${id}&select=*,modelo:modelos_documentos(titulo,codigo)&order=gerado_em.desc&limit=50`).catch(() => [])]);
  const cargo = cgs.find(x => x.id === c.cargo_id), setor = ss.find(x => x.id === c.setor_id);
  const pode = editaRH();
  const atuais = docs.filter(d => !d.substituido_em);
  const exigidos = tipos.filter(t => t.ativo && exigidoPara(t, cargo?.motorista));
  const faltam = exigidos.filter(t => !atuais.some(d => d.tipo_id === t.id));
  const venc = atuais.filter(d => d.vencimento && !d.dispensado && diasAte(d.vencimento) <= 30);
  const admAtual = adms.find(a => a.status === 'em_andamento');
  const abas = [['dados', 'Dados'], ['docs', `Documentos${faltam.length ? ` (${faltam.length} faltando)` : ''}`], ['deps', `Dependentes (${deps.length})`], ['admissao', 'Admissão'], ['ferias', 'Férias'], ['treinamentos', 'Treinamentos'], ['avaliacoes', 'Avaliações'], ['disciplinar', 'Disciplinar'], ['patrimonio', 'Patrimônio e EPI'], ['ssma', 'Saúde e segurança'], ['desligamento', 'Desligamento'], ['gerados', 'Documentos gerados']];
  const linha = (k, val) => `<div><div class="muted">${k}</div><b>${val ? esc(val) : '—'}</b></div>`;
  const fotosFicha = aba === 'dados' && typeof htmlFotosColaborador === 'function' ? await htmlFotosColaborador(c, false).catch(() => '') : '';
  const conteudo = {
    dados: `${fotosFicha ? `<div class="cartao">${fotosFicha}</div>` : ''}<div class="cartao"><div class="form">
        ${linha('Matrícula', c.matricula)}${linha('CPF', fmtCPF(c.cpf || ''))}${linha('Nascimento', c.data_nascimento ? `${dataBR(c.data_nascimento)} (${idade(c.data_nascimento)} anos)` : '')}
        ${linha('RG', fmtRG(c.rg, c.rg_orgao, c.rg_uf))}${linha('Estado civil', c.estado_civil)}${linha('Tipo sanguíneo', c.tipo_sanguineo)}${linha('Segurança do trabalho', [c.brigadista && 'Brigadista', c.cipeiro && ('CIPA' + (c.cipa_funcao ? ' · ' + c.cipa_funcao : ''))].filter(Boolean).join(' · '))}${linha('Escolaridade', c.escolaridade)}
        ${linha('Mãe', c.nome_mae)}${linha('PIS', c.pis)}${linha('CTPS', [c.ctps_numero, c.ctps_serie, c.ctps_uf].filter(Boolean).join(' / '))}
        ${linha('CNH nº', c.cnh_numero)}${linha('CNH categoria', c.cnh_categoria)}${linha('CNH validade', dataBR(c.cnh_validade))}${linha('CNH 1ª habilitação', dataBR(c.cnh_primeira))}${linha('CNH emissão', dataBR(c.cnh_emissao))}${linha('CNH UF', c.cnh_uf)}${c.cnh_numero || c.cnh_categoria ? linha('CNH com EAR', c.cnh_ear ? 'Sim' : 'Não') : ''}${linha('Cursos especializados', [c.curso_indivisiveis && 'Cargas indivisíveis' + (c.curso_indivisiveis_validade ? ' (até ' + dataBR(c.curso_indivisiveis_validade) + ')' : ''), c.curso_mopp && 'MOPP' + (c.curso_mopp_validade ? ' (até ' + dataBR(c.curso_mopp_validade) + ')' : '')].filter(Boolean).join(' · '))}
        ${linha('Telefone corporativo', c.telefone_corporativo ? fmtTel(c.telefone_corporativo) : '')}${linha('E-mail corporativo', c.email_corporativo)}${linha('Telefone pessoal', [c.telefone, c.telefone2].filter(Boolean).map(fmtTel).join(' · '))}${linha('E-mail pessoal', c.email)}
        <div class="largo">${linha('Endereço', [c.logradouro, c.numero, c.complemento, c.bairro, [c.cidade, c.uf].filter(Boolean).join('/'), c.cep && 'CEP ' + fmtCEP(c.cep)].filter(Boolean).join(', '))}</div>
        ${linha('Emergência', [c.emergencia_nome, c.emergencia_parentesco, fmtTel(c.emergencia_telefone || '')].filter(Boolean).join(' · '))}
        ${linha('Contrato', [TIPOS_CONTRATO[c.tipo_contrato], c.jornada, c.escala].filter(Boolean).join(' · '))}
        ${linha('Admissão', dataBR(c.data_admissao))}${c.experiencia_fim2 && ['clt', 'experiencia'].includes(c.tipo_contrato) ? linha('Experiência', `${dataBR(c.experiencia_fim1)} e ${dataBR(c.experiencia_fim2)}`) : ''}
        ${c.salario != null ? linha('Salário', brl(c.salario)) : ''}${linha('Pix', c.pix_chave)}${linha((c.gestores_extra || []).length ? 'Líderes imediatos' : 'Gestor imediato', [c.gestor, ...(c.gestores_extra || [])].filter(g => g?.nome).map(g => g.nome + (g.fornecedor_id ? ' (fornecedor)' : g.externo ? ' (externo)' : '')).join(', '))}
        ${c.status === 'desligado' ? linha('Desligamento', `${dataBR(c.data_desligamento)} · ${c.motivo_desligamento || ''}`) : ''}
        ${c.observacoes ? `<div class="largo"><div class="muted">Observações</div><div style="white-space:pre-line">${esc(c.observacoes)}</div></div>` : ''}
      </div></div>`,
    docs: `<div class="cartao"><div class="topo" style="margin:0 0 8px"><h2 style="margin:0">Documentos</h2>${pode ? '<button class="btn prim peq" id="novo-doc-rh">+ Documento</button>' : ''}</div>
        ${faltam.length ? `<div class="alerta-obs" style="margin-bottom:10px"><b>Faltam ${faltam.length} documento(s) obrigatório(s) para o cargo:</b> ${faltam.map(t => esc(t.nome)).join(' · ')}</div>` : '<p class="muted">Todos os documentos obrigatórios do cargo foram entregues.</p>'}
        ${[...Object.entries(CATEG_DOC_RH), ...[...new Set(tipos.map(t => t.categoria))].filter(k => !CATEG_DOC_RH[k]).map(k => [k, k])].map(([cat, nomeCat]) => { const ts = tipos.filter(t => t.categoria === cat && (atuais.some(d => d.tipo_id === t.id) || exigidoPara(t, cargo?.motorista)));
          if (!ts.length) return ''; return `<h3 style="margin:14px 0 6px">${nomeCat}</h3><ul class="lista-simples">${ts.map(t => { const d = atuais.find(x => x.tipo_id === t.id);
            return `<li style="flex-wrap:wrap"><span>${d ? (d.dispensado ? '➖' : '✅') : '⏳'} <b>${esc(t.nome)}</b>${d?.numero ? ` <span class="muted">nº ${esc(d.numero)}</span>` : ''}
              ${d?.vencimento && !d.dispensado ? ' ' + tagDoc({ tem_validade: true, vencimento: d.vencimento }) + ` <span class="muted">vence ${dataBR(d.vencimento)}</span>` : ''}${d?.dispensado ? ' <span class="tag">Não se aplica</span>' : ''}${!d ? ' <span class="tag amarelo">Pendente</span>' : ''}</span>
              <span class="acoes">${d ? `<span class="anx-doc" data-id="${d.id}"></span>` : ''}${pode ? `<button class="btn peq" data-tipo="${t.id}">${d ? 'Atualizar' : 'Receber'}</button>` : ''}${pode && d ? `<button class="btn peq perigo" data-exdoc="${d.id}" data-nome="${esc(t.nome)}" title="Excluir este documento da ficha (fica registrado quem excluiu e o motivo)">Excluir</button>` : ''}</span></li>`; }).join('')}</ul>`; }).join('')}
      </div>`,
    deps: `<div class="cartao"><div class="topo" style="margin:0 0 8px"><h2 style="margin:0">Dependentes</h2>${pode ? '<button class="btn prim peq" id="novo-dep">+ Dependente</button>' : ''}</div>
        ${deps.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Nome</th><th>Parentesco</th><th>Nascimento</th><th>CPF</th><th>IR</th><th>Salário-família</th><th>Plano de saúde</th><th></th></tr></thead><tbody>
          ${deps.map(x => `<tr><td data-r="Nome">${esc(x.nome)}</td><td data-r="Parentesco">${esc(x.parentesco)}</td><td data-r="Nascimento">${dataBR(x.data_nascimento)}${x.data_nascimento ? ` (${idade(x.data_nascimento)})` : ''}</td>
            <td data-r="CPF">${esc(fmtCPF(x.cpf || ''))}</td><td data-r="IR">${x.dependente_ir ? 'Sim' : 'Não'}</td><td data-r="Salário-família">${x.salario_familia ? 'Sim' : 'Não'}</td><td data-r="Plano">${x.plano_saude ? 'Sim' : 'Não'}</td>
            <td>${pode ? `<button class="btn peq perigo" data-rem-dep="${x.id}">Remover</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum dependente.</div>'}</div>`,
    admissao: '<div id="adm-box" class="cartao"><div class="carregando">Carregando…</div></div>',
    ...Object.fromEntries(['ferias', 'treinamentos', 'avaliacoes', 'disciplinar', 'patrimonio', 'ssma', 'desligamento'].map(k => [k, '<div id="aba-extra" class="cartao"><div class="carregando">Carregando…</div></div>'])),
    gerados: `<div class="cartao"><div class="topo" style="margin:0 0 8px"><h2 style="margin:0">Documentos gerados</h2><button class="btn prim peq" id="gerar-doc">+ Gerar documento</button></div>
        ${gerados.length ? `<ul class="lista-simples">${gerados.map(g => `<li><span>${esc(g.modelo?.titulo || '')} <span class="muted">${esc(g.modelo?.codigo || '')}</span></span><span class="muted">${dataHoraBR(g.gerado_em)}</span></li>`).join('')}</ul>` : '<div class="vazio">Nenhum documento gerado ainda.</div>'}</div>`,
  };
  tela.innerHTML = `
    <div class="topo"><div><h1>${esc(c.nome)}</h1><p class="sub">${tagColab(c.status)} · ${esc([cargo?.nome, setor?.nome, c.matricula && 'matrícula ' + c.matricula].filter(Boolean).join(' · '))}</p></div>
      <div class="acoes">${pode ? `<a class="btn" href="#/rh/colaboradores/editar/${id}">Editar</a>` : ''}<button class="btn" id="gerar-topo">Gerar documento</button>${pode ? `<a class="btn" href="#/rh/crachas?c=${id}">Crachá</a><button class="btn" id="ass-email" title="Gera a assinatura de e-mail no padrão Verbo, com os dados corporativos">Assinatura de e-mail</button>` : ''}<a class="btn" href="#/rh/colaboradores">Voltar</a></div></div>
    ${venc.length ? `<div class="cartao alerta-obs">⚠️ ${venc.map(d => `${esc(tipos.find(t => t.id === d.tipo_id)?.nome || '')} ${diasAte(d.vencimento) < 0 ? 'vencido em' : 'vence em'} ${dataBR(d.vencimento)}`).join(' · ')}</div>` : ''}
    <div class="abas">${abas.map(([k, t]) => `<a href="#/rh/colaboradores/ver/${id}?aba=${k}" class="${k === aba ? 'ativa' : ''}">${t}</a>`).join('')}</div>
    ${conteudo[aba] || conteudo.dados}`;
  $('#ass-email')?.addEventListener('click', () => assinaturaEmail(c, cargo?.nome));
  $$('.anx-doc', tela).forEach(async el => { el.innerHTML = await htmlAnexos('documento_colaborador', el.dataset.id); });
  const gerar = async () => { const ms = await api.listar('modelos_documentos', 'select=*&ativo=eq.true&vigente=eq.true&order=setor,titulo');
    const r = await modal(`<form><h2>Gerar documento para ${esc(c.nome)}</h2><div class="form"><label class="campo largo">Modelo<select name="m" required>
      ${SETORES_MODELO.filter(s => ms.some(m => m.setor === s)).map(s => `<optgroup label="${s}">${ms.filter(m => m.setor === s).map(m => `<option value="${m.id}">${esc(m.titulo)}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Continuar</button></div></form>`);
    if (r) await gerarDocumento(ms.find(m => m.id === r.m), id); };
  $('#gerar-topo').onclick = gerar; $('#gerar-doc')?.addEventListener('click', gerar);

  // receber / atualizar documento
  const receberDoc = async tipoId => {
    const r = await modal(`<form><h2>Documento do colaborador</h2><div class="form">
      <label class="campo largo">Tipo<select name="tipo" required>${tipos.filter(t => t.ativo).map(t => `<option value="${t.id}" ${t.id === tipoId ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
      <label class="campo">Número<input name="numero"></label><label class="campo">Emissão / realização<input type="date" name="emissao"></label>
      <label class="campo" id="c-venc">Vencimento<input type="date" name="vencimento"></label>
      <div class="largo muted" id="d-orient"></div>
      <label class="check largo"><input type="checkbox" name="dispensado"> Não se aplica a este colaborador</label>
      <label class="campo largo">Observação<input name="observacao"></label>
      <label class="campo largo">Arquivo (PDF ou foto)<input type="file" name="arquivos" accept="image/*,application/pdf" multiple></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`, {
      aoAbrir: raiz => { const f = $('form', raiz); const sinc = () => { const t = tipos.find(x => x.id === f.tipo.value);
          $('#c-venc', raiz).hidden = !t?.tem_validade; $('#d-orient', raiz).textContent = [t?.orientacao, t?.tem_validade && t?.validade_meses ? `Sem data de vencimento, o sistema calcula ${t.validade_meses} meses após a emissão.` : ''].filter(Boolean).join(' ');
          if (f.emissao.value && t?.validade_meses && !f.vencimento.value) f.vencimento.value = somaMeses(f.emissao.value, t.validade_meses); };
        f.tipo.onchange = sinc; f.emissao.onchange = sinc; sinc(); },
      validar: d => !d.dispensado && !d.arquivos.length ? 'Anexe o arquivo do documento (ou marque "Não se aplica").' : null });
    if (!r) return;
    try {
      const [doc] = await api.inserir('colaborador_documentos', { colaborador_id: id, tipo_id: r.tipo, numero: r.numero || null, emissao: r.emissao || null,
        vencimento: r.vencimento || null, dispensado: !!r.dispensado, observacao: [r.tipo_outro, r.observacao].filter(Boolean).join(' — ') || null });
      await anexar('documento_colaborador', doc.id, r.arquivos); aviso('Documento registrado.'); navegar();
    } catch (err) { falha(err); }
  };
  $('#novo-doc-rh')?.addEventListener('click', () => receberDoc(''));
  $$('[data-exdoc]', tela).forEach(b => b.addEventListener('click', async () => {
    const m = await confirmar(`Excluir "${b.dataset.nome}" da ficha? O arquivo sai da ficha e dos documentos; fica registrado quem excluiu e o motivo. Informe o motivo:`, { comMotivo: true, botao: 'Excluir documento' });
    if (!m) return; try { await api.rpc('excluir_documento_colaborador', { p_doc: b.dataset.exdoc, p_motivo: m }); aviso('Documento excluído da ficha.'); navegar(); } catch (err) { falha(err); } }));
  $$('[data-tipo]', tela).forEach(b => b.addEventListener('click', () => receberDoc(b.dataset.tipo)));

  $('#novo-dep')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Novo dependente</h2><div class="form">
      <label class="campo largo">Nome *<input name="nome" required></label>
      <label class="campo">Parentesco *<select name="parentesco" required>${['Filho(a)', 'Enteado(a)', 'Cônjuge', 'Companheiro(a)', 'Pai', 'Mãe', 'Outro'].map(x => `<option>${x}</option>`).join('')}</select></label>
      <label class="campo">Nascimento<input type="date" name="data_nascimento"></label><label class="campo">CPF<input name="cpf"></label>
      <label class="check"><input type="checkbox" name="dependente_ir"> Dependente de IR</label><label class="check"><input type="checkbox" name="salario_familia"> Salário-família</label>
      <label class="check"><input type="checkbox" name="plano_saude"> Plano de saúde</label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`,
      { validar: d => d.cpf && !cpfValido(d.cpf) ? 'CPF do dependente inválido.' : null });
    if (!r) return;
    try { await api.inserir('colaborador_dependentes', { colaborador_id: id, nome: r.nome, parentesco: r.parentesco, data_nascimento: r.data_nascimento || null,
            cpf: soDigitos(r.cpf) || null, dependente_ir: !!r.dependente_ir, salario_familia: !!r.salario_familia, plano_saude: !!r.plano_saude }); aviso('Dependente incluído.'); navegar(); }
    catch (err) { falha(err); }
  });
  $$('[data-rem-dep]', tela).forEach(b => b.addEventListener('click', async () => {
    if (!await confirmar('Remover este dependente?', { botao: 'Remover' })) return;
    try { await api.alterar('colaborador_dependentes', `id=eq.${b.dataset.remDep}`, { ativo: false }); navegar(); } catch (err) { falha(err); }
  }));

  if (aba === 'admissao') await painelAdmissao($('#adm-box'), c, admAtual, adms, cargo, cgs, faltam);
  if (typeof ABAS_RH_EXTRA !== 'undefined' && ABAS_RH_EXTRA[aba]) { await ABAS_RH_EXTRA[aba]($('#aba-extra'), c, { cargo, cgs }); if (typeof ferramentasExportacao === 'function') ferramentasExportacao(tela); }
});

// ---------- Admissão ----------
async function painelAdmissao(box, c, adm, adms, cargo, cgs, faltam) {
  if (typeof painelAdmissaoNovo === 'function') return painelAdmissaoNovo(box, c, adm, adms);
  const pode = editaRH();
  if (!adm) {
    box.innerHTML = `<h2>Admissão</h2>${adms.length ? `<ul class="lista-simples">${adms.map(a => `<li><span>${esc(a.numero || '')} ${tag(a.status === 'concluida' ? 'aprovado' : a.status === 'cancelada' ? 'cancelado' : 'pendente')}</span><span class="muted">${a.concluida_em ? 'concluída em ' + dataBR(a.concluida_em) : dataBR(a.data_prevista)}</span></li>`).join('')}</ul>` : ''}
      ${pode && ['candidato', 'desligado', 'em_admissao'].includes(c.status) ? `<form class="form" id="f-adm" style="margin-top:10px">
        <label class="campo">Cargo *<select name="cargo" required><option value="">Selecione…</option>${cgs.filter(x => x.ativo).map(x => `<option value="${x.id}" ${x.id === c.cargo_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></label>
        <label class="campo">Início previsto *<input type="date" name="data" required value="${c.data_admissao || ''}"></label>
        <div class="largo"><button class="btn prim">Iniciar admissão</button></div></form>` : `<p class="muted">${c.status === 'ativo' ? 'Colaborador já admitido.' : ''}</p>`}`;
    ligarNovoCargo($('#f-adm [name=cargo]'));
    $('#f-adm')?.addEventListener('submit', async e => { e.preventDefault(); const d = formDados(e.target);
      try { await api.rpc('iniciar_admissao', { p_colaborador: c.id, p_cargo: d.cargo, p_data: d.data }); aviso('Admissão iniciada.'); navegar(); } catch (err) { falha(err); } });
    return;
  }
  const etapas = await api.listar('admissao_etapas', `admissao_id=eq.${adm.id}&order=ordem`);
  const feitas = etapas.filter(x => x.status !== 'pendente').length;
  const pct = Math.round((feitas + (faltam.length ? 0 : 1)) / (etapas.length + 1) * 100);
  box.innerHTML = `<div class="topo" style="margin:0 0 8px"><div><h2 style="margin:0">Admissão ${esc(adm.numero || '')}</h2><div class="muted">Início previsto ${dataBR(adm.data_prevista)} · ${pct}% concluído</div></div>
      ${pode ? '<div class="acoes"><button class="btn ok" id="concluir-adm">Concluir admissão</button><button class="btn perigo" id="cancelar-adm">Cancelar</button></div>' : ''}</div>
    <div class="progresso"><div style="width:${pct}%"></div></div>
    <ul class="lista-simples" style="margin-top:10px">
      <li><span>${faltam.length ? '⏳' : '✅'} <b>Documentos obrigatórios do cargo</b> ${faltam.length ? `<span class="muted">faltam ${faltam.length}</span>` : ''}</span><a class="btn peq" href="#/rh/colaboradores/ver/${c.id}?aba=docs">Ver documentos</a></li>
      ${etapas.map(x => `<li style="flex-wrap:wrap"><span>${x.status === 'feito' ? '✅' : x.status === 'nao_se_aplica' ? '➖' : '⏳'} <b>${esc(x.etapa)}</b> <span class="muted">${esc(x.setor)}${x.data ? ' · ' + dataBR(x.data) : ''}${x.observacao ? ' · ' + esc(x.observacao) : ''}</span></span>
        ${pode ? `<span class="acoes"><select data-etapa="${x.id}" aria-label="Situação da etapa"><option value="pendente" ${x.status === 'pendente' ? 'selected' : ''}>Pendente</option><option value="feito" ${x.status === 'feito' ? 'selected' : ''}>Feito</option><option value="nao_se_aplica" ${x.status === 'nao_se_aplica' ? 'selected' : ''}>Não se aplica</option></select>
          ${/exame admissional|toxicol/i.test(x.etapa) ? `<button class="btn peq" data-enc="${/toxicol/i.test(x.etapa) ? 'RH-FOR-003' : 'RH-FOR-001'}">Gerar encaminhamento</button>` : ''}
          ${/Documentos admissionais/i.test(x.etapa) ? '<button class="btn peq" data-enc="RH-LST-001">Lista de documentos</button>' : ''}</span>` : ''}</li>`).join('')}
    </ul>`;
  $$('[data-etapa]', box).forEach(s => s.addEventListener('change', async () => {
    let obs = null; if (s.value === 'nao_se_aplica') { obs = await confirmar('Por que esta etapa não se aplica?', { comMotivo: true, botao: 'Confirmar' }); if (!obs) { s.value = 'pendente'; return; } }
    try { await api.alterar('admissao_etapas', `id=eq.${s.dataset.etapa}`, { status: s.value, data: s.value === 'pendente' ? null : hojeISO(), feito_por: estado.usuario.id, ...(obs ? { observacao: obs } : {}) }); navegar(); } catch (err) { falha(err); }
  }));
  $$('[data-enc]', box).forEach(b => b.addEventListener('click', async () => {
    const m = await api.um('modelos_documentos', `codigo=eq.${b.dataset.enc}&vigente=eq.true&ativo=eq.true&select=*`);
    if (!m) return aviso('Modelo não encontrado na biblioteca.', true);
    await gerarDocumento(m, c.id);
  }));
  $('#concluir-adm')?.addEventListener('click', async () => {
    if (!await confirmar('Concluir a admissão? O colaborador passa para "Ativo".', { botao: 'Concluir' })) return;
    try { await api.rpc('concluir_admissao', { p_admissao: adm.id }); aviso('Admissão concluída. Bem-vindo(a)!'); navegar(); } catch (err) { falha(err); }
  });
  $('#cancelar-adm')?.addEventListener('click', async () => {
    const motivo = await confirmar('Cancelar esta admissão?', { comMotivo: true, botao: 'Cancelar admissão' }); if (!motivo) return;
    try { await api.alterar('admissoes', `id=eq.${adm.id}`, { status: 'cancelada', motivo_cancelamento: motivo });
          await api.alterar('colaboradores', `id=eq.${c.id}`, { status: 'candidato' }); aviso('Admissão cancelada.'); navegar(); } catch (err) { falha(err); }
  });
}

rota('/rh/admissoes', async tela => {
  const sts = pLista('status', 'todas'), st = sts[0];
  const adms = await api.listar('admissoes', `select=*,colab:colaboradores(id,nome),cargo:cargos(nome),etapas:admissao_etapas(status)&${temTodos(sts) ? 'status=neq.x' : 'status=in.(' + sts.join(',') + ')'}&order=data_prevista`);
  tela.innerHTML = `
    <div class="topo"><div><h1>Admissões</h1><p class="sub">${adms.length} processo(s)</p></div>${editaRH() ? '<a class="btn prim" href="#/rh/colaboradores/novo">+ Novo candidato</a>' : ''}</div>
    <form class="filtros" id="filtros"><select name="status">${[['em_andamento', 'Em andamento'], ['concluida', 'Concluídas'], ['cancelada', 'Canceladas'], ['todas', 'Todas']].map(([v, t]) => `<option value="${v}" ${v === st ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn">Filtrar</button></form>
    <div class="cartao">${adms.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Nº</th><th>Colaborador</th><th>Cargo</th><th>Início previsto</th><th>Etapas</th></tr></thead><tbody>
      ${adms.map(a => { const et = a.etapas || [], n = et.length, f = et.filter(x => x.status !== 'pendente').length;
        return `<tr class="clicavel" onclick="location.hash='#/rh/colaboradores/ver/${a.colab?.id}?aba=admissao'"><td data-r="Nº">${esc(a.numero || '')}</td><td data-r="Colaborador">${esc(a.colab?.nome || '')}</td>
        <td data-r="Cargo">${esc(a.cargo?.nome || '')}</td><td data-r="Início">${dataBR(a.data_prevista)}${a.status === 'em_andamento' && a.data_prevista < hojeISO() ? ' <span class="tag vermelho">atrasada</span>' : ''}</td>
        <td data-r="Etapas">${f}/${n}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma admissão.</div>'}</div>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); location.hash = '#/rh/admissoes?status=' + formDados(e.target).status; };
});

rota('/rh/documentos', async tela => {
  const faixas = pLista('faixa', 'todos'), faixa = faixas[0];
  const ds = await api.listar('v_docs_colaborador_vencimento', `${filtroOu(faixas.map(f => ({ vencidos: 'faixa=eq.vencido', proximos: 'faixa=in.(vencido,vence_30,vence_60)' })[f] ?? '')) || 'faixa=neq.x'}&order=vencimento`);
  tela.innerHTML = `
    <div class="topo"><div><h1>Documentos dos colaboradores</h1><p class="sub">CNH, ASO, toxicológico, cursos e demais documentos com validade</p></div></div>
    <form class="filtros" id="filtros"><select name="faixa">${[['proximos', 'Vencidos e próximos 60 dias'], ['vencidos', 'Só vencidos'], ['todos', 'Todos com validade']].map(([v, t]) => `<option value="${v}" ${v === faixa ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn">Filtrar</button></form>
    <div class="cartao">${ds.length ? tabelaDocsRH(ds) : '<div class="vazio">Nenhum documento nesta situação. 🎉</div>'}</div>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); location.hash = '#/rh/documentos?faixa=' + formDados(e.target).faixa; };
});
