// Verbo Gestão — Uso do tempo pelo Creare (produtividade, paradas sem produção e filas), refeito para leitura clara.
// Dados: rpc dm_frotas + dmCalc (dm.js). A DM oficial fica em DM das frotas (pela manutenção).
'use strict';

const CU_GR = [['prod', 'Produtiva', '#0B8457', '#fff'], ['par', 'Parada sem produção', '#DDA936', '#2B1F00'], ['man', 'Manutenção', '#C62828', '#fff'],
  ['at', 'Atolado / aguardando SOS', '#6a4ce2', '#fff'], ['sa', 'Sem apontamento', '#9AA6AC', '#10241C']];
const cuP = (v, t) => t ? Math.round(v / t * 1000) / 10 : 0;
const cuPF = v => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
const cuH = v => Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' h';
const cuRGB = h => { if (h.length === 4) h = '#' + [...h.slice(1)].map(c => c + c).join(''); return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); };

(() => { if (document.getElementById('cu-css')) return; const s = document.createElement('style'); s.id = 'cu-css'; s.textContent = `
.cu-leg { display:flex; flex-wrap:wrap; gap:14px; margin:4px 0 12px; font-size:13px } .cu-leg span { display:inline-flex; align-items:center; gap:6px }
.cu-leg i { width:12px; height:12px; border-radius:3px; display:inline-block }
.cu-row { display:grid; grid-template-columns: 130px 1fr 70px; gap:12px; align-items:center; padding:7px 0; border-bottom:1px solid #EEF1F3 }
.cu-row .f { font-weight:700 } .cu-row .f small { display:block; font-weight:400; color:#6B7378 } .cu-row .v { text-align:right; font-weight:800; font-variant-numeric: tabular-nums }
.cu-bar { display:flex; height:26px; border-radius:6px; overflow:hidden; gap:2px; background:#fff }
.cu-bar div { display:flex; align-items:center; justify-content:center; font-size:11.5px; font-weight:700; white-space:nowrap; overflow:hidden; min-width:0 }
.cu-cards { display:grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap:12px }
.cu-card { border:1px solid #E3E8EC; border-top:4px solid #0B8457; border-radius:12px; padding:12px 14px; background:#fff }
.cu-card.ab { border-top-color:#C62828 } .cu-ct { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:8px }
.cu-dm { font-size:24px; font-weight:800; text-align:right; line-height:1 } .cu-dm small { display:block; font-size:11px; font-weight:600; color:#6B7378 } .cu-card.ab .cu-dm { color:#C62828 }
.cu-kv { display:flex; justify-content:space-between; font-size:13px; padding:3px 0; border-bottom:1px dashed #EEF1F3 } .cu-kv span { color:#6B7378 }
.cu-tag { margin-top:8px; font-size:12px; font-weight:700; border-radius:8px; padding:5px 8px } .cu-tag.r { background:#FBE3E1; color:#8E1B1B } .cu-tag.g { background:#E3F1EB; color:#00573D } .cu-tag.y { background:#FBF1D9; color:#6B4A00 }
@media (max-width: 700px) { .cu-row { grid-template-columns: 1fr; gap:4px } .cu-row .v { text-align:left } }`; document.head.append(s); })();

// situação de cada frota em cartões (substitui a lista corrida de destaques)
function cuDestaques(R) {
  const fim = new Date(R.fim);
  return `<div class="cu-cards">${R.fr.map(f => {
    const pior = f.porDia.filter(x => x.dm != null && x.dm < 1).sort((a, b) => a.dm - b.dm)[0];
    const det = R.det.filter(x => x.placa === f.placa && x.cl === 'manutencao'), ult = det[det.length - 1];
    const aberta = ult && Math.abs(new Date(ult.fim) - fim) < 120000;
    let iniAb = null; if (aberta) { iniAb = det.slice().reverse().reduce((acc, x) => acc && Math.abs(new Date(acc.inicio) - new Date(x.fim)) < 120000 ? x : acc, ult); }
    const ab = f.dm != null && f.dm < DM_META, falta = ab ? (DM_META - f.dm) * 100 : 0;
    return `<div class="cu-card ${ab ? 'ab' : ''}"><div class="cu-ct"><b>${esc(f.frota)}</b><span class="cu-dm">${dmP(f.dm)}<small>DM no Creare</small></span></div>
      <div class="cu-kv"><span>Produtivo</span><b>${cuPF(cuP(f.prod, f.H))}</b></div>
      <div class="cu-kv"><span>Em manutenção</span><b>${cuH(f.man)}</b></div>
      ${f.at > 0.05 ? `<div class="cu-kv"><span>Atolado / ag. SOS</span><b>${cuH(f.at)}</b></div>` : ''}
      ${pior ? `<div class="cu-kv"><span>Pior dia</span><b>${dmDiaCurto(pior.dia)} · ${cuH(pior.man)}</b></div>` : ''}
      ${ab ? `<div class="cu-tag r">${dmF(falta)} pontos abaixo da meta de 96%</div>` : '<div class="cu-tag g">Dentro da meta de 96%</div>'}
      ${aberta ? `<div class="cu-tag y">${esc((ult.mensagem || 'Manutenção').toLowerCase())} desde ${dmHoraSP(iniAb.inicio)} · ${dmF((fim - new Date(iniAb.inicio)) / 36e5)} h até agora</div>` : ''}</div>`; }).join('')}</div>
    <p class="muted" style="margin:8px 0 0">Para ficar em 96%, o período comporta no máximo ${dmF(R.H * (1 - DM_META))} h de manutenção por frota. DM oficial: <a href="#/operacao/dm">DM das frotas</a> (pelas OS).</p>`;
}

function cuEmpilhadas(fr) {
  return `<div class="cu-leg">${CU_GR.map(([, t, c]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>` + fr.map(f => {
    const segs = CU_GR.map(([k, t, c, tc]) => ({ t, c, tc, h: f[k], p: cuP(f[k], f.H) })).filter(s => s.p > 0);
    return `<div class="cu-row"><div class="f">${esc(f.frota)}</div><div class="cu-bar">${segs.map(s => `<div style="width:${s.p}%;background:${s.c};color:${s.tc}" title="${esc(s.t)}: ${cuH(s.h)} (${cuPF(s.p)})">${s.p >= 9 ? Math.round(s.p) + '%' : ''}</div>`).join('')}</div>
      <div class="v" title="tempo produtivo">${cuPF(cuP(f.prod, f.H))}</div></div>`; }).join('');
}

rota('/operacao/dm/creare', async tela => {
  const P = estado.params, hoje = hojeISO(), ini = P.get('de') || hoje.slice(0, 8) + '01', fim = P.get('ate') || hoje;
  tela.innerHTML = '<div class="cartao vazio">Lendo os apontamentos do Creare…</div>';
  let d; try { d = await api.rpc('dm_frotas', { p_ini: new Date(ini + 'T00:00:00-03:00').toISOString(), p_fim: new Date(fim + 'T23:59:59-03:00').toISOString() }); } catch (err) { falha(err); return; }
  if (!d) { tela.innerHTML = '<div class="cartao vazio">Sem permissão para ver este relatório.</div>'; return; }
  const R = dmCalc(d), C = R.C;
  const paradas = R.tl.filter(x => x.g === 'Parada sem produção').map(x => ({ rot: x.t, v: Object.values(x.v).reduce((a, b) => a + b, 0) })).sort((a, b) => b.v - a.v).slice(0, 10);
  tela.innerHTML = `<div class="topo"><div><h1>Uso do tempo pelo Creare</h1><p class="sub">Como as horas de cada frota foram usadas, pelos apontamentos dos motoristas (E09) · ${dataBR(ini)} a ${dataBR(fim)} · a DM oficial está em <a href="#/operacao/dm">DM das frotas</a></p></div>
      <div class="acoes"><button class="btn prim" id="cu-pdf">⬇ Relatório em PDF</button><a class="btn" href="#/operacao/dm">DM das frotas</a></div></div>
    <form class="filtros cartao" id="cu-f" style="margin-bottom:12px"><label>De <input type="date" name="de" value="${ini}"></label><label>Até <input type="date" name="ate" value="${fim}"></label><button class="btn prim">Ver</button></form>
    ${R.fr.length ? `<div class="mk-hero">
      <div class="mk-t"><div class="r">Tempo produtivo</div><div class="n">${cuPF(cuP(C.prod, C.H))}</div><div class="s">${cuH(C.prod)} de ${cuH(C.H)} · ${R.fr.length} frota(s) com Creare</div></div>
      <div class="mk-t"><div class="r">Parada sem produção</div><div class="n">${cuPF(cuP(C.par, C.H))}</div><div class="s">${cuH(C.par)} · filas, refeição, descanso…</div></div>
      <div class="mk-t"><div class="r">Manutenção (apontada)</div><div class="n">${cuPF(cuP(C.man, C.H))}</div><div class="s">${cuH(C.man)}</div></div>
      <div class="mk-t"><div class="r">Sem apontamento</div><div class="n">${cuPF(cuP(C.sa, C.H))}</div><div class="s">${cuH(C.sa)} · ${cuH(C.just)} justificadas pela torre</div></div>
      <div class="mk-t"><div class="r">Atolado / aguardando SOS</div><div class="n">${cuH(C.at)}</div><div class="s">${cuPF(cuP(C.at, C.H))} do tempo</div></div></div>
    <div class="cartao"><h2>Como as horas foram usadas, por frota</h2><p class="muted" style="margin-top:0">Cada barra soma 100% das horas da frota no período. À direita, o tempo produtivo. Passe o mouse em cada parte para ver as horas.</p>${cuEmpilhadas(R.fr)}</div>
    <div>
      <div class="cartao"><h2>Onde a frota fica parada sem produzir</h2>${mkBarras(paradas, cuH, 'Nenhuma parada sem produção no período.')}</div>
      <div class="cartao"><h2>Situação de cada frota</h2>${cuDestaques(R)}</div></div>
    <div class="cartao"><h2>Horas por frota</h2><div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th class="num">Horas</th><th class="num">Produtivas</th><th class="num">Paradas sem produção</th><th class="num">Manutenção</th><th class="num">Atolado</th><th class="num">Sem apontamento</th></tr></thead><tbody>
      ${R.fr.map(f => `<tr><td data-r="Frota"><b>${esc(f.frota)}</b></td><td class="num" data-r="Horas">${cuH(f.H)}</td><td class="num" data-r="Produtivas"><b>${cuH(f.prod)}</b> · ${cuPF(cuP(f.prod, f.H))}</td>
        <td class="num" data-r="Paradas">${cuH(f.par)} · ${cuPF(cuP(f.par, f.H))}</td><td class="num" data-r="Manutenção">${cuH(f.man)}</td><td class="num" data-r="Atolado">${cuH(f.at)}</td><td class="num" data-r="Sem apontamento">${cuH(f.sa)}${f.just ? ` <span class="muted">(${cuH(f.just)} justif.)</span>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
    ${R.just.length ? `<div class="cartao"><h2>Sem apontamento: justificativas da torre</h2><div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Frota</th><th>Início</th><th>Fim</th><th class="num">Horas</th><th>Responsável</th><th>Justificativa</th></tr></thead><tbody>
      ${R.just.map(x => `<tr><td data-r="Frota">${esc(dmNomeF(x.frota, x.placa))}</td><td data-r="Início">${dmHoraSP(x.inicio)}</td><td data-r="Fim">${dmHoraSP(x.fim)}</td><td class="num" data-r="Horas">${cuH(x.h)}</td><td data-r="Responsável">${esc(DM_RESP_C[x.resp] || x.resp || '')}</td><td data-r="Justificativa">${esc(x.justificativa || x.motivo || '')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <details class="cartao mk-def"><summary><b>Critérios</b></summary><ul style="margin:6px 0 0;padding-left:18px">${DM_CRITERIOS.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>`
    : '<div class="cartao vazio">Nenhuma frota com apontamento do Creare no período.</div>'}`;
  const f = $('#cu-f'); f.onsubmit = e => { e.preventDefault(); location.hash = `#/operacao/dm/creare?de=${f.de.value}&ate=${f.ate.value}`; };
  $('#cu-pdf').onclick = e => R.fr.length ? ocupado(e.target, () => cuPdf(R, ini, fim, paradas).catch(falha)) : aviso('Nada para exportar no período.', true);
});

async function cuPdf(R, ini, fim, paradas) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const E = (await empresasL().catch(() => []))[0] || {}, IMG = await imagensTimbrado(false), Cc = R.C, K = VGP.C;
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, TOPO = 40, BASE = 268, W = MR - ML;
  const feitas = new Set(), moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (!feitas.has(pg)) { feitas.add(pg); molduraTimbrado(doc, E, IMG); } };
  let y = 46; const precisa = h => { if (y + h > BASE) { doc.addPage(); moldura(); y = TOPO + 6; } };
  const sec = t => { precisa(18); doc.setFillColor(...K.verde); doc.rect(ML, y - 3.8, 1.4, 5, 'F'); VGP.txt(doc, t, ML + 3.5, y, { sz: 10.5, b: true, cor: K.verde }); y += 6; };
  moldura();
  VGP.txt(doc, 'Uso do tempo pelo Creare', ML, y, { sz: 16, b: true }); y += 6;
  VGP.txt(doc, `${dataBR(ini)} a ${dataBR(fim)} · apontamentos dos motoristas (E09) · ${R.fr.length} frota(s) · gerado em ${dataHoraBR(new Date().toISOString())}`, ML, y, { sz: 8, cor: K.cinza }); y += 6;
  y = VGP.cards(doc, ML, y, W, [{ r: 'Tempo produtivo', v: cuPF(cuP(Cc.prod, Cc.H)), s: cuH(Cc.prod) + ' de ' + cuH(Cc.H) }, { r: 'Parada sem produção', v: cuPF(cuP(Cc.par, Cc.H)), s: cuH(Cc.par) },
    { r: 'Manutenção apontada', v: cuPF(cuP(Cc.man, Cc.H)), s: cuH(Cc.man) }, { r: 'Sem apontamento', v: cuPF(cuP(Cc.sa, Cc.H)), s: cuH(Cc.sa) + ' (' + cuH(Cc.just) + ' justif.)' }]);
  sec('Como as horas foram usadas, por frota');
  // legenda
  let lx = ML; CU_GR.forEach(([, t, c]) => { doc.setFillColor(...cuRGB(c)); doc.roundedRect(lx, y - 2.6, 3, 3, 0.5, 0.5, 'F'); VGP.txt(doc, t, lx + 4, y, { sz: 7.2 }); doc.setFontSize(7.2); lx += 4 + doc.getTextWidth(t) + 6; }); y += 5;
  const rotW = 36, valW = 16, bx = ML + rotW, bw = W - rotW - valW;
  precisa(R.fr.length * 8 + 4);
  R.fr.forEach(f => { VGP.txt(doc, VGP.corta(doc, f.frota, rotW - 2, 7.5), ML, y + 4, { sz: 7.5, b: true });
    let x = bx; CU_GR.forEach(([k, , c, tc]) => { const p = cuP(f[k], f.H); if (p <= 0) return; const w = bw * p / 100;
      doc.setFillColor(...cuRGB(c)); doc.rect(x, y, Math.max(0.3, w - 0.5), 6, 'F');
      if (w >= 11) VGP.txt(doc, Math.round(p) + '%', x + w / 2, y + 4.1, { sz: 6.8, b: true, al: 'center', cor: cuRGB(tc) }); x += w; });
    VGP.txt(doc, cuPF(cuP(f.prod, f.H)), MR, y + 4, { sz: 7.5, b: true, al: 'right' }); y += 8; });
  VGP.txt(doc, 'À direita: tempo produtivo da frota.', ML, y + 1, { sz: 6.8, cor: K.cinza }); y += 7;
  if (paradas.length) { sec('Onde a frota fica parada sem produzir'); precisa(paradas.length * 6.4 + 6); y = VGP.barrasH(doc, { x: ML, y: y + 2, w: W * 0.85, itens: paradas, fmt: cuH, rotW: 58 }); }
  sec('Horas por frota');
  doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR, top: TOPO + 6, bottom: 297 - BASE }, theme: 'grid', willDrawPage: moldura,
    head: [['Frota', 'Horas', 'Produtivas', 'Paradas sem produção', 'Manutenção', 'Atolado', 'Sem apontamento']],
    body: R.fr.map(f => [f.frota, cuH(f.H), `${cuH(f.prod)} · ${cuPF(cuP(f.prod, f.H))}`, `${cuH(f.par)} · ${cuPF(cuP(f.par, f.H))}`, cuH(f.man), cuH(f.at), cuH(f.sa)]),
    styles: { font: 'helvetica', fontSize: 7.8, textColor: K.texto, lineColor: K.borda, lineWidth: 0.15, cellPadding: 1.5 }, headStyles: { fillColor: K.verde, textColor: 255 },
    columnStyles: { 0: { fontStyle: 'bold' }, 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } } });
  y = doc.lastAutoTable.finalY + 6;
  precisa(14); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...K.cinza);
  const ln = doc.splitTextToSize('Produtivas: deslocamento, carregamento, amarração, aperto/reaperto, descarga e limpeza. Paradas sem produção: filas, aguardando documento, jornada e troca de turno, descanso, refeição, necessidades, abastecimento e outras. Sem apontamento: período sem registro do motorista. A DM oficial é calculada pelas ordens de serviço (DM das frotas).', W);
  doc.text(ln, ML, y);
  paginarTimbrado(doc, false);
  doc.save(`Uso do tempo Creare ${ini} a ${fim}.pdf`);
}
