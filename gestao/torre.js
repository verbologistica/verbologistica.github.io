// Verbo Gestão — Torre: ordem e exportação de todos os painéis, alerta (pisca e apita) do que espera justificativa da torre,
// e bloqueio da exportação dos painéis enquanto houver justificativa pendente.
'use strict';

// ---------- painéis da torre: todos exportáveis, na ordem pedida ----------
if (typeof PL_HUB !== 'undefined') {
  const ord = ['seguranca', 'jornada', 'logistico', 'viagens', 'consumo', 'operacional'];
  const por = (k, t, h) => { const x = PL_HUB.find(z => z[0] === k); if (x) { x[1] = t; x[2] = h; } else PL_HUB.push([k, t, h, 1]); };
  por('jornada', 'Controle de jornada', '#/operacao/jornadas/creare');
  por('consumo', 'Consumo de diesel', '#/operacao/consumo');
  PL_HUB.forEach(h => { if (ord.includes(h[0])) h[3] = 1; });
  // Cavalos e Carretas não entram nos painéis (pedido da Ana, 28/11)
  const novo = PL_HUB.filter(h => !['dm', 'cavalos', 'carretas'].includes(h[0])).sort((a, b) => (ord.indexOf(a[0]) + 1 || 99) - (ord.indexOf(b[0]) + 1 || 99));
  PL_HUB.splice(0, PL_HUB.length, ...novo);
}

// ---------- Cavalos e Carretas: endereço próprio (a exportação acrescenta ?de=&ate=) e imagem para exportar ----------
if (ROTAS['/operacao/painel']) {
  const base = ROTAS['/operacao/painel'];
  const cap = aba => {
    const nome = `Painel ${aba} ${hojeISO()}`;
    const imagem = async () => { if (!window.html2canvas) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      const el = $('#tela .pl-wrap'); el.id = 'tr-comp-exp';
      return html2canvas(el, { scale: 2, useCORS: true, backgroundColor: '#F3F5F4', logging: false, windowWidth: 1700, width: 1600,
        onclone: d => { const c = d.getElementById('tr-comp-exp'); if (!c) return; c.style.width = '1600px'; c.style.padding = '16px';
          c.querySelectorAll('.topo .acoes, .pl-hub, form, .pl-barra, button, #pl-copiar').forEach(x => x.remove());
          c.querySelectorAll('table').forEach(t => { const th = t.querySelectorAll('thead th'); if (th.length && !th[th.length - 1].textContent.trim()) { th[th.length - 1].remove(); t.querySelectorAll('tbody tr').forEach(tr => tr.lastElementChild?.remove()); } }); } }); };
    window.PL_CAP = { k: aba, nome, imagem };
  };
  rota('/operacao/painel', async tela => { await base(tela); const a = estado.params.get('aba'); if (a === 'cavalos' || a === 'carretas') cap(a); });
  ['cavalos', 'carretas'].forEach(a => rota('/operacao/painel/' + a, tela => { estado.params.set('aba', a); return ROTAS['/operacao/painel'](tela); }));
}

// ---------- o que espera justificativa da torre: parada sem apontamento, jornada acima de 12h e alerta de segurança validado pelo Creare ----------
const TORRE_SEG_DIAS = 7, TORRE_EVID = 'Evidência da tratativa da torre';
const TORRE_SEG_ACOES = ['Contato com o motorista e orientação', 'Motorista parado para descanso', 'Advertência encaminhada ao RH/DP', 'Treinamento / reciclagem agendado', 'Ajuste de rota ou de escala', 'Outra ação'];
const TORRE_SEG_TIPO = { velocidade: 'Excesso de velocidade', conducao_continua: 'Condução sem pausa', motor_ligado: 'Parado com motor ligado' };
const TORRE_DESDE = new Date('2026-11-28T00:00:00-03:00').toISOString();   // alertas e bloqueio valem de 28/11/2026 em diante
if (!document.getElementById('tf-css')) document.head.insertAdjacentHTML('beforeend', '<style id="tf-css">@keyframes tfVerde{0%,100%{background:#1B7F3B;color:#fff}50%{background:#F6C343;color:#1F1606}}@keyframes tfRoxo{0%,100%{background:#5B2A86;color:#fff}50%{background:#F6C343;color:#1F1606}}</style>');
const TORRE_TELE_DESDE = new Date('2026-12-10T00:00:00-03:00').toISOString();   // alerta da telemetria conta a partir de 10/12/2026 (Ana); antes disso só histórico
const torreValidado = e => /^v[aá]lido/i.test(e.acao || '');
// sirene curta de SOS para alerta da telemetria (Ana, 10/12/2026)
function torreSirene() { try { if (typeof _moAudio === 'undefined' || !_moAudio) return; const a = _moAudio; a.resume?.(); const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = 'sawtooth'; g.gain.value = 0.07; o.connect(g); g.connect(a.destination);
  [0, 0.6].forEach(d => { o.frequency.setValueAtTime(650, t + d); o.frequency.linearRampToValueAtTime(1500, t + d + 0.3); o.frequency.linearRampToValueAtTime(650, t + d + 0.6); });
  o.start(t); o.stop(t + 1.2); } catch (e) { } }
async function torreSegPendentes(desde) {
  if (desde < TORRE_DESDE) desde = TORRE_DESDE;
  // todos os alertas da telemetria do Creare, com ou sem tratativa do Creare (só saem os que o Creare marcou como inválidos) — Ana, 10/12/2026
  const ev = (await api.listar('seguranca_eventos', `fonte=eq.creare&inicio=gte.${desde}&order=inicio.desc&limit=2000&select=*,eq:equipamentos(codigo_frota)`).catch(() => [])).filter(e => !/^inv/i.test(e.acao || ''));
  if (!ev.length) return { ev: [], tr: [] };
  const tr = await api.listar('seguranca_tratativas', `evento_id=in.(${ev.map(e => e.id).join(',')})`).catch(() => []);
  return { ev, tr };
}
async function torrePendencias() {
  const h0 = new Date(); h0.setHours(0, 0, 0, 0);
  const [sa, jd, sg] = await Promise.all([
    api.rpc('apontamentos_sem_registro', { p_ini: h0.toISOString(), p_fim: new Date().toISOString() }).catch(() => []),
    typeof jcCarregar === 'function' ? jcCarregar(somaDias(hojeISO(), -2), hojeISO()).catch(() => null) : null,
    torreSegPendentes(new Date(Date.now() - TORRE_SEG_DIAS * 864e5).toISOString())]);
  const saP = (sa || []).filter(x => x.exige !== false && ['em_aberto', 'pendente'].includes(x.situacao));
  const jor = jd ? jcPendentes(jd.js, jd.trats) : [];
  const seg = sg.ev.filter(e => e.inicio >= TORRE_TELE_DESDE && !sg.tr.some(t => t.evento_id === e.id)), segV = seg.filter(torreValidado);
  // bloqueio da exportação: tempo sem apontamento, jornada e alerta validado pelo Creare; o alerta sem tratativa do Creare avisa mas não bloqueia
  return { saP, jor, seg, segV, total: saP.length + jor.length + segV.length, todos: saP.length + jor.length + seg.length, em: Date.now() };
}
let _torreP = null, _torreMudo = 0, _torreResp = null;
if (!document.getElementById('tf-css2')) document.head.insertAdjacentHTML('beforeend', '<style id="tf-css2">#torre-alerta.discreto{left:auto!important;right:12px;bottom:12px;border-radius:999px;padding:4px 6px;background:#5B2A86;box-shadow:0 2px 8px rgba(0,0,0,.25)}#torre-alerta.discreto a{border:none;background:none;font-weight:700;color:#fff!important;font-size:14px;padding:2px 8px;text-shadow:0 1px 1px rgba(0,0,0,.35)}#torre-alerta.discreto{color:#fff}</style>');
// pausar som 10 min (Ana, 01/12/2026): guardado neste navegador, vale para todos os alertas da operação; o aviso continua na tela
try { _torreMudo = Number(localStorage.getItem('vg-torre-mudo')) || 0; } catch (e) { }
function torreSomOk() { return Date.now() >= _torreMudo; }
const torreHora = ms => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const torreMudoTxt = () => torreSomOk() ? '🔕 Pausar som 10 min' : '🔇 Som pausado até ' + torreHora(_torreMudo) + ' · reativar';
async function torreChecar() {
  if (!estado.usuario || !tem('administrador', 'operacao')) return;
  try { _torreP = await torrePendencias(); } catch (e) { return; }
  let el = document.getElementById('torre-alerta');
  if (!_torreP.todos) { el?.remove(); torrePos(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'torre-alerta'; document.body.append(el);
    document.head.insertAdjacentHTML('beforeend', `<style>#torre-alerta{position:fixed;left:0;right:0;bottom:0;z-index:90;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 10px;background:#252E35;box-shadow:0 -4px 14px rgba(0,0,0,.25)}
      #torre-alerta .tf{padding:4px 10px;border-radius:8px;font-weight:700;font-size:13px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;animation:1s steps(1) infinite}
      #torre-alerta .tf-sa{animation-name:tfVerde}#torre-alerta .tf-tl{animation-name:tfRoxo}#torre-alerta .tf-jo{animation-name:moPisca}
      @keyframes tfVerde{0%,100%{background:#1B7F3B;color:#fff}50%{background:#F6C343;color:#1F1606}}
      @keyframes tfRoxo{0%,100%{background:#5B2A86;color:#fff}50%{background:#F6C343;color:#1F1606}}
      #torre-alerta a{color:inherit;background:rgba(0,0,0,.18);border:1px solid currentColor;border-radius:6px;padding:1px 8px;text-decoration:none;font-size:12px}
      #torre-alerta button{background:rgba(255,255,255,.12);color:#fff;border:1px solid rgba(255,255,255,.5);border-radius:6px;padding:1px 8px;font-weight:600;font-size:12px;cursor:pointer}</style>`); }
  const { saP, jor, seg, segV } = _torreP;
  // só quem é responsável pela tratativa (configuração "torre_responsaveis") vê a faixa piscando e ouve o som; os demais com acesso veem um selo discreto (Ana, 10/12/2026)
  if (_torreResp === null) { try { _torreResp = await api.rpc('torre_sou_responsavel'); } catch (e) { _torreResp = true; } }
  if (!_torreResp) { el.className = 'discreto'; el.style.left = '';
    el.innerHTML = `<a href="#/operacao/pendencias" title="Pendências da torre. Você tem acesso, mas não é responsável pela tratativa.">🛰 Torre: ${seg.length + jor.length + saP.length} pendência(s)</a>`; torrePos(); return; }
  el.className = '';
  const faixa = (cls, txt, href, extra = '') => `<div class="tf ${cls}"><span>${txt}</span><a href="${href}">Ver</a>${extra}</div>`;
  el.innerHTML = [
    seg.length && faixa('tf-tl', `🚨 Telemetria: ${seg.length} alerta(s) sem tratativa${segV.length ? ` (${segV.length} validado(s) pelo Creare)` : ''}`, '#/operacao/seguranca/tratativas'),
    jor.length && faixa('tf-jo', `⚠ ${jor.length} jornada(s) acima de 12h`, '#/operacao/pendencias'),
    saP.length && faixa('tf-sa', `⏱ ${saP.length} tempo(s) sem apontamento`, '#/operacao/pendencias')].filter(Boolean).join('')
    + `<span style="color:#fff;font-size:12px;margin-left:auto" title="${_torreP.total ? 'Os painéis só podem ser exportados depois das justificativas.' : 'Alerta sem tratativa do Creare não bloqueia a exportação.'}">${_torreP.total ? '🔒 exportação bloqueada' : ''}</span><button type="button" id="torre-mudo">${torreMudoTxt()}</button>`;
  torrePos();
  $('#torre-mudo').onclick = ev => { ev.preventDefault(); ev.stopPropagation(); _torreMudo = torreSomOk() ? Date.now() + 10 * 6e4 : 0;
    try { localStorage.setItem('vg-torre-mudo', String(_torreMudo)); } catch (e) { } $('#torre-mudo').textContent = torreMudoTxt(); };
  if (torreSomOk()) { if (seg.length) torreSirene(); else if (typeof moBip === 'function') moBip(); }
}
// a faixa fica só sobre a área de conteúdo (não cobre o menu) e o conteúdo ganha espaço embaixo para nada ficar escondido
function torrePos() { const el = document.getElementById('torre-alerta'), m = document.querySelector('main.conteudo'), nav = document.querySelector('nav.lateral');
  if (!el || el.classList.contains('discreto')) { if (m) m.style.paddingBottom = ''; if (nav) nav.style.paddingBottom = ''; return; }
  if (m) el.style.left = Math.max(0, Math.round(m.getBoundingClientRect().left)) + 'px';
  const h = el.offsetHeight + 16; if (m) m.style.paddingBottom = h + 'px'; }
window.addEventListener('resize', torrePos); window.addEventListener('hashchange', () => setTimeout(torrePos, 80));
setInterval(torreChecar, 60000); setTimeout(torreChecar, 9000);

// ---------- tratativa da torre nos alertas de segurança validados pelo Creare (com evidência em anexo) ----------
async function torreSegTratar(e, t) {
  const ac = t?.acao || '';
  const r = await modal(`<form><h2>Tratativa da torre · ${esc(TORRE_SEG_TIPO[e.tipo] || e.tipo)}</h2>
    <p class="muted"><b>${esc(e.eq?.codigo_frota || e.placa || '')}</b> · ${esc(e.motorista || '')} · ${dataHoraBR(e.inicio)}${e.valor ? ` · ${esc(e.valor)}${e.tipo === 'velocidade' ? ' km/h' : ''}` : ''}${e.limite ? ` (limite ${esc(e.limite)})` : ''}${torreValidado(e) ? ' · validado no Creare por ' + esc(e.acao_por || '—') : ' · <b>sem tratativa do Creare</b>'}</p>
    <div class="form"><label class="campo largo">Ação tomada *<select name="acao" required><option value="">Selecione…</option>${TORRE_SEG_ACOES.map(a => `<option ${a === ac ? 'selected' : ''}>${a}</option>`).join('')}${ac && !TORRE_SEG_ACOES.includes(ac) ? `<option selected>${esc(ac)}</option>` : ''}</select></label>
      <label class="campo largo">Tratativa (o que foi feito e o retorno do motorista) *<textarea name="trat" rows="3" required minlength="5">${esc(t?.tratativa || '')}</textarea></label>
      <label class="campo largo">Evidência${torreValidado(e) ? ' *' : ' (recomendada)'}${t ? ' (já anexada; anexe outra se quiser)' : ''}<input type="file" name="arquivos" multiple ${t || !torreValidado(e) ? '' : 'required'} accept="image/*,audio/*,video/*,.pdf"></label>
      <p class="muted largo" style="margin:0">Foto, áudio, vídeo, print da conversa com o motorista ou documento assinado. Medidas disciplinares seguem o RH/DP e o jurídico.</p></div>
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar tratativa</button></div></form>`);
  if (!r) return false;
  try {
    if (r.arquivos?.length) await anexar('seg_evento', e.id, r.arquivos, TORRE_EVID);
    await api.rpc('seguranca_tratar', { p_evento: e.id, p_acao: r.acao, p_tratativa: r.trat });
    aviso('Tratativa registrada.'); return true;
  } catch (err) { falha(err); return false; }
}
rota('/operacao/seguranca/tratativas', async tela => {
  const P = estado.params, hoje = hojeISO(), ini = P.get('de') || somaDias(hoje, -29), fim = P.get('ate') || hoje, ed = tem('administrador', 'operacao');
  let sg; try { sg = await torreSegPendentes(new Date(ini + 'T00:00:00-03:00').toISOString()); } catch (err) { falha(err); return; }
  const ev = sg.ev.filter(e => e.inicio <= new Date(fim + 'T23:59:59-03:00').toISOString()), trat = id => sg.tr.find(t => t.evento_id === id), pend = ev.filter(e => !trat(e.id));
  const anx = ev.length ? await api.listar('anexos', `entidade=eq.seg_evento&cancelado_em=is.null&descricao=eq.${encodeURIComponent(TORRE_EVID)}&entidade_id=in.(${ev.map(e => e.id).join(',')})&select=entidade_id,nome_original,caminho_arquivo`).catch(() => []) : [];
  tela.innerHTML = `<div class="topo"><div><h1>Tratativas de segurança da torre</h1><p class="sub">Alertas da telemetria do Creare de 28/11/2026 em diante, com ou sem tratativa do Creare (os marcados como inválidos pelo Creare não entram). A torre registra a ação tomada; no alerta validado pelo Creare a evidência é obrigatória e, enquanto faltar, os painéis não exportam.</p></div>
      <div class="acoes"><a class="btn" href="#/operacao/seguranca">Painel de segurança</a></div></div>
    <form class="filtros cartao" id="st-f"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fim}"></label><button class="btn prim">Ver</button></form>
    ${pend.length ? `<div class="jc-faixa" style="margin:12px 0;padding:10px 14px;border-radius:10px;font-weight:700;animation:tfRoxo 1s steps(1) inf;color:#fffinite">⚠ ${pend.length} alerta(s) sem tratativa da torre</div>` : ''}
    <div class="cartao">${ev.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data e hora</th><th>Alerta</th><th>Frota</th><th>Motorista</th><th>Detalhe</th><th>Creare</th><th>Tratativa da torre</th><th>Evidência</th></tr></thead><tbody>
      ${ev.map((e, k) => { const t = trat(e.id), as = anx.filter(a => a.entidade_id === e.id);
        return `<tr${t ? '' : ' class="jc-pend"'}><td class="nowrap">${dataHoraBR(e.inicio)}</td><td><b>${esc(TORRE_SEG_TIPO[e.tipo] || e.tipo)}</b></td><td>${esc(e.eq?.codigo_frota || e.placa || '')}</td><td>${esc(e.motorista || '')}</td>
          <td>${e.valor ? esc(e.valor) + (e.tipo === 'velocidade' ? ' km/h' : '') : ''}${e.limite ? ` <span class="muted">limite ${esc(e.limite)}</span>` : ''}${e.local ? `<div class="muted">${esc(e.local)}</div>` : ''}</td><td>${torreValidado(e) ? 'Validado' + (e.acao_por ? ' por ' + esc(e.acao_por) : '') : '<span class="tag amarelo">sem tratativa do Creare</span>'}</td>
          <td style="min-width:220px">${t ? `<b>${esc(t.acao)}</b><div class="muted">${esc(t.tratativa)}</div><div class="muted" style="font-size:11px">registrada em ${dataHoraBR(t.alterado_em || t.criado_em)}</div>${ed ? `<button type="button" class="btn peq" data-st="${k}">Corrigir</button>` : ''}`
            : ed ? `<button type="button" class="btn peq prim mo-pisca" data-st="${k}">Registrar tratativa</button>` : '<span class="tag vermelho">Sem tratativa</span>'}</td>
          <td>${as.map(a => `<span class="anexo" data-arquivo="${esc(a.caminho_arquivo)}">📎 ${esc(a.nome_original || 'arquivo')}</span>`).join(' ') || '<span class="muted">—</span>'}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<div class="vazio">Nenhum alerta da telemetria no período.</div>'}</div>`;
  if (!document.getElementById('jc-css') && !document.getElementById('jc-css-st')) document.head.insertAdjacentHTML('beforeend', '<style id="jc-css-st">@keyframes jcPisca{0%,100%{background:#FDE7E7}50%{background:#fff}} tr.jc-pend>td{animation:jcPisca 1s steps(1) infinite}</style>');
  $('#st-f').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/operacao/seguranca/tratativas?' + new URLSearchParams({ de: d.de, ate: d.ate }); };
  $$('[data-st]', tela).forEach(b => b.onclick = async () => { const e = ev[+b.dataset.st]; if (await torreSegTratar(e, trat(e.id))) navegar(); });
  if (pend.length && torreSomOk()) torreSirene();
});
// no painel de Segurança: faixa piscando com os alertas validados sem tratativa e o caminho para registrar
if (ROTAS['/operacao/seguranca']) {
  const baseSeg = ROTAS['/operacao/seguranca'];
  rota('/operacao/seguranca', async tela => { await baseSeg(tela);
    const p = (await torreSegPendentes(new Date(Date.now() - TORRE_SEG_DIAS * 864e5).toISOString())); const n = p.ev.filter(e => e.inicio >= TORRE_TELE_DESDE && !p.tr.some(t => t.evento_id === e.id)).length;
    const alvo = tela.querySelector('.pl-hub') || tela.querySelector('form');
    // só aparece quando há pendência de 28/11 em diante; sem pendência, fica só o atalho para o histórico
    alvo?.insertAdjacentHTML('afterend', n ? `<div style="margin:0 0 12px;padding:10px 14px;border-radius:10px;font-weight:700;display:flex;gap:12px;align-items:center;flex-wrap:wrap;animation:tfRoxo 1s steps(1) inf;color:#fffinite">
      🚨 ${n} alerta(s) da telemetria sem tratativa da torre<a class="btn peq" href="#/operacao/seguranca/tratativas" style="margin-left:auto">Registrar tratativa</a></div>`
      : `<div style="margin:-4px 0 10px;text-align:right"><a href="#/operacao/pendencias/historico" style="font-size:13px">Histórico de justificativas da torre</a></div>`); });
}

// ---------- exportação bloqueada enquanto houver justificativa pendente ----------
const TORRE_EXP = '[data-hubexp],[data-exp],[data-vexp],[data-gexp],[data-sexp],[data-jexp],[data-cexp],#pl-xls,#sg-xls,#cs-xls';
let _torreLibera = false;
document.addEventListener('click', async e => {
  const b = e.target.closest(TORRE_EXP); if (!b || _torreLibera || b.closest('.modal, dialog')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  let p; try { p = await torrePendencias(); } catch (err) { return falha(err); }
  if (!p.total) { _torreLibera = true; try { if (b.matches('[data-hubexp]')) plHubExportar(); else b.click(); } finally { _torreLibera = false; } return; }
  const li = (n, txt, href, itens) => n ? `<li><a href="${href}" data-fechar><b>${n}</b> ${txt}</a>${itens ? `<div class="muted">${itens}</div>` : ''}</li>` : '';
  modal(`<div><h2>Exportação bloqueada</h2><p>Os painéis só podem ser exportados depois que a torre justificar tudo o que está pendente. <a href="#/operacao/pendencias" data-fechar><b>Ver e justificar</b></a></p><ul style="line-height:1.6">
    ${li(p.saP.length, 'tempo(s) sem apontamento sem justificativa', '#/operacao/painel', p.saP.slice(0, 8).map(x => `${esc(x.codigo || x.placa)} · ${esc(x.motorista || '')}`).join(' · '))}
    ${li(p.jor.length, 'jornada(s) acima de 12h sem justificativa e ação', `#/operacao/jornadas/creare?de=${somaDias(hojeISO(), -2)}&ate=${hojeISO()}&alertas=1`, p.jor.map(j => `${esc(j.nome)} (${jcH(j.trab)})`).join(' · '))}
    ${li(p.segV.length, 'alerta(s) de segurança validado(s) pelo Creare sem tratativa', '#/operacao/seguranca/tratativas', p.segV.slice(0, 8).map(x => `${esc(TORRE_SEG_TIPO[x.tipo] || x.tipo)} · ${esc(x.eq?.codigo_frota || x.placa || '')} · ${esc(x.motorista || '')}`).join(' · '))}</ul>
    <div class="rodape"><button type="button" class="btn prim" data-fechar>Entendi</button></div></div>`);
}, true);

// ---------- Pendências da torre: a relação do que falta justificar (o alerta leva para cá e some quando não há nada) ----------
async function torreSaJustificar(x) {
  const j = x.justificativa || {};
  const r = await modal(`<form><h2>Sem apontamento · ${esc(x.codigo)}</h2><p class="muted">${esc(x.motorista || 'Motorista não identificado')} · desde ${dataHoraBR(x.inicio)} · ${plH(x.horas)}${x.em_aberto ? ' (ainda em aberto)' : ''}</p><div class="form">
      <label class="campo largo">De quem é a responsabilidade? *<select name="responsabilidade" required><option value="">Escolha…</option>${Object.entries(PL_RESP).map(([k, t]) => `<option value="${k}" ${j.responsabilidade === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo">Houve contato com o motorista? *<select name="contato" required><option value="">Escolha…</option><option value="sim" ${j.contato_motorista ? 'selected' : ''}>Sim</option><option value="nao" ${j.id && !j.contato_motorista ? 'selected' : ''}>Não</option></select></label>
      <label class="campo">O caminhão estava em manutenção nesse período? *<select name="em_manutencao" required><option value="">Escolha…</option><option value="sim" ${j.em_manutencao ? 'selected' : ''}>Sim · conta como manutenção na DM</option><option value="nao" ${j.id && !j.em_manutencao ? 'selected' : ''}>Não</option></select></label>
      <label class="campo">Quando foi o contato<input type="datetime-local" name="contato_em" value="${dtLocal(j.contato_em)}"></label>
      <label class="campo">Nº do chamado no Creare<input name="chamado_creare" value="${esc(j.chamado_creare || '')}" placeholder="Obrigatório se o problema for do Creare (ou envie o print)"></label>
      <label class="campo">Print do chamado / evidência<input type="file" name="arquivos" multiple accept="image/*,application/pdf"></label>
      <label class="campo largo">Explicação *<textarea name="explicacao" rows="3" required placeholder="O que aconteceu e o que foi feito">${esc(j.explicacao || '')}</textarea></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Salvar justificativa</button></div></form>`, {
      validar: d => d.responsabilidade === 'creare' && !d.chamado_creare && !(d.arquivos || []).length && !j.chamado_creare ? 'Problema no Creare: informe o nº do chamado aberto ou envie o print.' : d.explicacao.length < 10 ? 'Escreva a explicação (mínimo 10 letras).' : null });
  if (!r) return false;
  const dados = { equipamento_id: x.equipamento_id, inicio: x.inicio, motorista: x.motorista || null, responsabilidade: r.responsabilidade, contato_motorista: r.contato === 'sim',
    contato_em: r.contato_em ? new Date(r.contato_em).toISOString() : null, chamado_creare: r.chamado_creare || null, explicacao: r.explicacao, em_manutencao: r.em_manutencao === 'sim' };
  try { let id = j.id; if (id) await api.alterar('apontamento_justificativas', `id=eq.${id}`, dados); else [{ id }] = await api.inserir('apontamento_justificativas', dados);
    if (r.arquivos?.length) await anexar('apont_justif', id, r.arquivos, 'Chamado / evidência'); aviso('Justificativa salva.'); return true; } catch (err) { falha(err); return false; }
}
rota('/operacao/pendencias', async tela => {
  const ed = tem('administrador', 'operacao');
  let p; try { p = await torrePendencias(); } catch (err) { falha(err); return; }
  const btn = (k, i) => ed ? `<button type="button" class="btn peq prim" data-pd="${k}:${i}">Justificar</button>` : '<span class="tag vermelho">Pendente</span>';
  const sec = (tit, onde, cab, linhas) => `<div class="cartao"><h2>${tit}</h2><p class="muted" style="margin-top:-4px">${onde}</p><div class="tabela-wrap"><table class="tabela compacta"><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}<th></th></tr></thead><tbody>${linhas}</tbody></table></div></div>`;
  tela.innerHTML = `<div class="topo"><div><h1>Pendências da torre</h1><p class="sub">O que falta justificar, de 28/11/2026 em diante. Enquanto houver item aqui, o sistema pisca, apita e não exporta os painéis. Sem itens, o alerta some.</p></div><div class="acoes"><a class="btn" href="#/operacao/pendencias/historico">Histórico de justificativas</a></div></div>
    ${!p.todos ? '<div class="cartao" style="border-left:4px solid #2BB673"><b>Nada pendente.</b> <span class="muted">Todas as justificativas da torre estão em dia.</span></div>' : ''}
    ${p.saP.length ? sec(`Tempo sem apontamento (${p.saP.length})`, 'Hoje, a partir de 15 minutos sem apontamento do motorista no Creare.', ['Frota', 'Motorista', 'Início', 'Duração', 'Situação'],
      p.saP.map((x, i) => `<tr><td><b>${esc(x.codigo || x.placa)}</b></td><td>${esc(x.motorista || 'Não identificado')}</td><td class="nowrap">${dataHoraBR(x.inicio)}</td><td>${plH(x.horas)}</td><td>${x.em_aberto ? '<span class="tag vermelho">em aberto</span>' : '<span class="tag amarelo">encerrado sem justificativa</span>'}</td><td>${btn('sa', i)}</td></tr>`).join('')) : ''}
    ${p.jor.length ? sec(`Jornada acima de 12h (${p.jor.length})`, 'Jornadas iniciadas de 28/11 em diante, pelos apontamentos do Creare.', ['Motorista', 'Frota', 'Início', 'Fim', 'Jornada'],
      p.jor.map((j, i) => `<tr><td><b>${esc(j.nome)}</b></td><td>${esc(j.frotas.join(', '))}</td><td class="nowrap">${jcHora(j.ini)}</td><td class="nowrap">${j.aberta ? 'em andamento' : jcHora(j.fim)}</td><td><b>${jcH(j.trab)}</b></td><td>${btn('jor', i)}</td></tr>`).join('')) : ''}
    ${p.seg.length ? sec(`Alerta da telemetria (${p.seg.length})`, 'Alertas do Creare, com ou sem tratativa do Creare. No validado pelo Creare, a evidência é obrigatória.', ['Data e hora', 'Alerta', 'Frota', 'Motorista', 'Detalhe'],
      p.seg.map((e, i) => `<tr><td class="nowrap">${dataHoraBR(e.inicio)}</td><td><b>${esc(TORRE_SEG_TIPO[e.tipo] || e.tipo)}</b>${torreValidado(e) ? '' : ' <span class="tag amarelo">sem tratativa do Creare</span>'}</td><td>${esc(e.eq?.codigo_frota || e.placa || '')}</td><td>${esc(e.motorista || '')}</td><td>${e.valor ? esc(e.valor) + (e.tipo === 'velocidade' ? ' km/h' : '') : ''}${e.limite ? ` <span class="muted">limite ${esc(e.limite)}</span>` : ''}</td><td>${btn('seg', i)}</td></tr>`).join('')) : ''}`;
  $$('[data-pd]', tela).forEach(b => b.onclick = async () => { const [k, i] = b.dataset.pd.split(':');
    const ok = k === 'sa' ? await torreSaJustificar(p.saP[+i]) : k === 'jor' ? await jcJustificar(p.jor[+i], null) : await torreSegTratar(p.seg[+i], null);
    if (ok) { await torreChecar(); navegar(); } });
});

// ---------- menu: um só "Painéis" (o antigo "Painel do CCO" sai do menu) e ele fica marcado em qualquer painel da torre ----------
{ const i = MENU.findIndex(m => m[1] === '#/operacao' && /CCO/.test(m[0])); if (i >= 0) MENU.splice(i, 1); }
const torrePainel = () => { const h = (location.hash || '').split('?')[0];
  return typeof PL_HUB !== 'undefined' && (PL_HUB.some(x => x[2].split('?')[0] === h) || /^#\/operacao\/(painel|seguranca|pendencias)/.test(h)); };
if (typeof desenharCasca === 'function') { const _dc = desenharCasca;
  desenharCasca = async (...a) => { const r = await _dc(...a);
    if (torrePainel()) { const alvo = document.querySelector('nav.lateral a[href="#/operacao/painel"]');
      if (alvo) { document.querySelectorAll('nav.lateral a.ativo').forEach(x => x.classList.remove('ativo')); alvo.classList.add('ativo'); } }
    return r; }; }

// ---------- Histórico de justificativas da torre: tudo o que já foi justificado (tempo sem apontamento, jornada, segurança), com autor, data e evidência ----------
rota('/operacao/pendencias/historico', async tela => {
  const P = estado.params, hoje = hojeISO(), ini = P.get('de') || '2026-11-28', fim = P.get('ate') || hoje, tipo = P.get('tipo') || '', ed = tem('administrador', 'operacao');
  const pi = new Date(ini + 'T00:00:00-03:00').toISOString(), pf = new Date(fim + 'T23:59:59-03:00').toISOString();
  let sa, jt, st, us;
  try { [sa, jt, st, us] = await Promise.all([
    tipo && tipo !== 'sa' ? [] : api.listar('apontamento_justificativas', `inicio=gte.${pi}&inicio=lte.${pf}&order=inicio.desc&limit=2000&select=*,eq:equipamentos(codigo_frota)`),
    tipo && tipo !== 'jor' ? [] : api.listar('jornada_tratativas', `inicio=gte.${pi}&inicio=lte.${pf}&order=inicio.desc&limit=2000`),
    tipo && tipo !== 'seg' ? [] : api.listar('seguranca_tratativas', 'order=criado_em.desc&limit=2000&select=*,ev:seguranca_eventos(id,inicio,tipo,motorista,placa,valor,limite,acao_por,eq:equipamentos(codigo_frota))'),
    api.listar('usuarios', 'select=id,nome').catch(() => [])]); } catch (err) { falha(err); return; }
  st = (st || []).filter(t => t.ev && t.ev.inicio >= pi && t.ev.inicio <= pf);
  const nome = id => (us.find(u => u.id === id) || {}).nome || '—';
  const ids = [...sa.map(x => x.id), ...st.map(t => t.evento_id)];
  const anx = ids.length ? await api.listar('anexos', `cancelado_em=is.null&entidade=in.(apont_justif,seg_evento)&entidade_id=in.(${ids.join(',')})&select=entidade,entidade_id,nome_original,caminho_arquivo,descricao`).catch(() => []) : [];
  const anxDe = (ent, id) => anx.filter(a => a.entidade === ent && a.entidade_id === id && (ent !== 'seg_evento' || a.descricao === TORRE_EVID))
    .map(a => `<span class="anexo" data-arquivo="${esc(a.caminho_arquivo)}">📎 ${esc(a.nome_original || 'arquivo')}</span>`).join(' ') || '<span class="muted">—</span>';
  const L = [
    ...sa.map((x, i) => ({ t: 'sa', i, quando: x.inicio, tipo: 'Tempo sem apontamento', frota: x.eq?.codigo_frota || '', mot: x.motorista || 'Não identificado',
      oque: `<b>${esc(PL_RESP?.[x.responsabilidade] || x.responsabilidade || '')}</b>${x.em_manutencao ? ' · em manutenção' : ''}${x.contato_motorista ? ' · houve contato com o motorista' : ''}${x.chamado_creare ? ' · chamado Creare ' + esc(x.chamado_creare) : ''}<div class="muted">${esc(x.explicacao || '')}</div>`,
      por: nome(x.criado_por), em: x.criado_em, anx: anxDe('apont_justif', x.id) })),
    ...jt.map((x, i) => ({ t: 'jor', i, quando: x.inicio, tipo: `Jornada acima de 12h (${jcH(x.horas)})`, frota: x.frota || '', mot: x.motorista,
      oque: `<b>${esc(x.acao)}</b>${x.acao_detalhe ? ' · ' + esc(x.acao_detalhe) : ''}<div class="muted">${esc(x.justificativa)}</div>`, por: nome(x.alterado_por || x.criado_por), em: x.alterado_em || x.criado_em, anx: '<span class="muted">—</span>' })),
    ...st.map((x, i) => ({ t: 'seg', i, quando: x.ev.inicio, tipo: `${TORRE_SEG_TIPO[x.ev.tipo] || x.ev.tipo}${x.ev.valor ? ' · ' + esc(x.ev.valor) + (x.ev.tipo === 'velocidade' ? ' km/h' : '') : ''}`, frota: x.ev.eq?.codigo_frota || x.ev.placa || '', mot: x.ev.motorista || '',
      oque: `<b>${esc(x.acao)}</b><div class="muted">${esc(x.tratativa)}</div>`, por: nome(x.alterado_por || x.criado_por), em: x.alterado_em || x.criado_em, anx: anxDe('seg_evento', x.evento_id) }))
  ].sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
  const pend = await torrePendencias().catch(() => ({ total: 0 }));
  tela.innerHTML = `<div class="topo"><div><h1>Histórico de justificativas da torre</h1><p class="sub">Tudo o que a torre já justificou: tempo sem apontamento, jornada acima de 12h e alerta de segurança validado pelo Creare, com quem registrou, quando e a evidência.</p></div>
      <div class="acoes"><a class="btn ${pend.total ? 'prim' : ''}" href="#/operacao/pendencias">${pend.total ? `Pendências (${pend.total})` : 'Pendências: nada pendente'}</a></div></div>
    <form class="filtros cartao" id="hj-f"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fim}"></label>
      <select name="tipo"><option value="">Todos os tipos</option><option value="sa" ${tipo === 'sa' ? 'selected' : ''}>Tempo sem apontamento</option><option value="jor" ${tipo === 'jor' ? 'selected' : ''}>Jornada acima de 12h</option><option value="seg" ${tipo === 'seg' ? 'selected' : ''}>Segurança validada pelo Creare</option></select><button class="btn prim">Ver</button></form>
    <div class="cartao">${L.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data e hora do fato</th><th>Tipo</th><th>Frota</th><th>Motorista</th><th>Justificativa / ação</th><th>Evidência</th><th>Registrado por</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
      ${L.map((x, k) => `<tr><td class="nowrap">${dataHoraBR(x.quando)}</td><td><b>${x.tipo}</b></td><td>${esc(x.frota)}</td><td>${esc(x.mot)}</td><td style="min-width:240px">${x.oque}</td><td>${x.anx}</td>
        <td>${esc(x.por)}<div class="muted" style="font-size:11px">${dataHoraBR(x.em)}</div></td>${ed ? `<td><button type="button" class="btn peq" data-hj="${k}">Corrigir</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`
      : '<div class="vazio">Nenhuma justificativa no período.</div>'}</div>`;
  $('#hj-f').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = '#/operacao/pendencias/historico?' + new URLSearchParams({ de: d.de, ate: d.ate, ...(d.tipo ? { tipo: d.tipo } : {}) }); };
  $$('[data-hj]', tela).forEach(b => b.onclick = async () => { const x = L[+b.dataset.hj]; let ok = false;
    if (x.t === 'sa') { const r = sa[x.i]; ok = await torreSaJustificar({ codigo: r.eq?.codigo_frota || '', motorista: r.motorista, inicio: r.inicio, horas: null, equipamento_id: r.equipamento_id, justificativa: r }); }
    else if (x.t === 'jor') { const r = jt[x.i]; const ms = new Date(r.inicio).getTime();
      ok = await jcJustificar({ nome: r.motorista, frotas: [r.frota || ''], ini: ms, fim: r.fim ? new Date(r.fim).getTime() : ms, aberta: false, trab: +r.horas || 0, t: { direcao: 0, espera: 0 } }, r); }
    else { const r = st[x.i]; ok = await torreSegTratar(r.ev, r); }
    if (ok) { await torreChecar(); navegar(); } });
});
// a tela antiga de tratativas de segurança passa a abrir o histórico (filtrado em segurança)
rota('/operacao/seguranca/tratativas', () => { location.hash = '#/operacao/pendencias/historico?tipo=seg'; });
