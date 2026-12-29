// ===================== Pedágio (Sem Parar) e adiantamentos do cliente =====================
// Pedágio: extrato do Sem Parar importado; cada passagem é ligada à viagem pelo ciclo do caminhão (chegada anterior → chegada).
// Pedágio das viagens (ida e volta) = coberto pelo adiantamento de pedágio do cliente. Passagem sem viagem e tarifas/multas/juros da conta = custo da Verbo.
// Adiantamentos do cliente: "pedágio" (mensal) e "aporte" (início das operações). Abatimento = quitação por compensação.
const TIPO_ADC = { aporte: ['Aporte (início das operações)', 'azul'], pedagio: ['Adiantamento de pedágio', 'amarelo'] };
const mesRot = m => new Date(m + 'T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const mesFim = m => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(b === 12 ? a + 1 : a, b === 12 ? 0 : b, 1)).toISOString().slice(0, 10); };

// lê todas as linhas (a API devolve no máximo 1.000 por vez)
async function pedTodos(q) { const out = []; for (let o = 0; ; o += 1000) { const r = await api.listar('pedagio_passagens', `${q}&limit=1000&offset=${o}`); out.push(...r); if (r.length < 1000) break; } return out; }

// estilo sóbrio da tela de pedágios: cor só onde indica algo (vencido, falta, atenção)
function pdEstilo() { if (document.getElementById('pd-css')) return; const st = document.createElement('style'); st.id = 'pd-css'; st.textContent = `
  .pd-resumo{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));padding:0;margin-bottom:14px}
  .pd-resumo .pd-met{padding:14px 18px;border-left:1px solid #E6E9EB}.pd-resumo .pd-met:first-child{border-left:0}
  .pd-num{font-size:22px;font-weight:700;color:#1F2A33;line-height:1.2}.pd-rot{font-size:12.5px;color:#5F6B75;margin-top:3px}
  .pd-num.erro,.pd-erro{color:#B42318}.pd-num.alerta,.pd-alerta{color:#9A6700}.pd-ok{color:#1E7A4C}
  .pd-sit{font-weight:600;font-size:13px;white-space:nowrap}
  .pd-titulo{display:flex;justify-content:space-between;align-items:baseline;gap:10px;flex-wrap:wrap}.pd-titulo h2{margin:0}
  .pd-sub{color:#5F6B75;font-size:13px;margin:4px 0 12px}
  details.pd-ajuda{margin-top:10px;font-size:12.5px;color:#5F6B75}details.pd-ajuda summary{cursor:pointer;color:#22628C;width:max-content}
  .pd-barra{height:8px;border-radius:4px;background:#EEF1F3;overflow:hidden;position:relative}.pd-barra>i{position:absolute;top:0;bottom:0;left:0;background:#2F5D7C}.pd-barra>b{position:absolute;top:0;bottom:0;background:#A9BFCF}
  tr.pd-total td{border-top:2px solid #D5DADE;font-weight:600}`; document.head.append(st); }

// ---------- leitura do extrato do Sem Parar ----------
async function pedLerExtrato(arq) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const wb = XLSX.read(await arq.arrayBuffer(), { type: 'array' }), out = [];
  const hora = v => typeof v === 'number' ? new Date(Math.round(v % 1 * 86400) * 1000).toISOString().slice(11, 19) : String(v || '00:00:00').trim().padStart(8, '0').slice(0, 8);
  const dia = v => typeof v === 'number' ? new Date(Math.round((v - 25569) * 86400) * 1000).toISOString().slice(0, 10)
    : (m => m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null)(String(v || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/));
  for (const nome of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null });
    const hi = rows.slice(0, 10).findIndex(r => (r || []).map(vfNorm).includes('placa_veiculo'));
    if (hi < 0) continue;
    const h = rows[hi].map(vfNorm), c = k => h.indexOf(k);
    for (const r of rows.slice(hi + 1)) {
      const d = dia(r[c('data')]); if (!d) continue;
      const placa = r[c('placa_veiculo')];
      out.push({ fatura: r[c('numero_da_fatura')] == null ? null : String(r[c('numero_da_fatura')]), data_hora: `${d}T${hora(r[c('horario')])}`, placa: placa ? String(placa) : '',
        tipo_veiculo: r[c('tipo_do_veiculo')] || '', praca: r[c('descricao')] || '', sentido: r[c('sentido_da_praca')] || '', tipo_uso: r[c('tipo_de_uso')] || 'PASSAGENS',
        valor: vfNum(r[c('valor_r')]), dc: r[c('debito_credito')] || '', vale: c('viagem_de_vale_pedagio') >= 0 ? r[c('viagem_de_vale_pedagio')] : null, embarcador: c('embarcador') >= 0 ? r[c('embarcador')] : null });
    }
  }
  if (!out.length) throw new Error('Não achei lançamentos no arquivo. Use o Excel de "Lançamentos" exportado do site do Sem Parar.');
  return out;
}

// lista das passagens do ciclo de uma viagem (ida vazia + volta carregada)
async function pedModal(vid) {
  const [v] = await api.listar('viagens', `id=eq.${vid}&select=numero,saida_em,chegada_em`);
  const ps = await api.listar('pedagio_passagens', `viagem_id=eq.${vid}&tipo_uso=eq.PASSAGENS&order=data_hora`);
  ps.sort((a, b) => (a.data_hora_ajustada || a.data_hora).localeCompare(b.data_hora_ajustada || b.data_hora));
  const sent = p => /LESTE/i.test(p.praca || '') ? 'carregado (leste)' : /OESTE/i.test(p.praca || '') ? 'vazio (oeste)' : '';
  const ok = ps.filter(p => !p.suspeita), tot = ok.reduce((a, p) => a + Number(p.valor), 0);
  modal(`<div><h2>Pedágios · ${esc(v?.numero || '')}</h2><p class="muted">Saída ${dataHoraBR(v?.saida_em) || '—'} · chegada ${dataHoraBR(v?.chegada_em) || '—'} · ${ok.filter(p => /OESTE/i.test(p.praca || '')).length} passagens na ida vazia e ${ok.filter(p => /LESTE/i.test(p.praca || '')).length} na volta carregada · <b>${brl(tot)}</b></p>
    <div class="tabela-wrap" style="max-height:60vh;overflow:auto"><table class="tabela compacta"><thead><tr><th>Data/hora</th><th>Praça</th><th>Sentido</th><th class="num">Valor</th><th>Observação</th></tr></thead><tbody>
    ${ps.map(p => `<tr${p.suspeita ? ' style="background:#FDECEA"' : p.data_hora_ajustada ? ' style="background:#FFF8E6"' : ''}><td class="nowrap">${dataHoraBR(p.data_hora_ajustada || p.data_hora)}</td><td>${esc(p.praca || '')}</td><td>${sent(p)}</td><td class="num">${brl(p.valor)}</td><td class="muted">${esc(p.observacao || '')}</td></tr>`).join('')}
    </tbody></table></div><div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`);
}

async function pedLancarNota(fatura = '', tot = null, iniF = '') {
    const [vs, ccs] = await Promise.all([api.listar('vinculos_comerciais', 'parte=eq.fornecedor&ativo=eq.true&descricao=ilike.*ped*g*&select=fornecedor_id,f:fornecedores(razao_social,nome_fantasia)').catch(() => []), centros().catch(() => [])]);
    const fs = [...new Map(vs.map(v => [v.fornecedor_id, v.f?.nome_fantasia || v.f?.razao_social])).entries()];
    if (!fs.length) return aviso('Nenhum fornecedor com vínculo de pedágio. Cadastre o fornecedor (ex.: Via Rondon) e crie o vínculo "Pedágio" no cadastro dele.', true);
    const comp = (iniF || hojeISO()).slice(0, 7);
    const r = await modal(`<form><h2>Lançar nota e boleto de pedágio</h2>${fatura ? `<p>Fatura <b>${esc(fatura)}</b> · passagens importadas: <b>${brl(tot)}</b></p>` : '<p class="muted">Para fornecedor sem extrato importado (ex.: Via Rondon), informe a referência da fatura, se houver.</p>'}<div class="form">
      <label class="campo">Fornecedor<select name="fornecedor_id">${fs.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('')}</select></label>
      <label class="campo">Fatura / referência<input name="fatura" value="${esc(fatura)}" ${fatura ? 'readonly' : ''}></label>
      <label class="campo">Competência<input type="month" name="competencia" value="${comp}" required></label>
      <label class="campo">Nº da nota fiscal<input name="documento" required></label>
      <label class="campo">Valor da nota / boleto (R$)<input type="number" step="0.01" min="0.01" name="valor" value="${tot != null ? Number(tot).toFixed(2) : ''}" required></label>
      <label class="campo">Vencimento do boleto<input type="date" name="vencimento" required></label>
      <label class="campo">Centro de custo<select name="centro_custo_id" required>${opcoes(ccs.filter(c => c.ativo), null, c => c.nome, null, 'Selecione…')}</select></label>
      <label class="campo largo">Observação<input name="observacao"></label>
      <label class="campo largo">Nota fiscal e boleto (PDF)<input type="file" name="arquivos" accept="application/pdf,image/*" multiple required></label></div>
      <p class="muted">Gera a conta a pagar para o financeiro. Se o valor da nota for diferente das passagens importadas, a diferença fica marcada na conciliação para conferência.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn prim">Lançar e enviar ao financeiro</button></div></form>`,
      { validar: d => !d.arquivos?.length ? 'Anexe a nota fiscal e o boleto.' : null });
    if (!r) return;
    try { const res = await api.rpc('pedagio_fatura_lancar', { p: { ...r, competencia: r.competencia + '-01', arquivos: undefined } });
      await anexar('titulo', res.titulo_id, r.arquivos, 'Nota fiscal e boleto de pedágio').catch(() => {});
      const dif = res.valor_passagens != null ? Number(r.valor) - Number(res.valor_passagens) : null;
      aviso(`Conta a pagar criada e enviada ao financeiro.${dif != null && Math.abs(dif) > 0.05 ? ` Atenção: a nota difere das passagens importadas em ${brl(dif)}.` : ''}`); navegar();
    } catch (err) { falha(err); } }

function pedBotoes() {
  $('#ped-nota')?.addEventListener('click', () => pedLancarNota());
  $('#ped-imp')?.addEventListener('click', () => $('#ped-arq').click());
  $('#ped-arq')?.addEventListener('change', async ev => { const arq = ev.target.files[0]; ev.target.value = ''; if (!arq) return;
    try { const ls = await pedLerExtrato(arq);
      if (!await confirmar(`Importar ${ls.length} lançamento(s) do Sem Parar (${arq.name})? Lançamentos que já estão no sistema são ignorados.`, { botao: 'Importar' })) return;
      const r = await api.rpc('pedagio_importar', { p_linhas: ls, p_arquivo: arq.name });
      aviso(`${r.novas} lançamento(s) novos · ${r.repetidas} já estavam no sistema · ${r.ligadas} passagem(ns) ligadas a viagens.`); navegar(); } catch (err) { falha(err); } });
}
// gráfico do controle semanal: custo acumulado (realizado e previsto) contra o adiantamento, e custo diário
let pedGraficoPend = null;
function pedGrafico(el, elDia, elLeg, S, ad) {
  if (!el || !S.length) return;
  const AZ = '#2F5D7C', AZC = '#9DB6C9', GR = '#E6E9EB', TX = '#5F6B75', REF = '#9A6700';
  const kfmt = v => v >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: v >= 10000 ? 0 : 1 }) + ' mil' : brl(v);
  const dR = d => d.slice(8, 10) + '/' + d.slice(5, 7);
  const iR = S.reduce((a, s, i) => s.real ? i : a, -1), temPrev = iR < S.length - 1 && S.some(s => !s.real && s.v > 0);
  elLeg.innerHTML = `<i style="display:inline-block;width:14px;height:2px;background:${AZ};vertical-align:middle;margin-right:5px"></i>Realizado`
    + (temPrev ? `<i style="display:inline-block;width:14px;border-top:2px dashed ${AZ};vertical-align:middle;margin:0 5px 0 14px"></i>Previsão` : '')
    + (ad > 0 ? `<i style="display:inline-block;width:14px;border-top:2px dashed ${REF};vertical-align:middle;margin:0 5px 0 14px"></i>Adiantamento` : '');
  const tip = document.createElement('div');
  tip.style.cssText = 'position:absolute;pointer-events:none;background:#fff;border:1px solid #D5DADE;border-radius:6px;padding:6px 9px;font-size:12.5px;color:#1F2A33;box-shadow:0 2px 6px rgba(0,0,0,.08);display:none;white-space:nowrap;z-index:2';
  const desenha = () => {
    const W = Math.max(320, el.clientWidth), H = 250, ml = 70, mr = 20, mt = 14, mb = 26, w = W - ml - mr, h = H - mt - mb, n = S.length;
    const top = Math.max(1, ad || 0, S[n - 1].ac) * 1.1, x = i => ml + (n < 2 ? w / 2 : i * w / (n - 1)), y = v => mt + h - v / top * h;
    const passo = [1, 2, 2.5, 5, 10].map(m => m * 10 ** Math.floor(Math.log10(top / 4))).find(p => top / p <= 5) || top / 4;
    let g = ''; for (let v = passo; v < top; v += passo) g += `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="${GR}"/><text x="${ml - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11.5" fill="${TX}">${kfmt(v)}</text>`;
    const cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 70))));
    let xl = ''; S.forEach((s, i) => { if ((i % cada === 0 && (n - 1 - i) * w / Math.max(1, n - 1) >= 44) || i === n - 1) xl += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}" font-size="11.5" fill="${TX}">${dR(s.d)}</text>`; });
    const real = S.slice(0, iR + 1), linha = pts => pts.map((s, k) => `${k ? 'L' : 'M'}${x(S.indexOf(s)).toFixed(1)},${y(s.ac).toFixed(1)}`).join('');
    const area = real.length ? `${linha(real)}L${x(iR)},${y(0)}L${x(0)},${y(0)}Z` : '';
    const prevP = temPrev ? linha(S.slice(iR)) : '';
    const fim = S[n - 1], lastR = real[real.length - 1]; const perto = ad > 0 && temPrev && Math.abs(y(fim.ac) - y(ad)) < 22;
    el.innerHTML = `<svg width="${W}" height="${H}" style="display:block;font-family:inherit">${g}
      <line x1="${ml}" x2="${W - mr}" y1="${y(0)}" y2="${y(0)}" stroke="#C3C9CE"/>${xl}
      ${ad > 0 ? `<line x1="${ml}" x2="${W - mr}" y1="${y(ad)}" y2="${y(ad)}" stroke="${REF}" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - mr}" y="${perto ? Math.max(y(fim.ac), y(ad)) + 16 : y(ad) - 6}" text-anchor="end" font-size="12" fill="${REF}" font-weight="600">Adiantamento ${brl(ad)}</text>` : ''}
      ${area ? `<path d="${area}" fill="${AZ}" opacity=".08"/>` : ''}${real.length ? `<path d="${linha(real)}" fill="none" stroke="${AZ}" stroke-width="2.2" stroke-linejoin="round"/>` : ''}
      ${prevP ? `<path d="${prevP}" fill="none" stroke="${AZ}" stroke-width="2" stroke-dasharray="5 4"/>` : ''}
      ${lastR ? `<circle cx="${x(iR)}" cy="${y(lastR.ac)}" r="4.5" fill="${AZ}" stroke="#fff" stroke-width="2"/><text x="${temPrev || x(iR) > W - 160 ? x(iR) - 10 : x(iR) + 10}" y="${temPrev ? y(lastR.ac) + 40 : y(lastR.ac) - 10}" text-anchor="${temPrev || x(iR) > W - 160 ? 'end' : 'start'}" font-size="12.5" font-weight="700" fill="#1F2A33">Realizado ${brl(lastR.ac)}</text>` : ''}
      ${temPrev ? `<text x="${W - mr}" y="${perto ? Math.min(y(fim.ac), y(ad)) - 10 : y(fim.ac) - 10}" text-anchor="end" font-size="12" fill="${TX}">Previsão ${brl(fim.ac)}</text>` : ''}
      <line id="pd-guia" y1="${mt}" y2="${y(0)}" stroke="#8C969E" stroke-dasharray="3 3" style="display:none"/>
      <rect x="${ml}" y="${mt}" width="${w}" height="${h}" fill="transparent" id="pd-hit"/></svg>`;
    el.append(tip);
    // custo diário
    const Hd = 90, hd = Hd - 22, maxD = Math.max(1, ...S.map(s => s.v)), bw = Math.max(2, w / n - 2);
    elDia.innerHTML = `<svg width="${W}" height="${Hd}" style="display:block">${S.map((s, i) => { const bh = s.v / maxD * hd, xx = (n < 2 ? ml + w / 2 : ml + i * w / (n - 1)) - bw / 2;
      return s.v > 0 ? `<rect x="${xx.toFixed(1)}" y="${(hd - bh + 4).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${s.real ? AZ : AZC}"/>` : ''; }).join('')}
      <line x1="${ml}" x2="${W - mr}" y1="${hd + 4}" y2="${hd + 4}" stroke="#C3C9CE"/><text x="${ml - 8}" y="14" text-anchor="end" font-size="11.5" fill="${TX}">${kfmt(maxD)}</text>
      <rect x="${ml}" y="0" width="${w}" height="${Hd}" fill="transparent" id="pd-hit2"/></svg>`;
    elDia.append(tip.cloneNode());
    const mostra = (ev, alvo) => { const r = ev.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((ev.clientX - r.left) / w * (n - 1)))), s = S[i];
      const gl = el.querySelector('#pd-guia'); gl.setAttribute('x1', x(i)); gl.setAttribute('x2', x(i)); gl.style.display = '';
      const t = alvo.querySelector('div'); t.style.display = 'block';
      t.innerHTML = `<b>${dataBR(s.d)}</b>${s.real ? '' : ' <span style="color:#5F6B75">(previsto)</span>'}<br>No dia: ${brl(s.v)}<br>Acumulado: <b>${brl(s.ac)}</b>${ad > 0 ? `<br>Saldo do adiantamento: ${brl(ad - s.ac)}` : ''}`;
      const left = x(i) + 12 + t.offsetWidth > W ? x(i) - t.offsetWidth - 12 : x(i) + 12; t.style.left = left + 'px'; t.style.top = (alvo === el ? 20 : 0) + 'px'; };
    const some = () => { el.querySelector('#pd-guia').style.display = 'none'; [el, elDia].forEach(a => { const t = a.querySelector('div'); if (t) t.style.display = 'none'; }); };
    el.querySelector('#pd-hit').addEventListener('mousemove', ev => mostra(ev, el)); el.querySelector('#pd-hit').addEventListener('mouseleave', some);
    elDia.querySelector('#pd-hit2').addEventListener('mousemove', ev => mostra(ev, elDia)); elDia.querySelector('#pd-hit2').addEventListener('mouseleave', some);
  };
  desenha();
  let tm; const ro = new ResizeObserver(() => { clearTimeout(tm); tm = setTimeout(() => { if (document.body.contains(el)) desenha(); else ro.disconnect(); }, 150); }); ro.observe(el);
}
const PED_MARGEM = 0.05;   // margem de tolerância do erro da previsão mensal (5% do realizado)
const PED_ABAS = [['semanal', 'Controle semanal'], ['mensal', 'Fechamento mensal'], ['detalhe', 'Detalhamento por viagem']];
const pedTopo = (aba, mes, op) => `
    <div class="topo"><div><h1>Pedágios</h1><p class="sub">${esc(mesRot(mes))}</p></div>
      <div class="acoes">${op ? '<button class="btn prim" id="ped-imp">Importar extrato Sem Parar</button><input type="file" id="ped-arq" accept=".xlsx,.xls" hidden><button class="btn" id="ped-nota">Lançar nota fiscal e boleto</button>' : ''}<a class="btn" href="#/financeiro/adiantamentos-clientes">Adiantamentos do cliente</a></div></div>
    <div class="abas" style="margin:0 0 12px">${PED_ABAS.map(([k, t]) => `<a href="#/operacao/pedagios?aba=${k}&mes=${mes.slice(0, 7)}" class="${aba === k ? 'ativa' : ''}">${t}</a>`).join('')}</div>`;

// ---------- guias "Controle semanal" e "Fechamento do mês" ----------
// Semanal: só passagens de CAMINHÃO (data da passagem, horário de Brasília) contra o adiantamento de pedágio do mês.
// Mensal: tudo que o Sem Parar lançou no mês (caminhão, passeio, tarifas, encargos), para o financeiro.
async function pedResumo(tela, aba, mes, de = '', ate = '') {
  pdEstilo();
  const op = tem('administrador', 'operacao', 'financeiro');
  const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const per = !!(de && ate && ate >= de);
  const iniD = per ? de : mes, fimMes = per ? ate : addD(mesFim(mes), -1);
  const ini = new Date(iniD + 'T00:00:00-03:00').toISOString(), fim = new Date(addD(fimMes, 1) + 'T00:00:00-03:00').toISOString();
  const comps = []; for (let m = iniD.slice(0, 7) + '-01'; m <= fimMes; m = mesFim(m)) comps.push(m);
  const rotP = per ? `${dataBR(iniD)} a ${dataBR(fimMes)}` : mesRot(mes);
  await api.rpc('pedagio_vincular').catch(() => null);
  const [ps, ads, ult, sfs] = await Promise.all([
    pedTodos(`data_hora=gte.${ini}&data_hora=lt.${fim}&select=id,data_hora,placa,tipo_veiculo,tipo_uso,praca,valor,debito_credito,fatura,viagem_id&order=data_hora,id`),
    api.listar('v_cliente_adiantamentos', `tipo=eq.pedagio&competencia=in.(${comps.join(',')})&cancelado_em=is.null`).catch(() => []),
    api.listar('pedagio_passagens', 'tipo_uso=eq.PASSAGENS&select=data_hora,importado_em&order=data_hora.desc&limit=1').catch(() => []),
    api.listar('sem_parar_faturas', 'select=*').catch(() => [])]);
  const SF = Object.fromEntries(sfs.map(f => [f.numero, f])), temSF = sfs.length > 0;
  const naoFat = p => temSF && p.fatura && !/faturar/i.test(p.fatura) && !SF[p.fatura];
  const deb = p => p.debito_credito === 'CR' ? -Math.abs(Number(p.valor)) : Number(p.valor);
  const soma = a => a.reduce((t, p) => t + deb(p), 0);
  const dia = x => new Date(Date.parse(x) - 3 * 36e5).toISOString().slice(0, 10);
  const L = ps.filter(p => !naoFat(p)), fora = ps.filter(naoFat);
  const ehPass = p => p.tipo_uso === 'PASSAGENS', ehPasseio = p => p.tipo_veiculo === 'PASSEIO';
  const cam = L.filter(p => ehPass(p) && !ehPasseio(p)), pas = L.filter(p => ehPass(p) && ehPasseio(p));
  const hoje = hojeISO(), ultPass = ult[0] ? dia(ult[0].data_hora) : null;
  const met = (n, r, cls = '') => `<div class="pd-met"><div class="pd-num ${cls}">${n}</div><div class="pd-rot">${r}</div></div>`;
  let corpo = '';

  if (aba === 'semanal') {
    const dadosAte = ultPass && ultPass >= iniD ? (ultPass < fimMes ? ultPass : fimMes) : null;
    const comp = soma(cam), totAd = ads.reduce((t, a) => t + Number(a.valor), 0);
    // previsão: custo por caminhão em operação por dia (últimos 14 dias fechados) × caminhões em operação em cada dia restante
    let media = 0, prev = comp, prevMin = comp, prevMax = comp, custoCam = 0, metodo = '';
    const prevDia = {};
    const refAte = ultPass && ultPass < fimMes && ultPass >= addD(iniD, -7) ? ultPass : null;   // último dia do extrato
    const iniPrev = refAte ? (refAte >= iniD ? addD(refAte, 1) : iniD) : null;                 // primeiro dia previsto
    if (refAte) {
      const fimBase = addD(refAte, -1), iniBase = addD(fimBase, -13);
      const [md, pb] = await Promise.all([api.rpc('viagens_meta_dias', { p_ini: iniBase, p_fim: fimMes }).catch(() => []),
        pedTodos(`data_hora=gte.${new Date(iniBase + 'T00:00:00-03:00').toISOString()}&data_hora=lt.${new Date(addD(fimBase, 1) + 'T00:00:00-03:00').toISOString()}&tipo_uso=eq.PASSAGENS&select=data_hora,valor,debito_credito,tipo_veiculo,fatura&order=id`).catch(() => [])]);
      const CM = Object.fromEntries((md || []).map(x => [x.dia, Number(x.caminhoes ?? x.meta) || 0]));
      const cd = {}; pb.filter(p => !ehPasseio(p) && !naoFat(p)).forEach(p => { const k = dia(p.data_hora); cd[k] = (cd[k] || 0) + deb(p); });
      const base = []; for (let d = iniBase; d <= fimBase; d = addD(d, 1)) if (CM[d] > 0) base.push({ c: cd[d] || 0, n: CM[d] });
      const nTot = base.reduce((a, x) => a + x.n, 0);
      if (nTot > 0) {
        custoCam = base.reduce((a, x) => a + x.c, 0) / nTot; metodo = 'caminhoes';
        const r = base.map(x => x.c / x.n).sort((a, b) => a - b), q = f => r[Math.min(r.length - 1, Math.max(0, Math.round(f * (r.length - 1))))];
        let soP = 0, soMin = 0, soMax = 0;
        for (let d = iniPrev; d <= fimMes; d = addD(d, 1)) { const n = CM[d] ?? CM[fimBase] ?? 0; prevDia[d] = n * custoCam; soP += prevDia[d]; soMin += n * q(.25); soMax += n * q(.75); }
        prev = comp + soP; prevMin = comp + soMin; prevMax = comp + soMax; media = custoCam * (CM[iniPrev] ?? 0);
      } else {   // sem caminhões cadastrados no painel: média diária dos últimos 7 dias fechados
        const a7 = addD(fimBase, -6), nd = 7;
        media = Object.entries(cd).filter(([k]) => k >= a7 && k <= fimBase).reduce((a, [, v]) => a + v, 0) / nd; metodo = 'media';
        for (let d = iniPrev; d <= fimMes; d = addD(d, 1)) prevDia[d] = media;
        prev = prevMin = prevMax = comp + Object.values(prevDia).reduce((a, v) => a + v, 0);
      }
    }
    const saldo = totAd - comp, dif = totAd - prev, avisoAte = addD(fimMes, -20);
    const desat = fimMes >= hoje && (!ultPass || ultPass < addD(hoje, -7));
    const sexta = d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(), f = addD(d, (6 - w + 7) % 7); return f > fimMes ? fimMes : f; };
    const sem = []; for (let d = iniD; d <= fimMes; d = addD(sexta(d), 1)) sem.push([d, sexta(d)]);
    let acum = 0;
    const ws = sem.map(([a, b]) => { const sp = cam.filter(p => { const x = dia(p.data_hora); return x >= a && x <= b; }), v = soma(sp);
      let pv = 0; for (let d = a; d <= b; d = addD(d, 1)) pv += prevDia[d] || 0;
      acum += v + pv; return { a, b, n: sp.length, z: sp.filter(p => !Number(p.valor)).length, v, pv, acum }; });
    const porDia = {}; cam.forEach(p => { const k = dia(p.data_hora); porDia[k] = (porDia[k] || 0) + deb(p); });
    let acD = 0; const serie = []; for (let d = iniD; d <= fimMes; d = addD(d, 1)) { const real = iniPrev ? d < iniPrev : true, v = real ? (porDia[d] || 0) : (prevDia[d] || 0); acD += v; serie.push({ d, v, ac: acD, real }); }
    pedGraficoPend = { serie, ad: totAd };
    // registro da previsão às sextas e sábados (extrato atualizado até quinta-feira); um registro por semana
    const MARGEM = PED_MARGEM, wd = new Date(hoje + 'T12:00:00Z').getUTCDay(), sxRef = wd === 5 ? hoje : wd === 6 ? addD(hoje, -1) : null;
    if (!per && metodo && sxRef && sxRef >= iniD && sxRef <= fimMes && refAte >= addD(sxRef, -1))
      await api.rpc('pedagio_previsao_gravar', { p: { data_ref: sxRef, competencia: mes, previsto: +prev.toFixed(2), previsto_min: +prevMin.toFixed(2), previsto_max: +prevMax.toFixed(2),
        realizado: +comp.toFixed(2), dados_ate: refAte, custo_caminhao: +custoCam.toFixed(2), metodo } }).catch(() => null);
    const hist = per ? [] : await api.listar('pedagio_previsoes', `competencia=eq.${mes}&order=data_ref`).catch(() => []);
    const fechado = ultPass && ultPass >= fimMes;
    const maxW = Math.max(1, ...ws.map(w => w.v + w.pv)), dR = d => d.slice(8, 10) + '/' + d.slice(5, 7);
    const st = !totAd ? ['pd-alerta', `Não há adiantamento de pedágio registrado para ${per ? 'as competências do período' : 'a competência de ' + mesRot(mes)}.`]
      : dif >= 0 ? ['pd-ok', `Previsão dentro do adiantamento. Saldo previsto ao final do ${per ? 'período' : 'mês'}: ${brl(dif)}.`]
      : ['pd-erro', `Previsão acima do adiantamento em ${brl(-dif)}. ${hoje <= avisoAte ? `Prazo para comunicação ao cliente: ${dataBR(avisoAte)}.` : `Prazo para comunicação ao cliente encerrado em ${dataBR(avisoAte)}.`}`];
    corpo = `
    <div class="cartao pd-resumo">
      ${met(brl(totAd), `Adiantamento do cliente${ads.length ? ' · ' + esc([...new Set(ads.map(a => a.cliente_nome).filter(Boolean))].join(', ')) : ''}`)}
      ${met(brl(comp), `Valor comprometido – caminhões${dadosAte ? ' (até ' + dataBR(dadosAte) + ')' : ''}`)}
      ${totAd ? met(brl(saldo), saldo >= 0 ? 'Saldo do adiantamento' : 'Saldo do adiantamento (excedido)', saldo < 0 ? 'erro' : '') : met('—', 'Saldo do adiantamento')}
      ${met(brl(prev), `Previsão de custo até ${dataBR(fimMes)}${prevMax - prevMin > 1 ? ` · faixa de ${brl(prevMin)} a ${brl(prevMax)}` : ''}`, dif < 0 && totAd ? 'erro' : '')}</div>
    <div class="cartao">
      <p class="${st[0]}" style="margin:0 0 4px;font-weight:600">${st[1]}</p>
      <p class="pd-rot" style="margin:0 0 16px">${desat ? '<span class="pd-erro">Extrato desatualizado. </span>' : ''}Extrato Sem Parar com lançamentos até ${ultPass ? dataBR(ultPass) : '—'}${metodo === 'caminhoes' ? ` · Custo médio por caminhão em operação: ${brl(custoCam)} por dia (últimos 14 dias fechados)` : metodo === 'media' ? ` · Média diária dos últimos 7 dias fechados: ${brl(media)}` : ''}</p>
      <div class="pd-titulo"><h2 style="margin:0">Custo acumulado de pedágio – caminhões</h2><span class="pd-rot" id="pd-leg"></span></div>
      <div id="pd-graf" style="position:relative;margin:10px 0 4px"></div>
      <div class="pd-rot" style="margin:6px 0 2px">Custo diário</div>
      <div id="pd-graf-dia" style="position:relative;margin:0 0 18px"></div>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Semana</th><th class="num">Passagens</th><th class="num">Realizado</th><th class="num">Previsto</th><th class="num">Acumulado</th><th class="num">Saldo do adiantamento</th></tr></thead><tbody>
        ${ws.map(w => `<tr><td>${dR(w.a)} a ${dR(w.b)}${(Date.parse(w.b) - Date.parse(w.a)) / 864e5 + 1 < 7 ? ' <span class="muted">(semana parcial)</span>' : ''}${w.z ? `<div class="pd-alerta" style="font-size:12px">${w.z} ${w.z > 1 ? 'passagens' : 'passagem'} com valor zerado no extrato</div>` : ''}</td><td class="num">${w.n || '—'}</td><td class="num">${w.n ? brl(w.v) : '—'}</td><td class="num">${w.pv ? brl(w.pv) : '—'}</td><td class="num">${brl(w.acum)}</td><td class="num ${totAd && totAd - w.acum < 0 ? 'pd-erro' : ''}">${totAd ? brl(totAd - w.acum) : '—'}</td></tr>`).join('')}
        <tr class="pd-total"><td>Total ${per ? 'do período' : 'do mês'}</td><td class="num">${cam.length}</td><td class="num">${brl(comp)}</td><td class="num">${brl(prev - comp)}</td><td class="num">${brl(prev)}</td><td class="num ${totAd && dif < 0 ? 'pd-erro' : ''}">${totAd ? brl(dif) : '—'}</td></tr></tbody></table></div>
      <details class="pd-ajuda"><summary>Critérios de cálculo</summary><p>Consideram-se apenas as passagens de caminhões, pela data da passagem. Veículos de passeio, mensalidade, tarifas e encargos constam no Fechamento mensal. A previsão corresponde ao valor realizado acrescido, para cada dia restante do período, do número de caminhões em operação (cadastro do Painel logístico) multiplicado pelo custo médio de pedágio por caminhão em operação nos últimos 14 dias fechados do extrato. O último dia do extrato não entra na média, por poder estar incompleto. A faixa considera a variação diária desse custo (do primeiro ao terceiro quartil). Na ausência do cadastro de caminhões, utiliza-se a média diária dos últimos sete dias fechados. As semanas vão de domingo a sábado; a primeira e a última podem ser parciais, conforme o período filtrado. A revisão é realizada às sextas-feiras, após a importação do extrato da semana.</p></details></div>
    ${per ? '' : `<div class="cartao"><div class="pd-titulo"><h2 style="margin:0">Acompanhamento da previsão</h2><span class="pd-rot">Margem de tolerância: ${String(MARGEM * 100).replace('.', ',')}% do custo realizado no mês</span></div>
      <div class="tabela-wrap" style="margin-top:12px"><table class="tabela"><thead><tr><th>Data da previsão</th><th>Extrato até</th><th class="num">Realizado na data</th><th class="num">Previsão do mês</th><th class="num">Faixa</th><th class="num">Realizado do mês</th><th class="num">Diferença</th><th class="num">Erro</th><th>Avaliação</th></tr></thead><tbody>
        ${hist.map(h => { const pv = Number(h.previsto), er = fechado && comp ? (pv - comp) / comp : null, ok = er !== null && Math.abs(er) <= MARGEM;
          return `<tr><td>${dataBR(h.data_ref)}</td><td>${h.dados_ate ? dataBR(h.dados_ate) : '—'}</td><td class="num">${brl(h.realizado)}</td><td class="num">${brl(pv)}</td><td class="num">${h.previsto_max != null && Number(h.previsto_max) - Number(h.previsto_min) > 1 ? `${brl(h.previsto_min)} a ${brl(h.previsto_max)}` : '—'}</td>
            <td class="num">${fechado ? brl(comp) : '<span class="muted">Em apuração</span>'}</td><td class="num">${er === null ? '—' : brl(pv - comp)}</td><td class="num ${er === null ? '' : ok ? 'pd-ok' : 'pd-erro'}">${er === null ? '—' : (er * 100).toFixed(1).replace('.', ',') + '%'}</td>
            <td>${er === null ? '<span class="muted">Em apuração</span>' : ok ? '<span class="pd-ok">Dentro da margem</span>' : `<span class="pd-erro">Fora da margem (${pv > comp ? 'superestimada' : 'subestimada'})</span>`}</td></tr>`; }).join('')
          || `<tr><td colspan="9" class="vazio">Não há previsões registradas para ${esc(mesRot(mes))}. O registro ocorre às sextas-feiras, com o extrato atualizado até quinta-feira.</td></tr>`}</tbody></table></div>
      <details class="pd-ajuda"><summary>Critérios de avaliação</summary><p>A cada sexta-feira, com o extrato Sem Parar atualizado até quinta-feira, a previsão do mês é registrada e não se altera posteriormente. Encerrado o mês, cada previsão registrada é comparada ao custo realizado das passagens de caminhões. O erro corresponde à diferença entre a previsão e o realizado, dividida pelo realizado. Considera-se a previsão dentro da margem quando o erro, em valor absoluto, não ultrapassa ${String(MARGEM * 100).replace('.', ',')}%, o equivalente aproximado a um dia de operação da frota. Previsões fora da margem indicam necessidade de revisão do cadastro de caminhões em operação ou de verificação de passagens não lançadas no extrato.</p></details></div>`}`;
  } else {
    const ENC = ['MULTA', 'JUROS E MORA', 'ATUALIZAÇÃO MONETÁRIA'], outrasL = L.filter(p => !ehPass(p));
    const cats = [['Caminhões – passagens vinculadas a viagens', cam.filter(p => p.viagem_id)], ['Caminhões – passagens não vinculadas a viagens', cam.filter(p => !p.viagem_id)], ['Veículos de passeio', pas],
      ['Mensalidade e tarifas', outrasL.filter(p => !ENC.includes(p.tipo_uso) && p.tipo_uso !== 'OUTROS DÉBITOS' && deb(p) >= 0)], ['Multas, juros e atualização monetária', outrasL.filter(p => ENC.includes(p.tipo_uso))],
      ['Outros débitos', outrasL.filter(p => p.tipo_uso === 'OUTROS DÉBITOS')], ['Créditos e estornos', outrasL.filter(p => !ENC.includes(p.tipo_uso) && p.tipo_uso !== 'OUTROS DÉBITOS' && deb(p) < 0)]]
      .map(([t, a]) => ({ t, n: a.length, v: soma(a) })).filter(c => c.n);
    const tot = soma(L), maxC = Math.max(1, ...cats.map(c => Math.abs(c.v)));
    const pl = new Map(); [...cam, ...pas].forEach(p => { const k = p.placa || '—', x = pl.get(k) || { tipo: ehPasseio(p) ? 'Passeio' : 'Caminhão', n: 0, v: 0 }; x.n++; x.v += deb(p); pl.set(k, x); });
    const grupo = tipo => { const rs = [...pl].filter(([, x]) => x.tipo === tipo).sort((a, b) => b[1].v - a[1].v); if (!rs.length) return '';
      return rs.map(([k, x]) => `<tr><td>${esc(k)}</td><td>${tipo}</td><td class="num">${x.n}</td><td class="num">${brl(x.v)}</td></tr>`).join('') + `<tr class="pd-total"><td>Subtotal – ${tipo === 'Passeio' ? 'veículos de passeio' : 'caminhões'}</td><td></td><td class="num">${rs.reduce((a, r) => a + r[1].n, 0)}</td><td class="num">${brl(rs.reduce((a, r) => a + r[1].v, 0))}</td></tr>`; };
    const fats = [...new Set(L.map(p => p.fatura).filter(Boolean))];
    const pfs = fats.length ? await api.listar('pedagio_faturas', `status=eq.lancada&fatura=in.(${fats.map(x => encodeURIComponent('"' + x + '"')).join(',')})&select=fatura,titulo_id,t:titulos(numero,status)`).catch(() => []) : [];
    const PF = Object.fromEntries(pfs.map(x => [x.fatura, x]));
    // contas a pagar do fornecedor Sem Parar: vinculadas à fatura pelo nº do documento ou, na falta, pelo valor
    const fsp = await api.listar('fornecedores', 'or=(razao_social.ilike.*sem*parar*,nome_fantasia.ilike.*sem*parar*)&select=id').catch(() => []);
    const tsp = fsp.length ? await api.listar('titulos', `fornecedor_id=in.(${fsp.map(f => f.id).join(',')})&tipo=eq.pagar&cancelado_em=is.null&select=id,numero,documento,valor_total,status,competencia`).catch(() => []) : [];
    const psp = tsp.length ? await api.listar('v_parcelas', `titulo_id=in.(${tsp.map(t => t.id).join(',')})&select=titulo_id,vencimento,data_pagamento,total_pago,saldo`).catch(() => []) : [];
    const TSF = {}, usadosT = new Set(), sfOrd = [...sfs].sort((a, b) => String(a.vencimento || '').localeCompare(String(b.vencimento || '')));
    sfOrd.forEach(f => { const t = tsp.find(t => !usadosT.has(t.id) && String(t.documento || '').trim() === f.numero); if (t) { usadosT.add(t.id); TSF[f.numero] = t; } });
    sfOrd.forEach(f => { if (TSF[f.numero]) return; const t = tsp.find(t => !usadosT.has(t.id) && Math.abs(Number(t.valor_total) - Number(f.total)) <= 0.05); if (t) { usadosT.add(t.id); TSF[f.numero] = t; } });
    const pagDe = t => { const ps = psp.filter(x => x.titulo_id === t.id); const d = ps.map(x => x.data_pagamento).filter(Boolean).sort().pop(); return { d, aberto: ps.some(x => Number(x.saldo) > 0.004) }; };
    const atraso = (venc, pago) => venc && pago ? Math.round((Date.parse(pago) - Date.parse(venc)) / 864e5) : 0;
    const contaHTML = (fa, sf) => { const t = TSF[fa]; if (!t) return null; const g = pagDe(t), at = sf ? atraso(sf.vencimento, g.d) : 0;
      return `<a href="#/financeiro/pagar/ver/${t.id}">${esc(t.numero || '')}</a> · ${g.aberto ? (sf?.vencimento && sf.vencimento < hoje ? '<span class="pd-erro">em aberto, vencida</span>' : 'em aberto') : g.d ? `paga em ${dataBR(g.d)}${at > 0 ? ` <span class="pd-alerta">(${at} ${at === 1 ? 'dia' : 'dias'} de atraso)</span>` : ''}` : 'paga'}`; };
    // faturas do período: com lançamentos no período ou com vencimento no período
    // controle a partir da primeira fatura com título cadastrado no Verbo Gestão
    const corte = Object.keys(TSF).map(n => SF[n]?.vencimento).filter(Boolean).sort()[0] || '';
    // competência da fatura: a do título em Contas a pagar; sem título, o mês com mais lançamentos; sem lançamentos, o mês do vencimento
    const compFat = fa => { const t = TSF[fa]; if (t?.competencia) return t.competencia.slice(0, 7);
      const m = {}; L.filter(p => p.fatura === fa).forEach(p => { const k = dia(p.data_hora).slice(0, 7); m[k] = (m[k] || 0) + Math.abs(deb(p)); });
      const top = Object.entries(m).sort((a, b) => b[1] - a[1])[0]; return top ? top[0] : (SF[fa]?.vencimento || '').slice(0, 7); };
    const fatsP = [...new Set([...fats, ...sfs.map(f => f.numero)])]
      .filter(n => !SF[n] || ((!corte || SF[n].vencimento >= corte) && compFat(n) >= iniD.slice(0, 7) && compFat(n) <= fimMes.slice(0, 7)));
    const fl = fatsP.map(fa => ({ fa, sf: SF[fa], temL: L.some(p => p.fatura === fa), mesV: soma(L.filter(p => p.fatura === fa)), ini: L.filter(p => p.fatura === fa).map(p => dia(p.data_hora)).sort()[0] }))
      .sort((a, b) => (!a.sf) - (!b.sf) || String(b.sf?.vencimento || '').localeCompare(String(a.sf?.vencimento || '')));
    const sit = f => !f.sf ? ['', 'Não emitida'] : /paga/i.test(f.sf.situacao || '') ? ['pd-ok', f.sf.situacao] : /vencid/i.test(f.sf.situacao || '') ? ['pd-erro', f.sf.situacao] : ['', f.sf.situacao || 'Em aberto'];
    const vCam = soma(cam), vPas = soma(pas), vOut = tot - vCam - vPas;
    corpo = `
    <div class="cartao pd-resumo">
      ${met(brl(tot), per ? 'Total do período' : 'Total da competência')}${met(brl(vCam), `Caminhões (${cam.length} passagens)`)}${met(brl(vPas), `Veículos de passeio (${pas.length} passagens)`)}${met(brl(vOut), 'Mensalidade, tarifas e encargos')}</div>
    <div class="cartao">
      <div class="pd-titulo"><h2>Composição por categoria</h2><span class="pd-rot">Lançamentos Sem Parar de ${dataBR(iniD)} a ${dataBR(fimMes)}${ultPass ? ` · Extrato atualizado até ${dataBR(ultPass)}` : ''}</span></div>
      <div class="tabela-wrap" style="margin-top:12px"><table class="tabela"><thead><tr><th>Categoria</th><th class="num">Lançamentos</th><th class="num">Valor</th><th class="num">Participação</th><th style="width:34%"></th></tr></thead><tbody>
        ${cats.map(c => `<tr><td>${c.t}</td><td class="num">${c.n}</td><td class="num">${brl(c.v)}</td><td class="num">${tot ? (c.v / tot * 100).toFixed(1).replace('.', ',') + '%' : '—'}</td><td><div style="height:10px;width:${Math.abs(c.v) / maxC * 100}%;background:${c.v < 0 ? '#A9BFCF' : '#2F5D7C'}"></div></td></tr>`).join('')}
        <tr class="pd-total"><td>Total</td><td class="num">${L.length}</td><td class="num">${brl(tot)}</td><td class="num">100%</td><td></td></tr></tbody></table></div>
      ${fora.length ? `<p class="pd-rot" style="margin-top:10px">Excluídos do total: ${fora.length} ${fora.length > 1 ? 'lançamentos vinculados' : 'lançamento vinculado'} à fatura ${esc([...new Set(fora.map(p => p.fatura))].join(', '))} (${brl(soma(fora))}), não localizada no portal Sem Parar.</p>` : ''}</div>
    <div class="cartao"><h2>Faturas Sem Parar ${per ? 'do período' : 'da competência'}</h2>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Fatura</th><th>Competência</th><th>Vencimento</th><th>Situação no portal</th><th class="num">Valor da fatura</th><th class="num">Lançamentos no período</th><th>Conta a pagar</th><th>Pagamento</th><th class="num">Dias de atraso</th></tr></thead><tbody>
        ${fl.map(f => { const k = sit(f), t = f.sf ? TSF[f.fa] : null, g = t ? pagDe(t) : null, at = g && f.sf ? atraso(f.sf.vencimento, g.d) : 0;
          return `<tr><td>${f.sf ? esc(f.fa) : 'A faturar'}</td><td>${f.sf ? (c => c.slice(5, 7) + '/' + c.slice(0, 4))(compFat(f.fa)) : '—'}</td><td>${f.sf?.vencimento ? dataBR(f.sf.vencimento) : '—'}</td><td><span class="pd-sit ${k[0]}">${esc(k[1])}</span></td><td class="num">${f.sf ? brl(f.sf.total) : '—'}</td><td class="num">${f.temL ? brl(f.mesV) : '<span class="muted">sem lançamentos no período</span>'}</td>
          <td>${t ? `<a href="#/financeiro/pagar/ver/${t.id}">${esc(t.numero || '')}</a>` : PF[f.fa] ? `<a href="#/financeiro/pagar/ver/${PF[f.fa].titulo_id}">${esc(PF[f.fa].t?.numero || '')}</a>` : f.sf ? `<span class="pd-alerta">Sem conta a pagar</span>${op ? ` <button class="btn peq" data-lanfat="${esc(f.fa)}" data-tot="${Number(f.sf.total)}" data-ini="${f.ini || ''}">Lançar nota fiscal e boleto</button>` : ''}` : '—'}</td>
          <td>${!t ? '—' : g.aberto ? (f.sf?.vencimento && f.sf.vencimento < hoje ? '<span class="pd-erro">Em aberto, vencida</span>' : 'Em aberto') : g.d ? dataBR(g.d) : '—'}</td>
          <td class="num ${at > 0 ? 'pd-alerta' : ''}">${t && g.d && !g.aberto ? Math.max(0, at) : '—'}</td></tr>`; }).join('') || '<tr><td colspan="9" class="vazio">Não há faturas no período.</td></tr>'}</tbody></table></div>
      <p class="pd-rot" style="margin-top:8px">Constam as faturas cuja competência (mês das passagens, conforme o título em Contas a pagar) está no período, a partir da primeira fatura com título cadastrado no Verbo Gestão${corte ? ` (vencimento em ${dataBR(corte)})` : ''}. Vínculo com Contas a pagar pelo número da fatura informado no documento do título ou, na ausência deste, pelo valor. Dias de atraso calculados em relação ao vencimento da fatura no portal.</p></div>
    <div class="cartao"><h2>Custo por placa</h2>
      <div class="tabela-wrap"><table class="tabela"><thead><tr><th>Placa</th><th>Tipo</th><th class="num">Passagens</th><th class="num">Valor</th></tr></thead><tbody>${grupo('Caminhão')}${grupo('Passeio')}</tbody></table></div>
      <details class="pd-ajuda"><summary>Critérios de cálculo</summary><p>O fechamento mensal reúne todos os lançamentos Sem Parar do período: passagens de caminhões e de veículos de passeio, mensalidade, tarifas, multas e juros. É o documento encaminhado ao Financeiro. A coluna "Valor da competência" indica a parcela de cada fatura referente ao período, uma vez que a mesma fatura pode abranger dias de meses distintos.</p></details></div>`;
  }
  tela.innerHTML = pedTopo(aba, mes, op).replace(esc(mesRot(mes)), esc(rotP)).replace(/(aba=\w+)&mes=[\d-]+/g, `$1&mes=${mes.slice(0, 7)}${per ? `&de=${iniD}&ate=${fimMes}` : ''}`) + `
    <form class="filtros" id="ped-m" style="align-items:flex-end">
      <label>Período<select name="modo"><option value="mes" ${per ? '' : 'selected'}>Mês</option><option value="int" ${per ? 'selected' : ''}>Intervalo de datas</option></select></label>
      <label data-m="mes" ${per ? 'hidden' : ''}>Mês<input type="month" name="mes" value="${mes.slice(0, 7)}"></label>
      <label data-m="int" ${per ? '' : 'hidden'}>Data inicial<input type="date" name="de" value="${per ? iniD : ''}"></label>
      <label data-m="int" ${per ? '' : 'hidden'}>Data final<input type="date" name="ate" value="${per ? fimMes : ''}"></label>
      <button class="btn prim">Aplicar</button></form>` + corpo;
  // base de dados do relatório Excel (tabela do Excel com tabela dinâmica)
  const ENC0 = ['MULTA', 'JUROS E MORA', 'ATUALIZAÇÃO MONETÁRIA'];
  const catDe = p => ehPass(p) ? (ehPasseio(p) ? 'Veículos de passeio' : p.viagem_id ? 'Caminhões – vinculadas a viagens' : 'Caminhões – não vinculadas a viagens')
    : ENC0.includes(p.tipo_uso) ? 'Multas, juros e atualização monetária' : p.tipo_uso === 'OUTROS DÉBITOS' ? 'Outros débitos' : deb(p) < 0 ? 'Créditos e estornos' : 'Mensalidade e tarifas';
  const sextaG = d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(), f = addD(d, (6 - w + 7) % 7); return f > fimMes ? fimMes : f; };
  const semDe = d => { let a = d; while (a > iniD && new Date(addD(a, -1) + 'T12:00:00Z').getUTCDay() !== 6) a = addD(a, -1); const b = sextaG(d); return `${a.slice(8, 10)}/${a.slice(5, 7)} a ${b.slice(8, 10)}/${b.slice(5, 7)}`; };
  const nomeDs = aba === 'semanal' ? 'Passagens de caminhões' : 'Lançamentos';
  $('.topo', tela).__relDados = { tabelas: [{ nome: nomeDs,
    colunas: [['Data', 'data'], ['Semana', 'texto'], ['Placa', 'texto'], ['Tipo de veículo', 'texto'], ['Categoria', 'texto'], ['Praça', 'texto'], ['Fatura', 'texto'], ['Vinculada a viagem', 'texto'], ['Valor', 'moeda']].map(([nome, tipo]) => ({ nome, tipo, fixo: true })),
    linhas: (aba === 'semanal' ? cam : L).map(p => { const d = dia(p.data_hora); return [new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))), semDe(d), p.placa || '—',
      ehPass(p) ? (ehPasseio(p) ? 'Passeio' : 'Caminhão') : '—', catDe(p), p.praca || '—', /faturar/i.test(p.fatura || '') ? 'A faturar' : (p.fatura || '—'), p.viagem_id ? 'Sim' : 'Não', Math.round(deb(p) * 100) / 100]; }) }],
    dinamica: { tabela: nomeDs, linhas: 'Placa', colunas: aba === 'semanal' ? 'Semana' : 'Categoria', valor: 'Valor' } };
  if (aba === 'semanal' && pedGraficoPend) { pedGrafico($('#pd-graf'), $('#pd-graf-dia'), $('#pd-leg'), pedGraficoPend.serie, pedGraficoPend.ad); pedGraficoPend = null; }
  const fm = $('#ped-m');
  fm.modo.onchange = () => $$('[data-m]', fm).forEach(l => { l.hidden = l.dataset.m !== fm.modo.value; });
  fm.onsubmit = e => { e.preventDefault();
    if (fm.modo.value === 'int') { if (!fm.de.value || !fm.ate.value || fm.ate.value < fm.de.value) return aviso('Informe a data inicial e a data final.');
      return void (location.hash = `#/operacao/pedagios?aba=${aba}&mes=${fm.de.value.slice(0, 7)}&de=${fm.de.value}&ate=${fm.ate.value}`); }
    location.hash = `#/operacao/pedagios?aba=${aba}&mes=${fm.mes.value}`; };
  pedBotoes();
  $$('[data-lanfat]', tela).forEach(b => b.onclick = () => pedLancarNota(b.dataset.lanfat, Number(b.dataset.tot), b.dataset.ini));
}

// ---------- tela do pedágio ----------
// Período: mês, intervalo livre (de/até) ou um fechamento. Reembolsável = passagens das viagens com CHEGADA no período (ida e volta).
rota('/operacao/pedagios', async tela => {
  const P = estado.params, fech = P.get('fech') || '', de = P.get('de') || '', ate = P.get('ate') || '';
  const mes = (P.get('mes') || hojeISO().slice(0, 7)) + '-01';
  const aba = P.get('aba') || (fech ? 'detalhe' : 'semanal');
  if (aba !== 'detalhe') return pedResumo(tela, aba, mes, de, ate);
  let modo = fech ? 'fech' : de && ate ? 'per' : 'mes';
  await api.rpc('pedagio_vincular').catch(() => null);
  const fchs = await api.listar('viagem_fechamentos', 'select=id,periodo_ini,periodo_fim,cl:clientes(nome)&order=periodo_ini.desc&limit=60').catch(() => []);
  const F = fchs.find(x => x.id === fech); if (modo === 'fech' && !F) modo = 'mes';
  const fRot = x => `${dataBR(x.periodo_ini)} a ${dataBR(x.periodo_fim)}${x.cl?.nome ? ' · ' + x.cl.nome : ''}`;
  const iniD = modo === 'fech' ? F?.periodo_ini : modo === 'per' ? de : mes;
  const fimD = modo === 'fech' ? F?.periodo_fim : modo === 'per' ? ate : new Date(Date.parse(mesFim(mes) + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  const ini = new Date(iniD + 'T00:00:00-03:00').toISOString(), fim = new Date(Date.parse(fimD + 'T00:00:00-03:00') + 864e5).toISOString();
  const rot = modo === 'fech' ? 'fechamento ' + (F ? fRot(F) : '') : modo === 'per' ? `${dataBR(iniD)} a ${dataBR(fimD)}` : mesRot(mes);
  const SEL = 'select=*,v:viagens(id,numero,cliente_id,chegada_em,status,cl:clientes(nome))';
  const vids = (await api.listar('viagens', modo === 'fech' ? `fechamento_id=eq.${fech}&select=id` : `ativo=eq.true&status=neq.cancelada&chegada_em=gte.${ini}&chegada_em=lt.${fim}&select=id`).catch(() => [])).map(v => v.id);
  const psV = []; for (let k = 0; k < vids.length; k += 80) psV.push(...await pedTodos(`viagem_id=in.(${vids.slice(k, k + 80).join(',')})&${SEL}&order=data_hora,id`));
  const [psS, ads, cics] = await Promise.all([
    modo === 'fech' ? Promise.resolve([]) : pedTodos(`data_hora=gte.${ini}&data_hora=lt.${fim}&or=(viagem_id.is.null,tipo_uso.neq.PASSAGENS)&${SEL}&order=data_hora,id`),
    modo === 'mes' ? api.listar('v_cliente_adiantamentos', `tipo=eq.pedagio&competencia=eq.${mes}&cancelado_em=is.null`).catch(() => []) : Promise.resolve([]),
    api.rpc('pedagio_ciclos', modo === 'fech' ? { p_ini: new Date(F.periodo_ini + 'T00:00:00-03:00').toISOString(), p_fim: new Date(Date.parse(F.periodo_fim + 'T00:00:00-03:00') + 6 * 864e5).toISOString() } : { p_ini: ini, p_fim: fim }).catch(() => [])]);
  const ps = [...new Map([...psV, ...psS].map(p => [p.id, p])).values()];
  const tids = [...new Set(ps.map(p => p.reembolso_titulo_id).filter(Boolean))];
  const TIT = Object.fromEntries((tids.length ? await api.listar('titulos', `id=in.(${tids.join(',')})&select=id,numero,status,valor_total,descricao`).catch(() => []) : []).map(x => [x.id, x]));
  const emPedido = p => p.reembolso_titulo_id && TIT[p.reembolso_titulo_id] && TIT[p.reembolso_titulo_id].status !== 'cancelado';
  const CIC = Object.fromEntries((cics || []).map(c => [c.id, c])), hs = (cics || []).map(c => Number(c.horas)).filter(h => h > 0).sort((a, b) => a - b), medH = hs.length ? hs[Math.floor(hs.length / 2)] : 0;
  const deb = p => p.debito_credito === 'CR' ? -Math.abs(Number(p.valor)) : Number(p.valor);
  const SF = Object.fromEntries((await api.listar('sem_parar_faturas', 'select=*').catch(() => [])).map(f => [f.numero, f])), temSF = Object.keys(SF).length > 0;
  const naoFat = p => temSF && p.fatura && !/faturar/i.test(p.fatura) && !SF[p.fatura];   // lançamento com nº de fatura que o Sem Parar não emitiu (cancelada/substituída)
  const pass = ps.filter(p => p.tipo_uso === 'PASSAGENS'), reemb = pass.filter(p => p.viagem_id && !p.suspeita), susp = pass.filter(p => p.suspeita), corrig = pass.filter(p => p.data_hora_ajustada), semVia = pass.filter(p => !p.viagem_id && p.tipo_veiculo !== 'PASSEIO'), passeio = pass.filter(p => !p.viagem_id && p.tipo_veiculo === 'PASSEIO'), taxas = ps.filter(p => p.tipo_uso !== 'PASSAGENS' && !naoFat(p));
  const soma = a => a.reduce((t, p) => t + deb(p), 0), totReemb = soma(reemb), totAd = ads.reduce((t, a) => t + Number(a.valor), 0);
  const porVia = new Map(); reemb.forEach(p => { const x = porVia.get(p.viagem_id) || { v: p.v, n: 0, s: 0, placa: p.placa }; x.n++; x.s += deb(p); porVia.set(p.viagem_id, x); });
  const porPlaca = new Map(); [...semVia, ...passeio].forEach(p => { const k = p.placa || '—', x = porPlaca.get(k) || { tipo: p.tipo_veiculo, n: 0, s: 0, ini: p.data_hora, fim: p.data_hora }; x.n++; x.s += deb(p); x.fim = p.data_hora; porPlaca.set(k, x); });
  const porTaxa = new Map(); taxas.forEach(p => porTaxa.set(p.tipo_uso, (porTaxa.get(p.tipo_uso) || 0) + deb(p)));
  const clientes = [...new Map(reemb.filter(p => p.v?.cliente_id).map(p => [p.v.cliente_id, p.v.cl?.nome])).entries()];
  const fin = tem('administrador', 'financeiro'), op = tem('administrador', 'operacao', 'financeiro');
  pdEstilo();
  const kpi = (n, r, cor = '') => `<div class="pd-met"><div class="pd-num ${/D64545|C62828|B23B3B/.test(cor) ? 'erro' : ''}">${n}</div><div class="pd-rot">${r}</div></div>`;
  const saldo = totAd - totReemb, ehF = modo === 'fech';
  // conciliação por fatura do Sem Parar (interno): todas as linhas das faturas que aparecem no período
  const fats = [...new Set(ps.map(p => p.fatura).filter(Boolean))], FL = [];
  for (let k = 0; k < fats.length; k += 20) FL.push(...await pedTodos(`fatura=in.(${fats.slice(k, k + 20).map(x => encodeURIComponent('"' + x + '"')).join(',')})&select=id,fatura,tipo_uso,tipo_veiculo,valor,debito_credito,viagem_id,suspeita,reembolso_titulo_id,data_hora&order=id`).catch(() => []));
  const tids2 = [...new Set(FL.map(p => p.reembolso_titulo_id).filter(x => x && !TIT[x]))];
  if (tids2.length) (await api.listar('titulos', `id=in.(${tids2.join(',')})&select=id,numero,status,valor_total,descricao`).catch(() => [])).forEach(x => { TIT[x.id] = x; });
  const ENC = ['MULTA', 'JUROS E MORA', 'ATUALIZAÇÃO MONETÁRIA'];
  const conc = fats.map(fa => { const L = FL.filter(p => p.fatura === fa), s = f2 => L.filter(f2).reduce((a, p) => a + deb(p), 0), ps2 = p => p.tipo_uso === 'PASSAGENS';
    const ds = L.filter(ps2).map(p => p.data_hora).sort();
    return { fa, sf: SF[fa], nf: naoFat({ fatura: fa }), ini: ds[0], fim: ds[ds.length - 1], tot: s(() => true), ped: s(p => ps2(p) && p.viagem_id && !p.suspeita && emPedido(p)), pend: s(p => ps2(p) && p.viagem_id && !p.suspeita && !emPedido(p)),
      susp: s(p => ps2(p) && p.suspeita), sem: s(p => ps2(p) && !p.viagem_id && p.tipo_veiculo !== 'PASSEIO'), passeio: s(p => ps2(p) && !p.viagem_id && p.tipo_veiculo === 'PASSEIO'), plano: s(p => !ps2(p) && !ENC.includes(p.tipo_uso) && p.tipo_uso !== 'OUTROS DÉBITOS'),
      enc: s(p => ENC.includes(p.tipo_uso)), outros: s(p => p.tipo_uso === 'OUTROS DÉBITOS'),
      pedidos: [...new Set(L.filter(p => ps2(p) && emPedido(p)).map(p => TIT[p.reembolso_titulo_id].numero))].join(', ') }; })
    .sort((a, b) => (a.fa === 'À Faturar') - (b.fa === 'À Faturar') || String(a.ini || '').localeCompare(String(b.ini || '')));
  const cs = k => conc.filter(c => !c.nf).reduce((a, c) => a + c[k], 0), nfs = conc.filter(c => c.nf);
  const blocoCli = ([cid, nome]) => { const rs = reemb.filter(p => p.v?.cliente_id === cid), pend = rs.filter(p => !emPedido(p)), gs = [...new Set(rs.filter(emPedido).map(p => p.reembolso_titulo_id))];
    return `<div style="padding:8px 0;border-bottom:1px solid #EEF0F1"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><b>${esc(nome || 'Cliente')}</b> · ${brl(soma(rs))} no período</div>
      ${gs.map(g => { const x = TIT[g]; return `<div style="margin:4px 0 0 12px">Pedido de reembolso: <a href="#/financeiro/receber/ver/${x.id}">${esc(x.numero || '')}</a> · ${esc(x.descricao || '')} · <b>${brl(soma(rs.filter(p => p.reembolso_titulo_id === g)))}</b> ${x.status === 'pago' ? '<span class="pd-sit pd-ok">Recebido</span>' : x.status === 'parcialmente_pago' ? '<span class="pd-sit pd-alerta">Recebido em parte</span>' : '<span class="pd-sit">Aguardando pagamento do cliente</span>'}</div>`; }).join('')}
      ${pend.length ? `<div style="margin:6px 0 0 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">Pendente de pedido: <b>${brl(soma(pend))}</b> (${new Set(pend.map(p => p.viagem_id)).size} ${new Set(pend.map(p => p.viagem_id)).size > 1 ? 'viagens' : 'viagem'})
        ${fin ? `<button class="btn peq prim" data-reemb="${cid}">Gerar pedido de reembolso · ${esc(rot)}</button>` : '<span class="muted">Pedido gerado pelo Financeiro</span>'}</div>` : gs.length ? '' : ''}</div>`; };
  // ---------- controle semanal e previsão do mês (por data da passagem, viagens do cliente) ----------
  let semHTML = '';
  const pfs = fats.length ? await api.listar('pedagio_faturas', `status=eq.lancada&fatura=in.(${fats.map(x => encodeURIComponent('"' + x + '"')).join(',')})&select=fatura,numero,titulo_id,valor_documento,t:titulos(numero,status)`).catch(() => []) : [];
  const PF = Object.fromEntries(pfs.map(x => [x.fatura, x]));
  if (modo === 'mes') {
    const fimMes = fimD, hoje = hojeISO(), ultDia = hoje < fimMes ? (hoje < iniD ? iniD : hoje) : fimMes;
    const [pm, ult] = await Promise.all([
      pedTodos(`data_hora=gte.${ini}&data_hora=lt.${fim}&tipo_uso=eq.PASSAGENS&suspeita=eq.false&viagem_id=not.is.null&select=valor,debito_credito,data_hora,data_hora_ajustada,v:viagens(cliente_id,cl:clientes(nome))&order=id`).catch(() => []),
      api.listar('pedagio_passagens', 'select=data_hora,importado_em&order=data_hora.desc&limit=1').catch(() => [])]);
    const ultPass = ult[0]?.data_hora?.slice(0, 10), ultImp = ult[0]?.importado_em;
    const dRot = d => d.slice(8, 10) + '/' + d.slice(5, 7), addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    const sexta = d => { const w = new Date(d + 'T12:00:00Z').getUTCDay(), f = addD(d, (6 - w + 7) % 7); return f > fimMes ? fimMes : f; };
    const semanas = []; for (let d = iniD; d <= fimMes; d = addD(sexta(d), 1)) semanas.push([d, sexta(d)]);
    const cli = new Map(); ads.forEach(a => { const c = cli.get(a.cliente_id) || { nome: a.cliente_nome, ad: 0, dep: [] }; c.ad += Number(a.valor); c.dep.push(a); cli.set(a.cliente_id, c); });
    pm.forEach(p => { const id = p.v?.cliente_id; if (!id) return; const c = cli.get(id) || { nome: p.v.cl?.nome, ad: 0, dep: [] }; (c.ps ||= []).push(p); cli.set(id, c); });
    const diasMes = (Date.parse(fimMes) - Date.parse(iniD)) / 864e5 + 1, decorr = Math.max(1, (Date.parse((ultPass && ultPass < ultDia ? (ultPass < iniD ? iniD : ultPass) : ultDia)) - Date.parse(iniD)) / 864e5 + 1);
    const avisoAte = addD(fimMes, -20), desatualizado = !ultPass || ultPass < addD(hoje, -7);
    const bloco = ([cid, c]) => {
      const ps2 = c.ps || [], val = p => p.debito_credito === 'CR' ? -Math.abs(Number(p.valor)) : Number(p.valor), dia = p => (p.data_hora_ajustada || p.data_hora).slice(0, 10);
      const gasto = ps2.reduce((a, p) => a + val(p), 0), media = gasto / decorr, proj = decorr >= diasMes ? gasto : gasto + media * Math.max(0, diasMes - decorr), dif = c.ad - proj;
      let acum = 0; const ws = semanas.map(([a, b]) => { const sp = ps2.filter(p => dia(p) >= a && dia(p) <= b), v = sp.reduce((t, p) => t + val(p), 0); acum += v; return { a, b, n: sp.length, z: sp.filter(p => !Number(p.valor)).length, v, acum, fut: a > ultDia }; });
      const maxV = Math.max(1, ...ws.map(w => w.v)), pct = x => c.ad > 0 ? Math.min(100, x / c.ad * 100) : 0;
      const st = !c.ad ? ['pd-alerta', 'Nenhum adiantamento de pedágio registrado neste mês.']
        : dif >= 0 ? ['pd-ok', `Dentro do adiantamento: sobra estimada de ${brl(dif)}.`]
        : ['pd-erro', `A projeção passa do adiantamento em ${brl(-dif)}. ${hoje <= avisoAte ? `Avisar o cliente até ${dataBR(avisoAte)}.` : `O prazo de aviso ao cliente (${dataBR(avisoAte)}) já passou.`}`];
      return `<div style="padding:12px 0 4px">
        <h3 style="margin:0">${esc(c.nome || 'Cliente')}: ${brl(gasto)} até ${dataBR(ultPass && ultPass < ultDia ? ultPass : ultDia)}, projeção de ${brl(proj)} no mês</h3>
        <p class="${st[0]}" style="margin:4px 0 10px;font-weight:600">${st[1]}</p>
        <div class="cartao pd-resumo" style="box-shadow:none;border:1px solid #E6E9EB">
          ${kpi(brl(c.ad), `adiantado no mês${c.dep.length > 1 ? ` (${c.dep.length} depósitos)` : ''}`)}${kpi(brl(gasto), `gasto · ${ps2.length} passagens`)}
          ${kpi(brl(media), 'média por dia')}${kpi(brl(proj), 'projeção do mês')}${c.ad ? kpi(brl(Math.abs(dif)), dif >= 0 ? 'sobra estimada' : 'falta estimada', dif >= 0 ? '' : '#C62828') : ''}</div>
        ${c.ad ? `<div style="margin:0 0 14px"><div class="pd-rot" style="margin-bottom:5px">Uso do adiantamento: gasto ${(gasto / c.ad * 100).toFixed(0)}% · projeção ${(proj / c.ad * 100).toFixed(0)}%</div>
          <div class="pd-barra"><b style="left:0;width:${pct(proj)}%"></b><i style="width:${pct(gasto)}%"></i></div></div>` : ''}
        <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Semana (dom. a sáb.)</th><th class="num">Passagens</th><th style="width:38%">Gasto na semana</th><th class="num">Acumulado</th>${c.ad ? '<th class="num">% do adiantamento</th>' : ''}</tr></thead><tbody>
          ${ws.map(w => `<tr${w.fut ? ' class="muted"' : ''}><td class="nowrap">${dRot(w.a)} a ${dRot(w.b)}${w.b === sexta(w.b) && new Date(w.b + 'T12:00:00Z').getUTCDay() === 5 ? ' <span class="muted">(sex.)</span>' : ''}</td><td class="num">${w.fut ? '—' : w.n}${!w.fut && w.z ? `<div class="muted" style="font-size:11px">${w.z} sem custo</div>` : ''}</td>
            <td>${w.fut ? '<span class="muted">a vir</span>' : `<div style="display:flex;align-items:center;gap:8px"><div style="height:10px;width:${Math.max(2, w.v / maxV * 100)}%;max-width:70%;background:#7E909E;border-radius:2px"></div><span style="font-size:12.5px">${brl(w.v)}</span></div>`}</td>
            <td class="num">${w.fut ? '—' : brl(w.acum)}</td>${c.ad ? `<td class="num">${w.fut ? '—' : (w.acum / c.ad * 100).toFixed(0) + '%'}</td>` : ''}</tr>`).join('')}</tbody></table></div>
        </div>`; };
    semHTML = `<div class="cartao"><div class="pd-titulo"><h2>Controle semanal · ${esc(mesRot(mes))}</h2><span class="pd-rot">Revisão às sextas · aviso ao cliente até ${dataBR(avisoAte)}</span></div>
      ${desatualizado ? `<p class="pd-erro" style="margin:8px 0 0;font-weight:600">Extrato desatualizado: última passagem importada em ${ultPass ? dataBR(ultPass) : '—'}. Importe o extrato desta semana.</p>` : ''}
      ${cli.size ? [...cli.entries()].map(bloco).join('') : '<div class="vazio">Nenhum adiantamento nem passagem de viagem neste mês.</div>'}
      <details class="pd-ajuda"><summary>Como ler</summary><p>Gasto = passagens de ida e volta das viagens do cliente, pela data da passagem. Projeção = gasto até agora + média diária × dias que faltam no mês. "Sem custo" = passagens que vieram no extrato com valor R$ 0,00. O fechamento com o Sem Parar é mensal, pela nota e boleto (seção Faturas do Sem Parar).</p></details></div>`;
  }
  tela.innerHTML = `
    ${pedTopo('detalhe', mes, op).replace(esc(mesRot(mes)), esc(rot)).replace(/(aba=\w+)&mes=[\d-]+/g, `$1&mes=${mes.slice(0, 7)}${modo === 'per' ? `&de=${de}&ate=${ate}` : ''}`)}
    <form class="filtros" id="ped-f"><label>Competência <input type="month" name="mes" value="${mes.slice(0, 7)}"></label>
      <label>De <input type="date" name="de" value="${modo === 'per' ? de : ''}"></label><label>Até <input type="date" name="ate" value="${modo === 'per' ? ate : ''}"></label>
      <label>Fechamento <select name="fech"><option value="">—</option>${fchs.map(x => `<option value="${x.id}" ${x.id === fech ? 'selected' : ''}>${esc(fRot(x))}</option>`).join('')}</select></label><button class="btn prim">Filtrar</button></form>
    <div class="cartao pd-resumo">
      ${kpi(brl(totReemb), `Pedágio das viagens (${porVia.size} ${porVia.size === 1 ? 'viagem' : 'viagens'})`)}${kpi(brl(porVia.size ? totReemb / porVia.size : 0), 'Média por viagem')}${kpi(String(reemb.length), 'Passagens vinculadas às viagens')}${susp.length ? kpi(brl(soma(susp)), `Passagens a contestar (${susp.length})`, '#D64545') : ''}</div>
    <p class="pd-rot" style="margin:-6px 0 14px">Pedágio de ida e volta das viagens com chegada ${modo === 'fech' ? 'no fechamento selecionado' : 'no período'}, coberto pelo adiantamento de pedágio do cliente. O saldo do adiantamento consta no Controle semanal; veículos de passeio, tarifas e encargos, no Fechamento mensal.</p>
    
    ${susp.length ? `<div class="cartao"><h2>Passagens a contestar junto ao Sem Parar</h2><p class="muted">Cobranças repetidas na mesma praça e no mesmo sentido, dentro do mesmo ciclo, sem passagem no sentido contrário. Não integram o custo das viagens do cliente.</p>
      <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data/hora</th><th>Placa</th><th>Praça</th><th>Viagem</th><th class="num">Valor</th></tr></thead><tbody>${susp.map(p => `<tr><td>${dataHoraBR(p.data_hora)}</td><td>${esc(p.placa)}</td><td>${esc(p.praca || '')}</td><td>${esc(p.v?.numero || '')}</td><td class="num">${brl(deb(p))}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
    <div class="cartao"><h2>Custo de pedágio por viagem (ida e volta)</h2>${corrig.length ? `<p class="muted">${corrig.length} ${corrig.length > 1 ? 'passagens realizadas na madrugada constavam' : 'passagem realizada na madrugada constava'} no extrato com a data do dia anterior. A data foi ajustada e a passagem vinculada à viagem correspondente, sem alteração de valor. Selecione a viagem para consultar as passagens do ciclo.</p>` : '<p class="muted">Selecione a viagem para consultar as passagens do ciclo.</p>'}${porVia.size ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Viagem</th><th>Placa</th><th>Saída</th><th>Chegada</th><th class="num">Ciclo</th><th>Situação</th><th class="num">Passagens</th><th class="num">Valor</th><th>Observação</th></tr></thead><tbody>
      ${[...porVia.entries()].sort((a, b) => (a[1].v?.chegada_em || '').localeCompare(b[1].v?.chegada_em || '')).map(([vid, x]) => { const c = CIC[vid] || {}, longo = medH && Number(c.horas) > medH * 1.5, pr = reemb.find(p => p.viagem_id === vid && emPedido(p));
        return `<tr class="clicavel" data-ped="${vid}"><td><b>${esc(x.v?.numero || '')}</b></td><td>${esc(x.placa)}</td><td>${dataHoraBR(c.saida) || '—'}</td><td>${dataHoraBR(x.v?.chegada_em) || '—'}</td>
          <td class="num">${c.horas != null ? String(c.horas).replace('.', ',') + ' h' : '—'}${longo ? ' <span class="pd-alerta" style="font-size:12px">ciclo acima da média</span>' : ''}</td><td>${esc(ST_VIA[x.v?.status]?.[0] || x.v?.status || '')}</td><td class="num">${x.n}</td><td class="num"><b>${brl(x.s)}</b></td>
          <td style="max-width:320px">${longo ? `<span class="muted">${esc([c.canceladas ? 'Viagens canceladas ou excluídas no período: ' + c.canceladas : 'Sem viagens canceladas no período', c.creare ? 'Creare: ' + c.creare : ''].filter(Boolean).join(' · '))}</span>` : ''}</td></tr>`; }).join('')}
      <tr class="pd-total"><td>Total</td><td></td><td></td><td></td><td></td><td></td><td class="num">${reemb.length}</td><td class="num"><b>${brl(totReemb)}</b></td><td></td></tr></tbody></table></div>` : '<div class="vazio">Nenhuma passagem ligada a viagem.</div>'}</div>
    <div class="cartao"${ehF ? ' hidden' : ''}><h2>Lançamentos fora das viagens e encargos da conta</h2>
      ${porPlaca.size ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Placa</th><th>Tipo</th><th>Período</th><th class="num">Passagens</th><th class="num">Valor</th></tr></thead><tbody>
        ${[...porPlaca].sort((a, b) => b[1].s - a[1].s).map(([k, x]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(x.tipo || '—')}</td><td>${dataHoraBR(x.ini)} a ${dataHoraBR(x.fim)}</td><td class="num">${x.n}</td><td class="num">${brl(x.s)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Não há passagens fora de viagem no período.</p>'}
      ${porTaxa.size ? `<p style="margin-top:8px"><b>Tarifas e encargos da conta:</b> ${[...porTaxa].map(([k, v]) => `${esc(k.toLowerCase())} ${brl(v)}`).join(' · ')}</p>` : ''}
      <details class="pd-ajuda"><summary>Critérios</summary><p>Passagens de veículos de passeio não integram a conciliação do cliente. Passagens de caminhões constam nesta seção quando ocorrem fora de um ciclo de viagem (da chegada anterior à chegada seguinte); nesse caso, verifique se a viagem foi registrada e concluída no sistema.</p></details></div>
    ${false && conc.length ? (() => {
      const reais = conc.filter(c => !c.nf);
      const cor = c => !c.sf ? ['', 'Aberta'] : /paga/i.test(c.sf.situacao || '') ? ['pd-ok', c.sf.situacao] : /vencid/i.test(c.sf.situacao || '') ? ['pd-erro', c.sf.situacao] : ['', c.sf.situacao || 'Em aberto'];
      const partes = c => [['Viagens do cliente', c.ped + c.pend + c.susp, '#22628C'], ['Caminhões sem viagem', c.sem, '#DDA936'], ['Veículos de passeio', c.passeio, '#DDA936'], ['Plano e tarifas', c.plano, '#8A9AA6'], ['Multa e juros', c.enc, '#B23B3B'], ['Saldo anterior', c.outros, '#6B4E9B']].filter(x => Math.abs(x[1]) > 0.004);
      const barra = c => `<div style="font-size:12.5px;color:#3C4650;line-height:1.6">${partes(c).map(x => `<span style="white-space:nowrap;margin-right:12px">${x[0]} <b>${brl(x[1])}</b></span>`).join('')}</div>`;
      const abertas = reais.filter(c => !c.sf || !/paga/i.test(c.sf.situacao || '')), venc = reais.filter(c => c.sf && /vencid/i.test(c.sf.situacao || ''));
      const conferidas = reais.filter(c => c.sf), ok = conferidas.filter(c => Math.abs(Number(c.sf.total) - c.tot) <= 0.05);
      const valor = c => c.sf ? Number(c.sf.total) : c.tot;
      const vTot = venc.reduce((a, c) => a + valor(c), 0);
      return `<div class="cartao"><div class="pd-titulo"><h2>${venc.length ? `Sem Parar: ${brl(vTot)} vencidos` : 'Sem Parar: faturas em dia'}</h2><span class="pd-rot">Situação e valores do portal do Sem Parar</span></div>
        ${(() => { const prox = abertas.filter(c => !c.sf), emit = abertas.filter(c => c.sf && !/vencid/i.test(c.sf.situacao || ''));
          return `<p class="pd-sub">${venc.length ? `<span class="pd-erro">Vencido: ${brl(vTot)}</span> · ` : ''}${emit.length ? `Emitida a vencer: ${brl(emit.reduce((a, c) => a + valor(c), 0))} · ` : ''}${prox.length ? `Próxima fatura (à faturar no portal): ${brl(prox.reduce((a, c) => a + valor(c), 0))} · ` : ''}${ok.length} de ${conferidas.length} faturas emitidas conferem com o extrato</p>`; })()}
        <div class="tabela-wrap"><table class="responsiva"><thead><tr><th>Fatura</th><th>Passagens</th><th>Vencimento</th><th>Situação</th><th class="num">Valor</th><th>Conferência</th><th style="min-width:280px">Composição</th><th>Conta a pagar</th></tr></thead><tbody>
        ${reais.map(c => { const k = cor(c), dif = c.sf ? c.tot - Number(c.sf.total) : 0;
          return `<tr><td data-r="Fatura">${c.fa === 'À Faturar' ? '<b>Próxima fatura</b><div class="muted" style="font-size:12px">ainda não emitida</div>' : `<b>${esc(c.fa)}</b>`}</td>
            <td data-r="Passagens" class="nowrap">${c.ini ? dataBR(c.ini.slice(0, 10)) + ' a ' + dataBR(c.fim.slice(0, 10)) : '<span class="muted">só encargos</span>'}</td>
            <td data-r="Vencimento" class="nowrap">${c.sf ? dataBR(c.sf.vencimento) : '—'}</td>
            <td data-r="Situação"><span class="pd-sit ${k[0]}">${esc(k[1])}</span></td>
            <td data-r="Valor" class="num"><b>${brl(valor(c))}</b></td>
            <td data-r="Conferência">${!c.sf ? '<span class="muted">aguarda a emissão</span>' : Math.abs(dif) <= 0.05 ? '<span class="pd-ok">Confere</span>'
              : `<span class="pd-alerta" style="font-weight:600">Diferença de ${brl(Math.abs(dif))}</span><div class="muted" style="font-size:12px">${dif < 0 ? 'extrato com lançamentos fora do período importado' : 'extrato maior que a fatura'}</div>`}</td>
            <td data-r="Composição">${barra(c)}</td>
            <td data-r="Conta a pagar" class="nowrap">${PF[c.fa] ? `<a href="#/financeiro/pagar/ver/${PF[c.fa].titulo_id}" class="${PF[c.fa].t?.status === 'pago' ? 'pd-ok' : ''}">${esc(PF[c.fa].t?.numero || PF[c.fa].numero || '')}${PF[c.fa].t?.status === 'pago' ? ' · paga' : ''}</a>${Math.abs(Number(PF[c.fa].valor_documento) - valor(c)) > 0.05 ? ` <span class="pd-erro" style="font-size:12px">nota de ${brl(PF[c.fa].valor_documento)}</span>` : ''}`
              : c.fa === 'À Faturar' ? '<span class="muted">—</span>' : op ? `<button class="btn peq" data-lanfat="${esc(c.fa)}" data-tot="${c.sf ? c.sf.total : c.tot}" data-ini="${(c.ini || '').slice(0, 10)}">Lançar nota e boleto</button>` : '<span class="muted">não lançada</span>'}</td></tr>`; }).join('')}
        </tbody></table></div>
        ${nfs.length ? `<p class="pd-rot" style="margin-top:10px">Lançamentos do extrato sem fatura no portal: ${nfs.map(c => `${esc(c.fa)} (${brl(c.tot)})`).join(', ')}. O Sem Parar não emitiu essas faturas; os valores não entram nos totais.</p>` : ''}
        <details class="pd-ajuda"><summary>Como ler</summary><p>Situação e valor vêm do portal do Sem Parar e são atualizados na importação semanal. Conferência compara o valor da fatura com a soma dos lançamentos do extrato. Composição mostra como o valor se divide entre passagens das viagens do cliente, caminhões sem viagem, veículos de passeio, plano e tarifas, multa e juros e saldo anterior.</p></details></div>`; })() : ''}`;
  $$('[data-ped]', tela).forEach(tr => tr.onclick = () => pedModal(tr.dataset.ped));
  const lancarNota = pedLancarNota;
  $$('[data-lanfat]', tela).forEach(b => b.onclick = () => lancarNota(b.dataset.lanfat, Number(b.dataset.tot), b.dataset.ini));
  const fm = $('#ped-f');
  fm.onsubmit = e => { e.preventDefault(); const f = e.target;
    if (f.fech.value) return void (location.hash = '#/operacao/pedagios?aba=detalhe&fech=' + f.fech.value);
    if (f.de.value || f.ate.value) { if (!f.de.value || !f.ate.value || f.ate.value < f.de.value) return aviso('Informe o período completo (de / até).'); return void (location.hash = `#/operacao/pedagios?aba=detalhe&de=${f.de.value}&ate=${f.ate.value}`); }
    location.hash = '#/operacao/pedagios?aba=detalhe&mes=' + f.mes.value; };
  fm.mes.oninput = () => { fm.fech.value = ''; fm.de.value = ''; fm.ate.value = ''; };
  fm.de.oninput = fm.ate.oninput = () => { fm.fech.value = ''; };
  fm.fech.onchange = () => { fm.de.value = ''; fm.ate.value = ''; };
  pedBotoes();
  if (0) $('#ped-arq')?.addEventListener('change', async ev => { const arq = ev.target.files[0]; ev.target.value = ''; if (!arq) return;
    try { const ls = await pedLerExtrato(arq);
      if (!await confirmar(`Importar ${ls.length} lançamento(s) do Sem Parar (${arq.name})? Lançamentos que já estão no sistema são ignorados.`, { botao: 'Importar' })) return;
      const r = await api.rpc('pedagio_importar', { p_linhas: ls, p_arquivo: arq.name });
      aviso(`${r.novas} lançamento(s) novos · ${r.repetidas} já estavam no sistema · ${r.ligadas} passagem(ns) ligadas a viagens.`); navegar(); } catch (err) { falha(err); } });
  $$('[data-reemb]', tela).forEach(b => b.onclick = () => ocupado(b, async () => {
    if (!await confirmar(`Gerar o pedido de reembolso de pedágio · ${rot}? Entram só as passagens que ainda não estão em outro pedido. Ele vai para Contas a receber como "aguardando pagamento do cliente".`, { botao: 'Gerar pedido' })) return;
    try { const id = await api.rpc('pedagio_pedir_reembolso_periodo', { p_cliente: b.dataset.reemb, p_ini: iniD, p_fim: fimD, p_fech: ehF ? fech : null }); aviso('Pedido de reembolso gerado.'); location.hash = '#/financeiro/receber/ver/' + id; } catch (err) { falha(err); } }));
});

// ---------- adiantamentos do cliente ----------
rota('/financeiro/adiantamentos-clientes', async tela => {
  const [ads, usos] = await Promise.all([api.listar('v_cliente_adiantamentos', 'order=data.desc,criado_em.desc'),
    api.listar('cliente_adiantamento_usos', 'select=*,t:titulos(id,numero,descricao),b:baixas(cancelado_em)&order=criado_em').catch(() => [])]);
  const fin = tem('administrador', 'financeiro'), ativos = ads.filter(a => !a.cancelado_em);
  const sd = t => ativos.filter(a => a.tipo === t).reduce((s, a) => s + Number(a.saldo), 0);
  pdEstilo();
  const kpi = (n, r) => `<div class="pd-met"><div class="pd-num">${n}</div><div class="pd-rot">${r}</div></div>`;
  tela.innerHTML = `
    <div class="topo"><div><h1>Adiantamentos do cliente</h1><p class="sub">Valores recebidos antecipadamente do cliente: aporte para fretes e adiantamento para pedágios</p></div>
      <div class="acoes">${fin ? '<button class="btn prim" id="adc-novo">+ Registrar adiantamento</button>' : ''}<a class="btn" href="#/operacao/pedagios">Pedágios</a></div></div>
    <div class="cartao pd-resumo">
      ${kpi(brl(sd('aporte')), 'Saldo de aporte (fechamentos de frete)')}${kpi(brl(sd('pedagio')), 'Saldo de adiantamento de pedágio')}</div>
    <div class="cartao">${ads.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data</th><th>Cliente</th><th>Tipo</th><th class="num">Recebido</th><th class="num">Abatido</th><th class="num">Saldo</th><th></th></tr></thead><tbody>
      ${ads.map((a, k) => `<tr${a.cancelado_em ? ' style="opacity:.5"' : ''}><td>${dataBR(a.data)}</td><td>${esc(a.cliente_nome)}</td><td>${tagSt(TIPO_ADC, a.tipo)}${a.competencia ? ' <span class="muted">' + mesRot(a.competencia) + '</span>' : ''}</td>
        <td class="num">${brl(a.valor)}</td><td class="num">${brl(a.usado)}</td><td class="num"><b>${brl(a.saldo)}</b></td>
        <td class="nowrap"><button class="btn peq" data-ext="${k}">Extrato</button>${fin && !a.cancelado_em && Number(a.saldo) > 0 ? ` <button class="btn peq prim" data-abt="${k}">Abater</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="vazio">Nenhum adiantamento registrado.</div>'}</div>
    <details class="cartao pd-ajuda" style="margin-top:0"><summary>Critérios</summary><ul style="margin:8px 0 0;padding-left:18px;line-height:1.55">
      <li>Registro: o valor recebido entra no caixa, com comprovante, e passa a constituir saldo do cliente.</li>
      <li>Aporte: é abatido dos fechamentos de frete por compensação, sem nova entrada no caixa. Quando o fechamento supera o saldo, a diferença permanece em Contas a receber.</li>
      <li>Adiantamento de pedágio: cobre o custo de pedágio das viagens do cliente. O consumo é acompanhado em Pedágios, guia Controle semanal.</li></ul></details>`;
  $('#adc-novo')?.addEventListener('click', async () => {
    const [cls, bs] = await Promise.all([api.listar('clientes', 'ativo=eq.true&select=id,nome,nome_fantasia&order=nome'), api.listar('contas_bancarias', 'ativo=eq.true&select=id,nome,tipo&order=nome')]);
    const r = await modal(`<form><h2>Registrar adiantamento do cliente</h2><div class="form">
      <label class="campo largo">Cliente<select name="cliente" required>${cls.map(c => `<option value="${c.id}">${esc(c.nome_fantasia || c.nome)}</option>`).join('')}</select></label>
      <label class="campo">Tipo<select name="tipo" required><option value="aporte">${TIPO_ADC.aporte[0]}</option><option value="pedagio">${TIPO_ADC.pedagio[0]}</option></select></label>
      <label class="campo" id="adc-comp" hidden>Mês do pedágio<input type="month" name="comp" value="${hojeISO().slice(0, 7)}"></label>
      <label class="campo">Data do recebimento<input type="date" name="data" value="${hojeISO()}" required></label>
      <label class="campo">Valor (R$)<input name="valor" inputmode="decimal" required></label>
      <label class="campo">Conta que recebeu<select name="conta" required>${bs.map(b => `<option value="${b.id}" ${b.tipo === 'corrente' ? 'selected' : ''}>${esc(b.nome)}</option>`).join('')}</select></label>
      <label class="campo">Forma<select name="forma" required><option value="">Selecione…</option>${FORMAS_BAIXA.map(f => `<option>${f}</option>`).join('')}</select></label>
      <label class="campo largo">Observação<input name="obs"></label>
      <label class="campo largo">Comprovante (obrigatório)<input type="file" name="arquivos" accept="image/*,application/pdf" multiple></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn prim">Registrar</button></div></form>`,
      { aoAbrir: f => { const t = $('[name=tipo]', f); t.onchange = () => { $('#adc-comp', f).hidden = t.value !== 'pedagio'; }; },
        validar: d => !d.arquivos.length ? 'Anexe o comprovante do recebimento.' : !(num(d.valor) > 0) ? 'Informe o valor.' : null });
    if (!r) return;
    try { const id = await api.rpc('cliente_adiantamento_registrar', { p_cliente: r.cliente, p_tipo: r.tipo, p_competencia: r.tipo === 'pedagio' ? r.comp + '-01' : null, p_data: r.data,
        p_valor: num(r.valor), p_conta: r.conta, p_forma: r.forma, p_obs: r.obs || null });
      await anexar('cliente_adiantamento', id, r.arquivos, 'Comprovante do adiantamento'); aviso('Adiantamento registrado.'); navegar(); } catch (err) { falha(err); } });
  $$('[data-ext]', tela).forEach(b => b.onclick = async () => { const a = ads[+b.dataset.ext], us = usos.filter(u => u.adiantamento_id === a.id && !u.b?.cancelado_em);
    const anx = await htmlAnexos('cliente_adiantamento', a.id).catch(() => '');
    modal(`<div><h2>${esc(a.cliente_nome)} · ${TIPO_ADC[a.tipo][0]}</h2><p class="muted">Recebido em ${dataBR(a.data)} · ${brl(a.valor)}${a.forma_pagamento ? ' · ' + esc(a.forma_pagamento) : ''}${a.observacao ? ' · ' + esc(a.observacao) : ''}</p>
      <div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Data</th><th>Abatido em</th><th class="num">Valor</th></tr></thead><tbody>
      <tr><td>${dataBR(a.data)}</td><td><b>Recebimento</b></td><td class="num">${brl(a.valor)}</td></tr>
      ${us.map(u => `<tr><td>${dataBR(u.data)}</td><td><a href="#/financeiro/receber/ver/${u.t?.id}" data-fechar>${esc(u.t?.numero || '')}</a> ${esc(u.t?.descricao || '')}</td><td class="num">− ${brl(u.valor)}</td></tr>`).join('')}
      <tr style="background:#F6EFDC"><td></td><td><b>Saldo</b></td><td class="num"><b>${brl(a.saldo)}</b></td></tr></tbody></table></div><div>${anx}</div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Fechar</button></div></div>`); });
  $$('[data-abt]', tela).forEach(b => b.onclick = async () => { const a = ads[+b.dataset.abt];
    const ts = await api.listar('titulos', `tipo=eq.receber&cliente_id=eq.${a.cliente_id}&status=in.(previsto,aberto,aprovado,parcialmente_pago)&select=id,numero,descricao,valor_total,origem,parcelas:titulo_parcelas(valor,valor_pago,status)&order=data_emissao`);
    const aberto = t => (t.parcelas || []).filter(p => !['paga', 'cancelada'].includes(p.status)).reduce((s, p) => s + Number(p.valor) - Number(p.valor_pago), 0);
    const sug = ts.filter(t => a.tipo === 'pedagio' ? t.origem === 'pedagio' : t.origem !== 'pedagio');
    if (!ts.length) return aviso('Este cliente não tem conta a receber em aberto.', true);
    const r = await modal(`<form><h2>Abater do adiantamento</h2><p class="muted">${esc(a.cliente_nome)} · ${TIPO_ADC[a.tipo][0]} · saldo <b>${brl(a.saldo)}</b></p><div class="form">
      <label class="campo largo">Conta a receber<select name="titulo" required>${[...sug, ...ts.filter(t => !sug.includes(t))].map(t => `<option value="${t.id}">${esc(t.numero || '')} · ${esc(t.descricao || '')} · em aberto ${brl(aberto(t))}</option>`).join('')}</select></label>
      <label class="campo">Valor a abater (vazio = o máximo possível)<input name="valor" inputmode="decimal"></label></div>
      <p class="muted">A conta é quitada por compensação (sem nova entrada no caixa). Fechamento de viagens quitado passa as viagens para <b>Recebida</b>.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Cancelar</button><button class="btn prim">Abater</button></div></form>`);
    if (!r) return;
    try { const x = await api.rpc('cliente_adiantamento_abater', { p_adiantamento: a.id, p_titulo: r.titulo, p_valor: r.valor ? num(r.valor) : null });
      aviso(`Abatido ${brl(x.abatido)}. Saldo do adiantamento: ${brl(x.saldo)}.`); navegar(); } catch (err) { falha(err); } });
});
