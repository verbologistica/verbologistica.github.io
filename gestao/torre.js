// Verbo Gestão — Torre: ordem e exportação de todos os painéis, alerta (pisca e apita) do que espera justificativa da torre,
// e bloqueio da exportação dos painéis enquanto houver justificativa pendente.
'use strict';

// ---------- painéis da torre: todos exportáveis, na ordem pedida ----------
if (typeof PL_HUB !== 'undefined') {
  const ord = ['seguranca', 'jornada', 'logistico', 'cavalos', 'carretas', 'viagens', 'consumo', 'operacional'];
  const por = (k, t, h) => { const x = PL_HUB.find(z => z[0] === k); if (x) { x[1] = t; x[2] = h; } else PL_HUB.push([k, t, h, 1]); };
  por('jornada', 'Controle de jornada', '#/operacao/jornadas/creare');
  por('cavalos', 'Cavalos', '#/operacao/painel/cavalos');
  por('carretas', 'Carretas', '#/operacao/painel/carretas');
  por('consumo', 'Consumo de diesel', '#/operacao/consumo');
  PL_HUB.forEach(h => { if (ord.includes(h[0])) h[3] = 1; });
  const novo = PL_HUB.filter(h => h[0] !== 'dm').sort((a, b) => (ord.indexOf(a[0]) + 1 || 99) - (ord.indexOf(b[0]) + 1 || 99));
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

// ---------- o que espera justificativa da torre ----------
async function torrePendencias() {
  const h0 = new Date(); h0.setHours(0, 0, 0, 0);
  const [sa, comp, jd] = await Promise.all([
    api.rpc('apontamentos_sem_registro', { p_ini: h0.toISOString(), p_fim: new Date().toISOString() }).catch(() => []),
    api.rpc('painel_frota_composicao', {}).catch(() => null),
    typeof jcCarregar === 'function' ? jcCarregar(somaDias(hojeISO(), -2), hojeISO()).catch(() => null) : null]);
  const saP = (sa || []).filter(x => x.exige !== false && ['em_aberto', 'pendente'].includes(x.situacao));
  const par = (comp?.itens || []).filter(x => /^parado/.test(x.situacao) && !x.motivo);
  const jor = jd ? jcPendentes(jd.js, jd.trats) : [];
  return { saP, par, jor, total: saP.length + par.length + jor.length, em: Date.now() };
}
let _torreP = null, _torreMudo = 0;
async function torreChecar() {
  if (!estado.usuario || !tem('administrador', 'operacao')) return;
  try { _torreP = await torrePendencias(); } catch (e) { return; }
  let el = document.getElementById('torre-alerta');
  if (!_torreP.total) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'torre-alerta'; document.body.append(el);
    document.head.insertAdjacentHTML('beforeend', `<style>#torre-alerta{position:fixed;left:0;right:0;bottom:0;z-index:90;padding:10px 16px;font-weight:700;animation:moPisca 1s steps(1) infinite;box-shadow:0 -4px 14px rgba(0,0,0,.25);display:flex;gap:10px 16px;flex-wrap:wrap;align-items:center}
      #torre-alerta a{color:inherit;text-decoration:underline}#torre-alerta button{margin-left:auto;background:rgba(0,0,0,.18);color:inherit;border:1px solid currentColor;border-radius:8px;padding:4px 10px;font-weight:700;cursor:pointer}</style>`); }
  const { saP, par, jor } = _torreP, cav = par.filter(x => x.grupo === 'cavalo').length, car = par.length - cav;
  el.innerHTML = `<span>⚠ Torre: justificativas pendentes —</span>
    ${saP.length ? `<a href="#/operacao/painel">${saP.length} parada(s) sem apontamento</a>` : ''}
    ${cav ? `<a href="#/operacao/painel/cavalos">${cav} cavalo(s) parado(s) sem motivo</a>` : ''}
    ${car ? `<a href="#/operacao/painel/carretas">${car} carreta(s) parada(s) sem motivo</a>` : ''}
    ${jor.length ? `<a href="#/operacao/jornadas/creare?de=${somaDias(hojeISO(), -2)}&ate=${hojeISO()}&alertas=1">${jor.length} jornada(s) acima de 12h</a>` : ''}
    <span style="font-weight:600">Os painéis só podem ser exportados depois das justificativas.</span>
    <button type="button" id="torre-mudo">${Date.now() < _torreMudo ? 'Som pausado' : 'Pausar som 10 min'}</button>`;
  $('#torre-mudo').onclick = () => { _torreMudo = Date.now() + 10 * 6e4; $('#torre-mudo').textContent = 'Som pausado'; };
  if (Date.now() >= _torreMudo && typeof moBip === 'function') moBip();
}
setInterval(torreChecar, 60000); setTimeout(torreChecar, 9000);

// ---------- exportação bloqueada enquanto houver justificativa pendente ----------
const TORRE_EXP = '[data-hubexp],[data-exp],[data-vexp],[data-gexp],[data-sexp],[data-jexp],[data-cexp],#pl-xls,#sg-xls,#cs-xls';
let _torreLibera = false;
document.addEventListener('click', async e => {
  const b = e.target.closest(TORRE_EXP); if (!b || _torreLibera || b.closest('.modal, dialog')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  let p; try { p = await torrePendencias(); } catch (err) { return falha(err); }
  if (!p.total) { _torreLibera = true; try { if (b.matches('[data-hubexp]')) plHubExportar(); else b.click(); } finally { _torreLibera = false; } return; }
  const cav = p.par.filter(x => x.grupo === 'cavalo'), car = p.par.filter(x => x.grupo !== 'cavalo');
  const li = (n, txt, href, itens) => n ? `<li><a href="${href}" data-fechar><b>${n}</b> ${txt}</a>${itens ? `<div class="muted">${itens}</div>` : ''}</li>` : '';
  modal(`<div><h2>Exportação bloqueada</h2><p>Os painéis só podem ser exportados depois que a torre justificar tudo o que está pendente:</p><ul style="line-height:1.6">
    ${li(p.saP.length, 'parada(s) sem apontamento sem justificativa', '#/operacao/painel', p.saP.slice(0, 8).map(x => `${esc(x.codigo || x.placa)} · ${esc(x.motorista || '')}`).join(' · '))}
    ${li(cav.length, 'cavalo(s) parado(s) sem motivo', '#/operacao/painel/cavalos', cav.map(x => esc(x.codigo)).join(', '))}
    ${li(car.length, 'carreta(s) parada(s) sem motivo', '#/operacao/painel/carretas', car.map(x => esc(x.codigo)).join(', '))}
    ${li(p.jor.length, 'jornada(s) acima de 12h sem justificativa e ação', `#/operacao/jornadas/creare?de=${somaDias(hojeISO(), -2)}&ate=${hojeISO()}&alertas=1`, p.jor.map(j => `${esc(j.nome)} (${jcH(j.trab)})`).join(' · '))}</ul>
    <div class="rodape"><button type="button" class="btn prim" data-fechar>Entendi</button></div></div>`);
}, true);
