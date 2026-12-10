// Verbo Gestão — Manutenção › Ordem de serviço completa (etapas 1 a 3; checklists em manut-chk.js)
// Abertura com previsão de liberação · unidades da composição afetadas · falhas por unidade com localização obrigatória
// (lado, eixo, interno/externo, barrote) · pneus com fogo/sulco/estado/recapagem · serviços em linhas (mecânico, início, fim)
// com as peças de cada linha · terceiro e inspeção · liberação com assinaturas · encerramento com checagem automática ·
// validação da analista · repactuação de prazo com justificativa · alerta piscando e sonoro de OS atrasada · PDF.
'use strict';

const MO_TIPOS = { corretiva: 'Corretiva', preventiva: 'Preventiva', preditiva: 'Preditiva', inspecao: 'Inspeção' };
const MO_VAL = { pendente: ['Aguardando validação', 'amarelo'], validada: ['Validada', 'verde'], devolvida: ['Devolvida para correção', 'vermelho'] };
const MO_COBR = { sem_cobranca: 'Sem cobrança', retrabalho: 'Cobrança por retrabalho', cliente: 'Cobrança é do cliente' };
let _moComp = null;
const moComponentes = async () => _moComp || (_moComp = await api.listar('manut_componentes', 'ativo=eq.true&order=ordem'));
const moClasse = t => ['carreta', 'bitrem', 'tritrem', 'rodotrem'].includes(t) ? 'reboque' : ['cavalo_mecanico', 'caminhao'].includes(t) ? 'cavalo' : 'veiculo';
const moEixos = cl => cl === 'reboque' ? 2 : cl === 'cavalo' ? 3 : 2;
const moLocal = s => s ? isoLocal(s) : '';
const moISO = v => v ? new Date(v).toISOString() : null;
const moDur = (a, b) => { if (!a || !b) return '—'; const m = Math.round((new Date(b) - new Date(a)) / 6e4); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + String(m % 60).padStart(2, '0') + ' min' : ''); };
const moLoc = f => [f.lado && (f.lado === 'esquerdo' ? 'Lado esquerdo' : 'Lado direito'), f.eixo && 'eixo ' + f.eixo, f.posicao, f.barrote && 'barrote ' + f.barrote].filter(Boolean).join(' · ');
const moUni = u => rotUni(u);
const moColab = c => c ? `${c.nome}${c.matricula ? ' · mat. ' + c.matricula : ''}${c.cargo ? ' · ' + c.cargo : ''}` : '';
const moColabs = () => api.listar('v_colaboradores_basico', 'select=id,nome,matricula,cargo&order=nome').catch(() => []);
const moOptColab = (cs, sel = '') => `<option value="">Selecione…</option>${cs.map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(moColab(c))}</option>`).join('')}`;
const moPrazo = o => { if (!o.previsao_liberacao || ['concluida', 'cancelada'].includes(o.status)) return '';
  const h = (new Date(o.previsao_liberacao) - new Date()) / 36e5, t = Math.abs(h) < 48 ? Math.floor(Math.abs(h)) + ' h ' + String(Math.round(Math.abs(h) % 1 * 60)).padStart(2, '0') + ' min' : Math.round(Math.abs(h) / 24) + ' dias';
  return h < 0 ? `<span class="tag vermelho mo-pisca">atrasada há ${t}</span>` : `<span class="tag ${h < 2 ? 'amarelo' : 'azul'}">faltam ${t}</span>`; };

// estilos do módulo (alerta piscando, chips, desenho dos pneus, assinatura)
(() => { if (document.getElementById('mo-css')) return; const s = document.createElement('style'); s.id = 'mo-css'; s.textContent = `
@keyframes moPisca { 0%,100% { background:#C62828; color:#fff } 50% { background:#F6C343; color:#1F1606 } }
.mo-pisca { animation: moPisca 1s steps(1) infinite; }
#mo-alerta { position:fixed; left:0; right:0; top:0; z-index:90; padding:10px 16px; font-weight:700; animation: moPisca 1s steps(1) infinite; box-shadow:0 4px 14px rgba(0,0,0,.25); display:flex; gap:12px; flex-wrap:wrap; align-items:center }
#mo-alerta a { color:inherit; text-decoration:underline }
#mo-alerta.discreto { left:auto !important; right:12px; top:auto; bottom:52px; padding:5px 14px; border-radius:999px; animation:none; background:#B26A00; color:#fff; font-size:14px; box-shadow:0 2px 8px rgba(0,0,0,.25) }
#mo-alerta.discreto a { color:#fff; text-decoration:none; font-weight:700 }
.mo-chips { display:flex; gap:6px; flex-wrap:wrap } .mo-chips label { border:1px solid #CFD8DE; border-radius:999px; padding:6px 12px; cursor:pointer; background:#fff }
.mo-chips input { display:none } .mo-chips label:has(input:checked) { background:#00684A; color:#fff; border-color:#00684A }
.mo-uni { border:1px solid #E3E8EC; border-radius:10px; padding:10px 12px; margin:8px 0 }
.mo-uni h3 { margin:0 0 6px; font-size:15px }
.mo-pn svg rect.r { cursor:pointer; fill:#2E3A36 } .mo-pn svg rect.r.s { fill:#DDA936 } .mo-pn svg rect.r:hover { fill:#00684A }
.mo-ass { border:1px dashed #9AA6AC; border-radius:8px; background:#fff; touch-action:none; width:100%; max-width:520px; height:160px; display:block }
.mo-ass-img { max-width:260px; max-height:90px; border-bottom:1px solid #333 }
.mo-linha { border-left:4px solid #00684A; padding:8px 12px; margin:8px 0; background:#F7FAF8; border-radius:6px }
.mo-err li { color:#C62828 } .mo-av li { color:#8A5A00 }`; document.head.append(s); })();

// ---------- desenho para escolher pneus (vista de cima, frente para cima) ----------
function moPneuSvg(classe, eixos, sel = []) {
  const W = 230, y0 = 34, dy = 46, H = y0 + eixos * dy + 10, r = [];
  for (let e = 1; e <= eixos; e++) {
    const y = y0 + (e - 1) * dy, simples = classe !== 'reboque' && e === 1;
    r.push(`<text x="${W / 2}" y="${y + 18}" text-anchor="middle" font-size="11" fill="#6B7378">eixo ${e}</text><line x1="62" x2="${W - 62}" y1="${y + 12}" y2="${y + 12}" stroke="#9AA6AC" stroke-width="4"/>`);
    const rodas = simples ? [['esquerdo', 'externo', 30], ['direito', 'externo', W - 50]] : [['esquerdo', 'externo', 8], ['esquerdo', 'interno', 34], ['direito', 'interno', W - 54], ['direito', 'externo', W - 28]];
    for (const [l, p, x] of rodas) { const k = `${l}|${e}|${p}`;
      r.push(`<rect class="r ${sel.includes(k) ? 's' : ''}" data-k="${k}" x="${x}" y="${y}" width="20" height="26" rx="4"><title>${l} · eixo ${e} · ${p}</title></rect>`); }
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><text x="${W / 2}" y="14" text-anchor="middle" font-size="11" fill="#00684A">▲ frente</text>
    <rect x="${W / 2 - 18}" y="22" width="36" height="${H - 30}" rx="6" fill="#E8F4EC" stroke="#9AA6AC"/>${r.join('')}
    <text x="8" y="${H - 2}" font-size="10" fill="#6B7378">esquerdo</text><text x="${W - 8}" y="${H - 2}" text-anchor="end" font-size="10" fill="#6B7378">direito</text></svg>`;
}

// ---------- assinatura na tela ----------
function moAssinatura(cv) {
  const x = cv.getContext('2d'); let des = false, usou = false;
  const ajusta = () => { const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2; x.scale(2, 2); x.lineWidth = 2.2; x.lineCap = 'round'; x.strokeStyle = '#10241C'; x.fillStyle = '#fff'; x.fillRect(0, 0, r.width, r.height); };
  ajusta();
  const p = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.onpointerdown = e => { des = true; usou = true; cv.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...p(e)); };
  cv.onpointermove = e => { if (!des) return; x.lineTo(...p(e)); x.stroke(); };
  cv.onpointerup = () => { des = false; };
  return { limpar: () => { usou = false; ajusta(); }, vazia: () => !usou, png: () => cv.toDataURL('image/png') };
}

// ===================== Lista de OS =====================
rota('/manut/os', async tela => {
  const P = estado.params, per = P.get('per') === 'encerramento' ? 'encerramento' : 'abertura', de = P.get('de') || '', ate = P.get('ate') || '';
  const sts = pLista('status', de || ate || P.get('os') ? 'todas' : 'abertas'), st = sts[0], eqs_ = pLista('eq'), tipos = pLista('tipo'), vals = pLista('validacao'), oss_ = pLista('os'), forns_ = pLista('forn');
  let filtro = 'ativo=eq.true';
  if (!temTodos(sts)) filtro += '&' + filtroOu(sts.map(s => s === 'abertas' ? 'status=not.in.(concluida,cancelada)' : 'status=eq.' + s));
  if (eqs_.length) filtro += '&equipamento_id=in.(' + eqs_.join(',') + ')'; if (tipos.length) filtro += '&tipo=in.(' + tipos.join(',') + ')'; if (vals.length) filtro += '&validacao=in.(' + vals.join(',') + ')';
  // filtros por OS, terceiro e período de abertura ou de encerramento (Ana, 01/12/2026)
  if (oss_.length) filtro += '&id=in.(' + oss_.join(',') + ')'; if (forns_.length) filtro += '&fornecedor_id=in.(' + forns_.join(',') + ')';
  const colPer = per === 'encerramento' ? 'concluida_em' : 'aberta_em';
  if (de) filtro += `&${colPer}=gte.${de}T00:00:00-03:00`; if (ate) filtro += `&${colPer}=lte.${ate}T23:59:59-03:00`;
  const [os, eqs] = await Promise.all([api.listar('manut_os', `${filtro}&select=*,eq:equipamentos(codigo_frota,tipo,tipo_outro,marca,modelo),forn:fornecedores(razao_social)&order=aberta_em.desc.nullslast,criado_em.desc&limit=400`),
    api.listar('equipamentos', 'select=id,codigo_frota,tipo,tipo_outro,marca,modelo,ativo&order=codigo_frota')]);
  const todasOS = await api.listar('manut_os', 'ativo=eq.true&select=id,numero,fornecedor_id,forn:fornecedores(razao_social,nome_fantasia)&order=numero.desc&limit=3000').catch(() => []);
  const fornsOS = [...new Map(todasOS.filter(x => x.fornecedor_id).map(x => [x.fornecedor_id, x.forn?.nome_fantasia || x.forn?.razao_social || ''])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  const atr = os.filter(o => o.previsao_liberacao && !['concluida', 'cancelada'].includes(o.status) && new Date(o.previsao_liberacao) < new Date()).length;
  tela.innerHTML = `
    <div class="topo"><div><h1>Ordens de serviço</h1><p class="sub">${os.length} OS${atr ? ` · <b style="color:#C62828">${atr} atrasada(s)</b>` : ''}</p></div><div class="acoes"><button type="button" class="btn" id="mo-manual">⬇ OS manual (papel)</button><button type="button" class="btn" id="mo-app">📲 App do mecânico</button>${editaManut() ? '<a class="btn prim" href="#/manut/os/nova">+ Nova OS</a>' : ''}</div></div>
    <form class="filtros" id="filtros">
      <select name="status"><option value="abertas" ${st === 'abertas' ? 'selected' : ''}>Em aberto</option>${Object.entries(ST_OS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}<option value="todas" ${st === 'todas' ? 'selected' : ''}>Todas</option></select>
      <select name="eq"><option value="">Todas as frotas</option>${optEq(eqs, '')}</select>
      <select name="tipo"><option value="">Todos os tipos</option>${Object.entries(MO_TIPOS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
      <select name="validacao"><option value="">Qualquer validação</option>${Object.entries(MO_VAL).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select>
      <select name="os"><option value="">Todas as OS</option>${todasOS.map(x => `<option value="${x.id}">${esc(x.numero || '')}</option>`).join('')}</select>
      <select name="forn"><option value="">Todos os terceiros</option>${fornsOS.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select>
      <select name="per" data-unico title="Período por data de"><option value="abertura" ${per === 'abertura' ? 'selected' : ''}>Período de abertura</option><option value="encerramento" ${per === 'encerramento' ? 'selected' : ''}>Período de encerramento</option></select>
      <label>De <input type="date" name="de" value="${de}"></label><label>Até <input type="date" name="ate" value="${ate}"></label>
      <button class="btn">Filtrar</button><a class="btn" href="#/manut/os?status=todas">Limpar</a></form>
    <div class="cartao">${os.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>OS</th><th>Frota</th><th>Tipo</th><th>Problema</th><th>Abertura</th><th>Previsão de liberação</th><th>Situação</th><th>Validação</th><th class="num">Custo</th></tr></thead><tbody>
      ${os.map(o => `<tr class="clicavel" onclick="location.hash='#/manut/os/ver/${o.id}'"><td data-r="OS" class="mono"><b>${esc(o.numero || '')}</b></td><td data-r="Frota">${esc(o.eq?.codigo_frota || '')}${o.equipamento_parado && !['concluida', 'cancelada'].includes(o.status) ? ' <span class="tag vermelho">parado</span>' : ''}</td>
        <td data-r="Tipo">${esc(MO_TIPOS[o.tipo] || nomeTipoOS(o.tipo))}${o.atendimento === 'sos' ? ' <span class="tag vermelho">SOS</span>' : ''}${o.oficina === 'externa' || o.fornecedor_id ? `<div class="muted">${esc(o.forn?.razao_social || 'terceiro')}</div>` : ''}</td>
        <td data-r="Problema">${esc((o.problema || '').split('\n')[0].slice(0, 70))}</td><td data-r="Abertura">${dataHoraBR(o.aberta_em || o.criado_em)}</td>
        <td data-r="Previsão">${o.previsao_liberacao ? dataHoraBR(o.previsao_liberacao) + ' ' + moPrazo(o) : '—'}</td><td data-r="Situação">${tagSt(ST_OS, o.status)}</td>
        <td data-r="Validação">${o.validacao ? tagSt(MO_VAL, o.validacao) : '—'}</td><td data-r="Custo" class="num">${brl(Number(o.custo_total || 0) + Number(o.valor_terceiro || 0))}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma OS.</div>'}</div>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); if (!d.de && !d.ate) delete d.per; location.hash = '#/manut/os?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)); };
  $('#mo-manual').onclick = async e => {
    const eqs = await api.listar('equipamentos', 'select=id,codigo_frota,tipo,tipo_outro,marca,modelo,comps:veiculos(placa,codigo_frota,ordem,descricao_composicao,ativo)&ativo=eq.true&order=codigo_frota').catch(() => []);
    const r = await modal(`<form><h2>OS manual para preencher à mão</h2><p class="muted">Para quem está no campo sem acesso ao sistema. Os campos seguem a OS do sistema, para depois lançar igual.</p><div class="form">
      <div class="campo largo"><span>Qual OS? *</span><div class="mo-chips"><label><input type="radio" name="tipo" value="atendimento">OS de atendimento (equipe própria)</label><label><input type="radio" name="tipo" value="terceiro">OS de serviço de terceiro</label></div></div>
      <label class="campo largo">Frota (opcional: já sai impressa com as placas e siglas)<select name="eq"><option value="">Em branco</option>${eqs.map(x => `<option value="${x.id}">${esc((x.codigo_frota || '') + ' · ' + nomeTipoEq(x))}</option>`).join('')}</select></label>
      <label class="campo">Quantas cópias<input name="n" inputmode="numeric" value="1"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Gerar PDF</button></div></form>`,
      { validar: d => !d.tipo ? 'Escolha se é OS de atendimento ou de serviço de terceiro.' : null });
    if (!r) return;
    ocupado(e.target, () => moPdfManual(r.tipo, eqs.find(x => x.id === r.eq) || null, Math.min(20, Math.max(1, Number(r.n) || 1))).catch(falha)); };
  $('#mo-app').onclick = () => { const L = 'https://verbologistica.github.io/mecanico/';
    modal(`<div><h2>📲 App do mecânico</h2><p>Os mecânicos abrem no celular, entram com a <b>matrícula</b> e os <b>4 últimos dígitos do CPF</b> (só quem é da manutenção) e veem apenas as OS em aberto.</p>
      <p style="font-size:18px"><b class="mono">${L}</b></p><p class="muted">No celular: abrir o link e "Adicionar à tela inicial" para virar um ícone.</p>
      <div class="rodape"><button type="button" class="btn" id="cp-mec">Copiar link</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('App do mecânico da Verbo: ' + L)}">Enviar no WhatsApp</a><button type="button" class="btn prim" data-fechar>Fechar</button></div></div>`,
      { aoAbrir: f => { $('#cp-mec', f).onclick = async () => { try { await navigator.clipboard.writeText(L); aviso('Link copiado.'); } catch { aviso(L); } }; } }); };
});

// ===================== Abertura / edição =====================
async function moForm(tela, o = null) {
  if (!editaManut()) { tela.innerHTML = '<div class="cartao vazio">Somente a manutenção abre e edita OS.</div>'; return; }
  const [eqs, fs] = await Promise.all([api.listar('equipamentos', 'select=id,codigo_frota,tipo,tipo_outro,marca,modelo,km_atual,comps:veiculos(id,placa,codigo_frota,ordem,descricao_composicao,ativo)&ativo=eq.true&order=codigo_frota'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social')]);
  // frotas desativadas: OS retroativa só para manter o histórico, dentro do período em que a frota estava ativa (Ana, 01/12/2026)
  const des = ((await api.rpc('manut_frotas_desativadas').catch(() => [])) || []).map(e => ({ ...e, _des: true })); eqs.push(...des);
  const eqSel = o?.equipamento_id || estado.params.get('eq') || '';
  const perTxt = e => `${dataBR((e.periodo?.inicio || '').slice(0, 10))} a ${dataHoraBR(e.periodo?.fim)}`;
  const eqOpt = e => `<option value="${e.id}" ${e.id === eqSel ? 'selected' : ''}>${e._des ? '⛔ DESATIVADA · ' : ''}${esc(e.codigo_frota || '')} · ${esc(nomeTipoEq(e))} · ${esc((e.comps || []).filter(c => c.ativo).sort((a, b) => a.ordem - b.ordem).map(c => c.codigo_frota ? c.codigo_frota + ' (' + c.placa + ')' : c.placa).join(' · '))}${e._des ? ' · ativa de ' + perTxt(e) : ''}</option>`;
  const tipo = o?.tipo && MO_TIPOS[o.tipo] ? o.tipo : MO_TIPOS[estado.params.get('tipo')] ? estado.params.get('tipo') : 'corretiva';
  tela.innerHTML = `<div class="topo"><div><h1>${o ? 'Editar abertura · ' + esc(o.numero) : 'Nova ordem de serviço'}</h1><p class="sub">Campos com * são obrigatórios. Depois de abrir, descreva o problema de cada unidade e lance os serviços.</p></div></div>
    <form id="f-mo"><div class="cartao"><h2>Equipamento</h2><div class="form">
      <label class="campo largo">Frota *<select name="equipamento_id" required><option value="">Selecione…</option>${eqs.map(eqOpt).join('')}</select>
        <span class="muted" style="font-size:12px">Frota desativada aparece no fim da lista (⛔) só para lançar o histórico.</span></label>
      <div class="largo" id="mo-per" hidden></div>
      <div class="campo largo"><span>Unidades afetadas *</span><div id="mo-unis" class="mo-chips"></div></div></div></div>
    <div class="cartao"><h2>Atendimento</h2><div class="form">
      <div class="campo largo"><span>Tipo de serviço *</span><div class="mo-chips">${Object.entries(MO_TIPOS).map(([k, t]) => `<label><input type="radio" name="tipo" value="${k}" ${k === tipo ? 'checked' : ''}>${t}</label>`).join('')}</div></div>
      <div class="campo largo" id="b-atd"><span>Corretiva: onde foi o atendimento? *</span><div class="mo-chips"><label><input type="radio" name="atendimento" value="base" ${o?.atendimento !== 'sos' ? 'checked' : ''}>Na base</label><label><input type="radio" name="atendimento" value="sos" ${o?.atendimento === 'sos' ? 'checked' : ''}>SOS (socorro em campo)</label></div></div>
      <label class="campo" id="b-sos1">Km inicial do SOS<input name="km_sos_inicial" inputmode="numeric" value="${o?.km_sos_inicial ?? ''}" placeholder="o km final é pedido na liberação"></label>
      <div class="campo largo" id="b-prev"><span>Preventiva: plano(s) executado(s) *</span><div id="mo-planos" class="mo-chips"><span class="muted">Selecione a frota.</span></div></div>
      <label class="campo">Abertura (data e hora) *<input type="datetime-local" name="aberta_em" required value="${o ? moLocal(o.aberta_em || o.criado_em) : agoraLocal()}"></label>
      <label class="campo">Previsão de liberação *<input type="datetime-local" name="previsao_liberacao" required value="${moLocal(o?.previsao_liberacao)}"></label>
      <label class="campo" id="b-km">Km de entrada *<input name="km_entrada" inputmode="numeric" value="${o?.km_entrada ?? ''}"></label>
      <label class="campo">Prioridade<select name="prioridade">${Object.entries(PRIOR_OS).map(([k, [t]]) => `<option value="${k}" ${k === (o?.prioridade || 'normal') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="check largo"><input type="checkbox" name="equipamento_parado" ${o ? (o.equipamento_parado ? 'checked' : '') : 'checked'}> Equipamento parado (conta na disponibilidade mecânica até a liberação)</label>
      <label class="campo largo">Relato geral do problema *<textarea name="problema" rows="2" required placeholder="O que foi relatado (o detalhe de cada unidade você lança depois)">${esc(o?.problema || '')}</textarea></label></div></div>
    <div class="cartao"><h2>Quem executa</h2><div class="form">
      <div class="campo largo"><div class="mo-chips"><label><input type="radio" name="oficina" value="interna" ${o?.oficina !== 'externa' ? 'checked' : ''}>Equipe própria</label><label><input type="radio" name="oficina" value="externa" ${o?.oficina === 'externa' ? 'checked' : ''}>Terceiro</label></div></div>
      <label class="campo largo" id="b-forn">Fornecedor (terceiro / empresa de inspeção)<select name="fornecedor_id"><option value="">Selecione…</option>${fs.filter(f => f.ativo).map(f => `<option value="${f.id}" ${f.id === o?.fornecedor_id ? 'selected' : ''}>${esc(rotForn(f))}</option>`).join('')}</select>
        <span class="muted" style="font-size:12px">Não encontrou? Peça ao financeiro para cadastrar o fornecedor (Cadastros › Fornecedores).</span></label></div></div>
    <div class="cartao"><div class="acoes"><button class="btn prim">${o ? 'Salvar' : 'Abrir OS'}</button><a class="btn" href="javascript:history.back()">Cancelar</a></div></div></form>`;
  const f = $('#f-mo');
  const unis = () => { const e = eqs.find(x => x.id === f.equipamento_id.value), cs = (e?.comps || []).filter(c => c.ativo || e._des).sort((a, b) => a.ordem - b.ordem);
    $('#mo-unis').innerHTML = cs.length ? (cs.length > 1 ? `<label><input type="checkbox" id="mo-todas">Todas</label>` : '') + cs.map(c => `<label><input type="checkbox" name="u_${c.id}" ${(o?.unidades || []).includes(c.id) || cs.length === 1 ? 'checked' : ''}>${esc(moUni(c))}</label>`).join('') : '<span class="muted">Selecione a frota.</span>';
    $('#mo-todas')?.addEventListener('change', ev => $$('#mo-unis input[name^=u_]').forEach(i => (i.checked = ev.target.checked)));
    const cl = moClasse(e?.tipo); $('#b-km').hidden = cl === 'reboque'; f.km_entrada.required = cl !== 'reboque' && !!e;
    if (e && cl !== 'reboque' && !f.km_entrada.value && e.km_atual != null) f.km_entrada.placeholder = 'último: ' + Number(e.km_atual).toLocaleString('pt-BR');
    const per = $('#mo-per'); per.hidden = !e?._des;
    if (e?._des) { per.innerHTML = `<div class="cartao" style="border-left:4px solid #E2B93B;margin:0"><b>Frota desativada.</b> Esta OS é só para o histórico. Abertura, previsão e liberação precisam estar entre <b>${perTxt(e)}</b>, período em que a frota estava ativa.</div>`;
      if (!o) { f.aberta_em.value = ''; f.previsao_liberacao.value = ''; } f.equipamento_parado.checked = false; } };
  const vis = () => { const t = f.querySelector('[name=tipo]:checked')?.value, sos = f.querySelector('[name=atendimento]:checked')?.value === 'sos', ext = f.querySelector('[name=oficina]:checked')?.value === 'externa';
    $('#b-atd').hidden = t !== 'corretiva'; if ($('#b-prev')) $('#b-prev').hidden = t !== 'preventiva'; $('#b-sos1').hidden = !(t === 'corretiva' && sos) || $('#b-km').hidden; /* carreta/semirreboque não tem hodômetro */ $('#b-forn').hidden = !(ext || t === 'inspecao'); };
  const prevSel = o ? (await api.listar('manut_os_planos', `os_id=eq.${o.id}&ativo=eq.true&select=plano_equipamento_id`).catch(() => [])).map(x => x.plano_equipamento_id) : estado.params.get('pe') ? [estado.params.get('pe')] : null;
  const planos = () => typeof mpCarregarPlanos === 'function' && mpCarregarPlanos($('#mo-planos'), f.equipamento_id.value, prevSel, f);
  f.equipamento_id.onchange = () => { unis(); planos(); }; f.addEventListener('change', vis); unis(); vis(); planos();
  f.onsubmit = async e => { e.preventDefault(); const d = formDados(f), eq = eqs.find(x => x.id === d.equipamento_id);
    const us = Object.keys(d).filter(k => k.startsWith('u_') && d[k]).map(k => k.slice(2));
    const pes = Object.keys(d).filter(k => k.startsWith('pe_') && d[k]).map(k => k.slice(3));
    if (d.tipo === 'preventiva' && typeof mpCarregarPlanos === 'function' && !pes.length) return aviso(Number($('#mo-planos')?.dataset.n) ? 'Preventiva: marque o(s) plano(s) que serão executados.' : 'Este equipamento não está em nenhum plano preventivo: cadastre ou aplique o plano antes (Manutenção › Preventivas › Planos).', true);
    if (!us.length) return aviso('Marque ao menos uma unidade afetada.', true);
    if (new Date(d.previsao_liberacao) <= new Date(d.aberta_em)) return aviso('A previsão de liberação precisa ser depois da abertura.', true);
    if (eq?._des) { const ini = new Date((eq.periodo?.inicio || '').slice(0, 10) + 'T00:00:00-03:00'), fim = new Date(eq.periodo?.fim);
      if (new Date(d.aberta_em) < ini || new Date(d.aberta_em) > fim) return aviso(`Não dá para abrir: a frota ${eq.codigo_frota} estava ativa de ${perTxt(eq)}. A abertura precisa estar dentro desse período.`, true);
      if (new Date(d.previsao_liberacao) > fim) return aviso(`Não dá para abrir: a frota ${eq.codigo_frota} foi desativada em ${dataHoraBR(eq.periodo.fim)}. A previsão de liberação precisa ser até essa data.`, true); }
    const kmn = v => v ? Number(soDigitos(v)) : null, cl = moClasse(eq?.tipo);
    const dados = { equipamento_id: d.equipamento_id, unidades: us, veiculo_id: us.length === 1 ? us[0] : null, tipo: d.tipo, atendimento: d.tipo === 'corretiva' ? d.atendimento : null,
      km_sos_inicial: d.tipo === 'corretiva' && d.atendimento === 'sos' && cl !== 'reboque' ? kmn(d.km_sos_inicial) : null,
      aberta_em: moISO(d.aberta_em), previsao_liberacao: moISO(d.previsao_liberacao), km_entrada: cl === 'reboque' ? null : kmn(d.km_entrada), km: cl === 'reboque' ? null : kmn(d.km_entrada),
      prioridade: d.prioridade, equipamento_parado: !!d.equipamento_parado, problema: d.problema, oficina: d.oficina || 'interna', fornecedor_id: d.fornecedor_id || null };
    await ocupado(e.submitter, async () => { try {
      let id = o?.id; if (o) await api.alterar('manut_os', `id=eq.${id}`, dados); else [{ id }] = await api.inserir('manut_os', { ...dados, origem: 'manual' });
      if (d.tipo === 'preventiva' && pes.length) await api.rpc('manut_os_definir_planos', { p_os: id, p_pes: pes });
      aviso(o ? 'OS salva.' : 'OS aberta. Agora descreva o problema de cada unidade.'); location.hash = '#/manut/os/ver/' + id;
    } catch (err) { falha(err); } }); };
}
rota('/manut/os/nova', tela => moForm(tela));
rota('/manut/os/editar/:id', async (tela, id) => moForm(tela, await api.um('manut_os', `id=eq.${id}`)));

// ===================== Ver / executar a OS =====================
rota('/manut/os/ver/:id', async (tela, id) => {
  const o = await api.um('manut_os', `id=eq.${id}&select=*,eq:equipamentos(id,codigo_frota,tipo,tipo_outro,marca,modelo,km_atual),forn:fornecedores(razao_social,documento)`);
  if (!o) { tela.innerHTML = '<div class="cartao vazio">OS não encontrada ou sem acesso.</div>'; return; }
  const [unis, fal, srv, its, comps, cs, prz, anx, orcs] = await Promise.all([
    api.listar('veiculos', `equipamento_id=eq.${o.equipamento_id}&order=ordem&select=id,placa,codigo_frota,ordem,descricao_composicao,ativo`),
    api.listar('manut_os_falhas', `os_id=eq.${id}&ativo=eq.true&order=criado_em`), api.listar('manut_os_servicos', `os_id=eq.${id}&ativo=eq.true&order=inicio`),
    api.listar('manut_os_itens', `os_id=eq.${id}&ativo=eq.true&order=criado_em`), moComponentes(), moColabs(),
    api.listar('manut_os_prazos', `os_id=eq.${id}&order=em`).catch(() => []), api.listar('anexos', `entidade=eq.manut_os&entidade_id=eq.${id}&cancelado_em=is.null&select=descricao,nome_original`).catch(() => []),
    api.listar('manut_os_orcamentos', `os_id=eq.${id}&ativo=eq.true&order=criado_em&select=*,a:anexos(nome_original)`).catch(() => [])]);
  const cl = moClasse(o.eq?.tipo), ed = editaManut(), aberta = !['concluida', 'cancelada'].includes(o.status), v2 = o.versao_os === 2 || !!o.previsao_liberacao;
  const C = Object.fromEntries(comps.map(c => [c.codigo, c])), U = Object.fromEntries(unis.map(u => [u.id, u])), CO = Object.fromEntries(cs.map(c => [c.id, c]));
  const afet = (o.unidades?.length ? o.unidades : unis.filter(u => u.ativo).map(u => u.id)).map(k => U[k]).filter(Boolean);
  const temAnx = d => anx.some(a => a.descricao === d);
  // quem abriu a OS: colaborador do app do mecânico ou o usuário do sistema (Ana, 10/12/2026)
  o._aberta_por = moColab(CO[o.aberta_por_colaborador]) || (o.criado_por ? (await api.listar('usuarios', `id=eq.${o.criado_por}&select=nome`).catch(() => []))[0]?.nome : '') || '';
  const pneuTxt = p => !p ? '<span class="tag amarelo">dados do pneu pendentes</span>' : `Retirado: fogo ${esc(p.fogo_ret || 'sem nº (' + (p.fogo_ret_just || '?') + ')')} · sulco ${esc(p.sulco_ret ? p.sulco_ret + ' mm' : 'sem info (' + (p.sulco_ret_just || '?') + ')')}<br>Aplicado: fogo ${esc(p.fogo_apl || 'sem nº (' + (p.fogo_apl_just || '?') + ')')} · sulco ${esc(p.sulco_apl ? p.sulco_apl + ' mm' : 'sem info (' + (p.sulco_apl_just || '?') + ')')} · ${p.estado_apl === 'reformado' ? 'reformado · ' + esc(p.recapagem || '?') + 'ª recapagem' : esc(p.estado_apl || '?')}`;
  const pecasDe = sid => its.filter(i => i.servico_id === sid);
  tela.innerHTML = `
    <div class="topo"><div><h1>${esc(o.numero || 'OS')} · ${esc(o.eq?.codigo_frota || '')}</h1>
      <p class="sub">${tagSt(ST_OS, o.status)} ${o.validacao ? tagSt(MO_VAL, o.validacao) : ''} · ${esc(MO_TIPOS[o.tipo] || nomeTipoOS(o.tipo))}${o.atendimento ? ' · ' + (o.atendimento === 'sos' ? '<b>SOS</b>' : 'na base') : ''} · ${o.oficina === 'externa' ? 'terceiro: ' + esc(o.forn?.razao_social || 'a definir') : 'equipe própria'}</p></div>
      <div class="acoes">${ed && aberta ? `<a class="btn" href="#/manut/os/editar/${id}">Editar abertura</a>${o.previsao_liberacao ? '<button class="btn" id="mo-prazo">Repactuar prazo</button>' : ''}<button class="btn" id="mo-lib">Liberação e assinaturas</button><button class="btn prim" id="mo-enc">Encerrar OS</button><button class="btn perigo" id="mo-canc">Cancelar</button>` : ''}
        ${ed && o.status === 'concluida' && o.validacao === 'pendente' ? '<button class="btn" id="mo-dev">Devolver para correção</button><button class="btn prim" id="mo-val">✓ Validar</button>' : ''}
        <button class="btn" id="mo-pdf">⬇ PDF da OS</button><a class="btn" href="#/manut/os">Voltar</a></div></div>
    ${o.validacao === 'devolvida' && aberta ? `<div class="cartao" style="border-left:5px solid #C62828"><b>Devolvida pela analista:</b> ${esc(o.devolucao_motivo || '')}</div>` : ''}
    ${o.previsao_liberacao && aberta && new Date(o.previsao_liberacao) < new Date() ? `<div class="cartao mo-pisca" style="font-weight:700">⏰ Previsão de liberação vencida (${dataHoraBR(o.previsao_liberacao)}). Libere o equipamento ou repactue o prazo com justificativa.</div>` : ''}
    <div class="cartao"><div class="form">
      ${[['Abertura', dataHoraBR(o.aberta_em || o.criado_em)], ['Aberta por', esc(o._aberta_por || '—') + (o.origem === 'app' ? ' <span class="muted">(app do mecânico)</span>' : '')], ['Previsão de liberação', o.previsao_liberacao ? dataHoraBR(o.previsao_liberacao) + ' ' + moPrazo(o) : '—'], ['Liberação', o.liberado_em ? dataHoraBR(o.liberado_em) : '—'],
        ['Tempo parado', moDur(o.aberta_em || o.criado_em, o.liberado_em || (aberta ? new Date().toISOString() : o.concluida_em))],
        ...(cl !== 'reboque' ? [['Km entrada / saída', [o.km_entrada != null && kmBR(o.km_entrada), o.km_saida != null && kmBR(o.km_saida)].filter(Boolean).join(' → ') || '—']] : []),
        ...(o.atendimento === 'sos' ? [['Km do SOS', o.km_sos_inicial != null ? `${kmBR(o.km_sos_inicial)} → ${o.km_sos_final != null ? kmBR(o.km_sos_final) : '?'}` : 'pendente']] : []),
        ['Unidades afetadas', afet.length ? `<span style="display:flex;flex-wrap:wrap;gap:6px;margin-top:3px">${afet.map(u => `<span style="display:inline-flex;flex-direction:column;padding:4px 10px;border:1px solid #D7DBDE;border-radius:8px;background:#F4F7F6;line-height:1.25"><small style="font-weight:500;color:#6B7378;font-size:11px">${esc(u.descricao_composicao || 'Unidade')}</small>${u.codigo_frota ? esc(u.codigo_frota) + ' · ' : ''}${esc(u.placa || '')}</span>`).join('')}</span>` : '—'], ['Prioridade', PRIOR_OS[o.prioridade]?.[0] || '']].map(([k, v]) => `<div><div class="muted">${k}</div><b>${v}</b></div>`).join('')}
      <div class="largo"><div class="muted">Relato geral</div><div style="white-space:pre-line">${esc(o.problema || '')}</div></div></div></div>

    <div class="cartao"><h2>Problema de cada unidade</h2>${!v2 ? '<p class="muted">OS aberta antes do novo modelo.</p>' : ''}
      ${afet.map(u => { const ls = fal.filter(x => x.veiculo_id === u.id), ucl = afet.length === 1 && cl !== 'reboque' ? cl : moClasse(o.eq?.tipo);
        return `<div class="mo-uni"><div class="topo" style="margin:0"><h3>${esc(moUni(u))}</h3>${ed && aberta ? `<button class="btn peq prim" data-fal="${u.id}">+ Problema nesta unidade</button>` : ''}</div>
          ${ls.length ? ls.map(x => `<div class="mo-linha"><b>${esc(C[x.componente]?.nome || x.componente)}</b>${moLoc(x) ? ' · ' + esc(moLoc(x)) : ''}<div>${esc(x.descricao)}</div>
            ${C[x.componente]?.pneu ? `<div class="muted" style="margin-top:4px">${pneuTxt(x.pneu)}</div>` : ''}
            ${ed && aberta ? `<div class="acoes" style="margin-top:6px">${C[x.componente]?.pneu ? `<button class="btn peq" data-pneu="${x.id}">Dados do pneu</button>` : ''}<button class="btn peq perigo" data-falrem="${x.id}">Retirar</button></div>` : ''}</div>`).join('')
            : `<p class="muted" style="margin:4px 0">${o.tipo === 'corretiva' ? '<span class="tag amarelo">obrigatório</span> descreva o problema desta unidade.' : 'Nenhum problema lançado.'}</p>`}</div>`; }).join('')}</div>

    <div class="cartao"><div class="topo" style="margin:0 0 8px"><h2 style="margin:0">Serviços executados</h2>${ed && aberta ? '<button class="btn peq prim" id="mo-srv">+ Serviço</button>' : ''}</div>
      ${srv.length ? srv.map(s => { const ps = pecasDe(s.id), mec = CO[s.mecanico_id];
        return `<div class="mo-linha"><div class="topo" style="margin:0"><div><b>${esc(s.descricao)}</b>${s.falha_id ? ` <span class="muted">· ${esc(C[fal.find(f => f.id === s.falha_id)?.componente]?.nome || '')}</span>` : ''}
          <div class="muted">${s.executor === 'terceiro' ? 'Terceiro' + (s.mecanico_terceiro ? ': ' + esc(s.mecanico_terceiro) : '') : esc(moColab(mec) || 'mecânico?')} · ${dataHoraBR(s.inicio)} → ${s.fim ? dataHoraBR(s.fim) : '<span class="tag amarelo">em andamento</span>'} · <b>${moDur(s.inicio, s.fim)}</b></div></div>
          ${ed && aberta ? `<div class="acoes"><button class="btn peq" data-srved="${s.id}">${s.fim ? 'Editar' : 'Finalizar'}</button><button class="btn peq" data-peca="${s.id}">+ Peça</button><button class="btn peq perigo" data-srvrem="${s.id}">Retirar</button></div>` : ''}</div>
          ${ps.length ? `<table class="tabela compacta" style="margin-top:6px"><tbody>${ps.map(i => `<tr><td>${esc(i.descricao || '')}</td><td class="num">${Number(i.quantidade).toLocaleString('pt-BR')}</td><td class="num">${brl(i.valor_total)}</td><td>${ed && aberta ? `<button class="btn peq perigo" data-itrem="${i.id}">×</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="muted" style="font-size:12px">Sem peças nesta linha.</div>'}</div>`; }).join('')
        : '<div class="vazio">Nenhum serviço lançado.</div>'}
      ${its.filter(i => !i.servico_id).length ? `<p class="muted">Lançamentos antigos sem linha de serviço: ${its.filter(i => !i.servico_id).map(i => esc(i.descricao || '')).join(', ')}</p>` : ''}</div>

    ${moCustosHtml(o, { srv, its, orcs, anx, CO, ed, aberta, temAnx })}

    <div class="cartao"><h2>Liberação</h2><div class="form">
      <div><div class="muted">Liberado por (manutenção)</div><b>${esc(moColab(CO[o.liberado_por]) || '—')}</b>${o.liberado_assinatura ? `<div><img class="mo-ass-img" src="${o.liberado_assinatura}" alt="assinatura"></div>` : ''}</div>
      <div><div class="muted">Recebido por (motorista / operação)</div><b>${esc(moColab(CO[o.recebido_por]) || '—')}</b>${o.recebido_assinatura ? `<div><img class="mo-ass-img" src="${o.recebido_assinatura}" alt="assinatura"></div>` : ''}</div></div></div>
    <div class="cartao" id="mo-prev" hidden></div>
    <div class="cartao" id="mo-chk"><p class="muted">Carregando checklists…</p></div>

    ${o.inconsistencias?.length || prz.length ? `<div class="cartao"><h2>Controle</h2>
      ${o.inconsistencias?.length ? `<p><b>Avisos da checagem automática</b> (para a analista conferir):</p><ul class="mo-av">${o.inconsistencias.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${prz.length ? `<p><b>Prazo repactuado</b></p><ul>${prz.map(p => `<li>${dataHoraBR(p.anterior)} → <b>${dataHoraBR(p.nova)}</b> em ${dataHoraBR(p.em)}: ${esc(p.justificativa)}</li>`).join('')}</ul>` : ''}</div>` : ''}
    <div class="cartao"><h2>Anexos</h2><div id="mo-anx"></div>${ed ? '<label class="campo" style="margin-top:8px">Anexar fotos ou documentos<input type="file" id="mo-anx-in" multiple></label>' : ''}</div>`;
  $('#mo-anx').innerHTML = await htmlAnexos('manut_os', id);
  if (typeof mcSecaoOS === 'function') mcSecaoOS($('#mo-chk'), o, { ed, aberta, CO, cs, U, afet }).catch(falha);
  if (o.tipo === 'preventiva' && typeof mpSecaoOS === 'function') mpSecaoOS($('#mo-prev'), o, { ed, aberta }).catch(falha);
  $('#mo-anx-in')?.addEventListener('change', async ev => { try { const fs = [...ev.target.files]; await anexar('manut_os', id, fs); await moConfDoc(o, its, fs.map(f => f.name)); navegar(); } catch (err) { falha(err); } });
  $('#mo-docconf')?.addEventListener('click', async () => { const ja = new Set((o.terceiro_docs || []).flatMap(d => d.arquivos || [])), nomes = anx.map(a => a.nome_original).filter(n => n && !ja.has(n));
    if (!nomes.length) return aviso('Todos os anexos já foram conferidos.'); try { await moConfDoc(o, its, nomes); navegar(); } catch (err) { falha(err); } });

  // + problema na unidade
  $$('[data-fal]', tela).forEach(b => b.onclick = async () => {
    const u = U[b.dataset.fal], ucl = u.descricao_composicao && /cavalo|caminh/i.test(u.descricao_composicao) ? 'cavalo' : cl, nEix = moEixos(ucl);
    const lista = comps.filter(c => c.aplica === 'todos' || c.aplica === (ucl === 'veiculo' ? 'cavalo' : ucl)), grupos = [...new Set(lista.map(c => c.grupo))];
    let selP = [];
    const r = await modal(`<form><h2>Problema · ${esc(moUni(u))}</h2><div class="form">
      <label class="campo largo">Componente *<select name="componente" required><option value="">Selecione…</option>${grupos.map(g => `<optgroup label="${esc(g)}">${lista.filter(c => c.grupo === g).map(c => `<option value="${c.codigo}">${esc(c.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <div class="largo mo-pn" id="b-pn" hidden><div class="muted">Clique nos pneus com problema (pode marcar mais de um):</div><div id="pn-svg">${moPneuSvg(ucl, nEix)}</div><div id="pn-sel" class="muted"></div></div>
      <label class="campo" id="b-lado">Lado *<select name="lado"><option value="">—</option><option value="esquerdo">Esquerdo</option><option value="direito">Direito</option></select></label>
      <label class="campo" id="b-eixo">Eixo *<select name="eixo"><option value="">—</option>${Array.from({ length: nEix }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
      <label class="campo" id="b-pos">Interno / externo *<select name="posicao"><option value="">—</option><option value="interno">Interno</option><option value="externo">Externo</option></select></label>
      <label class="campo" id="b-bar">Barrote (da frente para trás) *<select name="barrote"><option value="">—</option>${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1}º barrote</option>`).join('')}</select></label>
      <label class="campo largo">Descrição do problema *<textarea name="descricao" rows="2" required></textarea></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Lançar</button></div></form>`,
      { aoAbrir: raiz => { const f = $('form', raiz); const vis = () => { const c = C[f.componente.value] || {};
          $('#b-pn', raiz).hidden = !c.pneu; $('#b-lado', raiz).hidden = !c.exige_lado || c.pneu; $('#b-eixo', raiz).hidden = !c.exige_eixo || c.pneu; $('#b-pos', raiz).hidden = !c.exige_posicao || c.pneu; $('#b-bar', raiz).hidden = !c.exige_barrote; };
          f.componente.onchange = vis; vis();
          $('#pn-svg', raiz).onclick = ev => { const k = ev.target.closest('rect.r')?.dataset.k; if (!k) return; selP = selP.includes(k) ? selP.filter(x => x !== k) : [...selP, k];
            $('#pn-svg', raiz).innerHTML = moPneuSvg(ucl, nEix, selP); $('#pn-sel', raiz).textContent = selP.map(x => x.split('|')).map(([l, e, p]) => `${l} · eixo ${e} · ${p}`).join(' | '); }; },
        validar: d => { const c = C[d.componente]; if (!c) return 'Escolha o componente.';
          if (c.pneu) return selP.length ? null : 'Marque no desenho qual(is) pneu(s).';
          if (c.exige_lado && !d.lado) return 'Informe o lado.'; if (c.exige_eixo && !d.eixo) return 'Informe o eixo.'; if (c.exige_posicao && !d.posicao) return 'Informe se é interno ou externo.';
          if (c.exige_barrote && !d.barrote) return 'Informe o barrote.'; return null; } });
    if (!r) return;
    const c = C[r.componente], base = { os_id: id, veiculo_id: u.id, componente: r.componente, descricao: r.descricao };
    const linhas = c.pneu ? selP.map(k => { const [l, e, p] = k.split('|'); return { ...base, lado: l, eixo: Number(e), posicao: p }; })
      : [{ ...base, lado: c.exige_lado ? r.lado : null, eixo: c.exige_eixo ? Number(r.eixo) : null, posicao: c.exige_posicao ? r.posicao : null, barrote: c.exige_barrote ? Number(r.barrote) : null }];
    try { await api.inserir('manut_os_falhas', linhas); if (o.status === 'aberta') await api.alterar('manut_os', `id=eq.${id}`, { status: 'em_execucao' }); navegar(); } catch (err) { falha(err); }
  });
  $$('[data-falrem]', tela).forEach(b => b.onclick = async () => { if (!await confirmar('Retirar este problema da OS?')) return; try { await api.alterar('manut_os_falhas', `id=eq.${b.dataset.falrem}`, { ativo: false }); navegar(); } catch (err) { falha(err); } });
  $$('[data-pneu]', tela).forEach(b => b.onclick = async () => { const x = fal.find(f => f.id === b.dataset.pneu), p = x.pneu || {};
    const blocoP = (k, rot, un = '') => `<label class="campo">${rot}<input name="${k}" value="${esc(p[k] || '')}" ${un ? 'inputmode="decimal"' : ''} placeholder="${un}"></label>
      <label class="check"><input type="checkbox" name="${k}_sem" ${p[k + '_just'] ? 'checked' : ''}> ${k.startsWith('fogo') ? 'Sem número de fogo' : 'Sem informação de sulco'}</label>
      <label class="campo largo" data-just="${k}">Justificativa *<input name="${k}_just" value="${esc(p[k + '_just'] || '')}"></label>`;
    const r = await modal(`<form><h2>Pneu · ${esc(moLoc(x))}</h2><p class="muted">Obrigatório para encerrar a OS. Sem o número de fogo ou o sulco, marque e justifique.</p>
      <h3>Pneu retirado</h3><div class="form">${blocoP('fogo_ret', 'Nº de fogo')}${blocoP('sulco_ret', 'Sulco (mm)', 'ex.: 4,5')}</div>
      <h3>Pneu aplicado</h3><div class="form">${blocoP('fogo_apl', 'Nº de fogo')}${blocoP('sulco_apl', 'Sulco (mm)', 'ex.: 16')}
        <label class="campo">Estado *<select name="estado_apl"><option value="">—</option><option value="novo" ${p.estado_apl === 'novo' ? 'selected' : ''}>Novo</option><option value="reformado" ${p.estado_apl === 'reformado' ? 'selected' : ''}>Reformado (recapado)</option></select></label>
        <label class="campo" id="b-rec">Recapagem *<select name="recapagem"><option value="">—</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${String(p.recapagem) === String(n) ? 'selected' : ''}>${n}ª recapagem</option>`).join('')}</select></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`,
      { aoAbrir: raiz => { const f = $('form', raiz); const vis = () => { ['fogo_ret', 'sulco_ret', 'fogo_apl', 'sulco_apl'].forEach(k => { const sem = f[k + '_sem'].checked; $(`[data-just="${k}"]`, raiz).hidden = !sem; f[k].disabled = sem; });
          $('#b-rec', raiz).hidden = f.estado_apl.value !== 'reformado'; }; f.onchange = vis; vis(); },
        validar: d => { for (const k of ['fogo_ret', 'sulco_ret', 'fogo_apl', 'sulco_apl']) { if (d[k + '_sem'] ? !d[k + '_just'] : !d[k]) return 'Preencha ' + (k.startsWith('fogo') ? 'o nº de fogo' : 'o sulco') + (k.endsWith('ret') ? ' do retirado' : ' do aplicado') + ' ou marque e justifique.'; }
          if (!d.estado_apl) return 'Informe o estado do pneu aplicado.'; if (d.estado_apl === 'reformado' && !d.recapagem) return 'Informe a recapagem.'; return null; } });
    if (!r) return;
    const pn = {}; for (const k of ['fogo_ret', 'sulco_ret', 'fogo_apl', 'sulco_apl']) { if (r[k + '_sem']) pn[k + '_just'] = r[k + '_just']; else pn[k] = r[k]; }
    pn.estado_apl = r.estado_apl; if (r.estado_apl === 'reformado') pn.recapagem = r.recapagem;
    try { await api.alterar('manut_os_falhas', `id=eq.${x.id}`, { pneu: pn }); navegar(); } catch (err) { falha(err); } });

  // serviços
  const modalServico = async (s = null) => {
    const r = await modal(`<form><h2>${s ? 'Serviço' : 'Novo serviço'}</h2><div class="form">
      <label class="campo largo">Serviço realizado *<input name="descricao" required value="${esc(s?.descricao || '')}" placeholder="Ex.: troca do fueiro 2º barrote lado direito"></label>
      <label class="campo largo">Problema relacionado<select name="falha_id"><option value="">—</option>${fal.map(f => `<option value="${f.id}" ${f.id === s?.falha_id ? 'selected' : ''}>${esc(moUni(U[f.veiculo_id]) + ' · ' + (C[f.componente]?.nome || '') + (moLoc(f) ? ' · ' + moLoc(f) : ''))}</option>`).join('')}</select></label>
      <div class="campo largo"><div class="mo-chips"><label><input type="radio" name="executor" value="interno" ${(s?.executor || (o.oficina === 'externa' ? 'terceiro' : 'interno')) === 'interno' ? 'checked' : ''}>Mecânico próprio</label><label><input type="radio" name="executor" value="terceiro" ${(s?.executor || (o.oficina === 'externa' ? 'terceiro' : 'interno')) === 'terceiro' ? 'checked' : ''}>Terceiro</label></div></div>
      <label class="campo largo" id="b-mec">Mecânico (nome e matrícula) *<select name="mecanico_id">${moOptColab(cs, s?.mecanico_id || '')}</select><span class="muted" id="mec-info" style="font-size:12px"></span></label>
      <label class="campo largo" id="b-ter">Quem executou no terceiro<input name="mecanico_terceiro" value="${esc(s?.mecanico_terceiro || '')}"></label>
      <label class="campo">Início *<input type="datetime-local" name="inicio" required value="${s ? moLocal(s.inicio) : agoraLocal()}"></label>
      <label class="campo">Fim<input type="datetime-local" name="fim" value="${moLocal(s?.fim)}"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`,
      { aoAbrir: raiz => { const f = $('form', raiz); const vis = () => { const t = f.querySelector('[name=executor]:checked').value; $('#b-mec', raiz).hidden = t !== 'interno'; $('#b-ter', raiz).hidden = t !== 'terceiro';
          const c = CO[f.mecanico_id.value]; $('#mec-info', raiz).textContent = c ? `Matrícula ${c.matricula || '—'} · ${c.cargo || 'função não cadastrada'}` : ''; }; f.onchange = vis; vis(); },
        validar: d => d.executor === 'interno' && !d.mecanico_id ? 'Selecione o mecânico.' : d.fim && new Date(d.fim) <= new Date(d.inicio) ? 'O fim precisa ser depois do início.' : null });
    if (!r) return;
    const dados = { descricao: r.descricao, falha_id: r.falha_id || null, executor: r.executor, mecanico_id: r.executor === 'interno' ? r.mecanico_id : null, mecanico_terceiro: r.executor === 'terceiro' ? r.mecanico_terceiro || null : null,
      inicio: moISO(r.inicio), fim: moISO(r.fim) };
    try { if (s) await api.alterar('manut_os_servicos', `id=eq.${s.id}`, dados); else await api.inserir('manut_os_servicos', { ...dados, os_id: id });
      if (o.status === 'aberta') await api.alterar('manut_os', `id=eq.${id}`, { status: 'em_execucao' }); navegar(); } catch (err) { falha(err); } };
  $('#mo-srv')?.addEventListener('click', () => modalServico());
  $$('[data-srved]', tela).forEach(b => b.onclick = () => modalServico(srv.find(s => s.id === b.dataset.srved)));
  $$('[data-srvrem]', tela).forEach(b => b.onclick = async () => { if (pecasDe(b.dataset.srvrem).length) return aviso('Retire as peças desta linha antes.', true);
    if (!await confirmar('Retirar este serviço?')) return; try { await api.alterar('manut_os_servicos', `id=eq.${b.dataset.srvrem}`, { ativo: false }); navegar(); } catch (err) { falha(err); } });
  $$('[data-peca]', tela).forEach(b => b.onclick = async () => {
    const pecas = await api.listar('almox_itens', 'ativo=eq.true&select=id,codigo,descricao,unidade,saldo,custo_medio&order=descricao').catch(() => []), P = Object.fromEntries(pecas.map(p => [p.id, p]));
    const r = await modal(`<form><h2>Peça aplicada</h2><p class="muted">${esc(srv.find(s => s.id === b.dataset.peca)?.descricao || '')}</p><div class="form">
      <div class="campo largo"><div class="mo-chips"><label><input type="radio" name="tipo" value="peca_estoque" checked>Do nosso almoxarifado</label><label><input type="radio" name="tipo" value="peca_terceiro">Peça do terceiro</label></div></div>
      <label class="campo largo">Peça (cadastro do almoxarifado) *<select name="almox_item_id" required><option value="">Selecione…</option>${pecas.map(p => `<option value="${p.id}">${esc(p.codigo + ' · ' + p.descricao)} · estoque ${Number(p.saldo).toLocaleString('pt-BR')} ${esc(p.unidade)}</option>`).join('')}</select>
        <span class="muted" style="font-size:12px">Só entram na OS peças cadastradas no almoxarifado.</span>${typeof mcPedirPeca === 'function' ? '<button type="button" class="btn peq" id="mo-pedir" style="margin-top:4px">Não achou? Pedir cadastro ao almoxarifado</button>' : ''}</label>
      <label class="campo">Quantidade *<input name="quantidade" inputmode="decimal" value="1"></label>
      <label class="campo" id="b-pv">Valor unitário cobrado pelo terceiro (R$) *<input name="valor_unitario" inputmode="decimal"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Lançar</button></div></form>`,
      { aoAbrir: (raiz, fechar) => { $('#mo-pedir', raiz)?.addEventListener('click', async () => { if (await mcPedirPeca(id)) { fechar(null); navegar(); } }); const f = $('form', raiz); const vis = () => { const ter = f.querySelector('[name=tipo]:checked').value === 'peca_terceiro'; $('#b-pv', raiz).hidden = !ter; }; f.onchange = vis; vis(); },
        validar: d => { const p = P[d.almox_item_id], q = num(d.quantidade); if (!p) return 'Escolha a peça do cadastro.'; if (!(q > 0)) return 'Informe a quantidade.';
          if (d.tipo === 'peca_estoque' && Number(p.saldo) < q) return `Estoque insuficiente (${Number(p.saldo).toLocaleString('pt-BR')} ${p.unidade}). Se a peça veio do terceiro, marque "Peça do terceiro".`;
          if (d.tipo === 'peca_terceiro') { if (!(num(d.valor_unitario) > 0)) return 'Informe o valor cobrado pelo terceiro.'; } return null; } });
    if (!r) return;
    try { await api.inserir('manut_os_itens', { os_id: id, servico_id: b.dataset.peca, tipo: r.tipo, almox_item_id: r.almox_item_id, quantidade: num(r.quantidade),
        valor_unitario: r.tipo === 'peca_terceiro' ? num(r.valor_unitario) : 0, estado_peca: null, fornecedor_id: r.tipo === 'peca_terceiro' ? o.fornecedor_id || null : null });
      delete estado.cache.almox_itens; navegar(); } catch (err) { falha(err); } });
  $$('[data-itrem]', tela).forEach(b => b.onclick = async () => { if (!await confirmar('Retirar esta peça? Peça do estoque volta ao almoxarifado.')) return;
    try { await api.alterar('manut_os_itens', `id=eq.${b.dataset.itrem}`, { ativo: false }); delete estado.cache.almox_itens; navegar(); } catch (err) { falha(err); } });

  // terceiro / inspeção
  $('#mo-ter')?.addEventListener('click', async () => {
    const fs = await cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social');
    const r = await modal(`<form><h2>${o.tipo === 'inspecao' ? 'Inspeção' : 'Serviço de terceiro'}</h2><div class="form">
      <label class="campo largo">Fornecedor *<select name="fornecedor_id" required><option value="">Selecione…</option>${fs.filter(f => f.ativo).map(f => `<option value="${f.id}" ${f.id === o.fornecedor_id ? 'selected' : ''}>${esc(rotForn(f))}</option>`).join('')}</select>
        <span class="muted" style="font-size:12px">Não encontrou? Peça ao financeiro para cadastrar.</span></label>
      ${o.oficina === 'externa' || srv.some(s => s.executor === 'terceiro') ? '<p class="muted largo" style="margin:0">O valor da mão de obra e o arquivo entram por <b>+ Orçamento</b>, em Custos da OS › Externo.</p>' : ''}
      ${o.tipo === 'inspecao' ? `<label class="campo largo">Laudo de inspeção${temAnx('Laudo de inspeção') ? ' (já anexado)' : ' *'}<input type="file" name="laudo" accept="image/*,application/pdf"></label>
        <label class="campo">Cobrança *<select name="inspecao_cobranca"><option value="">—</option>${Object.entries(MO_COBR).map(([k, t]) => `<option value="${k}" ${k === o.inspecao_cobranca ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo" id="b-rv">Valor do retrabalho (R$)<input name="valor_retrabalho" inputmode="decimal" value="${o.valor_retrabalho ?? ''}"></label>
        <label class="campo largo" id="b-ro">Orçamento do retrabalho<input type="file" name="orc_retrabalho" accept="image/*,application/pdf"></label>` : ''}</div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`,
      { aoAbrir: raiz => { const f = $('form', raiz); const vis = () => { if (f.inspecao_cobranca) { const rt = f.inspecao_cobranca.value === 'retrabalho'; $('#b-rv', raiz).hidden = $('#b-ro', raiz).hidden = !rt; } }; f.onchange = vis; vis(); } });
    if (!r) return;
    try { await api.alterar('manut_os', `id=eq.${id}`, { fornecedor_id: r.fornecedor_id,
        ...(o.tipo === 'inspecao' ? { inspecao_cobranca: r.inspecao_cobranca || null, valor_retrabalho: r.inspecao_cobranca === 'retrabalho' ? num(r.valor_retrabalho) : null } : {}) });
      if (r.laudo?.length) await anexar('manut_os', id, r.laudo, 'Laudo de inspeção');
      if (r.orc_retrabalho?.length) await anexar('manut_os', id, r.orc_retrabalho, 'Orçamento do retrabalho');
      navegar(); } catch (err) { falha(err); } });

  // Custos da OS: abas, orçamentos do terceiro e "usou peça do terceiro?" (Ana, 10/12/2026)
  $$('[data-cab]', tela).forEach(b => b.onclick = () => { $$('[data-cab]', tela).forEach(x => x.classList.toggle('prim', x === b)); $$('[data-aba]', tela).forEach(x => (x.hidden = x.dataset.aba !== b.dataset.cab)); });
  $('#mo-orc')?.addEventListener('click', async () => {
    const fs = o.fornecedor_id ? [] : await cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social');
    const r = await modal(`<form><h2>Novo orçamento do terceiro</h2><p class="muted">Cada orçamento entra somado no valor da mão de obra da OS. Peça do terceiro não entra aqui: lance no serviço (+ Peça › Peça do terceiro).</p><div class="form">
      ${o.fornecedor_id ? `<div class="largo"><div class="muted">Fornecedor</div><b>${esc(o.forn?.razao_social || '')}</b></div>` : `<label class="campo largo">Fornecedor *<select name="fornecedor_id" required><option value="">Selecione…</option>${fs.filter(f => f.ativo).map(f => `<option value="${f.id}">${esc(rotForn(f))}</option>`).join('')}</select></label>`}
      <label class="campo largo">Nº ou descrição do orçamento *<input name="descricao" required placeholder="Ex.: 127418 · FHI0B45"></label>
      <label class="campo">Valor da mão de obra (R$) *<input name="valor" inputmode="decimal" required></label>
      <label class="campo largo">Arquivo do orçamento *<input type="file" name="arq" accept="image/*,application/pdf" required></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Lançar orçamento</button></div></form>`,
      { validar: d => !(num(d.valor) > 0) ? 'Informe o valor da mão de obra.' : !d.arq?.length ? 'Anexe o arquivo do orçamento.' : null });
    if (!r) return;
    try { if (!o.fornecedor_id) { await api.alterar('manut_os', `id=eq.${id}`, { fornecedor_id: r.fornecedor_id }); o.fornecedor_id = r.fornecedor_id; }
      await anexar('manut_os', id, r.arq, 'Orçamento do fornecedor');
      const nm = r.arq[0].name, ax = (await api.listar('anexos', `entidade=eq.manut_os&entidade_id=eq.${id}&cancelado_em=is.null&descricao=eq.${encodeURIComponent('Orçamento do fornecedor')}&nome_original=eq.${encodeURIComponent(nm)}&order=enviado_em.desc&limit=1&select=id`))[0];
      await api.inserir('manut_os_orcamentos', { os_id: id, fornecedor_id: o.fornecedor_id, descricao: r.descricao, valor: num(r.valor), anexo_id: ax?.id || null });
      o.valor_terceiro = Number(o.valor_terceiro || 0) + num(r.valor); await moConfDoc(o, its, [nm]); navegar(); } catch (err) { falha(err); } });
  $$('[data-orcrem]', tela).forEach(b => b.onclick = async () => { const m = await confirmar('Retirar este orçamento? Ele sai da soma, mas fica registrado com o motivo.', { comMotivo: true, botao: 'Retirar' }); if (!m) return;
    try { await api.alterar('manut_os_orcamentos', `id=eq.${b.dataset.orcrem}`, { ativo: false, cancelado_motivo: m }); navegar(); } catch (err) { falha(err); } });
  $$('[name=usou_peca]', tela).forEach(i => i.onchange = async () => { try { await api.alterar('manut_os', `id=eq.${id}`, { usou_peca_terceiro: i.value === 'sim' }); navegar(); } catch (err) { falha(err); } });

  // liberação com assinaturas
  $('#mo-lib')?.addEventListener('click', async () => { let A1, A2;
    const r = await modal(`<form><h2>Liberação do equipamento</h2><div class="form">
      <label class="campo">Data e hora da liberação *<input type="datetime-local" name="liberado_em" required value="${o.liberado_em ? moLocal(o.liberado_em) : agoraLocal()}"></label>
      ${cl !== 'reboque' ? `<label class="campo">Km de saída *<input name="km_saida" inputmode="numeric" required value="${o.km_saida ?? ''}" placeholder="entrada: ${o.km_entrada ?? '—'}"></label>` : ''}
      ${o.atendimento === 'sos' && cl !== 'reboque' ? `<label class="campo">Km inicial do SOS *<input name="km_sos_inicial" inputmode="numeric" required value="${o.km_sos_inicial ?? ''}"></label><label class="campo">Km final do SOS *<input name="km_sos_final" inputmode="numeric" required value="${o.km_sos_final ?? ''}"></label>` : ''}
      <label class="campo largo">Responsável pela manutenção *<select name="liberado_por" required>${moOptColab(cs, o.liberado_por || '')}</select><span class="muted" id="i1" style="font-size:12px"></span></label>
      <div class="largo"><div class="muted">Assinatura do responsável pela manutenção *</div><canvas class="mo-ass" id="a1"></canvas><button type="button" class="btn peq" id="l1">Limpar</button></div>
      <label class="campo largo">Quem recebeu o equipamento (motorista ou operação) *<select name="recebido_por" required>${moOptColab(cs, o.recebido_por || '')}</select><span class="muted" id="i2" style="font-size:12px"></span></label>
      <div class="largo"><div class="muted">Assinatura de quem recebeu *</div><canvas class="mo-ass" id="a2"></canvas><button type="button" class="btn peq" id="l2">Limpar</button></div></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar liberação</button></div></form>`,
      { aoAbrir: raiz => { A1 = moAssinatura($('#a1', raiz)); A2 = moAssinatura($('#a2', raiz)); $('#l1', raiz).onclick = () => A1.limpar(); $('#l2', raiz).onclick = () => A2.limpar();
          const f = $('form', raiz), inf = () => { const a = CO[f.liberado_por.value], b2 = CO[f.recebido_por.value]; $('#i1', raiz).textContent = a ? `Matrícula ${a.matricula || '—'} · ${a.cargo || ''}` : ''; $('#i2', raiz).textContent = b2 ? `Matrícula ${b2.matricula || '—'} · ${b2.cargo || ''}` : ''; };
          f.onchange = inf; inf(); },
        validar: d => A1.vazia() ? 'Falta a assinatura do responsável pela manutenção.' : A2.vazia() ? 'Falta a assinatura de quem recebeu.' : d.liberado_por === d.recebido_por ? 'Quem libera e quem recebe precisam ser pessoas diferentes.' : null });
    if (!r) return;
    const kmn = v => v ? Number(soDigitos(v)) : null;
    try { await api.alterar('manut_os', `id=eq.${id}`, { liberado_em: moISO(r.liberado_em), liberado_por: r.liberado_por, liberado_assinatura: A1.png(), recebido_por: r.recebido_por, recebido_assinatura: A2.png(), recebido_em: moISO(r.liberado_em),
        ...(cl !== 'reboque' ? { km_saida: kmn(r.km_saida) } : {}), ...(o.atendimento === 'sos' && cl !== 'reboque' ? { km_sos_inicial: kmn(r.km_sos_inicial), km_sos_final: kmn(r.km_sos_final) } : {}) });
      aviso('Liberação registrada. Agora encerre a OS.'); navegar(); } catch (err) { falha(err); } });

  // encerrar
  $('#mo-enc')?.addEventListener('click', async () => { let c; try { c = await api.rpc('manut_os_checar', { p_os: id }); } catch (err) { return falha(err); }
    if (c.erros.length) return modal(`<div><h2>Ainda falta preencher</h2><ul class="mo-err">${c.erros.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="rodape"><button class="btn prim" data-fechar>Entendi</button></div></div>`);
    const r = await modal(`<form><h2>Encerrar ${esc(o.numero)}</h2>${c.avisos.length ? `<p>A checagem encontrou pontos para a analista conferir:</p><ul class="mo-av">${c.avisos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>Tudo preenchido, sem inconsistências.</p>'}
      <p class="muted">A OS sai da lista dos mecânicos e vai para a validação da analista.</p><div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Encerrar</button></div></form>`);
    if (!r) return; try { await api.rpc('manut_os_encerrar', { p_os: id }); aviso('OS encerrada e enviada para validação.'); navegar(); } catch (err) { falha(err); } });
  $('#mo-val')?.addEventListener('click', async () => { if (!await confirmar(`Validar a ${o.numero}?${o.inconsistencias?.length ? ' Ela tem avisos da checagem: confira antes.' : ''}`, { botao: 'Validar' })) return;
    try { await api.rpc('manut_os_validar', { p_os: id, p_aprovar: true }); navegar(); } catch (err) { falha(err); } });
  $('#mo-dev')?.addEventListener('click', async () => { const m = await confirmar('Devolver para a manutenção corrigir o apontamento?', { comMotivo: true, botao: 'Devolver' }); if (!m) return;
    try { await api.rpc('manut_os_validar', { p_os: id, p_aprovar: false, p_motivo: m }); navegar(); } catch (err) { falha(err); } });
  $('#mo-prazo')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Repactuar prazo</h2><p class="muted">Previsão atual: ${dataHoraBR(o.previsao_liberacao)}</p><div class="form">
      <label class="campo">Nova previsão *<input type="datetime-local" name="nova" required></label><label class="campo largo">Justificativa *<textarea name="just" rows="2" required placeholder="Ex.: peça chega amanhã às 10h"></textarea></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`, { validar: d => new Date(d.nova) <= new Date() ? 'A nova previsão precisa ser no futuro.' : null });
    if (!r) return; try { await api.rpc('manut_os_repactuar', { p_os: id, p_nova: moISO(r.nova), p_justificativa: r.just }); moAlertaChecar(); navegar(); } catch (err) { falha(err); } });
  $('#mo-canc')?.addEventListener('click', async () => { const m = await confirmar('Cancelar esta OS? Retire antes as peças do estoque lançadas.', { comMotivo: true, botao: 'Cancelar OS' }); if (!m) return;
    try { await api.alterar('manut_os', `id=eq.${id}`, { status: 'cancelada', motivo_cancelamento: m }); navegar(); } catch (err) { falha(err); } });
  $('#mo-pdf').onclick = e => ocupado(e.target, () => moPdf(o, { unis, afet, fal, srv, its, C, U, CO, prz, cl, orcs }).catch(falha));
});

// ===================== Custos da OS: interno x externo (Ana, 10/12/2026) =====================
function moCustosHtml(o, { srv, its, orcs, CO, ed, aberta, temAnx }) {
  const terc = o.oficina === 'externa' || srv.some(s => s.executor === 'terceiro'), soma = a => a.reduce((t, i) => t + Number(i.valor_total || 0), 0);
  const pInt = its.filter(i => i.tipo !== 'peca_terceiro'), pExt = its.filter(i => i.tipo === 'peca_terceiro'), sInt = srv.filter(s => s.executor !== 'terceiro'), sExt = srv.filter(s => s.executor === 'terceiro');
  const vPI = soma(pInt), vPE = soma(pExt), vMO = orcs.reduce((t, x) => t + Number(x.valor || 0), 0), vInt = vPI, vExt = vPE + vMO;
  const nomeSrv = i => srv.find(s => s.id === i.servico_id)?.descricao || '—', q = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const tabPecas = ps => ps.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Peça</th><th>Serviço</th><th class="num">Qtd</th><th class="num">Valor unit.</th><th class="num">Total</th></tr></thead><tbody>${ps.map(i => `<tr><td>${esc(i.descricao || '')}</td><td>${esc(nomeSrv(i))}</td><td class="num">${q(i.quantidade)}</td><td class="num">${brl(i.valor_unitario)}</td><td class="num">${brl(i.valor_total)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="4">Total</td><td class="num"><b>${brl(soma(ps))}</b></td></tr></tfoot></table></div>` : '';
  const tabSrv = ss => `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Serviço</th><th>Executado por</th><th>Duração</th></tr></thead><tbody>${ss.map(s => `<tr><td>${esc(s.descricao)}</td><td>${s.executor === 'terceiro' ? 'Terceiro' + (s.mecanico_terceiro ? ': ' + esc(s.mecanico_terceiro) : '') : esc(moColab(CO[s.mecanico_id]) || '—')}</td><td>${moDur(s.inicio, s.fim)}</td></tr>`).join('')}</tbody></table></div>`;
  const mudo = t => `<p class="muted" style="margin:4px 0 10px">${t}</p>`;
  const usou = o.usou_peca_terceiro, pode = ed && aberta, ab = terc || o.tipo === 'inspecao';
  return `<div class="cartao" id="mo-custos"><div class="topo" style="margin:0 0 10px"><h2 style="margin:0">Custos da OS</h2>
      <div class="acoes"><button type="button" class="btn peq ${ab ? '' : 'prim'}" data-cab="interno">Interno · ${brl(vInt)}</button><button type="button" class="btn peq ${ab ? 'prim' : ''}" data-cab="externo">Externo · ${brl(vExt)}</button><span style="align-self:center;margin-left:6px">Total <b>${brl(vInt + vExt)}</b></span></div></div>
    <div data-aba="interno" ${ab ? 'hidden' : ''}>
      <h3 style="margin:4px 0">Peças do almoxarifado</h3>${tabPecas(pInt) || mudo('Nenhuma peça do almoxarifado. Lance em Serviços executados › + Peça › Do nosso almoxarifado.')}
      <h3 style="margin:10px 0 4px">Serviços da equipe própria</h3>${sInt.length ? tabSrv(sInt) : mudo('Nenhum serviço da equipe própria.')}</div>
    <div data-aba="externo" ${ab ? '' : 'hidden'}>
      ${!terc && !orcs.length && !pExt.length ? mudo('Sem custo de terceiro. Para lançar, registre o serviço como <b>Terceiro</b> em Serviços executados › + Serviço.') : `
      <div class="form" style="margin-bottom:8px"><div><div class="muted">Fornecedor</div><b>${esc(o.forn?.razao_social || '—')}</b></div>
        <div><div class="muted">Documento conferido</div><b>${(o.terceiro_docs || []).length ? o.terceiro_docs.map(d => `${esc((d.arquivos || []).join(', '))}: ${[d.pecas && 'peças', d.servico && 'serviço'].filter(Boolean).join(' + ') || '—'}`).join('<br>') : '<span class="tag amarelo">não conferido</span>'}</b></div></div>
      <div class="topo" style="margin:6px 0 4px"><h3 style="margin:0">Serviço / mão de obra do terceiro (orçamentos)</h3>${pode ? '<button type="button" class="btn peq prim" id="mo-orc">+ Orçamento</button>' : ''}</div>
      ${orcs.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Orçamento</th><th>Arquivo</th><th>Lançado em</th><th class="num">Valor</th><th></th></tr></thead><tbody>${orcs.map(x => `<tr><td>${esc(x.descricao || '—')}</td><td>${x.a?.nome_original ? esc(x.a.nome_original) : x.legado ? `<span class="muted">lançado antes do controle por orçamento${temAnx('Orçamento do fornecedor') ? '' : ' · <span class="tag amarelo">sem arquivo</span>'}</span>` : '—'}</td><td>${dataHoraBR(x.criado_em)}</td><td class="num">${brl(x.valor)}</td><td>${pode ? `<button type="button" class="btn peq perigo" data-orcrem="${x.id}">Retirar</button>` : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total da mão de obra</td><td class="num"><b>${brl(vMO)}</b></td><td></td></tr></tfoot></table></div>` : mudo('<span class="tag amarelo">obrigatório</span> lance cada orçamento com o valor da mão de obra e o arquivo. Vários orçamentos são somados.')}
      <div class="topo" style="margin:10px 0 4px"><h3 style="margin:0">Peças do terceiro</h3></div>
      <div class="campo"><span>Foram usadas peças do terceiro? *</span><div class="mo-chips"><label><input type="radio" name="usou_peca" value="sim" ${usou === true ? 'checked' : ''} ${pode ? '' : 'disabled'}>Sim</label><label><input type="radio" name="usou_peca" value="nao" ${usou === false ? 'checked' : ''} ${pode ? '' : 'disabled'}>Não</label></div></div>
      ${usou === true && !pExt.length ? mudo('<span class="tag amarelo">obrigatório</span> lance cada peça no serviço: Serviços executados › + Peça › Peça do terceiro.') : ''}
      ${usou === false && pExt.length ? mudo('<span class="tag vermelho">confira</span> marcado “Não”, mas há peças do terceiro lançadas.') : ''}
      ${tabPecas(pExt)}`}
      ${o.tipo === 'inspecao' ? `<h3 style="margin:10px 0 4px">Inspeção</h3><div class="form"><div><div class="muted">Laudo de inspeção</div><b>${temAnx('Laudo de inspeção') ? '✓ anexado' : '<span class="tag amarelo">falta anexar</span>'}</b></div><div><div class="muted">Cobrança</div><b>${esc(MO_COBR[o.inspecao_cobranca] || '—')}${o.inspecao_cobranca === 'retrabalho' ? ' · ' + brl(o.valor_retrabalho || 0) : ''}</b></div></div>` : ''}
      ${pode && (terc || o.tipo === 'inspecao') ? `<div class="acoes" style="margin-top:8px"><button type="button" class="btn" id="mo-ter">${o.tipo === 'inspecao' ? 'Fornecedor e inspeção' : 'Fornecedor'}</button><button type="button" class="btn" id="mo-docconf">Conferir documento anexado</button></div>` : ''}</div></div>`;
}

// ===================== OS manual em branco (papel) · atendimento ou terceiro (Ana, 10/12/2026) =====================
async function moPdfManual(tipo, eq, copias = 1) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, IMG = await imagensTimbrado(false);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, TOPO = 40, BASE = 268, W = MR - ML, ter = tipo === 'terceiro';
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], verde: [0, 104, 74], borda: [150, 158, 163] };
  let feitas = new Set(), y = 44; const moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  const precisa = h => { if (y + h > BASE) { doc.addPage(); moldura(); y = TOPO + 4; } };
  const T = (t, sz = 9, cor = C.texto, b = 'normal', x = ML) => { doc.setFont('helvetica', b); doc.setFontSize(sz); doc.setTextColor(...cor); doc.text(t, x, y); };
  const sec = (t, h = 20) => { precisa(h); y += 1; doc.setFillColor(...C.verde); doc.rect(ML, y - 3.9, 1.2, 4.8, 'F'); T(t, 10.5, C.verde, 'bold', ML + 4.5); y += 5; };
  const cx = (x, yy) => { doc.setDrawColor(...C.texto); doc.setLineWidth(0.25); doc.rect(x, yy - 3, 3.2, 3.2); };
  const opcoes = (rot, ops, x0 = ML) => { T(rot, 8.5, C.texto, 'bold', x0); let x = x0 + doc.getTextWidth(rot) + 3; ops.forEach(o => { cx(x, y); T(o, 8.5, C.texto, 'normal', x + 4.5); x += doc.getTextWidth(o) + 10; }); y += 6.5; };
  // linha de campo: rótulo pequeno em cima e linha para escrever
  const campos = (cs, h = 9) => { precisa(h + 2); let x = ML; const tot = cs.reduce((t, c) => t + c[1], 0);
    cs.forEach(([rot, w]) => { const ww = W * w / tot; doc.setDrawColor(...C.borda); doc.setLineWidth(0.25); doc.rect(x, y - 3, ww - 1.5, h); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...C.cinza); doc.text(rot.toUpperCase(), x + 1.5, y); x += ww; });
    y += h + 1.5; };
  const grade = (head, linhas, alt = 9, larg = null) => { doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 4, bottom: 297 - BASE }, theme: 'grid', head: [head], body: Array.from({ length: linhas }, () => head.map(() => '')), willDrawPage: moldura,
    styles: { font: 'helvetica', fontSize: 7.5, textColor: C.texto, lineColor: C.borda, lineWidth: 0.2, minCellHeight: alt, cellPadding: 1.2 }, headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold', minCellHeight: 6 }, ...(larg ? { columnStyles: larg } : {}) }); y = doc.lastAutoTable.finalY + 5; };
  const linhasTxt = (n, rot) => { if (rot) { T(rot, 7, C.cinza); y += 2; } for (let i = 0; i < n; i++) { y += 6.5; precisa(2); doc.setDrawColor(...C.borda); doc.setLineWidth(0.2); doc.line(ML, y, MR, y); } y += 5; };
  const unis = eq ? (eq.comps || []).filter(c => c.ativo).sort((a, b) => a.ordem - b.ordem) : [];
  for (let k = 0; k < copias; k++) {
    if (k) { doc.addPage(); y = 44; } moldura();
    T(ter ? 'Ordem de serviço · serviço de terceiro' : 'Ordem de serviço · atendimento (equipe própria)', 15, C.texto, 'bold'); y += 5;
    T('Preenchimento manual: escreva com letra de forma. Esta OS deve ser lançada no sistema com os mesmos dados e anexada (foto) à OS do sistema.', 7.5, C.cinza); y += 6;
    campos([['Nº da OS no sistema', 1], ['Frota', 1], ['Abertura (data e hora)', 1.3], ['Previsão de liberação (data e hora)', 1.5]]);
    if (eq) { y -= 5; T(eq.codigo_frota || '', 10, C.texto, 'bold', ML + W / 4.8 + 1.5); y += 5; }
    opcoes('Tipo:', ['Corretiva', 'Preventiva', 'Preditiva', 'Inspeção']);
    opcoes('Corretiva, onde foi o atendimento:', ['SOS', 'Na base']);
    opcoes('Prioridade:', ['Baixa', 'Normal', 'Alta', 'Urgente']);
    campos([['Km de entrada', 1], ['Aberta por (nome e matrícula)', 2.2]]);
    sec('Unidades afetadas (marque)', 14);
    if (unis.length) { let x = ML; unis.forEach(u => { const t = `${u.codigo_frota ? u.codigo_frota + ' · ' : ''}${u.descricao_composicao || 'Unidade ' + u.ordem} · ${u.placa}`; doc.setFontSize(8.5); const w = doc.getTextWidth(t) + 12;
        if (x + w > MR) { x = ML; y += 6.5; } cx(x, y); T(t, 8.5, C.texto, 'normal', x + 4.5); x += w; }); y += 7; }
    else { opcoes('', ['Cavalo / caminhão', 'PRF (1º semirreboque)', 'SRF (2º)', 'TRF (3º)']); campos([['Placas das unidades marcadas', 1]]); }
    sec('Relato geral do problema'); linhasTxt(3);
    sec('Problema de cada unidade');
    grade(['Unidade (sigla/placa)', 'Componente', 'Lado E/D', 'Eixo', 'Int./Ext.', 'Barrote', 'Descrição do problema'], 5, 9, { 2: { cellWidth: 13 }, 3: { cellWidth: 11 }, 4: { cellWidth: 13 }, 5: { cellWidth: 13 } });
    sec('Pneus (se houver troca)');
    grade(['Unidade · posição', 'Nº fogo retirado', 'Sulco retirado (mm)', 'Nº fogo aplicado', 'Sulco aplicado (mm)', 'Novo / reformado (nª recapagem)'], 3, 8);
    sec('Serviços executados');
    grade(ter ? ['#', 'Serviço realizado', 'Executado por: terceiro (nome de quem fez)', 'Início (data e hora)', 'Fim (data e hora)'] : ['#', 'Serviço realizado', 'Mecânico (nome e matrícula)', 'Início (data e hora)', 'Fim (data e hora)'], 5, 9, { 0: { cellWidth: 7 } });
    sec('Peças aplicadas');
    if (ter) grade(['Serviço #', 'Peça (código do almoxarifado e descrição)', 'Origem: Almox. / Terceiro', 'Qtd', 'Valor unit. (se terceiro)'], 5, 8, { 0: { cellWidth: 16 }, 3: { cellWidth: 12 } });
    else grade(['Serviço #', 'Peça (código do almoxarifado e descrição)', 'Qtd', 'Retirada no almoxarifado por'], 5, 8, { 0: { cellWidth: 16 }, 2: { cellWidth: 12 } });
    if (ter) { sec('Terceiro', 60);
      campos([['Fornecedor (razão social)', 2], ['CNPJ', 1]]);
      T('Orçamentos (mão de obra). Cada orçamento é somado; anexe todos.', 8, C.cinza); y += 2;
      grade(['Nº do orçamento', 'Unidade / placa a que se refere', 'Valor da mão de obra (R$)', 'Anexado?'], 3, 8, { 3: { cellWidth: 20 } });
      opcoes('Foram usadas peças do terceiro?', ['Sim (lançar cada peça acima, origem Terceiro)', 'Não']);
      campos([['Total da mão de obra (R$)', 1], ['Total das peças do terceiro (R$)', 1], ['Documento conferido por', 1.3]]); }
    sec('Liberação', 46);
    campos([['Liberação (data e hora)', 1.3], ['Km de saída', 1], ['Km inicial do SOS', 1], ['Km final do SOS', 1]]);
    y += 16; precisa(14);
    doc.setDrawColor(...C.texto); doc.setLineWidth(0.3); doc.line(ML, y, ML + 78, y); doc.line(ML + 95, y, MR, y);
    y += 4; T('Responsável pela manutenção · nome e matrícula', 7.5, C.cinza, 'normal', ML); T('Recebido por (motorista / operação) · nome e matrícula', 7.5, C.cinza, 'normal', ML + 95); y += 6;
    T('Quem libera e quem recebe precisam ser pessoas diferentes.', 7, C.cinza); y += 4; }
  paginarTimbrado(doc, false);
  doc.save(`OS manual ${ter ? 'terceiro' : 'atendimento'}${eq ? ' ' + (eq.codigo_frota || '') : ''}.pdf`);
}

// ===================== PDF da OS (papel timbrado) =====================
// conferência do documento do terceiro (Ana, 01/12/2026): o anexo inclui as peças lançadas e/ou o serviço?
async function moConfDoc(o, its, arquivos) {
  const pt = its.filter(i => i.tipo === 'peca_terceiro');
  if (o.oficina !== 'externa' && !pt.length) return;
  const r = await modal(`<form><h2>O que este documento inclui?</h2><p class="muted">${esc(arquivos.join(', '))}</p><div class="form">
    ${pt.length ? `<label class="check largo"><input type="checkbox" name="pecas"> Peças do terceiro lançadas nesta OS: ${esc(pt.map(i => i.descricao).join('; '))} (${brl(pt.reduce((a, i) => a + Number(i.valor_total || 0), 0))})</label>` : ''}
    ${o.oficina === 'externa' ? `<label class="check largo"><input type="checkbox" name="servico"> Serviço / mão de obra do terceiro${o.valor_terceiro ? ' (' + brl(o.valor_terceiro) + ')' : ''}</label>` : ''}
    <label class="check largo"><input type="checkbox" name="nenhum"> Nenhum dos dois (foto ou outro documento)</label></div>
    <div class="rodape"><button class="btn prim">Confirmar</button></div></form>`, { validar: d => d.pecas || d.servico || d.nenhum ? null : 'Marque o que o documento inclui.' });
  if (!r || r.nenhum) return;
  const docs = [...(o.terceiro_docs || []), { arquivos, pecas: !!r.pecas, servico: !!r.servico, em: new Date().toISOString(), por: estado.usuario?.nome || '' }];
  await api.alterar('manut_os', `id=eq.${o.id}`, { terceiro_docs: docs }); o.terceiro_docs = docs;
}
async function moPdf(o, D) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, IMG = await imagensTimbrado(false);
  const ANX = await api.listar('anexos', `entidade=eq.manut_os&entidade_id=eq.${o.id}&cancelado_em=is.null&select=caminho_arquivo,nome_original,tipo_mime,descricao,enviado_em&order=enviado_em`).catch(() => []);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, TOPO = 40, BASE = 268, W = MR - ML;
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], verde: [0, 104, 74], borda: [215, 219, 222], creme: [246, 239, 220], fundo: [244, 247, 246] };
  const feitas = new Set(), moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  let y = 44; const precisa = h => { if (y + h > BASE) { doc.addPage(); moldura(); y = TOPO + 4; } };
  const T = (txt, sz = 10, cor = C.texto, b = 'bold', x = ML) => { doc.setFont('helvetica', b); doc.setFontSize(sz); doc.setTextColor(...cor); doc.text(txt, x, y); };
  // título de seção: barrinha verde à esquerda e o texto depois dela (sem sobrepor)
  const sec = t => { precisa(16); y += 1; doc.setFillColor(...C.verde); doc.rect(ML, y - 3.9, 1.2, 4.8, 'F'); T(t, 11, C.verde, 'bold', ML + 4.5); y += 6.5; };
  const tab = (head, body, extra = {}) => { doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 4, bottom: 297 - BASE }, theme: 'grid', head: [head], body, willDrawPage: moldura,
    styles: { font: 'helvetica', fontSize: 8, textColor: C.texto, lineColor: C.borda, lineWidth: 0.15, cellPadding: 1.4 }, headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold' }, ...extra }); y = doc.lastAutoTable.finalY + 6; };
  // cartões pequenos: rótulo em cima, valor embaixo; quebram linha quando não cabem
  const cartoes = itens => { let x = ML; const h = 10.5, gap = 2.5; precisa(h + 4);
    itens.filter(([, v]) => v).forEach(([rot, v, destaque]) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); const wv = doc.getTextWidth(String(v)); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); const wr = doc.getTextWidth(rot.toUpperCase());
      const w = Math.min(W, Math.max(wv, wr) + 6); if (x + w > MR + 0.1) { x = ML; y += h + gap; precisa(h + 4); }
      doc.setDrawColor(...(destaque ? C.verde : C.borda)); doc.setFillColor(...(destaque ? [229, 242, 237] : C.fundo)); doc.setLineWidth(0.2); doc.roundedRect(x, y, w, h, 1.6, 1.6, 'FD');
      doc.setTextColor(...C.cinza); doc.text(rot.toUpperCase(), x + 3, y + 3.9);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...(destaque ? C.verde : C.texto)); doc.text(String(v), x + 3, y + 8.3);
      x += w + gap; });
    y += h + 6; };
  moldura();
  T(`Ordem de serviço ${o.numero || ''}`, 16); y += 4;
  cartoes([['Frota', o.eq?.codigo_frota || '—', true], ['Tipo', MO_TIPOS[o.tipo] || o.tipo], ['Atendimento', o.atendimento ? (o.atendimento === 'sos' ? 'SOS' : 'Na base') : ''],
    ['Situação', (ST_OS[o.status] || [o.status])[0], true], ['Validação', o.validacao ? MO_VAL[o.validacao][0] : ''], ['Oficina', o.oficina === 'externa' ? 'Terceiro' : 'Equipe própria'],
    ['Prioridade', PRIOR_OS[o.prioridade]?.[0] || '']]);
  if (D.afet.length) cartoes(D.afet.map(u => [u.descricao_composicao || 'Unidade', (u.codigo_frota ? u.codigo_frota + ' · ' : '') + (u.placa || '')]));
  tab(['Abertura', 'Aberta por', 'Previsão de liberação', 'Liberação', 'Tempo parado', ...(D.cl !== 'reboque' ? ['Km entrada → saída'] : []), ...(o.atendimento === 'sos' && D.cl !== 'reboque' ? ['Km SOS'] : [])],
    [[dataHoraBR(o.aberta_em || o.criado_em), (o._aberta_por || '—') + (o.origem === 'app' ? ' (app do mecânico)' : ''), dataHoraBR(o.previsao_liberacao) || '—', dataHoraBR(o.liberado_em) || '—', moDur(o.aberta_em || o.criado_em, o.liberado_em),
      ...(D.cl !== 'reboque' ? [`${o.km_entrada ?? '—'} → ${o.km_saida ?? '—'}`] : []), ...(o.atendimento === 'sos' && D.cl !== 'reboque' ? [`${o.km_sos_inicial ?? '—'} → ${o.km_sos_final ?? '—'}`] : [])]], { styles: { fontSize: 8.5, halign: 'center', lineColor: C.borda, lineWidth: 0.15 } });
  sec('Relato');
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...C.texto); const rl = doc.splitTextToSize(o.problema || '—', W); precisa(rl.length * 4 + 4); doc.text(rl, ML, y); y += rl.length * 4 + 4;
  if (D.fal.length) { sec('Problemas por unidade'); tab(['Unidade', 'Componente', 'Localização', 'Problema'], D.fal.map(f => [moUni(D.U[f.veiculo_id]), D.C[f.componente]?.nome || f.componente, moLoc(f) || '—', f.descricao])); }
  const pns = D.fal.filter(f => D.C[f.componente]?.pneu);
  if (pns.length) { sec('Pneus'); tab(['Posição', 'Retirado (fogo · sulco)', 'Aplicado (fogo · sulco)', 'Estado'], pns.map(f => { const p = f.pneu || {};
    return [moUni(D.U[f.veiculo_id]) + ' · ' + moLoc(f), `${p.fogo_ret || 'sem nº: ' + (p.fogo_ret_just || '—')} · ${p.sulco_ret ? p.sulco_ret + ' mm' : 'sem info: ' + (p.sulco_ret_just || '—')}`,
      `${p.fogo_apl || 'sem nº: ' + (p.fogo_apl_just || '—')} · ${p.sulco_apl ? p.sulco_apl + ' mm' : 'sem info: ' + (p.sulco_apl_just || '—')}`, p.estado_apl === 'reformado' ? `Reformado · ${p.recapagem}ª recapagem` : (p.estado_apl || '—')]; })); }
  sec('Serviços executados');
  if (D.srv.length) tab(['Serviço', 'Executado por', 'Início', 'Fim', 'Duração'], D.srv.map(s => [s.descricao, s.executor === 'terceiro' ? 'Terceiro' + (s.mecanico_terceiro ? ': ' + s.mecanico_terceiro : '') : moColab(D.CO[s.mecanico_id]),
    dataHoraBR(s.inicio), dataHoraBR(s.fim) || '—', moDur(s.inicio, s.fim)]));
  else { T('Nenhum serviço lançado.', 9, C.cinza, 'normal'); y += 6; }
  const q = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  if (D.its.length) { sec('Peças aplicadas');
    tab(['Peça', 'Origem', 'Serviço', 'Qtd', 'Valor unit.', 'Total'], D.its.map(i => [i.descricao || '', i.tipo === 'peca_terceiro' ? 'Terceiro' : 'Almoxarifado', D.srv.find(s => s.id === i.servico_id)?.descricao || '—',
      q(i.quantidade), brl(i.valor_unitario), brl(i.valor_total)]), { columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } }); }
  const soma = f => D.its.filter(f).reduce((a, i) => a + Number(i.valor_total || 0), 0), pE = soma(i => i.tipo !== 'peca_terceiro'), pT = soma(i => i.tipo === 'peca_terceiro'), sT = Number(o.valor_terceiro || 0);
  const orcs = D.orcs || [];
  if (pE || pT || sT || orcs.length) { sec('Custos da OS');
    tab(['Interno: almoxarifado e equipe própria', 'Externo: peças e serviços de terceiro', 'Total da OS'], [[brl(pE), brl(pT + sT), brl(pE + pT + sT)]], { styles: { halign: 'center', fontSize: 9, lineColor: C.borda, lineWidth: 0.15 } });
    if (sT || pT || orcs.length || o.oficina === 'externa') {
      T(`Externo · terceiro: ${o.forn?.razao_social || 'a definir'}${o.forn?.documento ? ' · ' + o.forn.documento : ''}${o.usou_peca_terceiro == null ? '' : ' · usou peças do terceiro: ' + (o.usou_peca_terceiro ? 'sim' : 'não')}`, 8.5, C.cinza, 'normal'); y += 4;
      tab(['Orçamento (mão de obra do terceiro)', 'Arquivo', 'Valor'], [...orcs.map(x => [x.descricao || '—', x.a?.nome_original || (x.legado ? 'lançado antes do controle por orçamento' : '—'), brl(x.valor)]), ['Total da mão de obra', '', brl(sT)]],
        { columnStyles: { 2: { halign: 'right' } }, didParseCell: h => { if (h.section === 'body' && h.row.index === orcs.length) h.cell.styles.fontStyle = 'bold'; } });
      if (pT) tab(['Peças do terceiro', 'Valor'], [[D.its.filter(i => i.tipo === 'peca_terceiro').map(i => i.descricao).join('; '), brl(pT)]], { columnStyles: { 1: { halign: 'right' } } }); }
    const docs = o.terceiro_docs || [];
    if (docs.length) tab(['Documento do terceiro', 'Inclui peças lançadas', 'Inclui o serviço', 'Conferido por'], docs.map(d => [(d.arquivos || []).join(', '), d.pecas ? 'Sim' : 'Não', d.servico ? 'Sim' : 'Não', `${d.por || ''} · ${dataHoraBR(d.em)}`])); }
  if (o.tipo === 'inspecao') { sec('Inspeção'); tab(['Empresa', 'Cobrança', 'Valor do retrabalho'], [[o.forn?.razao_social || '—', MO_COBR[o.inspecao_cobranca] || '—', o.valor_retrabalho ? brl(o.valor_retrabalho) : '—']]); }
  if (D.prz.length) { sec('Prazo repactuado'); tab(['Em', 'De', 'Para', 'Justificativa'], D.prz.map(p => [dataHoraBR(p.em), dataHoraBR(p.anterior), dataHoraBR(p.nova), p.justificativa])); }
  precisa(56); sec('Liberação');
  const ass = (x, rot, cid, img) => { if (img) { try { doc.addImage(img, 'PNG', x, y, 70, 22); } catch (e) { } } doc.setDrawColor(...C.texto); doc.line(x, y + 24, x + 75, y + 24);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...C.texto); doc.text(D.CO[cid]?.nome || '—', x, y + 28);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...C.cinza); doc.text(`${rot}${D.CO[cid]?.matricula ? ' · mat. ' + D.CO[cid].matricula : ''}${D.CO[cid]?.cargo ? ' · ' + D.CO[cid].cargo : ''}`, x, y + 32); };
  ass(ML, 'Responsável pela manutenção', o.liberado_por, o.liberado_assinatura); ass(ML + 95, 'Recebido por', o.recebido_por, o.recebido_assinatura); y += 38;
  if (o.inconsistencias?.length) { sec('Avisos da checagem'); tab(['Aviso'], o.inconsistencias.map(x => [x])); }
  // anexos: lista aqui; imagens em páginas próprias; PDFs (nota, orçamento) entram inteiros no final
  const ehImg = a => /^image\//.test(a.tipo_mime || '') || /\.(jpe?g|png|webp)$/i.test(a.nome_original || ''), ehPdf = a => /pdf/.test(a.tipo_mime || '') || /\.pdf$/i.test(a.nome_original || '');
  const pdfs = [];
  if (ANX.length) { sec('Anexos'); tab(['#', 'Arquivo', 'Descrição', 'No PDF'], ANX.map((a, k) => [String(k + 1), a.nome_original || '', a.descricao || '—', ehImg(a) || ehPdf(a) ? 'Página anexa' : 'Só no sistema']));
    for (const [k, a] of ANX.entries()) {
      if (ehPdf(a)) { try { pdfs.push([k + 1, a, await (await blobAnexo(a)).arrayBuffer()]); } catch (e) { } continue; }
      if (!ehImg(a)) continue;
      try { const url = await new Promise((ok, er) => { blobAnexo(a).then(b => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = er; fr.readAsDataURL(b); }, er); });
        const im = await new Promise((ok, er) => { const i = new Image(); i.onload = () => ok(i); i.onerror = er; i.src = url; });
        const cv = document.createElement('canvas'), esc2 = Math.min(1, 1800 / Math.max(im.width, im.height)); cv.width = im.width * esc2; cv.height = im.height * esc2; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        doc.addPage(); moldura(); y = TOPO + 4; sec(`Anexo ${k + 1} · ${a.descricao || a.nome_original || ''}`);
        const mw = W, mh = BASE - y - 2, r = Math.min(mw / cv.width, mh / cv.height), w = cv.width * r, h = cv.height * r;
        doc.addImage(cv.toDataURL('image/jpeg', 0.85), 'JPEG', ML + (mw - w) / 2, y, w, h); } catch (e) { } } }
  paginarTimbrado(doc, false);
  const nome = `OS ${o.numero || ''} ${o.eq?.codigo_frota || ''}.pdf`;
  if (!pdfs.length) { doc.save(nome); return; }
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js');
  const out = await window.PDFLib.PDFDocument.load(doc.output('arraybuffer'));
  for (const [, , buf] of pdfs) { try { const src = await window.PDFLib.PDFDocument.load(buf, { ignoreEncryption: true }); (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p)); } catch (e) { } }
  const blob = new Blob([await out.save()], { type: 'application/pdf' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ===================== Alerta de OS atrasada (pisca e apita) =====================
let _moAudio = null;
// pausar o som do alerta por 10 min (Ana, 01/12/2026) — vale para este navegador, o aviso continua na tela
let _moMudo = 0; try { _moMudo = Number(localStorage.getItem('vg-mo-mudo')) || 0; } catch (e) { }
const moHora = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
function moMudoBotao(el) {
  const pausado = Date.now() < _moMudo;
  el.insertAdjacentHTML('beforeend', ` <button type="button" id="mo-mudo" style="margin-left:12px;padding:3px 10px;border-radius:6px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer">${pausado ? '🔇 Som pausado até ' + moHora(_moMudo) + ' · reativar' : '🔕 Pausar som 10 min'}</button>`);
  el.querySelector('#mo-mudo').onclick = ev => { ev.preventDefault(); ev.stopPropagation();
    _moMudo = Date.now() < _moMudo ? 0 : Date.now() + 10 * 6e4;
    try { localStorage.setItem('vg-mo-mudo', String(_moMudo)); } catch (e) { }
    el.querySelector('#mo-mudo').remove(); moMudoBotao(el); };
}
document.addEventListener('click', () => { if (!_moAudio) try { _moAudio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }, { once: true, capture: true });
function moBip() { try { if (!_moAudio) return; const a = _moAudio; a.resume?.(); [0, 0.35, 0.7].forEach(t => { const o = a.createOscillator(), g = a.createGain(); o.type = 'square'; o.frequency.value = 880;
  g.gain.value = 0.08; o.connect(g); g.connect(a.destination); o.start(a.currentTime + t); o.stop(a.currentTime + t + 0.2); }); } catch (e) { } }
let _moResp = null;
async function moAlertaChecar() {
  if (!estado.usuario || !tem('administrador', 'manutencao')) return;
  let xs = []; try { xs = await api.rpc('manut_os_atrasadas'); } catch (e) { return; }
  let el = document.getElementById('mo-alerta');
  if (!xs?.length) { el?.remove(); moAlertaPos(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'mo-alerta'; document.body.append(el); }
  const h = p => { const m = Math.round((Date.now() - new Date(p)) / 6e4); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'; };
  // só quem é responsável (configuração "manut_responsaveis") vê a faixa piscando e ouve o bipe; os demais com acesso veem um selo discreto (Ana, 10/12/2026)
  if (_moResp === null) { try { _moResp = await api.rpc('alerta_sou_responsavel', { p_chave: 'manut_responsaveis' }); } catch (e) { _moResp = true; } }
  if (!_moResp) { el.className = 'discreto'; el.style.left = ''; el.innerHTML = `<a href="#/manut/os" title="OS atrasadas. Você tem acesso, mas não é responsável por liberar ou repactuar.">⏰ Manutenção: ${xs.length} OS atrasada(s)</a>`; moAlertaPos(); return; }
  el.className = '';
  el.innerHTML = `<span style="flex:1 1 320px;min-width:0">⏰ ${xs.length === 1 ? 'OS atrasada' : xs.length + ' OS atrasadas'}: ${xs.slice(0, 3).map(x => `<a href="#/manut/os/ver/${x.id}">${esc(x.numero)} · ${esc(x.frota || '')} (há ${h(x.previsao)})</a>`).join(' · ')}${xs.length > 3 ? ` · <a href="#/manut/os">e mais ${xs.length - 3}</a>` : ''} — libere ou repactue o prazo com justificativa.</span>`;
  moMudoBotao(el); moAlertaPos();
  if (Date.now() >= _moMudo) moBip();
}
setInterval(moAlertaChecar, 60000); setTimeout(moAlertaChecar, 8000);
// a faixa fica só sobre a área de conteúdo (não cobre o menu) e empurra a tela para baixo: não tampa título, Voltar nem botões (Ana, 01/12/2026)
function moAlertaPos() { const el = document.getElementById('mo-alerta'), m = document.querySelector('main.conteudo'); if (!m) return;
  if (!el || el.classList.contains('discreto')) { m.style.paddingTop = ''; return; }
  el.style.left = Math.max(0, Math.round(m.getBoundingClientRect().left)) + 'px'; m.style.paddingTop = (el.offsetHeight + 20) + 'px'; }
window.addEventListener('resize', moAlertaPos); window.addEventListener('hashchange', () => setTimeout(moAlertaPos, 60));
