// Verbo Gestão — Operação / CCO: viagens, jornada do motorista (Lei 13.103), ocorrências e multas
'use strict';

const editaOp = () => tem('administrador', 'operacao');
const ST_VIA = { planejada: ['Programada', 'azul'], em_transito: ['Em trânsito', 'amarelo'], entregue: ['Entregue', 'verde'], em_conferencia: ['Em conferência com o cliente', 'azul'],
  conferida: ['Conferida', 'verde'], faturada: ['Faturada', 'verde'], recebida: ['Recebida', 'verde'], cancelada: ['Cancelada', ''] };
const VIA_REALIZADA = ['entregue', 'em_conferencia', 'conferida', 'faturada', 'recebida'];
// XML do CT-e: preenche chave, número, valor, NF, origem/destino, peso declarado e tomador
function lerXmlCte(texto) {
  const x = new DOMParser().parseFromString(texto, 'text/xml'); if (x.getElementsByTagName('parsererror').length) throw new Error('O arquivo não é um XML válido.');
  const g = (n, raiz = x) => raiz.getElementsByTagName(n)[0]?.textContent?.trim() || '';
  const inf = x.getElementsByTagName('infCte')[0]; if (!inf) throw new Error('Este XML não é de um CT-e.');
  const chave = soDigitos(inf.getAttribute('Id') || g('chCTe'));
  const nfs = [...x.getElementsByTagName('infNFe')].map(n => g('chave', n)).filter(Boolean).map(c => String(Number(c.slice(25, 34))));
  const docs = ['rem', 'exped', 'receb', 'dest'].map(t => x.getElementsByTagName(t)[0]);
  const t3 = g('toma', x.getElementsByTagName('toma3')[0] || x.getElementsByTagName('toma03')[0] || x);
  const tomaEl = x.getElementsByTagName('toma4')[0] || docs[+t3] || null;
  const qs = [...x.getElementsByTagName('infQ')].map(q => ({ un: g('cUnid', q), tp: g('tpMed', q), v: Number(g('qCarga', q)) }));
  const qp = qs.find(q => /peso/i.test(q.tp) && q.v) || qs.find(q => ['01', '02'].includes(q.un) && q.v);
  const imp = x.getElementsByTagName('imp')[0], gi = n => imp ? g(n, imp) : '', icmsV = Number(gi('vICMS') || gi('vICMSSTRet') || gi('vICMSOutraUF') || 0);
  return { chave, numero: g('nCT'), serie: g('serie'), emissao: g('dhEmi'), valor: Number(g('vTPrest') || g('vRec')) || null, nfs,
    icms_valor: icmsV, icms_base: Number(gi('vBC') || gi('vBCSTRet') || gi('vBCOutraUF') || 0) || null, icms_aliquota: Number(gi('pICMS') || gi('pICMSSTRet') || gi('pICMSOutraUF') || 0) || null, icms_cst: gi('CST'),
    origem: [g('xMunIni'), g('UFIni')].filter(Boolean).join('/'), destino: [g('xMunFim'), g('UFFim')].filter(Boolean).join('/'),
    peso_t: qp ? (qp.un === '01' && qp.v >= 1000 ? qp.v / 1000 : qp.v) : null,   // código de kg com valor de toneladas (ex.: 46) = já está em toneladas
    tomador_doc: tomaEl ? soDigitos(g('CNPJ', tomaEl) || g('CPF', tomaEl)) : '', tomador: tomaEl ? g('xNome', tomaEl) : '' };
}
// XML do MDF-e: número, chave, emissão, placas (tração e reboques), condutores e CT-es vinculados
function lerXmlMdfe(texto) {
  const x = new DOMParser().parseFromString(texto, 'text/xml'); if (x.getElementsByTagName('parsererror').length) throw new Error('O arquivo não é um XML válido.');
  const g = (n, raiz = x) => raiz.getElementsByTagName(n)[0]?.textContent?.trim() || '';
  const inf = x.getElementsByTagName('infMDFe')[0]; if (!inf) throw new Error('Este XML não é de um MDF-e.');
  const tr = x.getElementsByTagName('veicTracao')[0], pl = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return { chave: soDigitos(inf.getAttribute('Id') || g('chMDFe')), numero: g('nMDF'), serie: g('serie'), emissao: g('dhEmi'), uf_ini: g('UFIni'), uf_fim: g('UFFim'),
    placa: tr ? pl(g('placa', tr)) : '', reboques: [...x.getElementsByTagName('veicReboque')].map(r => pl(g('placa', r))).filter(Boolean),
    condutores: [...x.getElementsByTagName('condutor')].map(c => ({ nome: g('xNome', c), cpf: soDigitos(g('CPF', c)) })),
    ctes: [...x.getElementsByTagName('chCTe')].map(c => soDigitos(c.textContent)), peso: Number(g('qCarga')) || null, valor_carga: Number(g('vCarga')) || null };
}
// confere o MDF-e com o que está na viagem: placa do cavalo, carretas engatadas, motorista (CPF) e CT-e
async function conferirMdfe(m, form) {
  const av = [], eq = form.equipamento_id?.value, mot = form.motorista_id?.value, ch = soDigitos(form.cte_chave?.value || ''), pl = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (eq) {
    const vs = await api.listar('veiculos', `equipamento_id=eq.${eq}&select=placa`).catch(() => []), pc = vs.map(v => pl(v.placa));
    if (m.placa && pc.length && !pc.includes(m.placa)) av.push(`A placa do cavalo no MDF-e (${m.placa}) não é a do equipamento escolhido (${pc.join(', ')}).`);
    const eng = await api.listar('v_engates', `cavalo_id=eq.${eq}&ativo=eq.true&select=carreta_id`).catch(() => []), ids = eng.map(x => x.carreta_id).filter(Boolean);
    if (ids.length && m.reboques.length) { const rs = await api.listar('veiculos', `equipamento_id=in.(${ids.join(',')})&select=placa`).catch(() => []), pr = rs.map(v => pl(v.placa));
      const fora = m.reboques.filter(p => !pr.includes(p)); if (pr.length && fora.length) av.push(`Reboque(s) do MDF-e fora do conjunto engatado no cavalo: ${fora.join(', ')} (engatados: ${pr.join(', ')}).`); }
  } else av.push('Escolha o equipamento para o sistema conferir as placas.');
  if (mot && m.condutores.some(c => c.cpf)) { const c = await api.um('colaboradores', `id=eq.${mot}&select=cpf,nome`).catch(() => null);
    if (c?.cpf && !m.condutores.some(x => x.cpf === soDigitos(c.cpf))) av.push(`O condutor do MDF-e (${m.condutores.map(x => x.nome).join(', ')}) não é o motorista escolhido (${c.nome}).`); }
  if (ch && m.ctes.length && !m.ctes.includes(ch)) av.push('O CT-e desta viagem não está entre os CT-es do MDF-e.');
  return av;
}
const EV_JOR = { inicio_jornada: ['Início da jornada', '🟢'], direcao: ['Direção', '🚚'], descanso: ['Descanso', '☕'], refeicao: ['Refeição', '🍽️'], espera: ['Espera (carga/descarga)', '⏳'], trabalho: ['Outro trabalho', '🔧'], fim_jornada: ['Fim da jornada', '🔴'] };
const TIPO_OCO = { atraso: 'Atraso', avaria_carga: 'Avaria de carga', falta_carga: 'Falta de carga', quebra_veiculo: 'Quebra do veículo', sinistro: 'Sinistro / colisão', roubo: 'Roubo / furto', reclamacao_cliente: 'Reclamação do cliente', multa: 'Multa de trânsito' };
const ST_OCO = { aberta: ['Aberta', 'amarelo'], em_tratativa: ['Em tratativa', 'azul'], encerrada: ['Encerrada', 'verde'] };
const hh = h => { if (h == null) return '—'; const m = Math.round(Number(h) * 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const dtLocal = iso => iso ? new Date(new Date(iso) - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
const motoristas = () => api.listar('v_colaboradores_basico', 'select=id,nome,cargo,motorista,cnh_categoria,cnh_validade&order=nome').catch(() => []);
const alertasJornada = j => [j.max_direcao_continua > 5.5 && `direção contínua de ${hh(j.max_direcao_continua)} (máx. 5h30)`, j.horas_trabalho > 10 && `jornada de ${hh(j.horas_trabalho)} (máx. 8h + 2h extras, ou até 4h por convenção)`,
  j.interjornada_horas != null && j.interjornada_horas < 11 && `interjornada de ${hh(j.interjornada_horas)} (mín. 11h)`, j.encerrada && j.horas_refeicao < 1 && j.horas_trabalho > 6 && 'refeição menor que 1h',
  !j.encerrada && (Date.now() - new Date(j.inicio)) > 16 * 36e5 && 'jornada aberta há mais de 16h (esqueceu de encerrar?)'].filter(Boolean);

Object.assign(LEI, {
  jornada: ['Jornada do motorista — Lei 13.103/2015', [
    'Jornada de <b>8 horas</b>, com até <b>2 horas extras</b> (ou até 4 horas, se a convenção coletiva permitir) — CLT art. 235-C.',
    '<b>Direção</b>: no máximo <b>5h30 seguidas</b>; <b>30 minutos de descanso a cada 6 horas</b> de direção, que podem ser fracionados (CTB art. 67-C).',
    '<b>Refeição</b>: 1 hora, que pode coincidir com o descanso da direção. <b>Interjornada</b>: 11 horas a cada 24, podendo fracionar (8 horas seguidas + o restante no mesmo dia).',
    '<b>Tempo de espera</b> (carga, descarga, fiscalização) não conta como jornada nem hora extra, mas é <b>indenizado em 30% do salário-hora</b> (CLT art. 235-C §§8º e 9º).',
    'A empresa deve <b>controlar a jornada de forma fidedigna</b> (registro eletrônico, papeleta ou ficha) — art. 2º, V, da Lei 13.103. Este registro serve como prova.',
    'Descumprir o tempo de direção/descanso é infração do motorista e da empresa (CTB art. 230, XXIII) e risco grave de acidente.']],
  multa: ['Multas de trânsito', [
    'Recebida a notificação de autuação, a empresa tem <b>30 dias para indicar o condutor</b> (CTB art. 257 §7º). Sem indicação, a multa vai para a empresa e, por ser pessoa jurídica, é aplicada <b>multa adicional (NIC)</b> (art. 257 §8º).',
    'Descontar a multa do salário exige <b>culpa do motorista e previsão no contrato</b> (ou dolo) — CLT art. 462 §1º — e a <b>aprovação do jurídico</b>. Multa por falha do veículo (manutenção, documento, excesso de peso por ordem da empresa) é da empresa.',
    'Dê ao motorista a chance de se manifestar e guarde o comprovante da indicação.']],
});

// ===================== Painel do CCO =====================
rota('/operacao', async tela => {
  const [vs, st, js, ocs, pend] = await Promise.all([api.listar('viagens', 'ativo=eq.true&status=in.(planejada,em_transito)&select=*,cl:clientes(nome),eq:equipamentos(codigo_frota),m:colaboradores!viagens_motorista_id_fkey(nome)&order=saida_prevista.nullslast'),
    api.listar('v_motoristas_status', 'order=nome').catch(() => []), api.listar('v_jornadas', `inicio=gte.${somaDias(hojeISO(), -7)}&order=inicio.desc`).catch(() => []),
    api.listar('ocorrencias_operacionais', 'ativo=eq.true&status=neq.encerrada&select=*,m:colaboradores(nome)&order=data_hora.desc&limit=20').catch(() => []), api.rpc('pendencias_operacao').catch(() => [])]);
  const p = Object.fromEntries(pend.map(x => [x.tipo, Number(x.quantidade)]));
  const transito = vs.filter(v => v.status === 'em_transito'), plan = vs.filter(v => v.status === 'planejada');
  const alertas = js.map(j => ({ j, a: alertasJornada(j) })).filter(x => x.a.length);
  const ativos = st.filter(s => s.estado !== 'fim_jornada');
  tela.innerHTML = `
    <div class="topo"><div><h1>Operação · CCO</h1><p class="sub">Viagens, motoristas e ocorrências em tempo real</p></div>
      <div class="acoes">${editaOp() ? '<a class="btn prim" href="#/operacao/viagens/nova">+ Viagem</a>' : ''}<a class="btn" href="#/operacao/ocorrencias/nova">+ Ocorrência</a><a class="btn" href="#/operacao/jornada">Registrar jornada</a></div></div>
    <div class="grade" style="margin-bottom:14px">
      <a class="cartao kpi" href="#/operacao/viagens?status=em_transito"><div class="n">${transito.length}</div><div class="r">viagens em trânsito${p.viagens_atrasadas ? ` (${p.viagens_atrasadas} atrasada)` : ''}</div></a>
      <a class="cartao kpi" href="#/operacao/viagens?status=planejada"><div class="n">${plan.length}</div><div class="r">viagens programadas</div></a>
      <div class="cartao kpi"><div class="n">${ativos.length}</div><div class="r">motoristas em jornada</div></div>
      <a class="cartao kpi ${alertas.length ? 'alerta' : ''}" href="#/operacao/jornadas"><div class="n">${alertas.length}</div><div class="r">jornadas com alerta (7 dias)</div></a>
      <a class="cartao kpi ${p.multas_indicar ? 'alerta' : ''}" href="#/operacao/ocorrencias?tipo=multa"><div class="n">${p.multas_indicar || 0}</div><div class="r">multas com indicação/desconto pendente</div></a>
      <a class="cartao kpi ${p.ocorrencias_abertas ? 'alerta' : ''}" href="#/operacao/ocorrencias"><div class="n">${p.ocorrencias_abertas || 0}</div><div class="r">ocorrências abertas</div></a>
    </div>
    <div class="grade" style="grid-template-columns:repeat(auto-fit,minmax(340px,1fr))">
      <div class="cartao"><h2>Programadas · aguardando início</h2>${plan.length ? `<ul class="lista-simples">${plan.map(v => `<li class="clicavel" onclick="location.hash='#/operacao/viagens/ver/${v.id}'"><span><b>${esc(v.numero)}</b> ${esc(v.eq?.codigo_frota || '')} · ${esc(v.m?.nome || 'sem motorista')}
        <div class="muted">${esc(v.origem)} → ${esc(v.destino)}${v.saida_prevista ? ' · saída prevista ' + dataHoraBR(v.saida_prevista) : ''}</div></span>${botaoAcaoViagem(v, editaOp())}</li>`).join('')}</ul>` : '<div class="vazio">Nenhuma viagem programada.</div>'}</div>
      <div class="cartao"><h2>Em trânsito</h2>${transito.length ? `<ul class="lista-simples">${transito.map(v => `<li class="clicavel" onclick="location.hash='#/operacao/viagens/ver/${v.id}'"><span><b>${esc(v.numero)}</b> ${esc(v.eq?.codigo_frota || '')} · ${esc(v.m?.nome || '')}
        <div class="muted">${esc(v.origem)} → ${esc(v.destino)} · saiu ${dataHoraBR(v.saida_em)}</div></span>${botaoAcaoViagem(v, editaOp())}${v.chegada_prevista && new Date(v.chegada_prevista) < new Date() ? '<span class="tag vermelho">Atrasada</span>' : `<span class="muted">${v.chegada_prevista ? 'prev. ' + dataHoraBR(v.chegada_prevista) : ''}</span>`}</li>`).join('')}</ul>` : '<div class="vazio">Nenhuma viagem em trânsito.</div>'}</div>
      <div class="cartao"><h2>Motoristas agora</h2>${ativos.length ? `<ul class="lista-simples">${ativos.map(s => { const h = (Date.now() - new Date(s.desde)) / 36e5;
        return `<li><span><b>${esc(s.nome)}</b> ${EV_JOR[s.estado][1]} ${EV_JOR[s.estado][0]}<div class="muted">desde ${dataHoraBR(s.desde)}${s.viagem ? ' · ' + esc(s.viagem) : ''}</div></span>${s.estado === 'direcao' && h > 5.5 ? `<span class="tag vermelho">${hh(h)} dirigindo</span>` : `<span class="muted">${hh(h)}</span>`}</li>`; }).join('')}</ul>` : '<div class="vazio">Nenhum motorista com jornada aberta.</div>'}</div>
      ${alertas.length ? `<div class="cartao"><h2>Alertas de jornada</h2><ul class="lista-simples">${alertas.slice(0, 15).map(({ j, a }) => `<li><span><b>${esc(j.nome)}</b> · ${dataBR(j.inicio)}<div class="muted">${a.map(esc).join(' · ')}</div></span></li>`).join('')}</ul></div>` : ''}
      ${ocs.length ? `<div class="cartao"><h2>Ocorrências abertas</h2><ul class="lista-simples">${ocs.map(o => `<li class="clicavel" onclick="location.hash='#/operacao/ocorrencias/ver/${o.id}'"><span><b>${esc(o.numero)}</b> ${esc(TIPO_OCO[o.tipo] || o.tipo)}<div class="muted">${esc((o.descricao || '').slice(0, 80))}${o.m ? ' · ' + esc(o.m.nome) : ''}</div></span>${tagSt(ST_OCO, o.status)}</li>`).join('')}</ul></div>` : ''}
    </div>
    ${avisoLei('jornada')}`;
  ligarAcoesViagem(tela, vs);
});

// ===================== Viagens =====================
// ações da viagem (usadas na lista, no detalhe e no painel do CCO)
async function viagemIniciar(v) {
  const eq = v.equipamento_id ? await api.um('equipamentos', `id=eq.${v.equipamento_id}&select=km_atual`).catch(() => null) : null;
  const r = await modal(`<form><h2>▶ Iniciar ${esc(v.numero)}</h2><p class="muted">${esc(v.origem)} → ${esc(v.destino)}</p><div class="form">${v.cte_chave ? '' : `
    <label class="campo largo">XML do CT-e (obrigatório: a viagem só sai com o CT-e)<input type="file" name="xml" accept=".xml,text/xml" required></label>`}<label class="campo">Km de saída<input name="km" inputmode="numeric" value="${eq?.km_atual ?? ''}"></label><label class="campo">Saída<input type="datetime-local" name="quando" value="${dtLocal(new Date().toISOString())}"></label></div>
    <p class="muted">O sistema confere: equipamento sem OS que o pare, ASO do motorista e CNH válida. Lembre o motorista de fazer o checklist pré-uso.</p>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Iniciar viagem</button></div></form>`);
  if (!r) return false;
  let doCte = {};
  if (!v.cte_chave) { const f = r.xml?.[0]; if (!f) return aviso('Anexe o XML do CT-e.', true), false; const c = lerXmlCte(await f.text());
    doCte = { cte_chave: c.chave, cte_numero: c.numero || v.cte_numero, valor_frete: c.valor ?? v.valor_frete, nf_numero: c.nfs.join(', ') || v.nf_numero, cte_xml: c, cte_emissao: c.emissao || null }; }
  await api.alterar('viagens', `id=eq.${v.id}`, { status: 'em_transito', km_saida: r.km ? Number(soDigitos(r.km)) : null, saida_em: r.quando ? new Date(r.quando).toISOString() : null, ...doCte });
  if (r.xml?.[0]) await anexar('viagem', v.id, [r.xml[0]], 'CT-e').catch(() => {});
  aviso('Viagem iniciada.'); return true;
}
async function viagemEntregar(v) {
  const ids = [v.motorista_id, ...(v.motoristas_apoio || [])].filter(Boolean);
  const ms = ids.length ? await api.listar('colaboradores', `id=in.(${ids.join(',')})&select=id,nome`).catch(() => []) : [];
  const outros = (await motoristas().catch(() => [])).filter(m => m.motorista && !ids.includes(m.id));
  const r = await modal(`<form><h2>✓ Entrega de ${esc(v.numero)}</h2><p class="muted">${esc(v.origem)} → ${esc(v.destino)}</p><div class="form"><label class="campo">Km de chegada<input name="km" inputmode="numeric"></label><label class="campo">Chegada<input type="datetime-local" name="quando" value="${dtLocal(new Date().toISOString())}"></label>
    <label class="campo largo">Motorista na descarga<select name="mot_entrega">${ms.map(m => `<option value="${m.id}" ${m.id === v.motorista_id ? 'selected' : ''}>${esc(m.nome)}${m.id === v.motorista_id ? ' (saiu com a viagem)' : ''}</option>`).join('')}${outros.length ? `<optgroup label="Outro motorista">${outros.map(m => `<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</optgroup>` : ''}</select></label>
    <label class="campo largo">Canhoto / comprovante de entrega (pode enviar vários)<input type="file" name="arquivos" multiple accept="image/*,application/pdf"></label></div>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Registrar entrega</button></div></form>`);
  if (!r) return false;
  const me = r.mot_entrega || v.motorista_id;
  await api.alterar('viagens', `id=eq.${v.id}`, { status: 'entregue', km_chegada: r.km ? Number(soDigitos(r.km)) : null, chegada_em: r.quando ? new Date(r.quando).toISOString() : null, motorista_entrega_id: me || null });
  if (r.arquivos?.length) await anexar('viagem', v.id, r.arquivos, 'Comprovante de entrega'); aviso('Entrega registrada.'); return true;
}
const botaoAcaoViagem = (v, ok) => !ok ? '' : v.status === 'planejada' ? `<button class="btn prim peq" data-via-ini="${v.id}">▶ Iniciar viagem</button>` : v.status === 'em_transito' ? `<button class="btn ok peq" data-via-ent="${v.id}">✓ Registrar entrega</button>` : '';
function ligarAcoesViagem(el, vs) {
  $$('[data-via-ini],[data-via-ent]', el).forEach(b => b.addEventListener('click', async e => { e.stopPropagation(); const v = vs.find(x => x.id === (b.dataset.viaIni || b.dataset.viaEnt));
    try { if (await (b.dataset.viaIni ? viagemIniciar(v) : viagemEntregar(v))) navegar(); } catch (err) { falha(err); } }));
}

rota('/operacao/viagens', async tela => {
  const sts = pLista('status', 'todas'), st = sts[0], q = (estado.params.get('q') || '').toLowerCase();
  const fV = temTodos(sts) ? '' : filtroOu(sts.map(s => s === 'abertas' ? 'status=in.(planejada,em_transito)' : 'status=eq.' + s));
  let vs = await api.listar('viagens', `ativo=eq.true${fV ? '&' + fV : ''}&select=*,cl:clientes(nome),eq:equipamentos(codigo_frota),m:colaboradores!viagens_motorista_id_fkey(nome)&order=saida_prevista.desc.nullslast,criado_em.desc&limit=400`);
  if (q) vs = vs.filter(v => [v.numero, v.origem, v.destino, v.cl?.nome, v.m?.nome, v.eq?.codigo_frota, v.documentos, v.nf_numero, v.cte_numero].join(' ').toLowerCase().includes(q));
  const ctes = (estado.params.get('cte') || '').split(/[^\d]+/).map(x => x.replace(/^0+/, '')).filter(Boolean);
  if (ctes.length) vs = vs.filter(v => ctes.some(c => c === soDigitos(v.cte_numero || '').replace(/^0+/, '') || (c.length > 8 && String(v.cte_chave || '').endsWith(c))));
  const kmC = vs.length ? Object.fromEntries((await api.rpc('viagens_km_creare', { p_ids: vs.map(v => v.id) }).catch(() => []) || []).map(x => [x.id, Number(x.km)])) : {};
  const idsDesc = [...new Set(vs.filter(v => v.motorista_entrega_id && v.motorista_entrega_id !== v.motorista_id).map(v => v.motorista_entrega_id))];
  const nomesDesc = idsDesc.length ? Object.fromEntries((await api.listar('colaboradores', `id=in.(${idsDesc.join(',')})&select=id,nome`).catch(() => [])).map(c => [c.id, c.nome])) : {};
  tela.innerHTML = `
    <div class="topo"><div><h1>Viagens</h1><p class="sub">${vs.length} viagem(ns) · frete ${brl(vs.reduce((a, v) => a + Number(v.valor_frete || 0), 0))}</p></div><div class="acoes"><a class="btn" href="#/operacao/viagens/painel">📊 Painel de viagens</a>${editaOp() ? '<button class="btn" id="via-xmls-btn" title="Liga cada XML à viagem pela chave e preenche ICMS, nº, valor e NF">Importar XMLs dos CT-e</button><input type="file" id="via-xmls" accept=".xml,text/xml" multiple hidden>' : ''}${editaOp() ? '<a class="btn prim" href="#/operacao/viagens/nova">+ Nova viagem</a>' : ''}</div></div>
    <div class="cartao" style="padding:10px 14px"><b>Como funciona:</b> <span class="tag azul">Programada</span> → <b>▶ Iniciar viagem</b> → <span class="tag amarelo">Em trânsito</span> → <b>✓ Registrar entrega</b> → <span class="tag verde">Entregue</span>
      ${(() => { const p = vs.filter(v => v.status === 'planejada').length, t = vs.filter(v => v.status === 'em_transito').length; return p || t ? `<span class="muted"> · ${p} aguardando início · ${t} em trânsito</span>` : ''; })()}</div>
    <form class="filtros" id="filtros"><select name="status"><option value="abertas">Programadas e em trânsito</option>${Object.entries(ST_VIA).map(([k, [t]]) => `<option value="${k}" ${k === st ? 'selected' : ''}>${t}</option>`).join('')}<option value="todas" ${st === 'todas' ? 'selected' : ''}>Todas</option></select>
      <input name="cte" value="${esc(estado.params.get('cte') || '')}" placeholder="Nº do CT-e (vários: 24, 25, 30)" title="Um ou mais números de CT-e, separados por vírgula ou espaço" style="min-width:220px">
      <input name="q" value="${esc(estado.params.get('q') || '')}" placeholder="Nº, cliente, cidade, motorista, NF"><button class="btn">Filtrar</button></form>
    <div class="cartao">${vs.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Nº</th><th>CT-e</th><th>Cliente</th><th>Rota</th><th>Equipamento</th><th>Motorista (carga → descarga)</th><th>Saída</th><th>Chegada</th><th class="num" title="Km rodado entre a saída e a chegada (digitado ou pelo Creare)">Km</th><th class="num">Frete</th><th>Situação</th><th>Próximo passo</th></tr></thead><tbody>
      ${vs.map(v => `<tr class="clicavel" onclick="location.hash='#/operacao/viagens/ver/${v.id}'"><td data-r="Nº" class="mono"><b>${esc(v.numero)}</b></td><td data-r="CT-e" class="mono">${esc(v.cte_numero || '—')}</td><td data-r="Cliente">${esc(v.cl?.nome || '—')}</td><td data-r="Rota">${esc(v.origem)} → ${esc(v.destino)}</td>
        <td data-r="Equipamento">${esc(v.eq?.codigo_frota || '—')}</td><td data-r="Motorista">${esc(v.m?.nome || '—')}${v.motorista_entrega_id && v.motorista_entrega_id !== v.motorista_id ? ` <span class="muted">→ descarga: ${esc(nomesDesc[v.motorista_entrega_id] || '')}</span>` : ''}</td><td data-r="Saída">${dataHoraBR(v.saida_em || v.saida_prevista) || '—'}</td><td data-r="Chegada">${dataHoraBR(v.chegada_em || v.chegada_prevista) || '—'}</td>
        <td data-r="Km" class="num">${v.km_chegada && v.km_saida && v.km_chegada - v.km_saida > 0 && v.km_chegada - v.km_saida <= 3000 ? (v.km_chegada - v.km_saida).toLocaleString('pt-BR') : kmC[v.id] > 0 ? `${kmC[v.id].toLocaleString('pt-BR')} <span class="muted" style="font-size:11px" title="Distância registrada pelo Creare entre a saída e a chegada">Creare</span>${v.km_chegada && v.km_saida ? ' <span class="tag amarelo" title="O km de saída/chegada digitado não fecha: confira o hodômetro lançado">km digitado errado</span>' : ''}` : '—'}</td><td data-r="Frete" class="num">${v.valor_frete ? brl(v.valor_frete) : '—'}</td>
        <td data-r="Situação">${tagSt(ST_VIA, v.status)}${v.status === 'em_transito' && v.chegada_prevista && new Date(v.chegada_prevista) < new Date() ? ' <span class="tag vermelho">atrasada</span>' : ''}</td><td data-r="Próximo passo">${botaoAcaoViagem(v, editaOp()) || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma viagem.</div>'}</div>`;
  ligarAcoesViagem(tela, vs);
  $('#via-xmls-btn')?.addEventListener('click', () => $('#via-xmls').click());
  $('#via-xmls')?.addEventListener('change', async ev => { const fs = [...ev.target.files]; ev.target.value = ''; if (!fs.length) return; await importarXmlsCte(fs, null, $('#via-xmls-btn')); navegar(); });
  $('#filtros').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/operacao/viagens?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)); };
});
async function formViagem(tela, v = null) {
  if (!editaOp()) { tela.innerHTML = '<div class="cartao vazio">Sem permissão.</div>'; return; }
  const [cls, eqs, ms, ccs] = await Promise.all([cad('clientes', 'select=id,nome,ativo&order=nome', true).catch(() => []), api.listar('equipamentos', 'select=id,codigo_frota,tipo,tipo_outro,marca,modelo,situacao&ativo=eq.true&order=codigo_frota'), motoristas(), centros()]);
  const mot = ms.filter(m => m.motorista || m.id === v?.motorista_id);
  tela.innerHTML = `<div class="topo"><div><h1>${v ? 'Editar ' + esc(v.numero) : 'Nova viagem'}</h1><p class="sub">Programe a viagem (a saída e a chegada são registradas pelo CCO ou pelo motorista) ou lance uma viagem que já aconteceu, preenchendo a realização</p></div></div>
    <form id="f-via" class="cartao"><div class="form">
      <label class="campo largo">Cliente<select name="cliente_id"><option value="">—</option>${cls.filter(c => c.ativo).map(c => `<option value="${c.id}" ${c.id === v?.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
      <label class="campo">Origem *<input name="origem" required value="${esc(v?.origem || '')}"></label><label class="campo">Destino *<input name="destino" required value="${esc(v?.destino || '')}"></label>
      <label class="campo">Saída prevista<input type="datetime-local" name="saida_prevista" value="${dtLocal(v?.saida_prevista)}"></label><label class="campo">Chegada prevista<input type="datetime-local" name="chegada_prevista" value="${dtLocal(v?.chegada_prevista)}"></label>
      <label class="campo">Equipamento<select name="equipamento_id"><option value="">A definir</option>${eqs.map(e => `<option value="${e.id}" ${e.id === v?.equipamento_id ? 'selected' : ''} ${e.situacao === 'manutencao' ? 'disabled' : ''}>${esc(rotuloEq(e))}${e.situacao === 'manutencao' ? ' (em manutenção: cobre da manutenção o encerramento da OS)' : ''}</option>`).join('')}</select></label>
      <label class="campo">Motorista no carregamento<select name="motorista_id"><option value="">A definir</option>${mot.map(m => { const venc = m.cnh_validade && m.cnh_validade < hojeISO();
        return `<option value="${m.id}" ${m.id === v?.motorista_id ? 'selected' : ''} ${venc ? 'disabled' : ''}>${esc(m.nome)}${m.cnh_categoria ? ' · CNH ' + esc(m.cnh_categoria) : ''}${venc ? ' (CNH vencida)' : ''}</option>`; }).join('')}</select></label>
      <label class="campo">Motorista na descarga<select name="motorista_entrega_id"><option value="">O mesmo do carregamento</option>${mot.map(m => `<option value="${m.id}" ${v?.motorista_entrega_id && v.motorista_entrega_id !== v.motorista_id && m.id === v.motorista_entrega_id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>
      <label class="campo largo">Carga<input name="carga" value="${esc(v?.carga || '')}" placeholder="Ex.: eucalipto em toras, celulose"></label>
      <label class="campo">Peso (t)<input name="peso_t" inputmode="decimal" value="${v?.peso_t ?? ''}"></label><label class="campo">Valor do frete (R$)<input name="valor_frete" inputmode="decimal" value="${v?.valor_frete ?? ''}"></label>
      <label class="campo">Centro de custo<select name="centro_custo_id">${opcoes(ccs.filter(c => c.ativo), null, c => c.nome, v?.centro_custo_id, '—')}</select></label>
      <label class="campo">Plano de contas (receita)<select name="conta_id">${await opcoesContas(v?.conta_id || null, ['receita'])}</select></label>
      <div class="largo"><h3 style="margin:8px 0 4px">Documentos fiscais</h3></div>
      <label class="campo largo" style="background:#F6EFDC;padding:10px;border-radius:8px">Importar XML do CT-e <span class="muted" style="font-weight:400">· preenche chave, nº do CT-e, valor do frete, nota fiscal, origem/destino e peso declarado, e anexa o XML</span>
        <input type="file" id="cte-xml" accept=".xml,text/xml"><input type="hidden" name="cte_xml_json"><small id="cte-xml-ok" class="muted"></small></label>
      <label class="campo">Nº da nota fiscal<input name="nf_numero" value="${esc(v?.nf_numero || '')}" placeholder="Mais de uma: separe com vírgula"></label>
      <label class="campo">Nº do CT-e<input name="cte_numero" inputmode="numeric" value="${esc(v?.cte_numero || '')}"></label>
      <label class="campo largo">Chave de acesso do CT-e (44 dígitos) *<input name="cte_chave" inputmode="numeric" maxlength="60" value="${esc(v?.cte_chave || '')}" placeholder="Importe o XML ou cole os 44 números"></label>
      <label class="campo largo" style="background:#F6EFDC;padding:10px;border-radius:8px">Importar XML do MDF-e <span class="muted" style="font-weight:400">· preenche nº e chave do MDF-e, confere placas, motorista e CT-e com a viagem e anexa o XML</span>
        <input type="file" id="mdfe-xml" accept=".xml,text/xml"><input type="hidden" name="mdfe_xml_json"><small id="mdfe-xml-ok" class="muted"></small></label>
      <label class="campo">Nº do MDF-e<input name="mdfe_numero" inputmode="numeric" value="${esc(v?.mdfe_numero || '')}"></label>
      <label class="campo largo">Chave de acesso do MDF-e (44 dígitos)<input name="mdfe_chave" inputmode="numeric" maxlength="60" value="${esc(v?.mdfe_chave || '')}" placeholder="Importe o XML ou cole os 44 números"></label>
      <label class="campo">Outros documentos<input name="documentos" value="${esc(v?.documentos || '')}" placeholder="Ex.: ordem de carregamento"></label>
      <label class="campo">Anexar nota fiscal (PDF, XML ou foto)<input type="file" name="arq_nf" multiple accept=".pdf,.xml,image/*"></label>
      <label class="campo">Anexar CT-e (PDF, XML ou foto)<input type="file" name="arq_cte" multiple accept=".pdf,.xml,image/*"></label>
      <label class="campo">Anexar MDF-e (PDF, XML ou foto)<input type="file" name="arq_mdfe" multiple accept=".pdf,.xml,image/*"></label>
      <div class="largo"><h3 style="margin:8px 0 4px">Realização <span class="muted" style="font-weight:400;font-size:13px">· preencha para viagens que já aconteceram ou para corrigir a data/hora</span></h3></div>
      <label class="campo">Saída realizada (data e hora)<input type="datetime-local" name="saida_em" value="${dtLocal(v?.saida_em)}" max="${dtLocal(new Date().toISOString())}"></label><label class="campo">Km de saída<input name="km_saida" inputmode="numeric" value="${v?.km_saida ?? ''}"></label>
      <label class="campo">Chegada realizada (data e hora)<input type="datetime-local" name="chegada_em" value="${dtLocal(v?.chegada_em)}" max="${dtLocal(new Date().toISOString())}"></label><label class="campo">Km de chegada<input name="km_chegada" inputmode="numeric" value="${v?.km_chegada ?? ''}"></label>
      <p class="muted largo" style="margin:0">Com saída e chegada preenchidas a viagem fica <b>Entregue</b>; só com a saída, <b>Em trânsito</b>; sem nenhuma, <b>Programada</b>.</p>
      <label class="campo largo">Observações<textarea name="observacao" rows="2">${esc(v?.observacao || '')}</textarea></label></div>
      <p class="muted">Equipamentos em manutenção e motoristas com CNH vencida não aparecem para escolha. Ao iniciar a viagem, o sistema também confere o ASO do motorista.</p>
      <div class="acoes"><button class="btn prim">Salvar</button><a class="btn" href="javascript:history.back()">Cancelar</a></div></form>`;
  let xmlArq = null;
  $('#cte-xml').addEventListener('change', async ev => { const f = ev.target.files[0]; if (!f) return; const form = $('#f-via');
    try { const c = lerXmlCte(await f.text()); xmlArq = f;
      const put = (n, val, soVazio = false) => { if (val == null || val === '' || !form.elements[n]) return; if (soVazio && form.elements[n].value) return; form.elements[n].value = val; };
      put('cte_chave', c.chave); put('cte_numero', c.numero); put('valor_frete', c.valor != null ? String(c.valor).replace('.', ',') : ''); put('nf_numero', c.nfs.join(', '));
      put('origem', c.origem, true); put('destino', c.destino, true); put('peso_t', c.peso_t != null ? String(c.peso_t).replace('.', ',') : '', true);
      if (c.tomador_doc) { const cli = cls.find(x => soDigitos(x.documento || '') === c.tomador_doc); if (cli) form.cliente_id.value = cli.id; }
      form.cte_xml_json.value = JSON.stringify(c);
      $('#cte-xml-ok').textContent = `CT-e ${c.numero} · ${brl(c.valor || 0)} · NF ${c.nfs.join(', ') || '—'}${c.tomador ? ' · tomador ' + c.tomador : ''} — confira e salve.`;
    } catch (err) { xmlArq = null; ev.target.value = ''; aviso(err.message, true); } });
  let xmlMdfe = null;
  $('#mdfe-xml').addEventListener('change', async ev => { const f = ev.target.files[0]; if (!f) return; const form = $('#f-via');
    try { const m = lerXmlMdfe(await f.text()); xmlMdfe = f;
      if (m.numero) form.mdfe_numero.value = m.numero; if (m.chave) form.mdfe_chave.value = m.chave; form.mdfe_xml_json.value = JSON.stringify(m);
      const avs = await conferirMdfe(m, form);
      $('#mdfe-xml-ok').innerHTML = `MDF-e ${esc(m.numero || '')} · cavalo ${esc(m.placa || '—')}${m.reboques.length ? ' · reboques ' + esc(m.reboques.join(', ')) : ''}${m.condutores.length ? ' · ' + esc(m.condutores.map(c => c.nome).join(', ')) : ''}`
        + (avs.length ? `<div style="color:#B42318;margin-top:4px">⚠️ ${avs.map(esc).join('<br>⚠️ ')}</div>` : ' · <span style="color:#1F7A4D">placas, motorista e CT-e conferem</span>');
    } catch (err) { xmlMdfe = null; ev.target.value = ''; aviso(err.message, true); } });
  $('#f-via').onsubmit = async e => { e.preventDefault(); const d = formDados(e.target);
    const chave = soDigitos(d.cte_chave || ''); if (chave && chave.length !== 44) return aviso(`A chave de acesso do CT-e tem 44 números (foram digitados ${chave.length}).`, true);
    const chMdfe = soDigitos(d.mdfe_chave || ''); if (chMdfe && chMdfe.length !== 44) return aviso(`A chave de acesso do MDF-e tem 44 números (foram digitados ${chMdfe.length}).`, true);
    const mx = d.mdfe_xml_json ? JSON.parse(d.mdfe_xml_json) : null;
    if (!chave && (d.saida_em || d.chegada_em)) return aviso('Informe a chave do CT-e (ou importe o XML): ela é obrigatória para a viagem sair ou ser lançada como realizada.', true);
    const saidaEm = d.saida_em ? new Date(d.saida_em) : null, chegadaEm = d.chegada_em ? new Date(d.chegada_em) : null, agora = Date.now() + 6e5;
    if (chegadaEm && !saidaEm) return aviso('Para lançar a chegada, informe também a saída realizada.', true);
    if ((saidaEm && saidaEm > agora) || (chegadaEm && chegadaEm > agora)) return aviso('Saída e chegada realizadas não podem ser no futuro.', true);
    if (saidaEm && chegadaEm && chegadaEm < saidaEm) return aviso('A chegada não pode ser antes da saída.', true);
    if (v?.status === 'entregue' && !chegadaEm) return aviso('Esta viagem já foi entregue: mantenha a data/hora de chegada.', true);
    if (v?.status === 'em_transito' && !saidaEm) return aviso('Esta viagem já saiu: mantenha a data/hora de saída.', true);
    if ((saidaEm || chegadaEm) && (!d.equipamento_id || !d.motorista_id)) return aviso('Para lançar saída/chegada, informe o equipamento e o motorista.', true);
    const kmS = d.km_saida ? Number(soDigitos(d.km_saida)) : null, kmC = d.km_chegada ? Number(soDigitos(d.km_chegada)) : null;
    if (kmS != null && kmC != null && kmC < kmS) return aviso('Km de chegada menor que o de saída.', true);
    const stNovo = v && VIA_REALIZADA.includes(v.status) && v.status !== 'entregue' ? v.status : chegadaEm ? 'entregue' : saidaEm ? 'em_transito' : (v?.status || 'planejada');
    const arqNf = [...(e.target.arq_nf?.files || [])], arqCte = [...(e.target.arq_cte?.files || []), ...(xmlArq ? [xmlArq] : [])];
    const cx = d.cte_xml_json ? JSON.parse(d.cte_xml_json) : null;
    const dados = { cliente_id: d.cliente_id || null, origem: d.origem, destino: d.destino, saida_prevista: d.saida_prevista ? new Date(d.saida_prevista).toISOString() : null, chegada_prevista: d.chegada_prevista ? new Date(d.chegada_prevista).toISOString() : null,
      equipamento_id: d.equipamento_id || null, motorista_id: d.motorista_id || null, carga: d.carga || null, peso_t: num(d.peso_t), valor_frete: num(d.valor_frete), documentos: d.documentos || null, centro_custo_id: d.centro_custo_id || null, conta_id: d.conta_id || null, observacao: d.observacao || null,
      motorista_entrega_id: d.motorista_entrega_id || (chegadaEm ? d.motorista_id || null : null),
      ...(cx ? { cte_xml: cx, cte_emissao: cx.emissao || null } : {}),
      nf_numero: (d.nf_numero || '').trim() || null, cte_numero: (d.cte_numero || '').trim() || null, cte_chave: chave || null, mdfe_numero: (d.mdfe_numero || '').trim() || null, mdfe_chave: chMdfe || null, ...(mx ? { mdfe_xml: mx, mdfe_emissao: mx.emissao || null } : {}),
      saida_em: saidaEm ? saidaEm.toISOString() : null, chegada_em: chegadaEm ? chegadaEm.toISOString() : null, km_saida: kmS, km_chegada: kmC, status: stNovo };
    await ocupado(e.submitter, async () => { try { let id = v?.id; if (v) await api.alterar('viagens', `id=eq.${id}`, dados); else [{ id }] = await api.inserir('viagens', dados);
      if (arqNf.length) await anexar('viagem', id, arqNf, 'Nota fiscal'); if (arqCte.length) await anexar('viagem', id, arqCte, 'CT-e');
      { const am = [...(e.target.arq_mdfe?.files || []), ...(xmlMdfe ? [xmlMdfe] : [])]; if (am.length) await anexar('viagem', id, am, 'MDF-e'); }
      aviso('Viagem salva.'); location.hash = '#/operacao/viagens/ver/' + id; } catch (err) { falha(err); } }); };
}
rota('/operacao/viagens/nova', tela => formViagem(tela));
rota('/operacao/viagens/editar/:id', async (tela, id) => formViagem(tela, await api.um('viagens', `id=eq.${id}`)));
rota('/operacao/viagens/ver/:id', async (tela, id) => {
  const v = await api.um('viagens', `id=eq.${id}&select=*,cl:clientes(nome),eq:equipamentos(id,codigo_frota,tipo,tipo_outro,marca,modelo,km_atual),m:colaboradores!viagens_motorista_id_fkey(id,nome),cc:centros_custo(nome)`);
  if (!v) { tela.innerHTML = '<div class="cartao vazio">Viagem não encontrada.</div>'; return; }
  const [ocs, evs] = await Promise.all([api.listar('ocorrencias_operacionais', `viagem_id=eq.${id}&ativo=eq.true&order=data_hora`).catch(() => []), api.listar('jornada_eventos', `viagem_id=eq.${id}&ativo=eq.true&order=data_hora`).catch(() => [])]);
  const meuCol = await api.rpc('meu_colaborador').catch(() => null);
  const ed = editaOp(), souMot = !!meuCol && (v.motorista_id === meuCol || (v.motoristas_apoio || []).includes(meuCol));
  const idsMot = [...new Set([...(v.motoristas_apoio || []), v.motorista_entrega_id].filter(Boolean))];
  const nomesMot = idsMot.length ? Object.fromEntries((await api.listar('colaboradores', `id=in.(${idsMot.join(',')})&select=id,nome`).catch(() => [])).map(c => [c.id, c.nome])) : {};
  const [kmCr, peds, fch, vcs] = await Promise.all([api.rpc('viagens_km_creare', { p_ids: [id] }).catch(() => []), api.listar('pedagio_passagens', `viagem_id=eq.${id}&suspeita=eq.false&select=valor,debito_credito`).catch(() => []),
    v.fechamento_id ? api.um('viagem_fechamentos', `id=eq.${v.fechamento_id}&select=id,periodo_ini,periodo_fim,status`).catch(() => null) : null,
    v.equipamento_id ? api.listar('veiculos', `equipamento_id=eq.${v.equipamento_id}&ativo=eq.true&select=placa,codigo_frota,descricao_composicao,ordem&order=ordem`).catch(() => []) : []]);
  const kmCreare = Number(kmCr?.[0]?.km || 0), kmDig = v.km_chegada && v.km_saida ? v.km_chegada - v.km_saida : null, kmOk = kmDig > 0 && kmDig <= 3000;
  const pedTot = peds.reduce((t, p) => t + (p.debito_credito === 'CR' ? -1 : 1) * Number(p.valor), 0);
  const durH = v.saida_em && v.chegada_em ? (new Date(v.chegada_em) - new Date(v.saida_em)) / 36e5 : null;
  const campo = (k, x, dica = '') => x == null || x === '' ? '' : `<div><div class="muted">${k}</div><b>${x}</b>${dica ? `<div class="muted" style="font-size:12px">${dica}</div>` : ''}</div>`;
  const bloco = (titulo, corpo) => corpo.trim() ? `<div class="cartao"><h2 style="margin-bottom:10px">${titulo}</h2><div class="form">${corpo}</div></div>` : '';
  const n2 = (x, d = 2) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: d });
  const passo = v.status === 'planejada' ? ['azul', 'Viagem programada', 'Quando o caminhão sair, clique em ▶ Iniciar viagem.', (ed || souMot) ? '<button class="btn prim" id="via-sair2">▶ Iniciar viagem</button>' : '']
    : v.status === 'em_transito' ? ['amarelo', 'Viagem em trânsito', 'Ao descarregar, clique em ✓ Registrar entrega (informe quem entregou e anexe o canhoto).', (ed || souMot) ? '<button class="btn ok" id="chegar2">✓ Registrar entrega</button>' : ''] : null;
  tela.innerHTML = `
    <div class="topo"><div><h1>${esc(v.numero)} · ${esc(v.origem)} → ${esc(v.destino)}</h1><p class="sub">${tagSt(ST_VIA, v.status)} · ${esc(v.cl?.nome || 'sem cliente')}</p></div>
      <div class="acoes">${(ed || souMot) && v.status === 'planejada' ? '<button class="btn prim" id="via-sair">Iniciar viagem</button>' : ''}${(ed || souMot) && v.status === 'em_transito' ? '<button class="btn prim" id="chegar">Registrar entrega</button>' : ''}
        ${ed && ['planejada', 'em_transito', 'entregue', 'em_conferencia'].includes(v.status) ? `<a class="btn" href="#/operacao/viagens/editar/${id}">${VIA_REALIZADA.includes(v.status) ? 'Corrigir dados / datas' : 'Editar'}</a>` : ''}${ed && ['planejada', 'em_transito'].includes(v.status) ? '<button class="btn perigo" id="cancelar">Cancelar</button>' : ''}${ed && v.ativo !== false ? '<button class="btn perigo" id="via-excluir" title="Para viagem lançada errada: sai das listas e relatórios, com motivo registrado">Excluir</button>' : ''}
        <button class="btn" id="ordem">Ordem de viagem</button><a class="btn" href="#/operacao/ocorrencias/nova?viagem=${id}">+ Ocorrência</a><a class="btn" href="#/operacao/viagens">Voltar</a></div></div>
    ${passo ? `<div class="cartao" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;border-left:5px solid var(--${passo[0] === 'azul' ? 'azul, #2F80ED' : 'ouro, #DDA936'})"><div style="flex:1;min-width:220px"><b style="font-size:16px">${passo[1]}</b><div class="muted">${passo[2]}</div></div>${passo[3]}</div>` : ''}
    ${bloco('Trajeto e tempos', [campo('Saída prevista', esc(dataHoraBR(v.saida_prevista) || '')), campo('Saiu em', esc(dataHoraBR(v.saida_em) || ''), 'saída da fábrica (balança vazia)'),
      campo('Chegada prevista', esc(dataHoraBR(v.chegada_prevista) || '')), campo('Chegou em', esc(dataHoraBR(v.chegada_em) || ''), v.peso_conferido ? 'balança do cliente (carregado)' : 'chegada na balança (carregado)'),
      campo('Duração', durH != null ? `${Math.floor(durH)} h ${String(Math.round(durH % 1 * 60)).padStart(2, '0')} min` : ''),
      campo('Km rodado', kmOk ? n2(kmDig, 0) + ' km' : kmCreare > 0 ? n2(kmCreare, 0) + ' km' : '', kmOk ? `hodômetro: ${n2(v.km_saida, 0)} → ${n2(v.km_chegada, 0)}` : kmCreare > 0 ? 'pelo Creare' + (kmDig != null ? ' · o km digitado não fecha, confira o hodômetro' : '') : ''),
      campo('Rota (cliente)', v.dist_total_km != null ? n2(v.dist_total_km) + ' km' : '', v.dist_total_km != null ? `asfalto ${n2(v.dist_asfalto_km || 0)} · chão ${n2(v.dist_chao_km || 0)}` : '')].join(''))}
    ${bloco('Equipamento e motoristas', [campo('Equipamento', esc(v.eq ? rotuloEq(v.eq) : '')), campo(vcs.length > 1 ? 'Placas' : 'Placa', vcs.map(x => esc(x.codigo_frota ? x.codigo_frota + ' (' + x.placa + ')' : x.placa)).join(' · '), vcs.length > 1 ? vcs.map(x => esc(x.descricao_composicao || '')).join(' · ') : ''), campo('Motorista no carregamento', esc(v.m?.nome || '')),
      campo('Motorista na descarga', VIA_REALIZADA.includes(v.status) ? esc(v.motorista_entrega_id ? nomesMot[v.motorista_entrega_id] || v.m?.nome : v.m?.nome || '') : '')].join(''))}
    ${bloco('Carga', [campo('Produto', esc(v.carga || '')), campo('Peso líquido', v.peso_t ? n2(v.peso_t, 3) + ' t' : '', v.peso_conferido ? 'balança do cliente' : 'provisório, até a conferência com o cliente'),
      campo('Peso bruto / tara', v.peso_bruto_t != null ? `${n2(v.peso_bruto_t)} t / ${n2(v.tara_t || 0)} t` : ''), campo('Volume', v.volume_m3 != null ? n2(v.volume_m3, 3) + ' m³' : ''),
      campo('Projeto / talhão', esc([v.projeto, v.talhao].filter(Boolean).join(' · '))), campo('Ordem de busca', esc(v.ordem_busca || ''))].join(''))}
    ${bloco('Documentos e valores', [campo('Nota fiscal', esc(v.nf_numero || '')), campo('CT-e', esc(v.cte_numero || ''), [v.cte_xml?.serie && 'série ' + v.cte_xml.serie, v.cte_emissao && 'emitido em ' + dataHoraBR(v.cte_emissao)].filter(Boolean).join(' · ')),
      campo('MDF-e', esc(v.mdfe_numero || ''), v.mdfe_emissao ? 'emitido em ' + dataHoraBR(v.mdfe_emissao) : ''), campo('Valor do CT-e (frete com ICMS)', v.valor_frete ? brl(v.valor_frete) : ''),
      campo('ICMS embutido', v.icms_valor != null ? brl(v.icms_valor) : v.valor_frete ? '<span class="tag amarelo">sem XML</span>' : '', v.icms_valor != null ? [v.icms_aliquota && n2(v.icms_aliquota) + '%', v.icms_base && 'base ' + brl(v.icms_base)].filter(Boolean).join(' · ') : 'importe o XML do CT-e para ver o ICMS'),
      campo('Frete sem ICMS', v.valor_frete && v.icms_valor != null ? brl(v.valor_frete - v.icms_valor) : ''),
      campo('Pedágio (ida e volta)', pedTot ? `<a href="javascript:void 0" id="via-ped">${brl(pedTot)}</a>` : '', pedTot ? 'reembolso do cliente, à parte do frete' : ''),
      campo('Fechamento com o cliente', fch ? `<a href="#/operacao/fechamentos/ver/${fch.id}">${dataBR(fch.periodo_ini)} a ${dataBR(fch.periodo_fim)}</a>` : '', fch ? (ST_VF?.[fch.status]?.[0] || '') : ''),
      campo('Centro de custo', esc(v.cc?.nome || '')), campo('Outros documentos', esc(v.documentos || '')),
      `<div class="largo"><div class="muted">Chave do CT-e</div><b class="mono" style="word-break:break-all">${esc(v.cte_chave || '—')}</b></div>`].join(''))}
    ${v.observacao || v.motivo_cancelamento ? `<div class="cartao"><h2 style="margin-bottom:6px">Observações</h2>${v.motivo_cancelamento ? `<p><b>Cancelamento:</b> ${esc(v.motivo_cancelamento)}</p>` : ''}<div style="white-space:pre-line">${esc(v.observacao || '')}</div></div>` : ''}
    <div class="cartao"><div id="anx-via"></div></div>
    <div class="cartao"><h2>Ocorrências</h2>${ocs.length ? `<ul class="lista-simples">${ocs.map(o => `<li class="clicavel" onclick="location.hash='#/operacao/ocorrencias/ver/${o.id}'"><span><b>${esc(o.numero)}</b> ${esc(TIPO_OCO[o.tipo] || o.tipo)} · ${dataHoraBR(o.data_hora)}<div class="muted">${esc(o.descricao)}</div></span>${tagSt(ST_OCO, o.status)}</li>`).join('')}</ul>` : '<div class="vazio">Nenhuma ocorrência.</div>'}</div>
    <div class="cartao"><h2>Jornada registrada na viagem</h2>${evs.length ? `<ul class="lista-simples">${evs.map(e => `<li><span>${EV_JOR[e.tipo][1]} ${EV_JOR[e.tipo][0]}${e.local ? ' · ' + esc(e.local) : ''}</span><span class="muted">${dataHoraBR(e.data_hora)}</span></li>`).join('')}</ul>` : '<div class="vazio">O motorista ainda não registrou eventos vinculados a esta viagem.</div>'}</div>`;
  $('#anx-via').innerHTML = `<div class="muted">Anexos (nota fiscal, CT-e, MDF-e e outros)</div>` + await htmlAnexos('viagem', id)
    + (ed ? `<div class="acoes" style="justify-content:flex-start;margin-top:8px"><label class="btn peq">Anexar nota fiscal<input type="file" data-anxvia="Nota fiscal" multiple accept=".pdf,.xml,image/*" hidden></label><label class="btn peq">Anexar CT-e<input type="file" data-anxvia="CT-e" multiple accept=".pdf,.xml,image/*" hidden></label><label class="btn peq">Anexar MDF-e<input type="file" data-anxvia="MDF-e" multiple accept=".pdf,.xml,image/*" hidden></label></div>` : '');
  $('#via-ped')?.addEventListener('click', e => { e.preventDefault(); pedModal(id); });
  $$('[data-anxvia]', tela).forEach(i => i.addEventListener('change', async () => { if (!i.files.length) return;
    try { aviso('Enviando…'); await anexar('viagem', id, [...i.files], i.dataset.anxvia); aviso(i.dataset.anxvia + ' anexado(a).'); navegar(); } catch (err) { falha(err); } }));
  $('#via-sair')?.addEventListener('click', async () => { try { if (await viagemIniciar(v)) navegar(); } catch (err) { falha(err); } });
  $('#via-sair2')?.addEventListener('click', async () => { try { if (await viagemIniciar(v)) navegar(); } catch (err) { falha(err); } });
  $('#chegar2')?.addEventListener('click', async () => { try { if (await viagemEntregar(v)) navegar(); } catch (err) { falha(err); } });
  $('#chegar')?.addEventListener('click', async () => { try { if (await viagemEntregar(v)) navegar(); } catch (err) { falha(err); } });
  $('#via-excluir')?.addEventListener('click', async () => {
    const m = await confirmar(`Excluir a viagem ${v.numero}? Use só para viagem lançada errada (duplicada, dados trocados…). Ela sai das listas e relatórios; o registro e o motivo ficam guardados.`, { comMotivo: true, botao: 'Excluir viagem' });
    if (!m) return; try { await api.rpc('viagem_excluir', { p_id: id, p_motivo: m }); aviso('Viagem excluída.'); location.hash = '#/operacao/viagens'; } catch (err) { falha(err); } });
  $('#cancelar')?.addEventListener('click', async () => { const m = await confirmar('Cancelar esta viagem?', { comMotivo: true, botao: 'Cancelar viagem' }); if (!m) return;
    try { await api.alterar('viagens', `id=eq.${id}`, { status: 'cancelada', motivo_cancelamento: m }); navegar(); } catch (err) { falha(err); } });
  $('#ordem').onclick = async () => { const m = await modeloPorCodigo('OPE-VIA-001'); if (!m) return aviso('Modelo não encontrado.', true);
    await gerarDocumento(m, v.motorista_id, { viagem: { numero: v.numero, equipamento: v.eq ? rotuloEq(v.eq) : '', cliente: v.cl?.nome || '', origem: v.origem, destino: v.destino, saida: dataHoraBR(v.saida_prevista), chegada: dataHoraBR(v.chegada_prevista),
      carga: v.carga || '', peso: v.peso_t ? v.peso_t + ' t' : '', documentos: v.documentos || '', observacao: v.observacao || '' } }); };
});

// ===================== Jornada: registro =====================
rota('/operacao/jornada', async tela => {
  const meu = await api.rpc('meu_colaborador').catch(() => null);
  const cco = editaOp(), alvo = estado.params.get('colab') || (cco ? '' : meu) || '';
  const ms = cco ? (await motoristas()).filter(m => m.motorista) : [];
  if (!alvo && !cco) { tela.innerHTML = '<div class="cartao vazio">Seu usuário não está ligado a um cadastro de colaborador. Fale com o RH.</div>'; return; }
  const [evs, js, via] = alvo ? await Promise.all([api.listar('jornada_eventos', `colaborador_id=eq.${alvo}&ativo=eq.true&data_hora=gte.${somaDias(hojeISO(), -2)}&order=data_hora.desc`),
    api.listar('v_jornadas', `colaborador_id=eq.${alvo}&order=inicio.desc&limit=1`).catch(() => []), api.listar('viagens', `motorista_id=eq.${alvo}&status=eq.em_transito&ativo=eq.true&limit=1`).catch(() => [])]) : [[], [], []];
  const atual = evs[0]?.tipo, aberta = atual && atual !== 'fim_jornada', j = js[0];
  const desde = evs[0] ? (Date.now() - new Date(evs[0].data_hora)) / 36e5 : 0;
  const prox = !aberta ? ['inicio_jornada'] : ['direcao', 'descanso', 'refeicao', 'espera', 'trabalho', 'fim_jornada'].filter(t => t !== atual);
  const al = j && aberta ? alertasJornada(j) : [];
  tela.innerHTML = `
    <div class="topo"><div><h1>Jornada</h1><p class="sub">${cco ? 'Registro pelo CCO ou pelo motorista' : 'Registre cada mudança: é o seu controle de jornada'}</p></div></div>
    ${cco ? `<form class="filtros" id="f-alvo"><select name="colab"><option value="">Escolha o motorista…</option>${ms.map(m => `<option value="${m.id}" ${m.id === alvo ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select><button class="btn">Abrir</button></form>` : ''}
    ${alvo ? `<div class="cartao" style="text-align:center">
      <div style="font-size:42px">${aberta ? EV_JOR[atual][1] : '🛌'}</div>
      <h2 style="margin:4px 0">${aberta ? EV_JOR[atual][0] : 'Fora de jornada'}</h2>
      <p class="muted">${evs[0] ? 'desde ' + dataHoraBR(evs[0].data_hora) + ' · ' + hh(desde) : 'nenhum registro recente'}${via[0] ? ' · viagem ' + esc(via[0].numero) : ''}</p>
      ${atual === 'direcao' && desde >= 5 ? `<p class="alerta-obs">⚠️ ${desde >= 5.5 ? 'Você passou de 5h30 de direção contínua. <b>Pare para descansar agora.</b>' : 'Faltam ' + hh(5.5 - desde) + ' para o limite de 5h30 de direção contínua. Programe a parada.'}</p>` : ''}
      ${al.length ? `<p class="alerta-obs">${al.map(esc).join('<br>')}</p>` : ''}
      ${j && aberta ? `<p class="muted">Hoje: trabalho ${hh(j.horas_trabalho)} · direção ${hh(j.horas_direcao)} · refeição ${hh(j.horas_refeicao)} · descanso ${hh(j.horas_descanso)} · espera ${hh(j.horas_espera)}</p>` : ''}
      <div class="grade" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:10px">${prox.map(t => `<button class="btn ${t === 'inicio_jornada' || t === 'direcao' ? 'prim' : t === 'fim_jornada' ? 'perigo' : ''}" data-ev="${t}" style="padding:14px">${EV_JOR[t][1]} ${EV_JOR[t][0]}</button>`).join('')}</div>
      ${cco ? '<p class="muted" style="margin-top:8px">Registro pelo CCO: você pode informar o horário (ajuste exige justificativa).</p>' : ''}</div>
    <div class="cartao"><h2>Últimos registros</h2>${evs.length ? `<ul class="lista-simples">${evs.map(e => `<li><span>${EV_JOR[e.tipo][1]} ${EV_JOR[e.tipo][0]}${e.local ? ' · ' + esc(e.local) : ''}${e.origem !== 'app' ? ` <span class="tag">${e.origem}</span>` : ''}${e.observacao ? `<div class="muted">${esc(e.observacao)}</div>` : ''}</span><span class="muted">${dataHoraBR(e.data_hora)}</span></li>`).join('')}</ul>` : '<div class="vazio">Sem registros nos últimos 2 dias.</div>'}</div>` : ''}
    ${avisoLei('jornada')}`;
  $('#f-alvo')?.addEventListener('submit', e => { e.preventDefault(); location.hash = '#/operacao/jornada?colab=' + formDados(e.target).colab; });
  $$('[data-ev]', tela).forEach(b => b.onclick = async () => {
    const t = b.dataset.ev; let dados = { colaborador_id: alvo, tipo: t, viagem_id: via[0]?.id || null, origem: cco && alvo !== meu ? 'cco' : 'app' };
    if (cco && alvo !== meu) {
      const padrao = dtLocal(new Date().toISOString());
      const r = await modal(`<form><h2>${EV_JOR[t][0]}</h2><div class="form"><label class="campo">Horário<input type="datetime-local" name="quando" value="${padrao}"></label><label class="campo">Local<input name="local"></label>
        <label class="campo largo">Justificativa (obrigatória se o horário for anterior a agora)<input name="obs"></label></div>
        <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Registrar</button></div></form>`);
      if (!r) return; const quando = r.quando === padrao ? new Date() : new Date(r.quando); const ajuste = Date.now() - quando > 10 * 6e4;
      dados = { ...dados, data_hora: quando.toISOString(), local: r.local || null, observacao: r.obs || null, origem: ajuste ? 'ajuste' : 'cco' };
    } else if (t === 'fim_jornada' && !await confirmar('Encerrar a jornada?', { botao: 'Encerrar' })) return;
    if (!dados.local && navigator.geolocation && !cco) await new Promise(res => navigator.geolocation.getCurrentPosition(p => { dados.latitude = +p.coords.latitude.toFixed(6); dados.longitude = +p.coords.longitude.toFixed(6); res(); }, res, { timeout: 4000 }));
    try { await api.inserir('jornada_eventos', dados); aviso(EV_JOR[t][0] + ' registrado.'); navegar(); } catch (err) { falha(err); } });
});

// ===================== Jornadas: relatório =====================
rota('/operacao/jornadas', async tela => {
  const ini = estado.params.get('ini') || somaDias(hojeISO(), -30), fim = estado.params.get('fim') || hojeISO(), colabs = pLista('colab'), colab = colabs[0] || '', soAl = estado.params.get('alertas') === '1';
  const [js, ms] = await Promise.all([api.listar('v_jornadas', `inicio=gte.${ini}&inicio=lte.${fim}T23:59:59${colabs.length ? '&colaborador_id=in.(' + colabs.join(',') + ')' : ''}&order=nome,inicio`), motoristas()]);
  const ls = js.map(j => ({ ...j, al: alertasJornada(j) })).filter(j => !soAl || j.al.length);
  const tot = k => ls.reduce((a, j) => a + Number(j[k] || 0), 0);
  tela.innerHTML = `<div class="topo"><div><h1>Controle de jornada</h1><p class="sub">${ls.length} jornada(s) · ${ls.filter(j => j.al.length).length} com alerta</p></div></div>
    <form class="filtros" id="filtros"><input type="date" name="ini" value="${ini}"><input type="date" name="fim" value="${fim}"><select name="colab"><option value="">Todos os motoristas</option>${ms.filter(m => m.motorista).map(m => `<option value="${m.id}" ${m.id === colab ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" name="alertas" ${soAl ? 'checked' : ''}> Só com alerta</label><button class="btn">Filtrar</button></form>
    <div class="cartao">${ls.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Motorista</th><th>Início</th><th>Fim</th><th class="num">Trabalho</th><th class="num">Direção</th><th class="num">Maior direção contínua</th><th class="num">Refeição</th><th class="num">Descanso</th><th class="num">Espera</th><th class="num">Interjornada</th><th>Alertas</th></tr></thead><tbody>
      ${ls.map(j => `<tr><td data-r="Motorista"><b>${esc(j.nome)}</b></td><td data-r="Início">${dataHoraBR(j.inicio)}</td><td data-r="Fim">${j.encerrada ? dataHoraBR(j.fim) : '<span class="tag amarelo">aberta</span>'}</td>
        <td data-r="Trabalho" class="num">${hh(j.horas_trabalho)}</td><td data-r="Direção" class="num">${hh(j.horas_direcao)}</td><td data-r="Direção contínua" class="num">${j.max_direcao_continua > 5.5 ? `<span class="tag vermelho">${hh(j.max_direcao_continua)}</span>` : hh(j.max_direcao_continua)}</td>
        <td data-r="Refeição" class="num">${hh(j.horas_refeicao)}</td><td data-r="Descanso" class="num">${hh(j.horas_descanso)}</td><td data-r="Espera" class="num">${hh(j.horas_espera)}</td>
        <td data-r="Interjornada" class="num">${j.interjornada_horas == null ? '—' : j.interjornada_horas < 11 ? `<span class="tag vermelho">${hh(j.interjornada_horas)}</span>` : hh(j.interjornada_horas)}</td>
        <td data-r="Alertas">${j.al.length ? j.al.map(a => `<div class="muted" style="color:#b42318">${esc(a)}</div>`).join('') : '<span class="tag verde">ok</span>'}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="3">Totais</td><td class="num">${hh(tot('horas_trabalho'))}</td><td class="num">${hh(tot('horas_direcao'))}</td><td></td><td class="num">${hh(tot('horas_refeicao'))}</td><td class="num">${hh(tot('horas_descanso'))}</td><td class="num">${hh(tot('horas_espera'))}</td><td></td><td></td></tr></tfoot></table></div>` : '<div class="vazio">Nenhuma jornada no período.</div>'}
      <p class="muted">Horas de espera são indenizadas em 30% do salário-hora (não são hora extra). O cálculo em folha será feito pelo DP.</p></div>
    ${avisoLei('jornada')}`;
  $('#filtros').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/operacao/jornadas?' + new URLSearchParams(Object.entries({ ...d, alertas: d.alertas ? '1' : '' }).filter(([, v]) => v)); };
});

// ===================== Ocorrências e multas =====================
rota('/operacao/ocorrencias', async tela => {
  const tipos = pLista('tipo'), tipo = tipos[0] || '', sts = pLista('status', 'todas'), st = temTodos(sts) ? 'todas' : 'abertas';
  const os = await api.listar('ocorrencias_operacionais', `ativo=eq.true${tipos.length ? '&tipo=in.(' + tipos.join(',') + ')' : ''}${st === 'abertas' ? '&status=neq.encerrada' : ''}&select=*,m:colaboradores(nome),v:viagens(numero),eq:equipamentos(codigo_frota)&order=data_hora.desc&limit=300`);
  tela.innerHTML = `<div class="topo"><div><h1>Ocorrências e multas</h1><p class="sub">${os.length} registro(s) · ${brl(os.reduce((a, o) => a + Number(o.custo || o.valor_multa || 0), 0))}</p></div><a class="btn prim" href="#/operacao/ocorrencias/nova">+ Ocorrência</a></div>
    <form class="filtros" id="filtros"><select name="tipo"><option value="">Todos os tipos</option>${Object.entries(TIPO_OCO).map(([k, t]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <select name="status"><option value="abertas">Em aberto</option><option value="todas" ${st === 'todas' ? 'selected' : ''}>Todas</option></select><button class="btn">Filtrar</button></form>
    <div class="cartao">${os.length ? `<div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Nº</th><th>Data</th><th>Tipo</th><th>Descrição</th><th>Motorista</th><th>Viagem / equip.</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>
      ${os.map(o => `<tr class="clicavel" onclick="location.hash='#/operacao/ocorrencias/ver/${o.id}'"><td data-r="Nº" class="mono"><b>${esc(o.numero)}</b></td><td data-r="Data">${dataHoraBR(o.data_hora)}</td><td data-r="Tipo">${esc(TIPO_OCO[o.tipo] || o.tipo)}</td>
        <td data-r="Descrição">${esc((o.descricao || '').slice(0, 80))}${o.tipo === 'multa' && !o.condutor_indicado && o.prazo_indicacao ? ` <span class="tag ${o.prazo_indicacao < hojeISO() ? 'vermelho' : 'amarelo'}">indicar até ${dataBR(o.prazo_indicacao)}</span>` : ''}${o.multa_etapa ? ` <span class="tag ${ETAPA_MULTA[o.multa_etapa][1]}">${ETAPA_MULTA[o.multa_etapa][0]}</span>${o.multa_etapa === 'documentos' && o.prazo_documentos ? ` <span class="tag ${o.prazo_documentos < hojeISO() ? 'vermelho' : 'azul'}">docs até ${dataBR(o.prazo_documentos)}</span>` : ''}` : o.responsabilizacao === 'em_analise' ? ' <span class="tag amarelo">apuração</span>' : ''}</td>
        <td data-r="Motorista">${esc(o.m?.nome || '—')}</td><td data-r="Viagem">${esc([o.v?.numero, o.eq?.codigo_frota].filter(Boolean).join(' · ') || '—')}</td><td data-r="Valor" class="num">${o.valor_multa ? brl(o.valor_multa) : o.custo ? brl(o.custo) : '—'}</td><td data-r="Situação">${tagSt(ST_OCO, o.status)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma ocorrência.</div>'}</div>`;
  $('#filtros').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/operacao/ocorrencias?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)); };
});
rota('/operacao/ocorrencias/nova', async tela => {
  const vid = estado.params.get('viagem') || '';
  const [vs, eqs, ms, cls] = await Promise.all([api.listar('viagens', 'ativo=eq.true&select=id,numero,origem,destino,equipamento_id,motorista_id,cliente_id&order=criado_em.desc&limit=100').catch(() => []),
    api.listar('equipamentos', 'select=id,codigo_frota,tipo,tipo_outro,marca,modelo&ativo=eq.true&order=codigo_frota').catch(() => []), motoristas(), cad('clientes', 'select=id,nome,ativo&order=nome').catch(() => [])]);
  const v0 = vs.find(v => v.id === vid);
  tela.innerHTML = `<div class="topo"><div><h1>Nova ocorrência</h1><p class="sub">Atrasos, avarias, quebras, sinistros, reclamações e multas</p></div></div>
    <form id="f-oco" class="cartao"><div class="form">
      <label class="campo">Tipo *<select name="tipo" data-valor="">${Object.entries(TIPO_OCO).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}<option value="Outro">Outro</option></select></label>
      <label class="campo">Data e hora<input type="datetime-local" name="quando" value="${dtLocal(new Date().toISOString())}"></label>
      <label class="campo">Viagem<select name="viagem_id"><option value="">—</option>${vs.map(v => `<option value="${v.id}" ${v.id === vid ? 'selected' : ''}>${esc(v.numero + ' · ' + v.origem + ' → ' + v.destino)}</option>`).join('')}</select></label>
      <label class="campo">Equipamento<select name="equipamento_id"><option value="">—</option>${eqs.map(e => `<option value="${e.id}" ${e.id === v0?.equipamento_id ? 'selected' : ''}>${esc(rotuloEq(e))}</option>`).join('')}</select></label>
      <label class="campo">Motorista / colaborador<select name="colaborador_id"><option value="">—</option>${ms.map(m => `<option value="${m.id}" ${m.id === v0?.motorista_id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>
      <label class="campo">Cliente<select name="cliente_id"><option value="">—</option>${cls.filter(c => c.ativo).map(c => `<option value="${c.id}" ${c.id === v0?.cliente_id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select></label>
      <label class="campo largo">Local<input name="local"></label>
      <label class="campo largo">Descrição *<textarea name="descricao" rows="3" required></textarea></label>
      <label class="campo" id="b-custo">Custo / prejuízo (R$)<input name="custo" inputmode="decimal"></label>
      <div class="largo form" id="b-multa" style="padding:0" hidden>
        <label class="campo">Auto de infração<input name="auto_infracao"></label><label class="campo">Órgão autuador<input name="orgao_autuador" placeholder="PRF, Detran-MS, DER…"></label>
        <label class="campo">Enquadramento (CTB)<input name="enquadramento" placeholder="Ex.: art. 218, I"></label><label class="campo">Pontos<input type="number" name="pontos"></label>
        <label class="campo">Valor da multa (R$)<input name="valor_multa" inputmode="decimal"></label><label class="campo">Notificação recebida em<input type="date" name="notificacao"></label>
        <label class="campo">Vencimento do boleto<input type="date" name="vencimento_multa"></label>
        <div class="largo">${avisoLei('multa')}</div></div>
      <label class="campo largo">Fotos, notificação, BO<input type="file" name="arquivos" multiple accept="image/*,application/pdf"></label></div>
      <div class="acoes"><button class="btn prim">Registrar</button><a class="btn" href="javascript:history.back()">Cancelar</a></div></form>`;
  const f = $('#f-oco'); const s = () => { $('#b-multa').hidden = f.tipo.value !== 'multa'; $('#b-custo').hidden = f.tipo.value === 'multa'; }; f.tipo.addEventListener('change', s); s();
  f.viagem_id.onchange = () => { const v = vs.find(x => x.id === f.viagem_id.value); if (!v) return; if (v.equipamento_id) f.equipamento_id.value = v.equipamento_id; if (v.motorista_id) f.colaborador_id.value = v.motorista_id; if (v.cliente_id) f.cliente_id.value = v.cliente_id; };
  f.onsubmit = async e => { e.preventDefault(); const d = formDados(f); const multa = d.tipo === 'multa';
    await ocupado(e.submitter, async () => { try {
      const [o] = await api.inserir('ocorrencias_operacionais', { tipo: d.tipo, data_hora: d.quando ? new Date(d.quando).toISOString() : undefined, viagem_id: d.viagem_id || null, equipamento_id: d.equipamento_id || null,
        colaborador_id: d.colaborador_id || null, cliente_id: d.cliente_id || null, local: d.local || null, descricao: d.descricao, custo: multa ? null : num(d.custo),
        ...(multa ? { auto_infracao: d.auto_infracao || null, orgao_autuador: d.orgao_autuador || null, enquadramento: d.enquadramento || null, pontos: d.pontos ? Number(d.pontos) : null, valor_multa: num(d.valor_multa),
          notificacao_recebida_em: d.notificacao || null, vencimento_multa: d.vencimento_multa || null } : {}) });
      if (d.arquivos?.length) await anexar('ocorrencia_operacional', o.id, d.arquivos);
      aviso(`Ocorrência ${o.numero} registrada.${o.prazo_indicacao ? ' Indicar condutor até ' + dataBR(o.prazo_indicacao) + '.' : ''}`); location.hash = editaOp() ? '#/operacao/ocorrencias/ver/' + o.id : '#/inicio';
    } catch (err) { falha(err); } }); };
});
rota('/operacao/ocorrencias/ver/:id', async (tela, id) => {
  const o = await api.um('ocorrencias_operacionais', `id=eq.${id}&select=*,m:colaboradores(nome),v:viagens(id,numero),eq:equipamentos(codigo_frota),cl:clientes(nome)`);
  if (!o) { tela.innerHTML = '<div class="cartao vazio">Ocorrência não encontrada.</div>'; return; }
  const ed = editaOp(), multa = o.tipo === 'multa';
  tela.innerHTML = `<div class="topo"><div><h1>${esc(o.numero)} · ${esc(TIPO_OCO[o.tipo] || o.tipo)}</h1><p class="sub">${dataHoraBR(o.data_hora)} · ${tagSt(ST_OCO, o.status)}</p></div>
      <div class="acoes">${ed && o.status !== 'encerrada' && !o.multa_etapa ? `${multa && !o.condutor_indicado ? '<button class="btn prim" id="indicar">Condutor indicado</button>' : ''}<button class="btn" id="tratar">Tratativa / encerrar</button>` : ''}<a class="btn" href="#/operacao/ocorrencias">Voltar</a></div></div>
    ${o.multa_etapa ? await blocoProcessoMulta(o) : ''}
    ${multa && !o.condutor_indicado && o.prazo_indicacao && o.multa_etapa !== 'cancelada' ? `<div class="cartao alerta-obs">⏰ Indicar o condutor até <b>${dataBR(o.prazo_indicacao)}</b>${o.prazo_indicacao < hojeISO() ? ' — <b>prazo vencido</b>: a empresa pode receber a multa adicional (NIC)' : ''}.</div>` : ''}
    <div class="cartao"><div class="form"><div class="largo"><div class="muted">Descrição</div><div style="white-space:pre-line"><b>${esc(o.descricao)}</b></div></div>
      ${[['Motorista', o.m?.nome], ['Viagem', o.v?.numero], ['Equipamento', o.eq?.codigo_frota], ['Cliente', o.cl?.nome], ['Local', o.local], ['Custo', o.custo && brl(o.custo)],
        ...(multa ? [['Auto de infração', o.auto_infracao], ['Órgão', o.orgao_autuador], ['Enquadramento', o.enquadramento], ['Pontos', o.pontos], ['Valor', o.valor_multa && brl(o.valor_multa)], ['Notificação', dataBR(o.notificacao_recebida_em)],
          ['Vencimento', dataBR(o.vencimento_multa)], ['Condutor indicado', o.condutor_indicado ? 'Sim' : 'Não']] : []), ['Solução', o.solucao]]
        .map(([k, v]) => `<div><div class="muted">${k}</div><b>${v ? esc(String(v)) : '—'}</b></div>`).join('')}<div class="largo" id="anx-oco"></div></div></div>
    ${o.responsabilizacao && !o.multa_etapa ? `<div class="cartao ${o.responsabilizacao === 'em_analise' ? 'alerta-obs' : ''}"><h2>Apuração de responsabilidade</h2>
      <p>${esc(o.m?.nome || '')} · ${tagSt(RESP_PAT, o.responsabilizacao)} · ${esc(CULPA[o.culpa] || '')}${o.valor_prejuizo ? ' · ' + brl(o.valor_prejuizo) : ''}</p>${o.fundamentacao ? `<p style="white-space:pre-line">${esc(o.fundamentacao)}</p>` : ''}
      ${avisoLei(multa ? 'multa' : 'desconto_dano')}${ed || tem('rh', 'dp') ? '<button class="btn" id="decidir">Registrar decisão</button>' : ''}</div>` : ''}`;
  $('#anx-oco').innerHTML = await htmlAnexos('ocorrencia_operacional', id);
  if (o.multa_etapa) await ligarProcessoMulta(tela, o);
  $('#indicar')?.addEventListener('click', async () => { if (!await confirmar('Confirmar que o condutor foi indicado ao órgão autuador? Anexe o comprovante.', { botao: 'Confirmar' })) return;
    try { await api.alterar('ocorrencias_operacionais', `id=eq.${id}`, { condutor_indicado: true, status: o.status === 'aberta' ? 'em_tratativa' : o.status }); navegar(); } catch (err) { falha(err); } });
  $('#tratar')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Tratativa · ${esc(o.numero)}</h2><div class="form"><label class="campo">Situação<select name="status">${Object.entries(ST_OCO).map(([k, [t]]) => `<option value="${k}" ${k === o.status ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Custo final (R$)<input name="custo" inputmode="decimal" value="${o.custo ?? ''}"></label><label class="campo largo">Como foi resolvido<textarea name="solucao" rows="3">${esc(o.solucao || '')}</textarea></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar</button></div></form>`, { validar: d => d.status === 'encerrada' && !d.solucao ? 'Descreva a solução para encerrar.' : null });
    if (!r) return;
    try { await api.alterar('ocorrencias_operacionais', `id=eq.${id}`, { status: r.status, custo: num(r.custo), solucao: r.solucao || null }); navegar(); } catch (err) { falha(err); } });
  $('#decidir')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Responsabilização · ${esc(o.numero)}</h2><div class="form">
      <label class="campo">Conclusão da apuração<select name="culpa">${Object.entries(CULPA).map(([k, t]) => `<option value="${k}" ${k === o.culpa ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Valor a descontar (R$)<input name="valor" inputmode="decimal" value="${o.valor_prejuizo ?? o.valor_multa ?? o.custo ?? ''}"></label>
      <label class="campo">Decisão<select name="resp">${Object.entries(RESP_PAT).map(([k, [t]]) => `<option value="${k}" ${k === o.responsabilizacao ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo largo">Fundamentação (versão do motorista, provas)<textarea name="fund" rows="3">${esc(o.fundamentacao || '')}</textarea></label>
      <div class="largo" id="b-desc" hidden>${avisoLei(multa ? 'multa' : 'desconto_dano')}
        <label class="check"><input type="checkbox" name="termo"> O contrato/termo assinado prevê o desconto por culpa (necessário quando não há dolo)</label>
        <label class="check"><input type="checkbox" name="ouvido"> O motorista foi ouvido e a versão dele está registrada</label>
        <label class="check"><input type="checkbox" name="juridico"> O jurídico analisou e aprovou o desconto</label></div></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar decisão</button></div></form>`,
      { aoAbrir: raiz => { const f = $('form', raiz); const s = () => { $('#b-desc', raiz).hidden = f.resp.value !== 'desconto_encaminhado_dp'; }; f.resp.onchange = s; s(); },
        validar: d => { if (d.resp !== 'desconto_encaminhado_dp') return null; if (!['dolo', 'culpa'].includes(d.culpa)) return 'Só é possível descontar com dolo ou culpa apurados (art. 462 §1º).';
          if (d.culpa === 'culpa' && !d.termo) return 'Desconto por culpa exige previsão no contrato/termo assinado (art. 462 §1º).'; if (!d.ouvido) return 'Ouça o motorista antes de decidir.';
          if (!d.juridico) return 'Confirme a aprovação do jurídico antes de encaminhar o desconto ao DP.'; if (!(num(d.valor) > 0)) return 'Informe o valor.'; if (!d.fund) return 'Registre a fundamentação.'; return null; } });
    if (!r) return;
    try { await api.alterar('ocorrencias_operacionais', `id=eq.${id}`, { culpa: r.culpa, valor_prejuizo: num(r.valor), responsabilizacao: r.resp, fundamentacao: r.fund + (r.resp === 'desconto_encaminhado_dp' ? '\n[Motorista ouvido · aprovado pelo jurídico]' : '') });
      aviso('Decisão registrada.'); navegar(); } catch (err) { falha(err); } });
});
