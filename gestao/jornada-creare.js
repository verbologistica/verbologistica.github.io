// Verbo Gestão — Controle de jornada pelos apontamentos do Creare (E09), no padrão dos painéis da torre.
// Regras (Lei 13.103/2015 e CLT art. 235-C; conferir com o jurídico): jornada de 8h + até 2h extras (4h com acordo coletivo),
// interjornada mínima de 11h, 30 min de pausa a cada 5h30 de direção, 1h de refeição. Tempo de espera conta como jornada (STF, ADI 5322).
// Jornada acima de 12h exige justificativa e ação tomada da torre (tabela jornada_tratativas); enquanto faltar, pisca, apita e não exporta.
'use strict';

const JC = {
  GRUPO: { deslocamento: 'direcao', fila_carregamento: 'espera', fila_descarga: 'espera', fila_balanca: 'espera', aguardando_documento: 'espera',
    carregamento: 'trabalho', amarracao: 'trabalho', descarga: 'trabalho', limpeza: 'trabalho', jornada: 'trabalho', abastecimento: 'trabalho',
    refeicao: 'refeicao', descanso: 'descanso', necessidades: 'necessidades', manutencao: 'manutencao', nao_apontado: 'sem', parada: 'outros', outros: 'outros' },
  NOME: { direcao: 'Direção', espera: 'Espera', trabalho: 'Trabalho', refeicao: 'Refeição', descanso: 'Descanso', necessidades: 'Necessidades', manutencao: 'Manutenção', sem: 'Sem apontamento', outros: 'Outros' },
  COR: { direcao: '#56A8E8', espera: '#E2B93B', trabalho: '#2BB673', refeicao: '#9AA5B1', descanso: '#78909C', necessidades: '#B0BEC5', manutencao: '#9B7BD8', sem: '#D64545', outros: '#8D6E63' },
  FIM_TURNO: [3101, 3102], INICIO_TURNO: [3111, 3112], QUEBRA_H: 4, DESCANSO_LONGO_H: 4, LIMITE_H: 12, TOL_MIN: 30
};
const JC_ACOES = ['Orientação ao motorista', 'Motorista parado para descanso', 'Troca de motorista', 'Ajuste na escala', 'Encaminhado ao RH/DP', 'Apontamento errado no Creare (sem excesso real)', 'Outra ação'];
const jcH = h => { const m = Math.round((+h || 0) * 60); return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`; };
const jcHora = ts => new Date(ts).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const jcNorm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

// ícones dos cartões dos painéis (mesmo traço dos ícones do Painel Logístico) e padrão único do cartão: ícone à esquerda do título, número, descrição embaixo
const VG_SVG = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const VG_IC = {
  relogio: VG_SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  ampulheta: VG_SVG('<path d="M6 2h12M6 22h12"/><path d="M7 2c0 6 10 6 10 10S7 16 7 22"/><path d="M17 2c0 6-10 6-10 10s10 4 10 10"/>'),
  lua: VG_SVG('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
  volante: VG_SVG('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 14v7M10 12H3M14 12h7"/>'),
  medidor: VG_SVG('<path d="M3.5 18a9 9 0 1 1 17 0"/><path d="M12 14l4.5-4.5"/><circle cx="12" cy="14" r="1.5"/>'),
  estrada: VG_SVG('<path d="M5 21L9 3M19 21L15 3"/><path d="M12 5v2M12 11v2M12 17v2"/>'),
  bomba: VG_SVG('<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16"/><path d="M3 21h12M6 9h6"/><path d="M14 12h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V8l-3-3"/>')
};
const vgCardsCss = () => { if (!document.getElementById('vg-cards-css')) document.head.insertAdjacentHTML('beforeend', `<style id="vg-cards-css">
  .pl-c.vg-card{display:flex;flex-direction:column}.pl-c.vg-card h3{flex-wrap:nowrap!important;align-items:flex-start;min-height:2.6em;margin:0}
  .pl-c.vg-card h3 svg{flex:none;margin-top:1px}.pl-c.vg-card h3 span{flex:1;min-width:0;line-height:1.3}.pl-c.vg-card .pl-pct{margin-top:auto;padding-top:10px}</style>`); };

// monta as jornadas de cada motorista pela regra da Verbo (Ana, 29/11/2026): a jornada é marcada só por "Início de turno", "Refeição" e "Fim de turno",
// que o motorista é obrigado a apontar. Início abre a jornada; Fim fecha. Sem o fim, a jornada fica aberta até o próximo início (e vira alerta);
// apontamento sem início aberto abre a jornada com o alerta "Início de turno não apontado".
function jcJornadas(rows) {
  const porMot = {};
  rows.forEach(([mot, placa, frota, cod, cat, msg, ini, fim]) => {
    const i = new Date(ini).getTime(), f = Math.max(new Date(fim).getTime(), i);
    (porMot[jcNorm(mot)] ||= { nome: mot, ev: [] }).ev.push({ placa, frota, cod, cat, msg, i, f, g: JC.GRUPO[cat] || 'outros' });
  });
  const js = [];
  Object.values(porMot).forEach(({ nome, ev }) => {
    ev.sort((a, b) => a.i - b.i);
    let atual = null, fimAnterior = null;
    const fecha = () => { if (atual && atual.ev.length) { atual.curto = (atual.fim - atual.ini) < 36e5; js.push(atual); if (!atual.curto) fimAnterior = atual.fim; } atual = null; };
    const abre = (e, marcado) => { atual = { nome, ev: [], ini: e.i, fim: e.f, ultimoFim: e.f, fimAnterior, inicioMarcado: marcado, fimMarcado: false }; };
    ev.forEach(e => {
      if (JC.INICIO_TURNO.includes(e.cod)) { fecha(); abre(e, true); atual.ev.push(e); return; }
      if (JC.FIM_TURNO.includes(e.cod)) { if (atual) { atual.fim = Math.max(atual.ultimoFim, e.i); atual.fimMarcado = true; atual.ev.push(e); fecha(); } return; }
      if (!atual) { if (e.g === 'sem' || e.g === 'descanso') return; abre(e, false); }
      atual.ev.push(e); if (e.g !== 'sem') { atual.fim = Math.max(atual.fim, e.f); atual.ultimoFim = Math.max(atual.ultimoFim, e.f); }
    });
    fecha();
  });
  return js.map(jcMedir).sort((a, b) => b.ini - a.ini);
}
function jcMedir(j) {
  const t = {}; Object.keys(JC.NOME).forEach(k => (t[k] = 0));
  let dirCont = 0, dirMax = 0, pausa = 0;
  j.ev.forEach(e => {
    const h = Math.max(0, (Math.min(e.f, j.fim) - e.i) / 36e5); t[e.g] += h;
    if (e.g === 'direcao') { if (pausa >= 0.5) dirCont = 0; pausa = 0; dirCont += h; dirMax = Math.max(dirMax, dirCont); } else pausa += h;
  });
  // jornada = do início ao fim do turno, menos a refeição (só ela é descontada)
  const dur = (j.fim - j.ini) / 36e5, trab = Math.max(0, dur - t.refeicao), inter = j.fimAnterior ? (j.ini - j.fimAnterior) / 36e5 : null;
  const frotas = [...new Set(j.ev.map(e => e.frota))];
  const aberta = !j.fimMarcado && Date.now() - j.ultimoFim < 15 * 60000;
  const al = [];
  if (j.curto) return { ...j, t, dur, trab, inter, dirMax, frotas, al: [['medio', 'Registro curto (menos de 1h)']], aberta: false };
  if (!j.inicioMarcado) al.push(['crit', 'Início de turno não apontado']);
  if (!j.fimMarcado && !aberta) al.push(['crit', 'Fim de turno não apontado']);
  if (trab > 12) al.push(['crit', `Jornada de ${jcH(trab)} (acima de 12h)`]); else if (trab > 10) al.push(['alto', `Jornada de ${jcH(trab)} (acima de 8h + 2h extras)`]);
  if (inter != null && inter < 11) al.push([inter < 8 ? 'crit' : 'alto', `Interjornada de ${jcH(inter)} (mínimo 11h)`]);
  if (dirMax > 5.5) al.push(['alto', `${jcH(dirMax)} de direção sem pausa de 30 min (máx. 5h30)`]);
  if (trab > 6 && t.refeicao < 1) al.push([t.refeicao ? 'medio' : 'alto', t.refeicao ? `Refeição de ${jcH(t.refeicao)} (mínimo 1h)` : 'Refeição não apontada']);
  if (t.sem >= 0.5) al.push(['medio', `${jcH(t.sem)} sem apontamento`]);
  return { ...j, t, dur, trab, inter, dirMax, frotas, al, aberta };
}
// jornada acima de 12h exige tratativa da torre; a tratativa é achada pelo motorista e pelo início (tolerância de 30 min)
// a exigência vale de 28/11/2026 em diante; jornadas anteriores aparecem, mas não pedem justificativa
const JC_DESDE = new Date('2026-11-28T00:00:00-03:00').getTime();
const jcExige = j => !j.curto && j.trab > JC.LIMITE_H && j.ini >= JC_DESDE;
const jcTrat = (j, trats) => (trats || []).find(x => x.motorista_norm === jcNorm(j.nome) && Math.abs(new Date(x.inicio).getTime() - j.ini) <= JC.TOL_MIN * 6e4);
const jcPendentes = (js, trats) => js.filter(j => jcExige(j) && !jcTrat(j, trats));
async function jcCarregar(ini, fim) {
  const pi = new Date(ini + 'T00:00:00-03:00'), pf = new Date(fim + 'T23:59:59-03:00');
  const [rows, trats] = await Promise.all([api.rpc('jornada_creare', { p_ini: pi.toISOString(), p_fim: pf.toISOString() }),
    api.listar('jornada_tratativas', `inicio=gte.${new Date(pi.getTime() - 2 * 864e5).toISOString()}&inicio=lte.${new Date(pf.getTime() + 864e5).toISOString()}&order=inicio.desc&limit=5000`).catch(() => [])]);
  if (rows == null) return null;
  return { js: jcJornadas(rows).filter(j => j.ini >= pi.getTime()), trats: trats || [] };
}
async function jcJustificar(j, trat) {
  const ac = trat?.acao || '';
  const r = await modal(`<form><h2>Justificar jornada acima de 12h</h2>
    <p class="muted"><b>${esc(j.nome)}</b> · ${esc(j.frotas.join(', '))} · ${jcHora(j.ini)} → ${j.aberta ? 'em andamento' : jcHora(j.fim)} · jornada de <b>${jcH(j.trab)}</b> (direção ${jcH(j.t.direcao)}, espera ${jcH(j.t.espera)})</p>
    <p class="muted">Ficam registrados quem justificou e quando. Base: Lei 13.103/2015 e CLT art. 235-C (até 2h extras, ou 4h com acordo coletivo). Medidas com o motorista devem ser alinhadas com o RH/DP e o jurídico.</p>
    <div class="form"><label class="campo largo">O que aconteceu (justificativa) *<textarea name="just" rows="3" required minlength="5" placeholder="Ex.: fila de descarga de 5h no cliente; motorista sem apontar fim de turno">${esc(trat?.justificativa || '')}</textarea></label>
      <label class="campo largo">Ação tomada *<select name="acao" required><option value="">Selecione…</option>${JC_ACOES.map(a => `<option ${a === ac ? 'selected' : ''}>${a}</option>`).join('')}${ac && !JC_ACOES.includes(ac) ? `<option selected>${esc(ac)}</option>` : ''}</select></label>
      <label class="campo largo">Detalhe da ação<input name="det" value="${esc(trat?.acao_detalhe || '')}" placeholder="Obrigatório em &quot;Outra ação&quot;"></label></div>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar justificativa</button></div></form>`);
  if (!r) return false;
  if (r.acao === 'Outra ação' && !(r.det || '').trim()) { aviso('Descreva a ação no campo "Detalhe da ação".', true); return false; }
  try {
    await api.rpc('jornada_tratar', { p_id: trat?.id || null, p_motorista: j.nome, p_norm: jcNorm(j.nome), p_inicio: new Date(j.ini).toISOString(), p_fim: new Date(j.fim).toISOString(),
      p_horas: +j.trab.toFixed(2), p_frota: j.frotas.join(', '), p_alerta: `Jornada de ${jcH(j.trab)}`, p_justificativa: r.just, p_acao: r.acao, p_detalhe: r.det || null });
    aviso('Justificativa salva.'); return true;
  } catch (err) { falha(err); return false; }
}

// gráficos (SVG no padrão dos painéis): jornadas por dia e por motorista, com rótulos de valor e linhas de 10h e 12h
function jcGrafDias(js, ini, fim) {
  const dias = []; for (let d = ini; d <= fim; d = somaDias(d, 1)) dias.push(d);
  const dia = ts => new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const L = dias.map(d => { const x = js.filter(j => !j.curto && dia(j.ini) === d); return { d, ok: x.filter(j => j.trab <= 10).length, a10: x.filter(j => j.trab > 10 && j.trab <= 12).length, a12: x.filter(j => j.trab > 12).length }; });
  const W = 800, H = 230, pl = 20, bw = (W - pl - 10) / Math.max(1, L.length), mx = Math.max(1, ...L.map(x => x.ok + x.a10 + x.a12));
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${L.map((x, i) => { let y = H - 30; const cx = pl + i * bw + bw / 2;
    return [['ok', '#2BB673'], ['a10', '#E2B93B'], ['a12', '#EB5757']].map(([k, cor]) => { const h = x[k] * (H - 60) / mx; y -= h;
      return h ? `<rect x="${pl + i * bw + bw * 0.18}" y="${y}" width="${bw * 0.64}" height="${h}" fill="${cor}" rx="2"></rect>${h >= 14 ? `<text x="${cx}" y="${y + h / 2 + 4}" font-size="11" fill="#0B1F19" font-weight="700" text-anchor="middle">${x[k]}</text>` : ''}` : ''; }).join('')
      + `<text x="${cx}" y="${y - 5}" font-size="12" fill="#fff" font-weight="700" text-anchor="middle">${x.ok + x.a10 + x.a12 || ''}</text><text x="${cx}" y="${H - 12}" font-size="11" fill="#DCE8E3" text-anchor="middle">${x.d.slice(8)}/${x.d.slice(5, 7)}</text>`; }).join('')}</svg>
    <div class="pl-leg"><span><i style="background:#2BB673"></i>Até 10h</span><span><i style="background:#E2B93B"></i>De 10h a 12h</span><span><i style="background:#EB5757"></i>Acima de 12h</span></div>`;
}
function jcGrafMot(js) {
  const g = {}; js.filter(j => !j.curto).forEach(j => { const x = (g[j.nome] ||= { nome: j.nome, n: 0, s: 0, max: 0, a12: 0 }); x.n++; x.s += j.trab; x.max = Math.max(x.max, j.trab); if (j.trab > 12) x.a12++; });
  const L = Object.values(g).sort((a, b) => b.max - a.max).slice(0, 14); if (!L.length) return '<div style="color:#9FB8AE;padding:8px">Sem jornadas no período.</div>';
  const W = 800, lh = 26, top = 22, H = top + L.length * lh + 8, x0 = 200, xMax = Math.max(14, ...L.map(x => x.max)), sx = h => x0 + h / xMax * (W - x0 - 250);
  const ref = h => `<line x1="${sx(h)}" x2="${sx(h)}" y1="${top - 6}" y2="${H - 6}" stroke="${h === 12 ? '#EB5757' : '#E2B93B'}" stroke-dasharray="4 4" stroke-width="1.4"></line><text x="${sx(h)}" y="${top - 9}" font-size="11" fill="${h === 12 ? '#EB5757' : '#E2B93B'}" text-anchor="middle">${h}h</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${ref(10)}${ref(12)}${L.map((x, i) => { const y = top + i * lh, m = x.s / x.n, cor = x.max > 12 ? '#EB5757' : x.max > 10 ? '#E2B93B' : '#2BB673';
    return `<text x="${x0 - 10}" y="${y + 15}" font-size="12.5" fill="#EAF2EE" text-anchor="end">${esc(x.nome.length > 26 ? x.nome.slice(0, 25) + '…' : x.nome)}</text>
      <rect x="${x0}" y="${y + 4}" width="${Math.max(2, sx(x.max) - x0)}" height="16" fill="${cor}" opacity=".35" rx="3"></rect><rect x="${x0}" y="${y + 4}" width="${Math.max(2, sx(m) - x0)}" height="16" fill="${cor}" rx="3"></rect>
      <text x="${sx(x.max) + 8}" y="${y + 16}" font-size="12" fill="#fff"><tspan font-weight="700">${jcH(x.max)}</tspan><tspan fill="#9FB8AE"> maior · ${jcH(m)} média · ${x.n} jorn.</tspan></text>`; }).join('')}</svg>
    <div class="pl-leg"><span><i style="background:#9FB8AE"></i>Barra cheia = jornada média · barra clara = maior jornada</span></div>`;
}

rota('/operacao/jornadas/creare', async tela => {
  if (typeof plCss !== 'undefined' && !document.getElementById('pl-css')) document.head.insertAdjacentHTML('beforeend', plCss);
  document.body.classList.add('pl-largo'); vgCardsCss();
  if (!document.getElementById('jc-css')) document.head.insertAdjacentHTML('beforeend', `<style id="jc-css">
    @keyframes jcPisca{0%,100%{background:#FDE7E7}50%{background:#fff}} tr.jc-pend>td{animation:jcPisca 1s steps(1) infinite}
    .jc-faixa{margin:0 0 12px;padding:10px 14px;border-radius:10px;color:#fff;font-weight:700;letter-spacing:.3px;animation:moPisca 1s steps(1) infinite;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
    .jc-t{width:100%;border-collapse:collapse;font-size:13px;color:#EAF2EE;margin-top:8px}.jc-t thead tr,.jc-t th{background:transparent!important}.jc-t th{color:#DDA936;font-size:11px;text-align:left;padding:5px;letter-spacing:.5px}.jc-t td{padding:6px 5px;border-top:1px solid rgba(255,255,255,.1);vertical-align:top}</style>`);
  const P = estado.params, hoje = hojeISO(), rhC = /^#\/rh\//.test(location.hash), c21 = +hoje.slice(8) >= 21 ? hoje.slice(0, 8) + '21' : somaDias(hoje.slice(0, 8) + '01', -1).slice(0, 8) + '21',
    ini = P.get('de') || P.get('ini') || (rhC ? c21 : somaDias(hoje, -6)), fim = P.get('ate') || P.get('fim') || hoje, mot = P.get('mot') || '', soAl = P.get('alertas') === '1';
  const ed = tem('administrador', 'operacao');
  // dentro do RH (Controle de jornada) a tela fica no RH: sem as abas dos painéis e sem levar para outro menu
  const RH = /^#\/rh\//.test(location.hash), base = RH ? '#/rh/controle-jornada?aba=creare&' : '#/operacao/jornadas/creare?';
  let D, cols;
  try { [D, cols] = await Promise.all([jcCarregar(ini, fim), api.listar('v_colaboradores_basico', 'select=id,nome,cargo&order=nome').catch(() => [])]); } catch (err) { falha(err); return; }
  if (D == null) { tela.innerHTML = '<div class="cartao vazio">Sem permissão para ver o controle de jornada.</div>'; return; }
  const { js: todas, trats } = D, pend = jcPendentes(todas, trats), a12 = todas.filter(j => !j.curto && j.trab > JC.LIMITE_H);
  const mapa = new Map(cols.map(c => [jcNorm(c.nome), c]));
  const nomes = [...new Set(todas.map(j => j.nome))].sort((a, b) => a.localeCompare(b));
  const semCad = nomes.filter(n => !mapa.has(jcNorm(n)));
  const ls = todas.filter(j => (!mot || j.nome === mot) && (!soAl || j.al.length));
  const reais = todas.filter(j => !j.curto), conta = tx => reais.filter(j => j.al.some(a => a[1].includes(tx))).length;
  const media = reais.length ? reais.reduce((s, j) => s + j.trab, 0) / reais.length : 0, a10 = reais.filter(j => j.trab > 10).length;
  const card = (cor, ic, t, n, sub) => `<div class="pl-c vg-card" style="--cor:${cor}"><h3>${VG_IC[ic] || PL_IC[ic] || ''}<span>${t}</span></h3><div class="pl-n">${n}</div><div class="pl-pct" style="text-transform:none;letter-spacing:.2px">${sub}</div></div>`;
  const barra = j => { const tot = Object.values(j.t).reduce((a, b) => a + b, 0) || 1;
    return `<div style="display:flex;height:8px;border-radius:4px;overflow:hidden;min-width:120px;background:#eef0f1">${Object.entries(j.t).filter(([, v]) => v > 0)
      .map(([k, v]) => `<i title="${JC.NOME[k]}: ${jcH(v)}" style="width:${(v / tot * 100).toFixed(1)}%;background:${JC.COR[k]}"></i>`).join('')}</div>`; };
  const corAl = { crit: 'vermelho', alto: 'amarelo', medio: '' };
  const tratTxt = t => t ? `<b>${esc(t.acao)}</b>${t.acao_detalhe ? ' · ' + esc(t.acao_detalhe) : ''}<div class="muted">${esc(t.justificativa)}</div><div class="muted" style="font-size:11px">justificado em ${jcHora(t.alterado_em || t.criado_em)}</div>` : '';
  const nomeArq = `Controle de jornada ${dataBR(ini).replace(/\//g, '-')} a ${dataBR(fim).replace(/\//g, '-')}`;
  tela.innerHTML = `<div class="pl-wrap">
    <div class="topo"><div><h1>Controle de jornada</h1><p class="sub">Montado dos apontamentos dos motoristas no Creare. Jornada acima de 12h exige justificativa e ação tomada da torre.</p></div>
      <div class="acoes"><button class="btn" data-jexp="png">Imagem (PNG)</button><button class="btn" data-jexp="pdf">PDF</button>${RH ? '' : '<a class="btn" href="#/operacao/jornadas/km">Km por motorista</a><a class="btn" href="#/operacao/jornadas">Registro manual</a>'}</div></div>
    <form class="filtros pl-barra" id="jc-f"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fim}"></label>
      <select name="mot"><option value="">Todos os motoristas</option>${nomes.map(n => `<option ${n === mot ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" name="alertas" ${soAl ? 'checked' : ''}> Só com alerta</label><button class="btn prim">Ver</button>
      <button type="button" class="btn" data-per="1">Ontem</button><button type="button" class="btn" data-per="7">Últimos 7 dias</button></form>
    ${RH ? (typeof rhJornadaAbas === 'function' ? rhJornadaAbas('creare') : '') : typeof plAbas === 'function' ? plAbas('jornada') : ''}
    ${pend.length ? `<div class="jc-faixa">⚠ ${pend.length === 1 ? '1 jornada acima de 12h sem justificativa' : pend.length + ' jornadas acima de 12h sem justificativa'} da torre: ${pend.map(j => `${esc(j.nome)} (${jcH(j.trab)})`).join(' · ')}${ed ? ' — clique em "Justificar" na tabela.' : ''} Os painéis só podem ser exportados depois das justificativas.</div>` : ''}
    <div id="jc-exp"><div class="pl-painel">
      <div class="pl-topo" style="margin-bottom:14px"><img src="logo.png" alt="Verbo"><div class="pl-tit"><h1>CONTROLE DE <b>JORNADA</b></h1><p>CREARE · APONTAMENTOS DOS MOTORISTAS</p></div><div class="pl-hora"><small>PERÍODO</small>${dataBR(ini)} a ${dataBR(fim)}</div></div>
      <div class="pl-l4" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        ${card('#56A8E8', 'relogio', 'Jornadas', reais.length, `${nomes.length} motoristas · média ${jcH(media)}`)}
        ${card('#EB5757', 'alerta', 'Acima de 12h', a12.length, a12.length ? `${a12.filter(j => jcTrat(j, trats)).length} justificada(s) · ${pend.length} pendente(s)` : 'nenhuma no período')}
        ${card('#E2B93B', 'ampulheta', 'Acima de 10h', a10, 'limite de 8h + 2h extras')}
        ${card('#F2994A', 'lua', 'Interjornada abaixo de 11h', conta('Interjornada'), 'descanso entre jornadas')}
        ${card('#C5A3FF', 'volante', 'Direção sem pausa', conta('direção sem pausa'), 'mais de 5h30 sem 30 min de pausa')}</div>
      <div class="pl-grade" style="margin-top:14px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
        <div class="pl-c" style="--cor:#DDA936"><h3>${PL_IC.alerta}Jornadas por dia</h3>${jcGrafDias(todas, ini, fim)}</div>
        <div class="pl-c" style="--cor:#56A8E8"><h3>${PL_IC.pessoa}Jornada por motorista</h3>${jcGrafMot(todas)}</div></div>
      <div class="pl-c" style="--cor:#EB5757;margin-top:14px"><h3>${PL_IC.alerta}Jornadas acima de 12h · justificativa e ação da torre</h3>
        ${a12.length ? `<table class="jc-t"><thead><tr><th>MOTORISTA</th><th>FROTA</th><th>INÍCIO</th><th>FIM</th><th>JORNADA</th><th>AÇÃO TOMADA E JUSTIFICATIVA</th></tr></thead><tbody>
          ${a12.map(j => { const t = jcTrat(j, trats); return `<tr><td><b>${esc(j.nome)}</b></td><td>${esc(j.frotas.join(', '))}</td><td>${jcHora(j.ini)}</td><td>${j.aberta ? 'em andamento' : jcHora(j.fim)}</td><td><b>${jcH(j.trab)}</b></td>
            <td>${t ? `${esc(t.acao)}${t.acao_detalhe ? ' · ' + esc(t.acao_detalhe) : ''}<div style="color:#9FB8AE">${esc(t.justificativa)}</div>` : jcExige(j) ? '<span style="color:#F2994A;font-weight:700">Sem justificativa da torre</span>' : '<span style="color:#9FB8AE">antes de 28/11 (não exige)</span>'}</td></tr>`; }).join('')}</tbody></table>`
          : '<div style="color:#9FB8AE;padding:8px 0">Nenhuma jornada acima de 12h no período.</div>'}</div>
    </div></div>
    ${semCad.length ? `<div class="cartao" style="border-left:4px solid #E2B93B;margin-top:12px"><b>${semCad.length} de ${nomes.length} nomes do Creare não batem com o cadastro de colaboradores</b>
      <p class="muted" style="margin:4px 0 0">${semCad.map(esc).join(' · ')}</p><p class="muted" style="margin:4px 0 0">Corrija o nome no cadastro do colaborador ou no Creare para ficarem iguais; a jornada continua aparecendo aqui pelo nome do Creare.</p></div>` : ''}
    <div class="cartao" style="margin-top:12px"><h2>Jornadas do período</h2>${ls.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Motorista</th><th>Frota</th><th>Início</th><th>Fim</th>
      <th class="num">Jornada</th><th class="num">Direção</th><th class="num">Espera</th><th class="num">Refeição</th><th class="num">Interjornada</th><th>Composição</th><th>Alertas</th><th>Tratativa da torre</th></tr></thead><tbody>
      ${ls.map((j, k) => { const t = jcExige(j) ? jcTrat(j, trats) : null, pe = jcExige(j) && !t;
        return `<tr data-j="${k}" class="${pe ? 'jc-pend' : ''}" style="cursor:pointer"><td><b>${esc(j.nome)}</b>${mapa.has(jcNorm(j.nome)) ? '' : ' <span class="tag amarelo" title="Nome não encontrado no cadastro">sem cadastro</span>'}</td>
        <td>${esc(j.frotas.join(', '))}</td><td class="nowrap">${jcHora(j.ini)}</td><td class="nowrap">${j.aberta ? '<span class="tag azul">em andamento</span>' : jcHora(j.fim)}</td>
        <td class="num"><b>${jcH(j.trab)}</b></td><td class="num">${jcH(j.t.direcao)}</td><td class="num">${jcH(j.t.espera)}</td><td class="num">${jcH(j.t.refeicao)}</td>
        <td class="num">${j.inter == null ? '—' : jcH(j.inter)}</td><td>${barra(j)}</td>
        <td>${j.al.length ? j.al.map(a => `<span class="tag ${corAl[a[0]]}" style="margin:1px">${esc(a[1])}</span>`).join(' ') : '<span class="tag verde">ok</span>'}</td>
        <td style="min-width:200px">${!jcExige(j) ? '<span class="muted">—</span>' : t ? `${tratTxt(t)}${ed ? `<div><button type="button" class="btn peq" data-jt="${k}">Corrigir</button></div>` : ''}`
          : ed ? `<button type="button" class="btn peq prim mo-pisca" data-jt="${k}">Justificar</button>` : '<span class="tag vermelho">Falta justificativa da torre</span>'}</td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="vazio">Nenhuma jornada no período.</div>'}</div>
    <div class="cartao"><h2>Como é calculado</h2><ul class="muted" style="margin:0;padding-left:18px;line-height:1.55">
      <li>A jornada é marcada pelos apontamentos obrigatórios do motorista: <b>Início de turno</b>, <b>Refeição</b> e <b>Fim de turno</b>. Sem o fim apontado, a jornada fica aberta até o próximo início e aparece o alerta "Fim de turno não apontado"; apontamento sem início aberto gera "Início de turno não apontado".</li>
      <li><b>Jornada</b> = do início ao fim do turno, menos a refeição. Tempo de espera (filas, aguardando) conta como jornada. A frota é a da data do apontamento (Frotas × placas).</li>
      <li>Alertas: jornada acima de 10h (8h + 2h extras) ou de 12h; interjornada abaixo de 11h; mais de 5h30 de direção sem pausa de 30 min; refeição abaixo de 1h em jornada acima de 6h; períodos sem apontamento.</li>
      <li><b>Acima de 12h</b>: a torre registra o que aconteceu e a ação tomada. Enquanto faltar, a linha pisca, o sistema apita e os painéis não podem ser exportados.</li>
      <li>Referências: Lei 13.103/2015 e CLT art. 235-C. Confirmar com o jurídico, inclusive o que o acordo coletivo permite.</li></ul>
      <p class="muted" style="margin-top:8px">${Object.entries(JC.COR).map(([k, c]) => `<span style="white-space:nowrap;margin-right:10px"><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c};margin-right:4px"></i>${JC.NOME[k]}</span>`).join('')}</p></div></div>`;
  if (pend.length && (typeof torreSomOk !== 'function' || torreSomOk()) && typeof moBip === 'function') moBip();
  const f = $('#jc-f', tela), ir = d => { location.hash = base + new URLSearchParams({ de: d.de, ate: d.ate, ...(d.mot ? { mot: d.mot } : {}), ...(d.alertas ? { alertas: '1' } : {}) }); };
  f.onsubmit = e => { e.preventDefault(); ir(formDados(f)); };
  $$('[data-per]', tela).forEach(b => b.onclick = () => { const n = +b.dataset.per; ir({ ...formDados(f), de: somaDias(hoje, -n + (n === 1 ? 0 : 1)), ate: n === 1 ? somaDias(hoje, -1) : hoje }); });
  $$('[data-jt]', tela).forEach(b => b.onclick = async e => { e.stopPropagation(); const j = ls[+b.dataset.jt]; if (await jcJustificar(j, jcTrat(j, trats))) navegar(); });
  const imagem = async (bloquear = true) => {
    if (bloquear && pend.length) throw new Error(`Controle de jornada: ${pend.length} jornada(s) acima de 12h sem justificativa da torre no período. Justifique antes de exportar.`);
    if (!window.html2canvas) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    return html2canvas($('#jc-exp'), { scale: 2, useCORS: true, backgroundColor: '#F3F5F4', logging: false, windowWidth: 1700, width: 1600,
      onclone: d => { const el = d.getElementById('jc-exp'); if (!el) return; el.style.width = '1600px'; el.style.padding = '16px';
        el.querySelectorAll('svg[viewBox]').forEach(sv => { const [, , w, h] = sv.getAttribute('viewBox').split(' ').map(Number); if (w <= 300) return; const ww = sv.closest('.pl-grade') ? 740 : 1520;
          sv.setAttribute('width', ww); sv.setAttribute('height', Math.round(ww * h / w)); sv.style.width = ww + 'px'; sv.style.height = Math.round(ww * h / w) + 'px'; }); } }); };
  window.PL_CAP = { k: 'jornada', nome: nomeArq, imagem, pendentes: pend.length };
  $$('[data-jexp]', tela).forEach(b => b.onclick = () => ocupado(b, async () => { try { const cv = await imagem();
    if (b.dataset.jexp === 'png') cv.toBlob(bl => baixarArquivo(bl, nomeArq + '.png'), 'image/png');
    else { await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); const pdf = new jspdf.jsPDF({ orientation: 'portrait', unit: 'px', format: [cv.width, cv.height] }); pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, cv.width, cv.height); pdf.save(nomeArq + '.pdf'); }
  } catch (err) { falha(err); } }));
  $$('[data-j]', tela).forEach(tr => tr.onclick = () => { const j = ls[+tr.dataset.j];
    modal(`<div><h2>${esc(j.nome)} · ${jcHora(j.ini)} → ${j.aberta ? 'em andamento' : jcHora(j.fim)}</h2>
      <p class="muted">Jornada ${jcH(j.trab)} · direção ${jcH(j.t.direcao)} · espera ${jcH(j.t.espera)} · trabalho ${jcH(j.t.trabalho)} · refeição ${jcH(j.t.refeicao)} · descanso ${jcH(j.t.descanso)}${j.t.sem ? ' · sem apontamento ' + jcH(j.t.sem) : ''}</p>
      <div class="tabela-wrap" style="max-height:60vh;overflow:auto"><table class="tabela compacta"><thead><tr><th>Início</th><th>Fim</th><th class="num">Tempo</th><th>Apontamento</th><th>Frota</th></tr></thead><tbody>
      ${j.ev.map(e => `<tr><td class="nowrap">${jcHora(e.i)}</td><td class="nowrap">${jcHora(e.f)}</td><td class="num">${jcH((e.f - e.i) / 36e5)}</td>
        <td><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${JC.COR[e.g]};margin-right:5px"></i>${esc(e.msg || e.cat)} <span class="muted">${e.cod}</span></td><td>${esc(e.frota)}</td></tr>`).join('')}
      </tbody></table></div><div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`); });
});
