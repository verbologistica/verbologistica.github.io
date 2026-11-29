// Verbo Gestão — Escala dos motoristas (importada da planilha da operação) cruzada com a jornada do Creare.
// Ponto do Control iD (RHiD) no mesmo cruzamento: visível para RH/DP, diretoria e administrador.
'use strict';

const ES_BG = { T: '#DDF3E7', COB: '#FBEFCF', F: '#EEF1F3', ADM: '#DCEBFA' };
const ES_COR = { T: ['#2BB673', 'Trabalha'], COB: ['#DDA936', 'Folguista cobrindo'], F: ['#CFD8DE', 'Folga'], ADM: ['#56A8E8', 'Administrativo'] };
const esFrota = s => String(s || '').toUpperCase().replace(/\s+/g, ' ').trim().replace(/^VER\s*-?\s*/, 'VER-').replace(/\s*\/.*$/, '');
const esTok = s => jcNorm(s).split(' ').filter(t => t && !['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].includes(t));
// mesmo motorista com grafias diferentes (ex.: "de Souza" × "Sousa", "Luiz" × "Luis"): primeiro e último nome iguais, ou o nome inteiro igual
function esMesmo(a, b) {
  const x = esTok(a), y = esTok(b); if (!x.length || !y.length) return false;
  if (x.join(' ') === y.join(' ')) return true;
  const sx = t => t.replace(/Z/g, 'S'), X = x.map(sx), Y = y.map(sx);
  if (X[0] !== Y[0]) return false;
  // primeiro e último nome iguais, ou os dois primeiros nomes iguais, ou um nome contido no outro (ex.: "Cleber Rodrigues Macedo" × "Cleber Rodrigues Macedo Pereira")
  const [m, M] = X.length <= Y.length ? [X, Y] : [Y, X];
  return X[X.length - 1] === Y[Y.length - 1] || (X.length > 1 && Y.length > 1 && X[1] === Y[1]) || m.every(t => M.includes(t));
}
const esDia = ts => new Date(ts).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

// lê a planilha "Escala Motoristas Verbo" (abas Escala e Cadastro)
async function esLerPlanilha(arq) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const wb = XLSX.read(await arq.arrayBuffer());
  const ws = wb.Sheets.Escala; if (!ws) throw new Error('A planilha não tem a aba "Escala".');
  const A = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const h = A.findIndex(r => r && r[0] === 'Grupo' && r[2] === 'Motorista'); if (h < 0) throw new Error('Não encontrei o cabeçalho da aba Escala (Grupo · Trinca · Motorista).');
  const datas = []; for (let c = 8; c < A[h].length; c++) { const v = A[h][c]; if (typeof v !== 'number') break; datas.push([c, new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10)]); }
  const hor = {}; const cad = wb.Sheets.Cadastro ? XLSX.utils.sheet_to_json(wb.Sheets.Cadastro, { header: 1, raw: true, defval: null }) : [];
  const hc = cad.findIndex(r => r && r[0] === 'Grupo' && r[5] === 'Motorista');
  if (hc >= 0) cad.slice(hc + 1).forEach(r => { if (r[5] && r[8]) hor[jcNorm(r[5])] = String(r[8]).replace(/\s*[–-]\s*/, ' – '); });
  const L = [];
  A.slice(h + 1).forEach(r => { const mot = String(r[2] || '').trim(); if (!mot) return;
    datas.forEach(([c, d]) => { const v = String(r[c] ?? '').trim().toUpperCase(); if (!v) return;
      const st = v === 'T' ? 'T' : v === 'F' ? 'F' : v === 'ADM' ? 'ADM' : /^VER/.test(v) ? 'COB' : null; if (!st) return;
      L.push({ data: d, motorista: mot, norm: jcNorm(mot), status: st, frota: st === 'COB' ? esFrota(v) : esFrota(r[4]), funcao: r[3] || '', grupo: r[0] || '', trinca: r[1] || '', horario: hor[jcNorm(mot)] || '', modo: r[7] || '' }); }); });
  return { L, ini: datas[0]?.[1], fim: datas[datas.length - 1]?.[1] };
}

rota('/operacao/escala', async tela => {
  if (typeof plCss !== 'undefined' && !document.getElementById('pl-css')) document.head.insertAdjacentHTML('beforeend', plCss);
  document.body.classList.add('pl-largo'); if (typeof vgCardsCss === 'function') vgCardsCss();
  if (!document.getElementById('es-css')) document.head.insertAdjacentHTML('beforeend', `<style id="es-css">.es-leg{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:#33454F;margin:-2px 0 12px}.es-leg span{display:inline-flex;align-items:center;gap:6px}
    .es-q{display:inline-block;width:16px;height:16px;border-radius:4px;border:1px solid rgba(0,0,0,.08)}.es-ok{color:#1E8E57;font-size:15px;line-height:1}.es-x{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#EB5757;color:#fff;font-size:12px;line-height:1}
    .es-grade td.es-c{padding:3px 2px;cursor:pointer;min-width:42px}.es-d{height:30px;border-radius:6px;display:flex;align-items:center;justify-content:center}.es-grade td.es-c:hover .es-d{box-shadow:0 0 0 2px #0B8457 inset}.es-grade th.fds{background:#F6F8F9}.es-x.es-a{background:#E2B93B}</style>`);
  // período padrão = competência do fechamento do RH (dia 21 a dia 20)
  const P = estado.params, hoje = hojeISO(), c21 = +hoje.slice(8) >= 21 ? hoje.slice(0, 8) + '21' : somaDias(hoje.slice(0, 8) + '01', -1).slice(0, 8) + '21', c20 = somaDias(c21, 32).slice(0, 8) + '20';
  const ini = P.get('de') || c21, fimR = P.get('ate') || c20;
  const ed = tem('administrador', 'operacao', 'rh', 'dp');
  // a mesma tela é o "Controle de jornada" do RH (conciliação) e a "Escala dos motoristas" da operação
  const RH = /^#\/rh\//.test(location.hash), base = RH ? '#/rh/controle-jornada' : '#/operacao/escala';
  let es, D, pt;
  try { [es, D, pt] = await Promise.all([api.listar('motorista_escala', `data=gte.${ini}&data=lte.${fimR}&order=data&limit=10000`), jcCarregar(ini, fimR < hoje ? fimR : hoje).catch(() => null),
    api.listar('ponto_marcacoes', `data=gte.${ini}&data=lte.${fimR}&select=pessoa,data,folga,marcacoes,horario&limit=5000`).catch(() => [])]); } catch (err) { falha(err); return; }
  const temPonto = pt.length > 0;
  const pontoDe = (nome, d) => pt.find(p => p.data === d && (p.marcacoes || []).length && esMesmo(p.pessoa, nome));
  const hm = iso => iso ? iso.slice(11, 16) : '—', minDif = (a, b) => Math.round((a - b) / 6e4);
  const dias = []; for (let d = ini; d <= fimR; d = somaDias(d, 1)) dias.push(d);
  const js = (D?.js || []).filter(j => !j.curto);
  // motoristas da escala (uma linha por motorista), na ordem da planilha: frota e função
  const mots = []; es.forEach(x => { if (!mots.some(m => m.norm === x.motorista_norm)) mots.push({ norm: x.motorista_norm, nome: x.motorista, frota: x.funcao === 'Folguista' ? x.frota : x.frota, funcao: x.funcao, trinca: x.trinca, horario: x.horario }); });
  mots.sort((a, b) => String(a.trinca || '').localeCompare(String(b.trinca || '')) || String(a.funcao).localeCompare(String(b.funcao)));
  const cel = (m, d) => es.find(x => x.motorista_norm === m.norm && x.data === d);
  const jorDe = (nome, d) => js.filter(j => esMesmo(j.nome, nome) && esDia(j.ini) === d);
  // divergências: jornada no Creare em dia de folga; escalado sem jornada; jornada de motorista sem escala no dia
  const div = [];
  mots.forEach(m => dias.forEach(d => { if (d > hoje) return; const c = cel(m, d), jj = jorDe(m.nome, d);
    if (c && (c.status === 'F') && jj.length) div.push({ d, m: m.nome, tipo: 'Trabalhou na folga', det: jj.map(j => `${jcHora(j.ini)} → ${j.aberta ? 'em andamento' : jcHora(j.fim)} (${jcH(j.trab)})`).join(' · '), g: 'crit' });
    if (c && ['T', 'COB'].includes(c.status) && !jj.length && d < hoje) div.push({ d, m: m.nome, tipo: 'Escalado sem jornada no Creare', det: `escala: ${c.status === 'COB' ? 'cobrindo ' + c.frota : 'trabalha'}${c.frota && c.status === 'T' ? ' · ' + c.frota : ''}`, g: 'alto' });
    if (!temPonto) return;
    // ponto (Control iD) × escala × Creare
    const p = pontoDe(m.nome, d), mk = p ? p.marcacoes.map(x => x.h).sort() : [];
    if (p && c?.status === 'F') div.push({ d, m: m.nome, tipo: 'Ponto em dia de folga', det: `ponto ${mk.map(x => x.slice(11, 16)).join(' · ')}`, g: 'crit', p: 1 });
    if (p && !jj.length && d < hoje) div.push({ d, m: m.nome, tipo: 'Ponto sem jornada no Creare', det: `ponto ${mk.map(x => x.slice(11, 16)).join(' · ')}`, g: 'alto', p: 1 });
    if (!p && jj.length && d < hoje) div.push({ d, m: m.nome, tipo: 'Jornada sem ponto', det: jj.map(j => `Creare ${jcHora(j.ini)} → ${j.aberta ? 'em andamento' : jcHora(j.fim)}`).join(' · '), g: 'alto', p: 1 });
    if (p && jj.length) { const ent = new Date(mk[0] + ':00-03:00').getTime(), sai = new Date(mk[mk.length - 1] + ':00-03:00').getTime(), ji = Math.min(...jj.map(j => j.ini)), jf = Math.max(...jj.map(j => j.fim));
      const di = minDif(ent, ji), df = minDif(sai, jf);
      if (Math.abs(di) > 30) div.push({ d, m: m.nome, tipo: 'Início: ponto × Creare', det: `ponto ${hm(mk[0])} · Creare ${jcHora(ji)} (${di > 0 ? '+' : ''}${di} min)`, g: 'medio', p: 1 });
      if (mk.length > 1 && !jj.some(j => j.aberta) && Math.abs(df) > 30) div.push({ d, m: m.nome, tipo: 'Fim: ponto × Creare', det: `ponto ${hm(mk[mk.length - 1])} · Creare ${jcHora(jf)} (${df > 0 ? '+' : ''}${df} min${df > 0 ? ': ponto depois do fim no Creare' : ': fim no Creare depois do ponto'})`, g: 'alto', p: 1 }); }
    if (p && p.marcacoes.some(x => x.o && x.o !== 'O')) div.push({ d, m: m.nome, tipo: 'Marcação incluída no RHiD', det: `não veio do relógio/app (incluída ou ajustada no RHiD): ${p.marcacoes.filter(x => x.o && x.o !== 'O').map(x => x.h.slice(11, 16)).join(' · ')}`, g: 'medio', p: 1 }); }));
  js.filter(j => esDia(j.ini) >= ini && esDia(j.ini) <= fimR && !mots.some(m => esMesmo(j.nome, m.nome) && cel(m, esDia(j.ini))))
    .forEach(j => div.push({ d: esDia(j.ini), m: j.nome, tipo: 'Jornada sem escala', det: `${j.frotas.join(', ')} · ${jcHora(j.ini)} (${jcH(j.trab)}) · confira o nome na planilha ou inclua na escala`, g: 'medio' }));
  div.sort((a, b) => b.d.localeCompare(a.d));
  const n = t => div.filter(x => x.tipo === t).length;
  const card = (cor, ic, t, v, sub) => `<div class="pl-c vg-card" style="--cor:${cor}"><h3>${(typeof VG_IC !== 'undefined' && VG_IC[ic]) || PL_IC[ic] || ''}<span>${t}</span></h3><div class="pl-n">${v}</div><div class="pl-pct" style="text-transform:none;letter-spacing:.2px">${sub}</div></div>`;
  const diaSem = d => ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'][new Date(d + 'T12:00:00').getDay()];
  tela.innerHTML = `<div class="pl-wrap">
    <div class="topo"><div><h1>${RH ? 'Controle de jornada' : 'Escala dos motoristas'}</h1><p class="sub">${RH ? 'Conciliação de cada motorista, dia a dia: escala da operação × jornada apontada no Creare × ponto do Control iD (RHiD).' : 'Escala da operação cruzada com a jornada apontada no Creare e o ponto do Control iD (RHiD).'}</p></div>
      <div class="acoes">${ed ? '<button class="btn prim" id="es-imp">Importar planilha da escala</button>' : ''}${RH ? '' : '<a class="btn" href="#/operacao/jornadas/creare">Jornadas no Creare</a>'}</div></div>${RH ? rhJornadaAbas('conciliacao') : ''}
    <form class="filtros pl-barra" id="es-f"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fimR}"></label><button class="btn prim">Ver</button></form>
    ${es.length ? '' : '<div class="cartao" style="border-left:4px solid #E2B93B"><b>Nenhuma escala no período.</b> <span class="muted">Importe a planilha da operação (aba "Escala").</span></div>'}
    <div class="pl-painel">
      <div class="pl-topo" style="margin-bottom:14px"><img src="logo.png" alt="Verbo"><div class="pl-tit"><h1>ESCALA × JORNADA × <b>PONTO</b></h1><p>PLANILHA DA OPERAÇÃO · CREARE · CONTROL iD</p></div><div class="pl-hora"><small>PERÍODO</small>${dataBR(ini)} a ${dataBR(fimR)}</div></div>
      <div class="pl-l4" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        ${card('#56A8E8', 'pessoa', 'Motoristas na escala', mots.length, `${es.filter(x => ['T', 'COB'].includes(x.status)).length} dia(s) de trabalho escalados`)}
        ${card('#EB5757', 'alerta', 'Trabalhou na folga', n('Trabalhou na folga'), 'jornada no Creare em dia de folga')}
        ${card('#E2B93B', 'relogio', 'Escalado sem jornada', n('Escalado sem jornada no Creare'), 'dia de trabalho sem jornada no Creare')}
        ${card('#9AA5B1', 'volante', 'Jornada sem escala', n('Jornada sem escala'), 'motorista ou dia fora da planilha')}
        ${temPonto ? card('#C5A3FF', 'relogio', 'Ponto × Creare', div.filter(x => x.p && x.tipo !== 'Marcação incluída no RHiD').length, `${n('Fim: ponto × Creare')} fim divergente · ${n('Jornada sem ponto')} sem ponto · ${n('Ponto em dia de folga')} na folga`) : ''}</div></div>
    <div class="cartao" style="margin-top:12px"><h2>Escala do período</h2>
      <div class="es-leg"><span><i class="es-q" style="background:#DDF3E7"></i>Dia de trabalho</span><span><i class="es-q" style="background:#FBEFCF"></i>Folguista cobrindo outra frota</span><span><i class="es-q" style="background:#EEF1F3"></i>Folga</span><span><i class="es-q" style="background:#DCEBFA"></i>Administrativo</span>
        <span><b class="es-ok">✓</b> escala, Creare${temPonto ? ' e ponto' : ''} conferem</span><span><b class="es-x">!</b> divergência</span><span><b class="es-x es-a">!</b> ponto de atenção (ex.: marcação incluída no RHiD)</span><span class="muted">Clique no dia para ver o detalhe.</span></div>
      ${mots.length ? `<div class="tabela-wrap"><table class="tabela compacta es-grade"><thead><tr><th style="min-width:230px">Motorista</th>${dias.map(d => { const w = new Date(d + 'T12:00:00').getDay(); return `<th class="num${w === 0 || w === 6 ? ' fds' : ''}" style="${d === hoje ? 'background:#FFF1C9;' : ''}">${d.slice(8)}/${d.slice(5, 7)}<div class="muted" style="font-weight:400;text-transform:none">${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][w]}</div></th>`; }).join('')}</tr></thead><tbody>
        ${mots.map((m, mi) => `<tr><td><b>${esc(m.nome)}</b><div class="muted" style="font-size:12px">${esc([m.funcao, m.frota, m.horario].filter(Boolean).join(' · '))}</div></td>
          ${dias.map(d => { const c = cel(m, d), dv = d <= hoje ? div.filter(x => x.m === m.nome && x.d === d) : [], jj = d <= hoje ? jorDe(m.nome, d) : [], p = d <= hoje ? pontoDe(m.nome, d) : null;
            const bg = c ? ES_BG[c.status] : '#fff', ok = !dv.length && c && ['T', 'COB'].includes(c.status) && d < hoje && (jj.length || p);
            return `<td class="es-c" data-es="${mi}|${d}"><div class="es-d" style="background:${bg};${c ? '' : 'border:1px dashed #E1E6E9;'}">${dv.some(x => x.g !== 'medio') ? '<b class="es-x">!</b>' : dv.length ? '<b class="es-x es-a">!</b>' : ok ? '<b class="es-ok">✓</b>' : ''}</div></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Sem escala no período.</div>'}</div>
    ${div.length ? (() => { const tipos = [...new Set(div.map(x => x.tipo))], nomes = [...new Set(div.map(x => x.m))].sort((a, b) => a.localeCompare(b));
      return `<div class="cartao"><h2>Resumo por motorista</h2><div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Motorista</th>${tipos.map(t => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>
        ${nomes.map(nm => `<tr><td class="nowrap"><b>${esc(nm)}</b></td>${tipos.map(t => { const q = div.filter(x => x.m === nm && x.tipo === t).length; return `<td class="num">${q || '<span class="muted">—</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`; })() : ''}
    <div class="cartao"><h2>Divergências (${div.length})</h2>${div.length ? `<div class="filtros" style="margin:0 0 8px"><select id="es-tipo"><option value="">Todos os tipos</option>${[...new Set(div.map(x => x.tipo))].map(t => `<option>${t}</option>`).join('')}</select></div><div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data</th><th>Motorista</th><th>Divergência</th><th>Detalhe</th></tr></thead><tbody>
      ${div.map(x => `<tr data-tipo="${esc(x.tipo)}"><td class="nowrap">${dataBR(x.d)}</td><td>${esc(x.m)}</td><td><span class="tag ${x.g === 'crit' ? 'vermelho' : x.g === 'alto' ? 'amarelo' : ''}">${x.tipo}</span></td><td class="muted">${esc(x.det)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma divergência no período.</div>'}
      <p class="muted">Ponto × Creare: diferença acima de 30 min no início ou no fim. A jornada conta no dia em que começou. Nomes com grafia diferente entre a planilha e o Creare (ex.: Souza × Sousa) são reconhecidos pelo primeiro e último nome.</p></div></div>`;
  $$('[data-es]', tela).forEach(td => td.onclick = () => { const [mi, d] = td.dataset.es.split('|'), m = mots[+mi], c = cel(m, d), jj = d <= hoje ? jorDe(m.nome, d) : [], p = d <= hoje ? pontoDe(m.nome, d) : null, dv = div.filter(x => x.m === m.nome && x.d === d);
    const st = c ? ({ T: 'Dia de trabalho', COB: 'Folguista cobrindo ' + (c.frota || ''), F: 'Folga', ADM: 'Administrativo' })[c.status] : 'Fora da escala';
    modal(`<div><h2>${esc(m.nome)} · ${dataBR(d)}</h2><div class="tabela-wrap"><table class="tabela compacta"><tbody>
      <tr><th style="width:170px">Escala</th><td><b>${esc(st)}</b>${c?.status === 'T' && c.frota ? ' · ' + esc(c.frota) : ''}${c?.horario ? ' · ' + esc(c.horario) : ''}</td></tr>
      <tr><th>Jornada no Creare</th><td>${jj.length ? jj.map(j => `${jcHora(j.ini)} → ${j.aberta ? 'em andamento' : jcHora(j.fim)} · <b>${jcH(j.trab)}</b>${j.al.length ? ' · ' + j.al.map(a => esc(a[1])).join(' · ') : ''}`).join('<br>') : '<span class="muted">sem jornada</span>'}</td></tr>
      ${temPonto ? `<tr><th>Ponto (Control iD)</th><td>${p ? p.marcacoes.map(x => `${x.h.slice(11, 16)}${x.o && x.o !== 'O' ? ' <span class="tag amarelo" title="Incluída ou ajustada no RHiD">incluída</span>' : ''}`).join(' · ') : '<span class="muted">sem marcação</span>'}</td></tr>` : ''}
      <tr><th>Divergências</th><td>${dv.length ? dv.map(x => `<div><span class="tag ${x.g === 'crit' ? 'vermelho' : x.g === 'alto' ? 'amarelo' : ''}">${x.tipo}</span> <span class="muted">${esc(x.det)}</span></div>`).join('') : '<span class="tag verde">nenhuma</span>'}</td></tr>
      </tbody></table></div><div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`); });
  $('#es-tipo')?.addEventListener('change', e => $$('#tela tr[data-tipo]').forEach(tr => { tr.style.display = !e.target.value || tr.dataset.tipo === e.target.value ? '' : 'none'; }));
  $('#es-f').onsubmit = e => { e.preventDefault(); const d = formDados(e.target); location.hash = base + '?' + new URLSearchParams({ de: d.de, ate: d.ate }); };
  $('#es-imp')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Importar a escala</h2><p class="muted">Use a planilha da operação ("Escala Motoristas Verbo"). O sistema lê a aba <b>Escala</b> (T, F, ADM e a frota que o folguista cobre) e o horário da aba <b>Cadastro</b>. Dias que já estão no sistema são atualizados; nada é apagado.</p>
      <div class="form"><label class="campo largo">Planilha (.xlsx) *<input type="file" name="arq" accept=".xlsx,.xls" required></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Ler planilha</button></div></form>`);
    const arq = r?.arq?.[0]; if (!arq) return;
    let p; try { p = await esLerPlanilha(arq); } catch (err) { return falha(err); }
    const nm = [...new Set(p.L.map(x => x.motorista))];
    const ok = await modal(`<form><h2>Conferir importação</h2><p><b>${p.L.length}</b> dia(s) de escala de <b>${nm.length}</b> motorista(s), de ${dataBR(p.ini)} a ${dataBR(p.fim)}.</p><p class="muted">${nm.map(esc).join(' · ')}</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Importar</button></div></form>`);
    if (!ok) return;
    try { let nv = 0, al = 0; for (let i = 0; i < p.L.length; i += 400) { const x = await api.rpc('escala_importar', { p_linhas: p.L.slice(i, i + 400), p_arquivo: arq.name }); nv += x.novos; al += x.alterados; }
      aviso(`Escala importada: ${nv} dia(s) novo(s), ${al} alterado(s).`); location.hash = base + '?' + new URLSearchParams({ de: p.ini, ate: p.fim }); } catch (err) { falha(err); }
  });
});
// menu: "Escala dos motoristas" logo abaixo de "Painéis"
{ const i = MENU.findIndex(m => m[1] === '#/operacao/painel'); if (i >= 0 && !MENU.some(m => m[1] === '#/operacao/escala')) MENU.splice(i + 1, 0, ['Escala dos motoristas', '#/operacao/escala', [...MENU[i][2], 'rh', 'dp'], MENU[i][3], null, true]); }
// RH › Controle de jornada (conciliação escala × Creare × ponto): RH/DP, torre (operação), diretoria e administrador
// abas do Controle de jornada do RH: as duas visões ficam no mesmo menu (os dados são os mesmos do painel)
function rhJornadaAbas(at) { return `<div class="abas" style="margin:0 0 12px"><a href="#/rh/controle-jornada" class="${at === 'conciliacao' ? 'ativa' : ''}">Conciliação (escala × Creare × ponto)</a><a href="#/rh/controle-jornada?aba=creare" class="${at === 'creare' ? 'ativa' : ''}">Jornadas no Creare</a></div>`; }
rota('/rh/controle-jornada', tela => (estado.params.get('aba') === 'creare' ? ROTAS['/operacao/jornadas/creare'] : ROTAS['/operacao/escala'])(tela));
{ const j = MENU.findIndex(m => m[1] === '#/operacao/jornadas/creare' && m[0] === 'Controle de jornada'); if (j >= 0) MENU.splice(j, 1);
  const i = MENU.findIndex(m => m[1] === '#/rh/colaboradores');
  if (i >= 0 && !MENU.some(m => m[1] === '#/rh/controle-jornada')) MENU.splice(i + 1, 0, ['Controle de jornada', '#/rh/controle-jornada', ['administrador', 'rh', 'dp', 'operacao', 'diretoria'], MENU[i][3], null, true]); }
