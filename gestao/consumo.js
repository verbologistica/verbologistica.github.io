// Verbo Gestão — Consumo de diesel (média km/L) por frota e por motorista, a partir dos abastecimentos lançados.
// Meta única do mês: 2,0 km/L (o contrato com o cliente é 1,8; quem bate 2,0 atende os dois). Frota = a da data do abastecimento (Frotas × placas).
'use strict';

const CS_META_CLI = 1.8, CS_META_MOT = 2.0;
const csN = (v, c = 2) => (+v || 0).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const csCor = v => v == null ? '#9AA5B1' : v >= CS_META_MOT ? '#2BB673' : v >= CS_META_CLI ? '#E2B93B' : '#EB5757';
const csDH = a => (a.data_hora ? dataHoraBR(a.data_hora) : dataBR(a.data)).replace(',', '');

// barras horizontais com as linhas das duas metas e o valor escrito em cada barra
function csBarras(L, rotulo) {
  if (!L.length) return '<div style="color:#9FB8AE;padding:8px">Sem abastecimentos com km no período.</div>';
  const W = 800, lh = 28, top = 24, H = top + L.length * lh + 6, x0 = 190, xMax = Math.max(2.6, ...L.map(x => x.kml)) * 1.05, sx = v => x0 + v / xMax * (W - x0 - 215);
  const ref = (v, cor, t) => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${top - 6}" y2="${H - 4}" stroke="${cor}" stroke-dasharray="4 4" stroke-width="1.5"></line><text x="${sx(v)}" y="${top - 10}" font-size="11" fill="${cor}" text-anchor="middle">${t}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${ref(CS_META_MOT, '#2BB673', 'Meta 2,0')}
    ${L.map((x, i) => { const y = top + i * lh; return `<text x="${x0 - 10}" y="${y + 17}" font-size="12.5" fill="#EAF2EE" text-anchor="end">${esc(rotulo(x).length > 25 ? rotulo(x).slice(0, 24) + '…' : rotulo(x))}</text>
      <rect x="${x0}" y="${y + 5}" width="${Math.max(2, sx(x.kml) - x0)}" height="17" fill="${csCor(x.kml)}" rx="3"></rect>
      <text x="${sx(x.kml) + 8}" y="${y + 18}" font-size="12.5" fill="#fff"><tspan font-weight="700">${csN(x.kml)} km/L</tspan><tspan fill="#9FB8AE"> · ${Math.round(x.km).toLocaleString('pt-BR')} km · ${csN(x.lit, 0)} L</tspan></text>`; }).join('')}</svg>`;
}
// linha do km/L por dia (ou por semana em períodos longos), com as metas
function csLinha(P) {
  if (P.length < 2) return '<div style="color:#9FB8AE;padding:8px">Poucos dias com dados para a evolução.</div>';
  const W = 1100, H = 230, pl = 44, pr = 20, pt = 24, pb = 30, mx = Math.max(2.6, ...P.map(p => p.kml)) * 1.1, mn = Math.min(1.2, ...P.map(p => p.kml)) * 0.9;
  const sx = i => pl + i * (W - pl - pr) / (P.length - 1), sy = v => pt + (1 - (v - mn) / (mx - mn)) * (H - pt - pb);
  const ref = (v, cor, t) => `<line x1="${pl}" x2="${W - pr}" y1="${sy(v)}" y2="${sy(v)}" stroke="${cor}" stroke-dasharray="4 4"></line><text x="${pl - 6}" y="${sy(v) + 4}" font-size="11" fill="${cor}" text-anchor="end">${t}</text>`;
  const passo = Math.ceil(P.length / 16);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${ref(CS_META_MOT, '#2BB673', '2,0')}
    <polyline fill="none" stroke="#56A8E8" stroke-width="2.5" points="${P.map((p, i) => `${sx(i)},${sy(p.kml)}`).join(' ')}"></polyline>
    ${P.map((p, i) => `<circle cx="${sx(i)}" cy="${sy(p.kml)}" r="4" fill="${csCor(p.kml)}"></circle>${i % passo === 0 || i === P.length - 1 ? `<text x="${sx(i)}" y="${sy(p.kml) - 9}" font-size="11" fill="#fff" text-anchor="middle">${csN(p.kml)}</text><text x="${sx(i)}" y="${H - 10}" font-size="11" fill="#DCE8E3" text-anchor="middle">${p.rot}</text>` : ''}`).join('')}</svg>`;
}

rota('/operacao/consumo', async tela => {
  if (typeof plCss !== 'undefined' && !document.getElementById('pl-css')) document.head.insertAdjacentHTML('beforeend', plCss);
  document.body.classList.add('pl-largo'); if (typeof vgCardsCss === 'function') vgCardsCss();
  const P = estado.params, hoje = hojeISO(), ini = P.get('de') || somaDias(hoje, -29), fim = P.get('ate') || hoje;
  let ls, hist, seg, kc;
  try { [ls, hist, seg, kc] = await Promise.all([
    api.listar('v_abastecimentos', `data=gte.${somaDias(ini, -90)}&data=lte.${fim}&status=neq.cancelado&combustivel=ilike.diesel*&order=data_hora.asc&limit=5000`),
    api.rpc('frota_historico', {}).catch(() => []),
    api.listar('seguranca_eventos', `inicio=gte.${new Date(ini + 'T00:00:00-03:00').toISOString()}&inicio=lte.${new Date(fim + 'T23:59:59-03:00').toISOString()}&tipo=in.(motor_ligado,velocidade)&select=tipo,motorista,duracao_s&limit=5000`).catch(() => []),
    api.rpc('abastecimentos_km_creare', { p_ini: somaDias(ini, -90), p_fim: fim }).catch(() => [])]); }
  catch (err) { falha(err); return; }
  const frotaEm = a => { const t = new Date(a.data_hora || a.data + 'T12:00:00-03:00').getTime();
    const h = (hist || []).find(x => x.equipamento_id === a.equipamento_id && new Date(x.inicio).getTime() <= t && (!x.fim || new Date(x.fim).getTime() > t)); return (h || (hist || []).find(x => x.equipamento_id === a.equipamento_id && !x.fim))?.frota || a.placa || '—'; };
  // km de referência: hodômetro do Creare no horário do abastecimento; sem leitura do Creare, o km digitado. Divergência acima de 50 km fica destacada.
  const KC = Object.fromEntries((kc || []).map(x => [x.id, +x.km_creare]));
  (ls || []).forEach(a => { const c = KC[a.id], d = +a.km >= 1000 ? +a.km : null; a.kmCreare = c || null; a.kmRef = c || d; a.fonteKm = c ? 'creare' : d ? 'manual' : null; a.diverge = c && d ? Math.round(d - c) : null; if (a.diverge != null && Math.abs(a.diverge) <= 50) a.diverge = null; });
  // km rodado = km de referência deste abastecimento − o do anterior do mesmo veículo (salto de até 6.000 km)
  const porVei = {}; (ls || []).forEach(a => (porVei[a.veiculo_id || a.placa] ||= []).push(a));
  Object.values(porVei).forEach(xs => xs.forEach((a, i) => { const p = xs.slice(0, i).reverse().find(b => b.kmRef); const dk = p && a.kmRef ? a.kmRef - p.kmRef : null;
    a.kmInt = dk > 0 && dk <= 6000 ? dk : null; a.kml = a.kmInt && +a.litros > 0 ? a.kmInt / +a.litros : null; }));
  const todos = (ls || []).filter(a => a.data >= ini).map(a => ({ ...a, frota: frotaEm(a) })).filter(a => /^VER-/.test(a.frota));
  const ok = todos.filter(a => a.kml != null), foraFaixa = ok.filter(a => a.kml < 1 || a.kml > 4), validos = ok.filter(a => a.kml >= 1 && a.kml <= 4);
  const semKm = todos.length - ok.length, divergentes = todos.filter(a => a.diverge != null), manuais = todos.filter(a => a.fonteKm === 'manual');
  const soma = xs => { const km = xs.reduce((s, a) => s + a.kmInt, 0), lit = xs.reduce((s, a) => s + +a.litros, 0), r = xs.reduce((s, a) => s + +a.valor_total, 0); return { km, lit, r, kml: lit ? km / lit : null, n: xs.length }; };
  const grupo = chave => Object.entries(validos.reduce((o, a) => ((o[chave(a) || '—'] ||= []).push(a), o), {})).map(([k, xs]) => ({ k, ...soma(xs) })).sort((a, b) => a.kml - b.kml);
  const G = soma(validos), porFrota = grupo(a => a.frota), porMot = grupo(a => a.motorista);
  const dias = Math.round((new Date(fim) - new Date(ini)) / 864e5) + 1, sem = dias > 45;
  const chaveT = a => { if (!sem) return a.data; const d = new Date(a.data + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const serie = Object.entries(validos.reduce((o, a) => ((o[chaveT(a)] ||= []).push(a), o), {})).sort().map(([d, xs]) => ({ rot: `${d.slice(8)}/${d.slice(5, 7)}`, ...soma(xs) }));
  const segMot = {}; (seg || []).forEach(e => { const k = jcNorm ? jcNorm(e.motorista) : String(e.motorista || '').toUpperCase(); const x = (segMot[k] ||= { ml: 0, mls: 0, vel: 0 }); if (e.tipo === 'motor_ligado') { x.ml++; x.mls += +e.duracao_s || 0; } else x.vel++; });
  const abMot = porMot.filter(x => x.kml < CS_META_MOT), abFr = porFrota.filter(x => x.kml < CS_META_MOT);
  // sugestões montadas dos números (no estilo das plataformas de consumo): onde agir primeiro
  const sug = [];
  if (G.kml != null) sug.push(G.kml >= CS_META_MOT ? `Média geral de ${csN(G.kml)} km/L: na meta do mês (2,0).` : G.kml >= CS_META_CLI ? `Média geral de ${csN(G.kml)} km/L: abaixo da meta do mês (2,0), mas ainda dentro do contrato com o cliente (1,8). Faltam ${csN(CS_META_MOT - G.kml)} km/L.` : `Média geral de ${csN(G.kml)} km/L: abaixo da meta do mês e do contrato com o cliente (1,8). Prioridade alta.`);
  abFr.slice(0, 5).forEach(x => sug.push(`Frota ${x.k}: ${csN(x.kml)} km/L, abaixo da meta de 2,0. Pedir à manutenção para conferir bicos injetores, filtro de ar, vazamentos e calibragem dos pneus; conferir se os abastecimentos foram de tanque cheio.`));
  abMot.slice(0, 6).forEach(x => { const s = segMot[jcNorm ? jcNorm(x.k) : x.k]; const extra = s ? [s.ml && `${s.ml} parada(s) com motor ligado (${Math.round(s.mls / 60)} min)`, s.vel && `${s.vel} excesso(s) de velocidade`].filter(Boolean).join(' e ') : '';
    sug.push(`${x.k}: ${csN(x.kml)} km/L (meta 2,0)${extra ? `, com ${extra} no Creare` : ''}. Orientar sobre marcha lenta, rotação na faixa verde, antecipação de frenagem e velocidade constante.`); });
  if (divergentes.length) sug.push(`${divergentes.length} abastecimento(s) com km digitado diferente do Creare em mais de 50 km (${[...new Set(divergentes.map(x => x.frota))].join(', ')}). A média já usa o km do Creare; corrigir o km digitado e orientar o motorista a conferir o painel antes de lançar.`);
  if (foraFaixa.length) sug.push(`${foraFaixa.length} abastecimento(s) com km/L fora do normal (abaixo de 1 ou acima de 4): provável hodômetro digitado errado ou abastecimento parcial. Ficaram fora das médias; conferir na lista.`);
  if (semKm) sug.push(`${semKm} abastecimento(s) sem km rodado: sem o hodômetro, não entram na média. Cobrar o km no lançamento.`);
  const ed = tem('administrador', 'operacao');
  const card = (cor, ic, t, n, sub) => `<div class="pl-c vg-card" style="--cor:${cor}"><h3>${(typeof VG_IC !== 'undefined' && VG_IC[ic]) || PL_IC[ic] || ''}<span>${t}</span></h3><div class="pl-n">${n}</div><div class="pl-pct" style="text-transform:none;letter-spacing:.2px">${sub}</div></div>`;
  const nome = `Consumo de diesel ${dataBR(ini).replace(/\//g, '-')} a ${dataBR(fim).replace(/\//g, '-')}`;
  tela.innerHTML = `<div class="pl-wrap">
    <div class="topo"><div><h1>Consumo de diesel</h1><p class="sub">Média km/L por frota e por motorista: litros dos abastecimentos lançados e km pelo hodômetro do Creare no horário de cada abastecimento. Meta do mês: 2,0 km/L (o contrato com o cliente é 1,8).</p></div>
      <div class="acoes"><button class="btn" data-cexp="png">Imagem (PNG)</button><button class="btn" data-cexp="pdf">PDF</button><a class="btn" href="#/operacao/abastecimentos">Abastecimentos</a></div></div>
    <form class="filtros pl-barra" id="cs-f"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fim}"></label><button class="btn prim">Ver</button>
      <button type="button" class="btn" data-per="7">Últimos 7 dias</button><button type="button" class="btn" data-per="30">Últimos 30 dias</button></form>
    ${typeof plAbas === 'function' ? plAbas('consumo') : ''}
    <div id="cs-exp"><div class="pl-painel">
      <div class="pl-topo" style="margin-bottom:14px"><img src="logo.png" alt="Verbo"><div class="pl-tit"><h1>CONSUMO DE <b>DIESEL</b></h1><p>MÉDIA KM/L · ABASTECIMENTOS LANÇADOS</p></div><div class="pl-hora"><small>PERÍODO</small>${dataBR(ini)} a ${dataBR(fim)}</div></div>
      <div class="pl-l4" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">
        ${card(csCor(G.kml), 'medidor', 'Média geral', G.kml == null ? '—' : csN(G.kml), `km/L · meta do mês 2,0`)}
        ${card('#56A8E8', 'estrada', 'Km rodados', Math.round(G.km).toLocaleString('pt-BR'), `${validos.length} abastecimento(s) na média · ${csN(G.n ? G.km / G.n : 0, 0)} km por abastecimento`)}
        ${card('#DDA936', 'bomba', 'Diesel', csN(G.lit, 0) + ' L', `${brl(G.r)} · ${G.km ? brl(G.r / G.km) : '—'} por km`)}
        ${card(!porFrota.length ? '#9AA5B1' : abFr.length ? '#EB5757' : '#2BB673', 'caminhao', 'Frotas abaixo da meta', porFrota.length ? abFr.length : '—', porFrota.length ? `de ${porFrota.length} frota(s) com dados · meta 2,0` : 'sem abastecimentos com km no período')}
        ${card(!porMot.length ? '#9AA5B1' : abMot.length ? '#EB5757' : '#2BB673', 'pessoa', 'Motoristas abaixo da meta', porMot.length ? abMot.length : '—', porMot.length ? `de ${porMot.length} motorista(s) com dados · meta 2,0` : 'sem abastecimentos com km no período')}</div>
      <div class="pl-grade" style="margin-top:14px;grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
        <div class="pl-c" style="--cor:#56A8E8"><h3>${PL_IC.caminhao}km/L por frota</h3>${csBarras(porFrota, x => x.k)}</div>
        <div class="pl-c" style="--cor:#2BB673"><h3>${PL_IC.pessoa}km/L por motorista</h3>${csBarras(porMot, x => x.k)}</div></div>
      <div class="pl-c" style="--cor:#DDA936;margin-top:14px"><h3>${PL_IC.alerta}Evolução do km/L ${sem ? 'por semana' : 'por dia'}</h3>${csLinha(serie)}</div>
      <div class="pl-c" style="--cor:#C5A3FF;margin-top:14px"><h3>${PL_IC.prancheta}Sugestões</h3><ul style="margin:8px 0 0;padding-left:18px;line-height:1.6;color:#EAF2EE;font-size:13.5px">${sug.map(s => `<li>${esc(s)}</li>`).join('') || '<li>Sem dados suficientes no período.</li>'}</ul></div>
    </div></div>
    <div class="cartao" style="margin-top:12px"><h2>Km por abastecimento</h2>${todos.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data e hora</th><th>Nº</th><th>Frota</th><th>Placa</th><th>Motorista</th><th>Posto</th><th class="num">Litros</th><th class="num">Km digitado</th><th class="num">Km do Creare</th><th class="num">Km rodado</th><th class="num">km/L</th><th>Situação</th></tr></thead><tbody>
      ${todos.slice().reverse().map(a => { const v = a.kml, fora = v != null && (v < 1 || v > 4);
        return `<tr class="clicavel" onclick="location.hash='#/operacao/abastecimentos/ver/${a.id}'"><td class="nowrap">${csDH(a)}</td><td class="mono">${esc(a.numero)}</td><td><b>${esc(a.frota)}</b></td><td class="mono">${esc(a.placa || '')}</td><td>${esc(a.motorista || '—')}</td><td>${esc(a.posto_nome || a.posto || '')}</td>
        <td class="num">${csN(a.litros)}</td><td class="num" style="${a.diverge != null ? 'color:#E5484D;font-weight:700' : ''}">${+a.km ? (+a.km).toLocaleString('pt-BR') : '—'}</td><td class="num">${a.kmCreare ? Math.round(a.kmCreare).toLocaleString('pt-BR') : '<span class="muted">sem sinal</span>'}</td><td class="num">${a.kmInt ? Math.round(a.kmInt).toLocaleString('pt-BR') : '—'}</td><td class="num"><b style="color:${fora ? '#9AA5B1' : csCor(v)}">${v == null ? '—' : csN(v)}</b></td>
        <td>${v == null ? (+a.km ? '<span class="tag">sem abastecimento anterior com km</span>' : '<span class="tag">sem km</span>') : fora ? '<span class="tag">fora do normal · fora da média</span>' : v >= CS_META_MOT ? '<span class="tag verde">na meta</span>' : v >= CS_META_CLI ? '<span class="tag amarelo">abaixo da meta (acima de 1,8 do cliente)</span>' : '<span class="tag vermelho">abaixo da meta e do cliente</span>'}${a.diverge != null ? ` <span class="tag vermelho" title="A média usa o km do Creare">km digitado diverge do Creare (${a.diverge > 0 ? '+' : ''}${a.diverge.toLocaleString('pt-BR')} km)</span>` : ''}${a.fonteKm === 'manual' ? ' <span class="tag">km manual (Creare sem sinal)</span>' : ''}</td></tr>`; }).join('')}</tbody></table></div>`
      : '<div class="vazio">Nenhum abastecimento de diesel de frota VER no período.</div>'}
      <p class="muted">${divergentes.length ? `<b style="color:#E5484D">${divergentes.length} abastecimento(s) com km digitado diferente do Creare</b> (mais de 50 km): a média usa o km do Creare; corrija o km digitado no lançamento. ` : ''}${manuais.length ? `${manuais.length} abastecimento(s) sem leitura do Creare no horário usam o km digitado. ` : ''}Km de referência = hodômetro do Creare no horário do abastecimento (até 2 h antes ou depois); sem sinal do Creare, o km digitado. Km rodado = km de referência deste abastecimento − o do abastecimento anterior do mesmo veículo; o primeiro lançamento mostra o km, mas não tem km rodado nem km/L. km/L = km rodado ÷ litros abastecidos. Abastecimento parcial distorce o valor de um lançamento, mas não a média do período. As médias somam km e litros (não é média de médias). Só diesel e frotas VER; valores abaixo de 1 ou acima de 4 km/L ficam fora das médias por indicarem erro de lançamento.${ed ? '' : ''}</p></div></div>`;
  const f = $('#cs-f', tela), ir = d => { location.hash = '#/operacao/consumo?' + new URLSearchParams({ de: d.de, ate: d.ate }); };
  f.onsubmit = e => { e.preventDefault(); ir(formDados(f)); };
  $$('[data-per]', tela).forEach(b => b.onclick = () => ir({ de: somaDias(hoje, -(+b.dataset.per) + 1), ate: hoje }));
  const imagem = async () => { if (!window.html2canvas) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    return html2canvas($('#cs-exp'), { scale: 2, useCORS: true, backgroundColor: '#F3F5F4', logging: false, windowWidth: 1700, width: 1600,
      onclone: d => { const el = d.getElementById('cs-exp'); if (!el) return; el.style.width = '1600px'; el.style.padding = '16px';
        el.querySelectorAll('svg[viewBox]').forEach(sv => { const [, , w, h] = sv.getAttribute('viewBox').split(' ').map(Number); if (w <= 300) return; const ww = sv.closest('.pl-grade') ? 740 : 1520;
          sv.setAttribute('width', ww); sv.setAttribute('height', Math.round(ww * h / w)); sv.style.width = ww + 'px'; sv.style.height = Math.round(ww * h / w) + 'px'; }); } }); };
  window.PL_CAP = { k: 'consumo', nome, imagem };
  $$('[data-cexp]', tela).forEach(b => b.onclick = () => ocupado(b, async () => { try { const cv = await imagem();
    if (b.dataset.cexp === 'png') cv.toBlob(bl => baixarArquivo(bl, nome + '.png'), 'image/png');
    else { await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'); const pdf = new jspdf.jsPDF({ orientation: 'portrait', unit: 'px', format: [cv.width, cv.height] }); pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, cv.width, cv.height); pdf.save(nome + '.pdf'); }
  } catch (err) { falha(err); } }));
});

// ---------- Km lançado na Manutenção: confere com o Creare no mesmo horário (sem Creare, com o abastecimento próximo) antes de salvar ----------
let _kmConferido = false;
document.addEventListener('submit', async e => {
  const f = e.target; if (f.id !== 'f-hod' || _kmConferido) return;
  const d = formDados(f), km = Number(String(d.km || '').replace(/\D/g, ''));
  if (!km || !d.equipamento_id || d.correcao) return;
  e.preventDefault(); e.stopImmediatePropagation();
  let al = null; try { al = await api.rpc('km_conferir', { p_eq: d.equipamento_id, p_em: d.quando ? new Date(d.quando).toISOString() : new Date().toISOString(), p_km: km, p_origem: 'manual' }); } catch (err) { al = null; }
  if (al) { const r = await modal(`<form><h2>Confira o km</h2><p>${esc(al)}</p><p class="muted">Se o km estiver certo (ex.: o Creare estava sem sinal ou o hodômetro foi trocado), salve mesmo assim e explique na observação.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar e corrigir</button><button class="btn prim">Salvar mesmo assim</button></div></form>`);
    if (!r) return; }
  _kmConferido = true; try { f.requestSubmit(); } finally { setTimeout(() => { _kmConferido = false; }, 0); }
}, true);
