// Verbo Gestão — Biblioteca de modelos de documentos (todos os setores) e geração de documentos preenchidos
'use strict';

const SETORES_MODELO = ['RH', 'DP', 'SSMA', 'Manutenção', 'Operação', 'CCO', 'Almoxarifado', 'Patrimônio', 'Qualidade', 'Financeiro', 'Compras', 'Administrativo', 'Geral'];
const CATEG_MODELO = ['Termo', 'Encaminhamento', 'Lista', 'Formulário', 'Contrato', 'Declaração', 'Política', 'POP', 'IT', 'Manual', 'Checklist', 'Comunicado', 'Outro'];
const editaModelos = () => tem('administrador', 'rh', 'dp', 'financeiro', 'comprador', 'operacao', 'manutencao', 'almoxarifado');
const MESES_EXT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dataExtenso = iso => { const [a, m, d] = iso.split('-'); return `${Number(d)} de ${MESES_EXT[Number(m) - 1]} de ${a}`; };

// Carrega bibliotecas externas só quando precisa (Excel, Word)
const _scripts = {};
function carregarScript(url) {
  return (_scripts[url] ||= new Promise((ok, erro) => {
    const s = document.createElement('script'); s.src = url; s.onload = ok;
    s.onerror = () => { delete _scripts[url]; erro(new Error('Não foi possível carregar um componente. Verifique a internet e tente de novo.')); };
    document.head.appendChild(s);
  }));
}

// ---------- Dados disponíveis para preencher os modelos ----------
async function contextoDocumento(colaboradorId, empEscolhida = null, resp = null) {
  const emp = empEscolhida || (typeof empresasL === 'function' ? (await empresasL().catch(() => []))[0] : (await api.listar('empresa', 'select=*&ativo=eq.true&limit=1').catch(() => [{}]))[0]) || {};
  const ctx = { empresa: { ...emp, nome_fantasia: emp.nome_fantasia || emp.razao_social || '', cnpj: emp.cnpj ? fmtCNPJ(emp.cnpj) : '', endereco: (typeof empresaEndereco === 'function' && empresaEndereco(emp)) || emp.endereco || '',
                           telefone: emp.telefone ? fmtTel(emp.telefone) : '', _bruto: emp },
                responsavel: resp ? { ...resp, cpf: resp.cpf ? fmtCPF(resp.cpf) : '' } : { nome: estado.usuario.nome, cargo: '', cpf: '', email: emailReal(estado.usuario.email) },
                usuario: { nome: estado.usuario.nome },
                hoje: dataBR(hojeISO()), hoje_extenso: dataExtenso(hojeISO()) };
  if (colaboradorId) {
    const c = await api.um('colaboradores', `id=eq.${colaboradorId}&select=*,cargo:cargos(nome,cbo,motorista),setor:setores(nome)`);
    if (c) {
      const tipos = await api.listar('rh_tipos_documento', 'select=nome,exigido_admissao,orientacao&ativo=eq.true&order=ordem');
      const exigidos = tipos.filter(t => t.exigido_admissao === 'todos' || (t.exigido_admissao === 'motoristas' && c.cargo?.motorista));
      const opcionais = tipos.filter(t => t.exigido_admissao === 'opcional');
      ctx.colaborador = {
        ...c, cargo: c.cargo?.nome || '', cbo: c.cargo?.cbo || '', setor: c.setor?.nome || '',
        cpf: fmtCPF(c.cpf || ''), data_nascimento: dataBR(c.data_nascimento), data_admissao: dataBR(c.data_admissao), cnh_validade: dataBR(c.cnh_validade),
        telefone: fmtTel(c.telefone || ''), rg: fmtRG(c.rg, c.rg_orgao, c.rg_uf, ' '),
        endereco: [c.logradouro, c.numero, c.complemento, c.bairro, [c.cidade, c.uf].filter(Boolean).join('/'), c.cep && 'CEP ' + c.cep].filter(Boolean).join(', '),
        emergencia: [c.emergencia_nome, c.emergencia_parentesco, fmtTel(c.emergencia_telefone || '')].filter(Boolean).join(' · '),
        dados_bancarios: [c.banco && 'Banco ' + c.banco, c.agencia && 'Ag. ' + c.agencia, c.conta && 'Conta ' + c.conta, c.pix_chave && 'Pix ' + c.pix_chave].filter(Boolean).join(' · '),
      };
      // campos do Registro de Empregado (RH-FOR-002)
      const deps = await api.listar('colaborador_dependentes', `colaborador_id=eq.${c.id}&ativo=eq.true&order=nome&select=nome,parentesco,data_nascimento`).catch(() => []);
      const fotoUrl = c.foto_caminho ? await api.linkArquivo(c.foto_caminho).catch(() => '') : '';
      Object.assign(ctx.colaborador, {
        numero_registro: c.numero_registro || '', rg_numero: c.rg || '', rg_emissao: dataBR(c.rg_emissao), rg_orgao_uf: [c.rg_orgao, c.rg_uf].filter(Boolean).join('/'),
        ctps_emissao: dataBR(c.ctps_emissao), pis_cadastro: dataBR(c.pis_cadastro), fgts_opcao: dataBR(c.data_admissao), data_desligamento: dataBR(c.data_desligamento),
        tipo_desligamento: c.motivo_desligamento || '', pais: /brasil/i.test(c.nacionalidade || 'Brasileira') ? 'BRASIL' : (c.nacionalidade || ''),
        sexo_txt: ({ F: 'Feminino', M: 'Masculino' })[c.sexo] || c.sexo || '', pcd_txt: c.pcd ? 'Sim' + (c.pcd_tipo ? ' · ' + c.pcd_tipo : '') : 'Não',
        telefone2_fmt: fmtTel(c.telefone2 || ''), cargo_maiusc: (c.cargo?.nome || '').toUpperCase(), funcao: '',
        salario_fmt: c.salario != null ? Number(c.salario).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '', salario_por: c.salario != null ? 'Mês' : '',
        horario_trabalho: c.horario_trabalho || '', horario_intervalo: c.horario_intervalo || '', banco_nome: typeof nomeBanco === 'function' && c.banco ? nomeBanco(c.banco) : (c.banco || ''),
        endereco_registro: [[c.logradouro, c.numero, c.complemento, c.bairro, c.cidade, c.uf].filter(Boolean).join(', '), c.cep && 'CEP: ' + (typeof fmtCEP === 'function' ? fmtCEP(c.cep) : c.cep)].filter(Boolean).join(' - '),
        beneficiarios_html: deps.map(d => `${esc(d.nome)}${d.parentesco ? ' (' + esc(d.parentesco) + ')' : ''}${d.data_nascimento ? ' · ' + dataBR(d.data_nascimento) : ''}`).join('<br>'),
        foto_html: fotoUrl ? `<img src="${esc(fotoUrl)}" alt="">` : 'Foto 3x4' });
      ctx.lista_documentos_admissionais = `<ol>${exigidos.map(t => `<li>${esc(t.nome)}${t.orientacao ? ` <i>(${esc(t.orientacao)})</i>` : ''}</li>`).join('')}</ol>`
        + (opcionais.length ? `<p><b>Quando se aplicar:</b></p><ul>${opcionais.map(t => `<li>${esc(t.nome)}${t.orientacao ? ` <i>(${esc(t.orientacao)})</i>` : ''}</li>`).join('')}</ul>` : '');
    }
  }
  return ctx;
}
const lacunasDoModelo = html => [...new Set([...String(html || '').matchAll(/\{\{\s*[#^\/]?\s*\?([^}]+?)\s*\}\}/g)].map(m => m[1].trim()))];
// tipo de cada lacuna pelo próprio texto: "(a, b ou c)" vira lista; datas, CPF, clínica, equipamento e observações têm campo próprio
function lacunaInfo(l) {
  if (/^benef[ií]cio\s*:/i.test(l)) return { rot: l.replace(/^benef[ií]cio\s*:\s*/i, ''), tipo: 'check', ops: null, dica: '' };   // item opcional: marcado entra no documento
  const m = l.match(/^(.*?)\s*\(([^)]*)\)\s*$/), base = (m ? m[1] : l).trim(), par = m ? m[2].trim() : '';
  let ops = par && !/^(ex\.?|conforme)/i.test(par) && /,| ou /.test(par) ? par.split(/\s*,\s*|\s+ou\s+/).map(x => x.trim()).filter(Boolean).map(x => x[0].toUpperCase() + x.slice(1)) : null;
  if (/prazo de guarda/i.test(base)) ops = ['6 meses', '12 meses', '24 meses'];
  const rot = ops || /^ex\.?/i.test(par) ? base : l;
  const tipo = /nome do candidato/i.test(l) ? 'cand_nome' : /cpf do candidato/i.test(l) ? 'cand_cpf' : /endere[çc]o da cl[ií]nica/i.test(l) ? 'endclinica'
    : /^(cl[ií]nica|laborat)/i.test(l) ? 'clinica' : /equipamento|placa/i.test(l) ? 'equip' : /data e hor/i.test(l) ? 'datahora'
    : /^data\b|prazo para entrega/i.test(l) ? 'data' : /\bcpf\b/i.test(l) ? 'cpf' : /observa|exames complementares/i.test(l) ? 'longo' : 'texto';
  return { rot, tipo, ops, dica: /exames complementares/i.test(l) ? 'Conforme o PCMSO; deixe em branco se não houver' : '' };
}
function preencherModelo(html, ctx, respostas = {}) {
  const vazio = /<!--sem-timbrado-->/.test(html || '') ? '' : '__________';   // formulários oficiais: campo vazio fica em branco
  return String(html || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, chave) => {
    if (chave.startsWith('?')) return esc(respostas[chave.slice(1).trim()] || '__________________');
    if (chave === 'lista_documentos_admissionais') return ctx.lista_documentos_admissionais || '<p><i>(escolha um colaborador para listar os documentos do cargo)</i></p>';
    const v = chave.split('.').reduce((o, k) => (o == null ? o : o[k]), ctx);
    if ((/(^|\.)tabela_/.test(chave) || /_html$/.test(chave)) && v) return v;   // tabelas e textos montados pelo sistema (já escapados)
    return v == null || v === '' ? vazio : esc(v);
  });
}
// Documentos gerados: papel timbrado oficial (cabeçalho, marca d'água e rodapé repetem em cada página)
const CSS_DOC = `@page{size:A4;margin:0}*{box-sizing:border-box}html,body{margin:0}
  body{font-family:Helvetica,Arial,sans-serif;color:#252e35;font-size:12.5px;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  h1,h2,h3{color:#252e35;line-height:1.25}h2{font-size:16px}table{border-collapse:collapse}td,th{vertical-align:top}
  .tb-cab{position:fixed;top:0;left:0;width:210mm;height:30.7mm}
  .tb-cab .fx{position:absolute;left:0;top:0;width:210mm;height:30.7mm}.tb-cab .lg{position:absolute;left:20mm;top:7.95mm;width:53.9mm;height:14.8mm}
  .tb-marca{position:fixed;left:96.3mm;top:186mm;width:137.6mm;opacity:1;z-index:-1}
  .tb-rod{position:fixed;left:0;bottom:0;width:210mm;height:22mm}
  .tb-rod .t{position:absolute;left:20mm;right:20mm;top:3mm;font-size:7.5pt;color:#6b7378;line-height:1.55}
  .tb-rod .t b{color:#252e35;letter-spacing:.9mm;margin-right:2mm}.tb-rod .t i{font-style:normal;color:#dda936;margin:0 2mm}
  .tb-rod .barra{position:absolute;left:0;bottom:0;width:210mm;height:5.8mm}
  .tb-pag{width:100%}.tb-pag>thead td{height:44mm}.tb-pag>tfoot td{height:30mm}.tb-pag>tbody>tr>td{padding:0 20mm}
  .tb-of{text-align:right;font-size:7.5pt;font-weight:bold;color:#dda936;letter-spacing:1.5mm;margin:-6mm 0 4mm}.tb-of span{color:#252e35;letter-spacing:0;margin-left:2mm}
  .tb-cod{font-size:8pt;color:#6b7378;margin-top:18px}
  @media screen{body{background:#e9ecee}.tb-pag{background:#fff;width:210mm;margin:0 auto}.tb-cab,.tb-rod{left:50%;transform:translateX(-105mm)}.tb-marca{display:none}}`;
function paginaDocumento(titulo, corpoHtml, ctx, codigo) {
  // formulários com layout próprio (ex.: Registro de Empregado): página A4 sem o papel timbrado
  if (/<!--sem-timbrado-->/.test(corpoHtml)) return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title>
    <style>html,body{margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${corpoHtml}</body></html>`;
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  const e = ctx.empresa || {};
  const nome = esc((e.nome_fantasia || e.razao_social || 'Verbo Logística').toUpperCase());
  const l1 = [e.cnpj && 'CNPJ ' + e.cnpj, e.endereco].filter(Boolean).map(esc), l2 = [e.site, e.email, e.telefone].filter(Boolean).map(esc);
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${CSS_DOC.replaceAll('%BASE%', base)}</style></head><body>
    <div class="tb-cab"><img class="fx" src="${base}doc-cabecalho.jpg?v=3" alt=""><img class="lg" src="${base}doc-logo.png?v=3" alt=""></div><img class="tb-marca" src="${base}doc-marca.png?v=3" alt="">
    <div class="tb-rod"><div class="t"><b>${nome}</b>${l1.map(t => `<i>|</i>${t}`).join('')}<br>${l2.join('<i>|</i>')}</div><img class="barra" src="${base}doc-rodape.jpg?v=3" alt=""></div>
    <table class="tb-pag"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>
      ${corpoHtml}${codigo ? `<div class="tb-cod">${esc(codigo)}</div>` : ''}</td></tr></tbody></table></body></html>`;
}
// Relatórios (tabelas largas): página simples, em paisagem
const CSS_REL = `body{font-family:Arial,Helvetica,sans-serif;color:#222;font-size:13px;line-height:1.5;margin:28px}h1,h2,h3{color:#1b3a5c}
  table{border-collapse:collapse}td,th{vertical-align:top}.cab{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1b3a5c;padding-bottom:8px;margin-bottom:18px}
  .cab img{height:44px}.rod{margin-top:30px;border-top:1px solid #ccc;padding-top:6px;font-size:10px;color:#777}@media print{body{margin:14mm}}`;
function paginaRelatorio(titulo, corpoHtml, ctx) {
  const logo = location.origin + location.pathname.replace(/[^/]*$/, '') + 'logo.png';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>@page{size:landscape}${CSS_REL}</style></head><body>
    <div class="cab"><img src="${logo}" alt=""><div style="text-align:right;font-size:11px">${esc(ctx.empresa?.razao_social || '')}${ctx.empresa?.cnpj ? '<br>CNPJ ' + esc(ctx.empresa.cnpj) : ''}</div></div>
    ${corpoHtml}<div class="rod">gerado em ${dataHoraBR(new Date().toISOString())} por ${esc(estado.usuario.nome)} · Verbo Gestão</div></body></html>`;
}
function abrirParaImprimir(html) {
  const w = window.open('', '_blank'); if (!w) return aviso('Libere as janelas pop-up para gerar o PDF.', true);
  w.document.write(html.replace('</body>', '<script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body>')); w.document.close();
}
function baixarArquivo(conteudo, nome, tipo) {
  const url = URL.createObjectURL(conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo }));
  const a = document.createElement('a'); a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Gera um documento a partir de um modelo (com colaborador opcional e lacunas)
async function gerarDocumento(modelo, colaboradorId = null, extra = {}) {
  const arquivo = modelo.formato === 'arquivo' ? (await api.listar('anexos', `entidade=eq.modelo&entidade_id=eq.${modelo.id}&cancelado_em=is.null&order=enviado_em.desc&limit=1`))[0] : null;
  const ehWord = arquivo && /\.docx$/i.test(arquivo.nome_original || '');
  if (modelo.formato === 'arquivo' && !ehWord) {   // PDF, planilha etc.: só baixar
    if (!arquivo) return aviso('Este modelo ainda não tem arquivo.', true);
    const w = window.open('', '_blank'); try { w.location = await api.linkArquivo(arquivo.caminho_arquivo); } catch (err) { w?.close(); falha(err); } return;
  }
  // lacunas: do HTML do modelo ou do Word ({{?Pergunta}})
  let lacunas = lacunasDoModelo(modelo.conteudo_html), zip = null, textoTags = modelo.conteudo_html || '';
  if (ehWord) {
    await Promise.all([carregarScript('https://cdn.jsdelivr.net/npm/pizzip@3.1.7/dist/pizzip.min.js'), carregarScript('https://cdn.jsdelivr.net/npm/docxtemplater@3.47.4/build/docxtemplater.js')]);
    const buf = await fetch(await api.linkArquivo(arquivo.caminho_arquivo)).then(r => r.arrayBuffer());
    zip = new PizZip(buf);
    const xml = Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n)).map(n => zip.file(n).asText().replace(/<[^>]+>/g, '')).join(' ');
    lacunas = lacunasDoModelo(xml); textoTags = xml;
  }
  const usa2 = /\{\{\s*[#^]?\s*responsavel2\b/.test(textoTags);   // modelo com segundo assinante da empresa
  // o que o modelo usa → só mostra os campos necessários, já preenchidos ou em lista
  const usaColab = /\{\{\s*colaborador\.|lista_documentos_admissionais/.test(modelo.conteudo_html || '') || ehWord;
  const L = lacunas.map(lacunaInfo), precisa = t => L.some(x => x.tipo === t);
  const [cols, emps, cands, forns, eqs] = await Promise.all([
    api.listar('v_colaboradores_basico', 'select=id,nome,matricula,cargo&order=nome').catch(() => []),   // também para escolher quem assina
    empresasL().catch(() => []),
    precisa('cand_nome') || precisa('cand_cpf') ? api.listar('candidatos', 'select=id,nome,cpf,cargo_pretendido&ativo=eq.true&order=nome').catch(() => []) : [],
    precisa('clinica') ? api.listar('fornecedores', 'select=id,razao_social,nome_fantasia,logradouro,numero,bairro,cidade,uf,cep,categoria,categorias&ativo=eq.true&order=razao_social').catch(() => []) : [],
    precisa('equip') ? api.listar('v_frotas_painel', 'select=id,codigo_frota,placa,modelo&order=codigo_frota').catch(() => []) : []]);
  const nomeForn = f => f.nome_fantasia || f.razao_social;
  const endForn = f => [[f.logradouro, f.numero].filter(Boolean).join(', '), f.bairro, [f.cidade, f.uf].filter(Boolean).join('/'), f.cep && 'CEP ' + f.cep].filter(Boolean).join(', ');
  // só clínicas / laboratórios (pelo nome) e as que já atenderam exames da Verbo; se não houver nenhuma, mostra todos os fornecedores
  const usadas = new Set((forns.length ? await api.listar('exames_ocupacionais', 'select=clinica_id&clinica_id=not.is.null').catch(() => []) : []).map(x => x.clinica_id));
  const ehClinica = f => usadas.has(f.id) || /cl[ií]nic|laborat|medicina|ocupacion|toxicol|diagn[oó]st|exames?\b/i.test([f.razao_social, f.nome_fantasia].join(' '));
  const fornOrd = forns.some(ehClinica) ? forns.filter(ehClinica) : forns;
  const setorEmp = SETOR_MODELO_EMP[modelo.setor] || modelo.setor;
  // quem assina: primeiro o responsável do setor do modelo; depois quem tem o setor no cargo (ex.: "Supervisora Administrativa e RH")
  const chaveSetor = { RH: /\bRH\b|recursos humanos/i, DP: /\bDP\b|departamento pessoal/i }[modelo.setor] || new RegExp(String(modelo.setor || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const nota = x => (x.setor === setorEmp ? 2 : 0) + (chaveSetor.test(x.cargo || '') ? 1 : 0);
  const respsDe = e => [...(e?.responsaveis || [])].sort((a, b) => nota(b) - nota(a));
  const opResp = e => `<optgroup label="Responsáveis da empresa">${respsDe(e).map((x, k) => `<option value="${k}">${esc(x.nome)}${x.cargo ? ' · ' + esc(x.cargo) : ''}${x.setor ? ' (' + esc(x.setor) + ')' : ''}</option>`).join('')}
    <option value="eu">${esc(estado.usuario.nome)} (eu)</option></optgroup>${cols.length ? `<optgroup label="Gestores e colaboradores">${cols.map(c => `<option value="c:${c.id}">${esc(c.nome)}${c.cargo ? ' · ' + esc(c.cargo) : ''}</option>`).join('')}</optgroup>` : ''}`;
  // pessoa escolhida para assinar: responsável cadastrado na empresa, colaborador (nome e cargo da ficha) ou o próprio usuário
  const pessoaResp = (v, e) => { if (!v) return null; if (v === 'eu') return { nome: estado.usuario.nome, cargo: '', cpf: '', email: '' };
    if (String(v).startsWith('c:')) { const c = cols.find(x => x.id === v.slice(2)); return c ? { nome: c.nome, cargo: c.cargo || '', cpf: '', email: '' } : null; }
    const x = respsDe(e)[+v]; return x ? { nome: x.nome, cargo: x.cargo || '', cpf: soDigitos(x.cpf || ''), email: x.email || '' } : null; };
  const campoLacuna = (x, k) => {
    const nm = 'l_' + k, rot = esc(x.rot);
    if (x.tipo === 'check') return `${L.findIndex(y => y.tipo === 'check') === k ? '<div class="largo"><b>Benefícios que constam no documento</b> <span class="muted">(desmarque o que não se aplica ao cargo)</span></div>' : ''}<label class="check"><input type="checkbox" name="${nm}" checked> ${rot}</label>`;
    if (x.tipo === 'cand_nome' || x.tipo === 'cand_cpf') return `<label class="campo"${cands.length ? ' data-cand-manual hidden' : ''}>${rot}<input name="${nm}"${x.tipo === 'cand_cpf' ? ' inputmode="numeric" data-cpf placeholder="000.000.000-00"' : ''}></label>`;
    if (x.tipo === 'endclinica') return `<label class="campo largo">${rot}<input name="${nm}" placeholder="Preenchido ao escolher a clínica"></label>`;
    if (x.tipo === 'clinica') return `<label class="campo largo">${rot}<select name="${nm}" data-clinica><option value="">Escolha…</option>${fornOrd.map(f => `<option value="${esc(nomeForn(f))}" data-end="${esc(endForn(f))}">${esc(nomeForn(f))}${f.cidade ? ' · ' + esc(f.cidade) : ''}</option>`).join('')}<option value="__outro">Outra (digitar)</option></select><input name="${nm}_outro" placeholder="Nome da clínica / laboratório" hidden></label>`;
    if (x.tipo === 'equip') return `<label class="campo largo">${rot}<select name="${nm}"><option value="">Escolha…</option>${eqs.map(e => { const t = [e.codigo_frota, e.placa, e.modelo].filter(Boolean).join(' · '); return `<option>${esc(t)}</option>`; }).join('')}</select></label>`;
    if (x.ops) return `<label class="campo${x.ops.length > 3 ? ' largo' : ''}">${rot}<select name="${nm}" required><option value="">Escolha…</option>${x.ops.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`;
    if (x.tipo === 'datahora') return `<label class="campo">${rot}<input type="datetime-local" name="${nm}" required></label>`;
    if (x.tipo === 'data') return `<label class="campo">${rot}<input type="date" name="${nm}" required></label>`;
    if (x.tipo === 'cpf') return `<label class="campo">${rot}<input name="${nm}" inputmode="numeric" data-cpf placeholder="000.000.000-00"></label>`;
    if (x.tipo === 'longo') return `<label class="campo largo">${rot}<textarea name="${nm}" rows="2" placeholder="${esc(x.dica || 'Opcional')}"></textarea></label>`;
    return `<label class="campo${/item/i.test(x.rot) ? '' : ' largo'}">${rot}<input name="${nm}"></label>`;
  };
  const e0 = emps[0];
  const r = await modal(`<form><h2>Gerar: ${esc(modelo.titulo)}</h2><div class="form">
      ${emps.length > 1 ? `<label class="campo largo">Empresa (CNPJ)<select name="empresa">${emps.map(e => `<option value="${e.id}">${esc(rotEmpresa(e))}</option>`).join('')}</select></label>`
        : emps.length ? `<input type="hidden" name="empresa" value="${e0.id}"><div class="campo largo"><span style="display:block">Empresa</span><b style="display:block;padding:8px 0">${esc(rotEmpresa(e0))}</b></div>` : ''}
      ${emps.length ? `<label class="campo largo">Quem assina pela empresa<select name="resp">${opResp(e0)}</select><small class="muted" id="g-resp"></small></label>` : ''}
      ${emps.length && usa2 ? `<label class="campo largo">Segundo assinante pela empresa<select name="resp2"><option value="">— nenhum —</option>${opResp(e0)}</select></label>` : ''}
      ${cands.length ? `<label class="campo largo">Candidato<select name="cand" required><option value="">Escolha o candidato…</option>${cands.map(c => `<option value="${c.id}">${esc(c.nome)}${c.cargo_pretendido ? ' · ' + esc(c.cargo_pretendido) : ''}</option>`).join('')}<option value="__outro">Não está na lista (digitar)</option></select></label>` : ''}
      ${usaColab ? `<label class="campo largo">Colaborador<select name="colab"><option value="">Escolha o colaborador…</option>
        <option value="__cand">Candidato ainda não admitido (digitar o nome)</option>${cols.map(c => `<option value="${c.id}" ${c.id === colaboradorId ? 'selected' : ''}>${esc(c.nome)}${c.cargo ? ' · ' + esc(c.cargo) : ''}</option>`).join('')}</select></label>
      <div class="largo form" id="g-cand" hidden style="padding:0"><label class="campo largo">Nome completo do candidato *<input name="cand_nome_m"></label><label class="campo">CPF<input name="cand_cpf_m" inputmode="numeric" data-cpf placeholder="000.000.000-00"></label><label class="campo">Cargo<input name="cand_cargo_m"></label></div>` : ''}
      ${L.map(campoLacuna).join('')}
      ${!lacunas.length && !usaColab ? '<p class="muted largo">Este modelo não pede nada: os dados vêm do cadastro.</p>' : ''}</div>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button>
      ${ehWord ? '<button class="btn prim" value="docx">Gerar Word (.docx)</button>' : '<button class="btn" value="doc">Baixar Word</button><button class="btn prim" value="pdf">Gerar PDF</button>'}</div></form>`, {
    validar: d => d.colab === '__cand' && !(d.cand_nome_m || '').trim() ? 'Digite o nome completo do candidato.' : /\{\{\s*colaborador\./.test(modelo.conteudo_html || '') && !d.colab ? 'Escolha o colaborador ou “Candidato ainda não admitido”.' : null,
    aoAbrir: raiz => { const f = $('form', raiz);
      $$('[data-cpf]', f).forEach(i => i.addEventListener('input', () => { const d = i.value.replace(/\D/g, '').slice(0, 11); i.value = d.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2'); }));
      $$('[data-clinica]', f).forEach(sel => sel.addEventListener('change', () => {
        const op = sel.selectedOptions[0], outro = f.elements[sel.name + '_outro']; outro.hidden = sel.value !== '__outro';
        const iEnd = L.findIndex(x => x.tipo === 'endclinica'); if (iEnd >= 0 && op?.dataset.end) f.elements['l_' + iEnd].value = op.dataset.end; }));
      if (f.colab) { const tg = () => { $('#g-cand', f).hidden = f.colab.value !== '__cand'; }; f.colab.addEventListener('change', tg); tg(); }
      if (f.cand) f.cand.addEventListener('change', () => $$('[data-cand-manual]', f).forEach(l => { l.hidden = f.cand.value !== '__outro'; }));
      if (!f.resp) return;
      const empAtual = () => emps.find(x => x.id === f.empresa.value) || e0;
      const info = () => { const x = f.resp.value === 'eu' ? null : pessoaResp(f.resp.value, empAtual());
        $('#g-resp', f).textContent = x ? [x.cargo || 'cargo não informado', x.cpf && 'CPF ' + fmtCPF(x.cpf), x.email].filter(Boolean).join(' · ') : 'Assina como usuário do sistema'; };
      if (f.empresa.tagName === 'SELECT') f.empresa.addEventListener('change', () => { f.resp.innerHTML = opResp(empAtual()); if (f.resp2) f.resp2.innerHTML = '<option value="">— nenhum —</option>' + opResp(empAtual()); info(); });
      f.resp.addEventListener('change', info); info(); } });
  if (!r) return;
  try {
    const empSel = emps.find(e => e.id === r.empresa) || null;
    const respObj = empSel ? (pessoaResp(r.resp, empSel) || { nome: estado.usuario.nome, cargo: '', cpf: '', email: '' }) : null;
    const ehCand = r.colab === '__cand';
    const ctx = Object.assign(await contextoDocumento(ehCand ? null : r.colab || null, empSel, respObj), extra);
    if (usa2) { const r2 = empSel ? pessoaResp(r.resp2, empSel) : null; ctx.responsavel2 = r2 ? { ...r2, cpf: r2.cpf ? fmtCPF(r2.cpf) : '' } : null; }
    if (ehCand) ctx.colaborador = { ...(ctx.colaborador || {}), nome: r.cand_nome_m.trim(), cpf: r.cand_cpf_m ? fmtCPF(soDigitos(r.cand_cpf_m)) : '', cargo: r.cand_cargo_m || '' };
    const cand = cands.find(c => c.id === r.cand);
    const resp_ = (x, k) => { if (x.tipo === 'check') return !!r['l_' + k]; let v = r['l_' + k] || '';
      if (x.tipo === 'cand_nome' && cand) v = cand.nome;
      if (x.tipo === 'cand_cpf' && cand) v = cand.cpf ? fmtCPF(cand.cpf) : '';
      if (x.tipo === 'clinica' && v === '__outro') v = r['l_' + k + '_outro'] || '';
      if (x.tipo === 'data' && /^\d{4}-\d\d-\d\d$/.test(v)) v = dataBR(v);
      if (x.tipo === 'datahora' && v) v = dataBR(v.slice(0, 10)) + ' às ' + v.slice(11, 16);
      return v; };
    const respostas = Object.fromEntries(lacunas.map((l, k) => [l, resp_(L[k], k)]));
    const nomeArq = `${modelo.codigo ? modelo.codigo + ' ' : ''}${modelo.titulo}${ctx.colaborador ? ' - ' + ctx.colaborador.nome : ''}`.replace(/[\\/:*?"<>|]/g, '');
    if (ehWord) {
      const plano = { ...ctx, colaborador: ctx.colaborador || {}, lista_documentos_admissionais: (ctx.lista_documentos_admissionais || '').replace(/<li>/g, '• ').replace(/<[^>]+>/g, '\n').replace(/\n+/g, '\n').trim() };
      const doc = new window.docxtemplater(zip, { paragraphLoop: true, linebreaks: true, delimiters: { start: '{{', end: '}}' },
        nullGetter: () => '__________', parser: tag => ({ get: s => tag.startsWith('?') ? ((v => typeof v === 'boolean' ? v : v || '__________')(respostas[tag.slice(1).trim()])) : tag.split('.').reduce((o, k) => (o == null ? o : o[k]), s) }) });
      doc.render(plano);
      baixarArquivo(doc.getZip().generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), nomeArq + '.docx');
    } else {
      const html = paginaDocumento(modelo.titulo, preencherModelo(modelo.conteudo_html, ctx, respostas), ctx, modelo.codigo ? `${modelo.codigo} v${modelo.versao}` : '');
      if (r._acao === 'doc') baixarArquivo('﻿' + html, nomeArq + '.doc', 'application/msword'); else abrirParaImprimir(html);
    }
    await api.inserir('documentos_gerados', { modelo_id: modelo.id, modelo_versao: modelo.versao, colaborador_id: ehCand ? null : r.colab || null, dados: ehCand ? { ...respostas, candidato: { nome: r.cand_nome_m.trim(), cpf: soDigitos(r.cand_cpf_m || ''), cargo: r.cand_cargo_m || '' } } : respostas }).catch(() => {});
  } catch (err) { falha(err.properties?.errors ? new Error('O arquivo Word tem uma marcação {{ }} incompleta: ' + err.properties.errors.map(e => e.properties?.explanation).join('; ')) : err); }
}

// ---------- Biblioteca ----------
rota('/modelos', async tela => {
  const setores_ = pLista('setor'), setor = setores_.length === 1 ? setores_[0] : '', q = (estado.params.get('q') || '').toLowerCase();
  let ms = await api.listar('modelos_documentos', `select=*&ativo=eq.true&vigente=eq.true&order=setor,categoria,titulo`);
  if (setores_.length) ms = ms.filter(m => setores_.includes(m.setor));
  if (q) ms = ms.filter(m => [m.titulo, m.codigo, m.descricao, m.categoria].join(' ').toLowerCase().includes(q));
  const grupos = {}; ms.forEach(m => (grupos[m.setor] ||= []).push(m));
  tela.innerHTML = `
    <div class="topo"><div><h1>Modelos de documentos${setor ? ' · ' + esc(setor) : ''}</h1><p class="sub">Termos, encaminhamentos, listas, POPs, ITs e manuais prontos para baixar ou gerar já preenchidos</p></div>
      ${editaModelos() ? '<div class="acoes"><button class="btn prim" id="novo-arq">+ Enviar modelo (Word, PDF, Excel)</button><button class="btn" id="novo-html">+ Criar modelo preenchível</button></div>' : ''}</div>
    <form class="filtros" id="filtros"><select name="setor"><option value="">Todos os setores</option>${SETORES_MODELO.map(s => `<option ${s === setor ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <input name="q" value="${esc(estado.params.get('q') || '')}" placeholder="Buscar por título ou código"><button class="btn">Filtrar</button></form>
    ${Object.keys(grupos).length ? Object.entries(grupos).map(([s, lista_]) => `<div class="cartao"><h2>${esc(s)}</h2><ul class="lista-simples">
      ${lista_.map(m => `<li style="flex-wrap:wrap"><span><b>${esc(m.titulo)}</b> <span class="muted">${esc([m.codigo, m.categoria, 'v' + m.versao].filter(Boolean).join(' · '))}</span>
          ${m.formato === 'preenchivel' ? '<span class="tag azul">Preenchível</span>' : '<span class="tag">Arquivo</span>'}${m.descricao ? `<br><span class="muted">${esc(m.descricao)}</span>` : ''}</span>
        <span class="acoes"><button class="btn peq prim" data-gerar="${m.id}">${m.formato === 'preenchivel' ? 'Gerar' : 'Baixar / gerar'}</button>
          ${editaModelos() ? `<button class="btn peq" data-editar="${m.id}">Editar</button>` : ''}</span></li>`).join('')}</ul></div>`).join('')
      : '<div class="cartao vazio">Nenhum modelo cadastrado ainda.</div>'}
    <p class="muted">Dica: em modelos Word, use {{colaborador.nome}}, {{colaborador.cpf}}, {{empresa.razao_social}}, {{hoje_extenso}}… e {{?Pergunta}} para lacunas que o sistema pergunta na hora de gerar.</p>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/modelos?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)); };
  $$('[data-gerar]', tela).forEach(b => b.addEventListener('click', () => gerarDocumento(ms.find(m => m.id === b.dataset.gerar))));
  $$('[data-editar]', tela).forEach(b => b.addEventListener('click', () => formModelo(ms.find(m => m.id === b.dataset.editar))));
  $('#novo-arq')?.addEventListener('click', () => formModelo(null, 'arquivo', setor));
  $('#novo-html')?.addEventListener('click', () => formModelo(null, 'preenchivel', setor));
});

const CAMPOS_AJUDA = 'colaborador.nome, colaborador.cpf, colaborador.rg, colaborador.matricula, colaborador.cargo, colaborador.cbo, colaborador.setor, colaborador.data_admissao, colaborador.data_nascimento, colaborador.endereco, colaborador.telefone, colaborador.cnh_numero, colaborador.cnh_categoria, colaborador.cnh_validade, colaborador.pis, colaborador.dados_bancarios, empresa.razao_social, empresa.cnpj, empresa.endereco, empresa.cidade, responsavel.nome, responsavel.cargo, responsavel.cpf, responsavel.email, usuario.nome, hoje, hoje_extenso, lista_documentos_admissionais';
async function formModelo(m = null, formato = null, setorIni = '') {
  formato = m?.formato || formato;
  const anexo = m && formato === 'arquivo' ? await htmlAnexos('modelo', m.id) : '';
  const r = await modal(`<form><h2>${m ? 'Editar modelo' : formato === 'arquivo' ? 'Enviar modelo' : 'Criar modelo preenchível'}</h2><div class="form">
      <label class="campo">Setor *<select name="setor" required>${SETORES_MODELO.map(s => `<option ${s === (m?.setor || setorIni) ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="campo">Categoria<select name="categoria" data-valor="${esc(m?.categoria || '')}">${CATEG_MODELO.map(s => `<option ${s === m?.categoria ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
      <label class="campo">Código<input name="codigo" value="${esc(m?.codigo || '')}" placeholder="Ex.: RH-TER-001"></label>
      <label class="campo largo">Título *<input name="titulo" required value="${esc(m?.titulo || '')}"></label>
      <label class="campo largo">Para que serve<input name="descricao" value="${esc(m?.descricao || '')}"></label>
      <label class="campo">Aprovado por<input name="aprovado_por" value="${esc(m?.aprovado_por || '')}" placeholder="Ex.: Jurídico, Diretoria"></label>
      ${formato === 'arquivo' ? `<label class="campo largo">Arquivo ${m ? '(enviar outro cria uma nova versão)' : '*'}<input type="file" name="arquivos" accept=".doc,.docx,.pdf,.xls,.xlsx,.odt,.ods,.ppt,.pptx,image/*"></label>
          ${m ? `<div class="largo">Arquivo atual: ${anexo}</div>` : ''}<p class="muted largo">Em arquivos Word (.docx), escreva {{colaborador.nome}}, {{?Pergunta}} etc. nas lacunas e o sistema gera o documento preenchido.</p>`
        : `<label class="campo largo">Texto do documento (HTML simples)<textarea name="conteudo_html" rows="14" style="font-family:monospace;font-size:12px">${esc(m?.conteudo_html || '<h2 style="text-align:center">TÍTULO</h2>\n<p>Eu, {{colaborador.nome}}, CPF {{colaborador.cpf}}, …</p>\n<p>{{?Pergunta para preencher na hora}}</p>\n<p style="margin-top:40px">{{empresa.cidade}}, {{hoje_extenso}}.</p>')}</textarea></label>
          <p class="muted largo">Campos disponíveis: ${CAMPOS_AJUDA.split(', ').map(c => `{{${c}}}`).join(' ')} · Lacuna perguntada ao gerar: {{?Pergunta}}</p>`}
    </div><div class="rodape">${m ? '<button class="btn perigo" value="arquivar">Arquivar</button>' : ''}${m && formato === 'preenchivel' ? '<button class="btn" value="previa">Pré-visualizar</button>' : ''}
      <button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim" value="salvar">Salvar</button></div></form>`,
    { validar: d => !m && formato === 'arquivo' && !d.arquivos.length ? 'Escolha o arquivo do modelo.' : null });
  if (!r) return;
  try {
    if (r._acao === 'arquivar') { await api.alterar('modelos_documentos', `id=eq.${m.id}`, { ativo: false }); aviso('Modelo arquivado.'); return navegar(); }
    if (r._acao === 'previa') { const ctx = await contextoDocumento(null); return abrirParaImprimir(paginaDocumento(r.titulo, preencherModelo(r.conteudo_html, ctx), ctx, r.codigo)); }
    const dados = { setor: r.setor, categoria: r.categoria, codigo: r.codigo || null, titulo: r.titulo, descricao: r.descricao || null, aprovado_por: r.aprovado_por || null, formato };
    if (formato === 'preenchivel') dados.conteudo_html = r.conteudo_html;
    let id = m?.id;
    const novaVersao = m && (formato === 'arquivo' ? r.arquivos.length : r.conteudo_html !== m.conteudo_html);
    if (novaVersao) {      // guarda a versão anterior e cria a nova
      await api.alterar('modelos_documentos', `id=eq.${m.id}`, { vigente: false });
      [{ id }] = await api.inserir('modelos_documentos', { ...dados, versao: m.versao + 1, substitui_id: m.id });
    } else if (m) await api.alterar('modelos_documentos', `id=eq.${m.id}`, dados);
    else [{ id }] = await api.inserir('modelos_documentos', dados);
    if (formato === 'arquivo' && r.arquivos.length) await anexar('modelo', id, r.arquivos);
    aviso(novaVersao ? `Nova versão (v${m.versao + 1}) salva; a anterior fica no histórico.` : 'Modelo salvo.'); navegar();
  } catch (err) { falha(err); }
}

// ---------- Exportar qualquer tabela em Excel ou PDF ----------
function tabelaParaLinhas(table) {
  const ths = $$('thead th', table).map(th => th.innerText.trim());
  const usar = ths.map((t, i) => t !== '' || $$('tbody tr', table).some(tr => (tr.children[i]?.innerText || '').trim()));
  const linhas = [ths.filter((_, i) => usar[i])];
  const filtrado = $$('tbody tr', table).some(tr => tr.hidden);   // com filtro ativo: só o que está na tela, sem o total geral
  for (const tr of $$(filtrado ? 'tbody tr' : 'tbody tr, tfoot tr', table).filter(tr => !tr.hidden)) linhas.push([...tr.children].filter((_, i) => usar[i] ?? true).map(td => td.innerText.replace(/\s*\n\s*/g, ' · ').trim()));
  return linhas;
}
async function exportarExcel(table, titulo) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const linhas = tabelaParaLinhas(table).map(l => l.map(v => { const n = /^-?R\$\s?[\d.]+,\d{2}$/.test(v) ? num(v) : null; return n ?? v; }));
  const ws = XLSX.utils.aoa_to_sheet(linhas);
  ws['!cols'] = linhas[0].map((_, i) => ({ wch: Math.min(60, Math.max(10, ...linhas.map(l => String(l[i] ?? '').length))) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  XLSX.writeFile(wb, `${titulo.replace(/[\\/:*?"<>|]/g, '')} ${hojeISO()}.xlsx`);
}
async function exportarPDF(table, titulo, subtitulo) {
  const ctx = await contextoDocumento(null);
  const linhas = tabelaParaLinhas(table);
  const corpo = `<h2>${esc(titulo)}</h2>${subtitulo ? `<p style="color:#666">${esc(subtitulo)}</p>` : ''}
    <table style="width:100%;font-size:11px" border="1" cellpadding="5"><thead><tr style="background:#eef2f6">${linhas[0].map(h => `<th style="text-align:left">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.slice(1).map(l => `<tr>${l.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table><p style="color:#666;font-size:11px">${linhas.length - 1} linha(s)</p>`;
  abrirParaImprimir(paginaRelatorio(titulo, corpo, ctx));
}
// Coloca os botões "Excel" e "PDF" em cima de cada tabela da tela
function ferramentasExportacao(tela) {
  const titulo = $('h1', tela)?.innerText.trim() || 'Relatório';
  const sub = $('.sub', tela)?.innerText.trim() || '';
  $$('.tabela-wrap', tela).forEach(w => {
    if (w.previousElementSibling?.classList.contains('exportar') || w.closest('.modal')) return;
    const t = $('table', w); if (!t || $$('tbody tr', t).length === 0) return;
    const h2 = w.closest('.cartao')?.querySelector('h2')?.innerText.trim();
    const nome = h2 && h2 !== titulo ? `${titulo} - ${h2}` : titulo;
    const barra = document.createElement('div'); barra.className = 'exportar';
    barra.innerHTML = '<button type="button" class="btn peq" data-x="xls">⬇ Excel</button><button type="button" class="btn peq" data-x="pdf">⬇ PDF</button>';
    barra.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b) return;
      try { b.dataset.x === 'xls' ? await exportarExcel(t, nome) : await exportarPDF(t, nome, sub); } catch (err) { falha(err); } };
    w.before(barra);
  });
}
