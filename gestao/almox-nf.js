// Almoxarifado › Compras a receber (v286): pedidos a receber · conferência das notas · compras sem pedido (nota lançada direto no contas a pagar)
// Os itens de cada nota já faturada são lidos do documento anexado (XML, PDF ou foto) e ficam em rascunho.
// A conferência (Ana / administrador) classifica cada linha — estoque, consumo direto ou serviço —, vincula ao item do cadastro
// e, quando a peça já foi aplicada, informa a OS. Ao confirmar: entrada no estoque e saída na OS (lançamento retroativo).
const NF_DEST = { pendente: ['A classificar', ''], estoque: ['Estoque', 'verde'], consumo: ['Consumo direto', 'azul'], servico: ['Serviço', 'cinza'], patrimonio: ['Patrimônio / ferramental', 'amarelo'] };
const NF_ST = { rascunho: ['Em conferência', 'amarelo'], confirmada: ['Confirmada', 'verde'], sem_estoque: ['Sem entrada no estoque', 'cinza'], servico: ['Serviço · fora do almoxarifado', 'cinza'], cancelada: ['Processo cancelado', 'vermelho'] };
// categorias do almoxarifado: a mesma lista aqui e em Itens e estoque
const ALMOX_CATS = ['Peças', 'Pneus e rodas', 'Óleos e lubrificantes', 'Filtros', 'EPI', 'Uniforme', 'Material de segurança', 'Consumíveis', 'Ferramentas', 'Escritório', 'Limpeza', 'Copa e cozinha', 'Outros'];
if (typeof CATEG_ALMOX !== 'undefined') CATEG_ALMOX.splice(0, CATEG_ALMOX.length, ...ALMOX_CATS);
const nfQ = v => (Number(v) || 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const nfCss = () => { if (document.getElementById('nf-css')) return; document.head.insertAdjacentHTML('beforeend', `<style id="nf-css">
  .nf-itens td{vertical-align:middle}.nf-itens select,.nf-itens input{font-size:13px;padding:5px 6px;max-width:100%}.nf-itens .nf-desc{min-width:240px}
  .nf-itens tr.off td{opacity:.45;text-decoration:line-through}.nf-res{display:flex;flex-wrap:wrap;gap:8px 20px;font-size:13px;color:#33454F;margin:6px 0 10px}
  .nf-res b{font-size:15px;color:#0E2A33}.nf-doc{display:flex;flex-wrap:wrap;gap:6px}.nf-hint{font-size:12px;color:#6B7B83;margin-top:2px}</style>`); };

const RC_SERV = /servi[çc]o|m[ãa]o de obra|conserto|concerto|reparo|recapagem|mensalidade|encargos|an[áa]lise|montagem|desmontagem|manuten[çc][ãa]o|consultoria|aluguel|loca[çc][ãa]o|frete|honor[áa]rio|treinamento|curso/i;
const rcSoServico = itens => (itens || []).length > 0 && itens.every(i => RC_SERV.test(i.descricao || ''));
const RC_PERFIS = ['administrador', 'almoxarifado', 'manutencao', 'comprador', 'diretoria', 'financeiro'];
const rcTopo = (at, sub) => `<div class="topo"><div><h1>Compras a receber</h1><p class="sub">${sub}</p></div></div>
  <div class="abas" style="margin:0 0 12px">${[['pedidos', 'Pedidos a receber'], ['notas', 'Conferência das notas'], ['sem-pedido', 'Compras sem pedido']].map(([k, t]) => `<a href="#/almox/receber?aba=${k}" class="${at === k ? 'ativa' : ''}">${t}</a>`).join('')}</div>`;
rota('/almox/receber', async tela => {
  const aba = estado.params.get('aba') || 'pedidos';
  if (aba === 'notas') return ROTAS['/almox/notas'](tela);
  if (aba === 'sem-pedido') return ROTAS['/almox/sem-pedido'](tela);
  return ROTAS['/almox/rec-pedidos'](tela);
});
// endereços antigos (Entrada de material / Entrada por nota fiscal) caem na tela única
rota('/almox/entrada', () => { location.hash = '#/almox/receber?aba=sem-pedido'; });
// leitura automática dos itens a partir dos anexos — qualquer documento: XML da NF-e, DANFE, orçamento, pedido, cupom (PDF com texto) e fotos (OCR)
const nfNum = s => { s = String(s); return +(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s); };
// procura, entre os números de uma linha, quantidade × unitário = total
function nfTrio(ns, ini = 0) {
  for (let i = ini; i < Math.min(ns.length, ini + 5); i++) for (let j = i + 1; j <= i + 3 && j < ns.length; j++) for (let x = j + 1; x <= j + 3 && x < ns.length; x++)
    if (ns[i] > 0 && ns[j] > 0 && ns[x] > 0 && ns[i] < 100000 && Math.abs(ns[i] * ns[j] - ns[x]) <= Math.max(0.05, ns[x] * 0.0005)) return [ns[i], ns[j], ns[x], i, j, x];
  return null;
}
// DANFE: código, descrição, NCM (8 dígitos), CST/CSOSN, CFOP, unidade e os números da linha
function nfDanfe(t) {
  const re = /^(\S+)\s+(?:(.+?)\s+)?(\d{8})\s+(?:(\d{3,4})\s+)?(\d\.?\d{3})\s+(?:([^\s\d,]{1,5})\s+)?(\d.+)$/, it = [], Ls = t.split('\n'), un = s => /^[A-Za-zÇç]{1,5}$/.test((s || '').trim());
  Ls.forEach((l, k) => { const m = l.match(re); if (!m) return; const r = nfTrio(m[7].split(/\s+/).filter(x => /^\d[\d.]*(,\d+)?$/.test(x)).map(nfNum)); if (!r) return;
    it.push({ linha: it.length + 1, codigo_fornecedor: m[1], descricao_nf: (m[2] || (un(Ls[k - 1]) ? Ls[k - 2] : Ls[k - 1]) || '').trim(), ncm: m[3], unidade: m[6] || (un(Ls[k - 1]) ? Ls[k - 1].trim().toUpperCase() : 'UN'), quantidade: r[0], valor_unitario: r[1], valor_total: r[2] }); });
  return it;
}
// qualquer outro documento (orçamento, pedido, cupom, romaneio): linha com quantidade × unitário = total; a descrição é o texto da linha ou a linha de cima
function nfGenerico(t) {
  const it = [], Ls = t.split('\n').map(l => l.trim()), CAB = /^(qtd|qtde|quant|produto|descri|c[óo]d|ncm|total|subtotal|pre[çc]o|valor|item\b|un\b|vencimento|parcela|forma de pag)/i;
  const LIXO = /total (do|da|geral|a pagar|dos produtos|da nota)|subtotal|troco|desconto|frete|parcela|vencimento|saldo|recebido|acr[ée]scimo|imposto|icms|tributo|bc\b/i;
  Ls.forEach((l, k) => {
    if (!l || LIXO.test(l)) return;
    const tk = l.split(/\s+/), nsI = []; tk.forEach((x, p) => { if (/^\d[\d.]*(,\d+)?$/.test(x) && !/^\d{8,}$/.test(x)) nsI.push([p, nfNum(x)]); });
    const r = nfTrio(nsI.map(x => x[1])); if (!r) return;
    const pQ = nsI[r[3]][0], pT = nsI[r[5]][0];
    const antes = tk.slice(0, pQ).filter(x => /[A-Za-zÀ-ú]{3,}/.test(x)).length > 0;
    let desc = tk.filter((x, p) => (!antes || p < pQ) && !/^\d[\d.,/-]*$/.test(x) && !(p === pQ + 1 && /^[A-Za-zÇç]{1,4}$/.test(x)) && !/^(x|r\$|-|–|:|\|+|[|\[\]{}()]+|[a-z]{1,2})$/.test(x) && !/^(r\$)$/i.test(x)).join(' ').replace(/[|\[\]{}]/g, ' ').replace(/\s+/g, ' ').replace(/^[-–:·\s]+|[-–:·\s]+$/g, '').trim();
    const unid = /^[A-Za-zÇç]{1,4}$/.test(tk[pQ + 1] || '') && !/^x$/i.test(tk[pQ + 1]) ? tk[pQ + 1].toUpperCase() : 'UN';
    if (desc.replace(/[^A-Za-zÀ-ú]/g, '').length < 3) { for (let j = k - 1; j >= 0 && j >= k - 4; j--) { const c = Ls[j]; if (c && c.replace(/[^A-Za-zÀ-ú]/g, '').length >= 3 && !CAB.test(c) && !LIXO.test(c) && !nfTrio((c.match(/\d[\d.]*(,\d+)?/g) || []).map(nfNum))) { desc = c; break; } } }
    if (!desc || desc.replace(/[^A-Za-zÀ-ú]/g, '').length < 3) return;
    const cod = (tk.find((x, p) => p < pQ && /\d/.test(x) && /^[\w./-]{3,}$/.test(x) && !/,/.test(x)) || null);
    it.push({ linha: it.length + 1, codigo_fornecedor: cod, descricao_nf: desc, ncm: (l.match(/\b\d{8}\b/) || [])[0] || null, unidade: unid, quantidade: r[0], valor_unitario: r[1], valor_total: r[2] });
  });
  return it;
}
async function nfOcr(blob, giro) {
  if (typeof Tesseract === 'undefined') await carregarScript('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.0/dist/tesseract.min.js');
  // foto ampliada (~2600 px de largura), em tons de cinza e com mais contraste: o OCR lê bem melhor as letras miúdas do DANFE
  const bm = await createImageBitmap(blob), r = (giro || 0) % 180 !== 0, w0 = r ? bm.height : bm.width, h0 = r ? bm.width : bm.height, k = Math.min(3, 2600 / w0);
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const g = c.getContext('2d'); g.filter = 'grayscale(1) contrast(1.6)'; g.translate(c.width / 2, c.height / 2); g.rotate((giro || 0) * Math.PI / 180); g.scale(k, k); g.drawImage(bm, -bm.width / 2, -bm.height / 2);
  const src = await new Promise(ok => c.toBlob(ok, 'image/png'));
  const { data } = await Tesseract.recognize(src, 'por'); return data.text || '';
}
async function nfLerDocs(entidade, id, prog) {
  const an = await api.listar('anexos', `entidade=eq.${entidade}&entidade_id=eq.${id}&cancelado_em=is.null`);
  for (const a of an.filter(x => /xml/i.test(x.tipo_mime) || /\.xml$/i.test(x.nome_original))) {
    const d = new DOMParser().parseFromString(await (await blobAnexo(a)).text(), 'text/xml'), g = (e, t) => e.getElementsByTagName(t)[0]?.textContent || '';
    const it = [...d.getElementsByTagName('det')].map((e, k) => ({ linha: k + 1, codigo_fornecedor: g(e, 'cProd'), descricao_nf: g(e, 'xProd'), ncm: g(e, 'NCM'), unidade: g(e, 'uCom'), quantidade: +g(e, 'qCom'), valor_unitario: +g(e, 'vUnCom'), valor_total: +g(e, 'vProd') }));
    if (it.length) return { leitura: 'xml', nf: g(d, 'nNF'), emissao: g(d, 'dhEmi').slice(0, 10), chave: (d.getElementsByTagName('infNFe')[0]?.getAttribute('Id') || '').replace('NFe', ''), itens: it };
  }
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  let nfse = null; const outros = [], semTexto = [];
  for (const a of an.filter(x => /pdf/i.test(x.tipo_mime))) {
    const doc = await pdfjsLib.getDocument({ data: await (await blobAnexo(a)).arrayBuffer() }).promise; let t = '';
    for (let p = 1; p <= Math.min(doc.numPages, 6); p++) { const c = await (await doc.getPage(p)).getTextContent(), L = {};
      c.items.forEach(i => { const y = Math.round(i.transform[5]); (L[y] = L[y] || []).push([i.transform[4], i.str]); });
      t += Object.keys(L).sort((a, b) => b - a).map(y => L[y].sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ').replace(/\s+/g, ' ').trim()).join('\n') + '\n'; }
    if (t.replace(/\s/g, '').length < 40) { semTexto.push(a); continue; }   // PDF escaneado: vai para o OCR
    if (/DANFSe|Documento Auxiliar da NFS-e|NOTA FISCAL DE SERVI[ÇC]OS? ELETR/i.test(t)) { nfse = nfse || { leitura: 'nfs-e', servico: true, nf: (t.match(/N[ÚU]MERO DA NFS-e\s+(\d+)/i) || [])[1] || null }; continue; }
    if (/DANFE|DOCUMENTO AUXILIAR DA NOTA/i.test(t)) { const it = nfDanfe(t); if (it.length) { const ch = (t.replace(/[ .\-\/]/g, '').match(/(?<!\d)(\d{44})(?!\d)/) || [])[1]; return { leitura: 'pdf', chave: ch || null, itens: it }; } }
    outros.push(t);
  }
  // orçamento, pedido, cupom ou outro PDF com texto
  for (const t of outros) { const it = nfGenerico(t); if (it.length) return { leitura: 'documento (não é NF)', itens: it, aviso: 'Itens lidos de um documento que não é nota fiscal (orçamento, pedido ou cupom): confira e peça a NF.' }; }
  if (nfse) return nfse;
  // fotos e PDFs escaneados: OCR (leitura da imagem) — mais lento e pode errar; a soma é conferida com o valor da nota
  const imgs = an.filter(x => /image/i.test(x.tipo_mime));
  for (const a of [...imgs, ...semTexto]) {
    let blob = await blobAnexo(a);
    if (/pdf/i.test(a.tipo_mime)) { const doc = await pdfjsLib.getDocument({ data: await blob.arrayBuffer() }).promise, pg = await doc.getPage(1), v = pg.getViewport({ scale: 2.2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92)); }
    for (const giro of [0, 90, 270, 180]) {
      prog?.(`lendo imagem ${a.nome_original.slice(-24)}${giro ? ' (girada)' : ''}…`);
      const t = await nfOcr(blob, giro);
      if (/BOLETO|LINHA DIGIT|FICHA DE COMPENSA|RECIBO DO PAGADOR|COMPROVANTE DE (ENVIO )?PIX/i.test(t) && !/DANFE/i.test(t)) break;   // boleto/pix: não tem itens
      let it = /DANFE|DOCUMENTO AUXILIAR/i.test(t) ? nfDanfe(t) : []; if (!it.length) it = nfGenerico(t);
      if (it.length) return { leitura: 'foto (OCR)', itens: it, aviso: 'Itens lidos de foto: confira descrição, quantidade e valores com a imagem.' };
      if (t.replace(/[^A-Za-z]/g, '').length > 200) break;   // texto legível mas sem itens: não adianta girar
    }
  }
  return null;
}

// destino sugerido pela conta do pedido/título: peças, pneus e EPI → estoque; máquinas e móveis → patrimônio; escritório, limpeza e predial → consumo
const nfDestConta = nome => /peças|pneus|EPI/i.test(nome || '') ? 'estoque' : /máquinas|móveis/i.test(nome || '') ? 'patrimonio' : /escrit|limpeza|predial/i.test(nome || '') ? 'consumo' : 'pendente';
async function nfLerLote(entradas, contas, prog) {
  const out = { lidas: 0, linhas: 0, semTexto: [], servico: [] };
  for (const [k, e] of entradas.entries()) { prog?.(k + 1, entradas.length);
    try { const r = await nfLerDocs(e.faturamento_id ? 'faturamento' : 'titulo', e.faturamento_id || e.titulo_id, msg => prog?.(k + 1, entradas.length, msg));
      if (!r) { out.semTexto.push(e._nome); continue; }
      if (r.servico) { await api.alterar('almox_nf_entradas', `id=eq.${e.id}`, { status: 'servico', leitura: 'nfs-e', atualizado_em: new Date().toISOString() }); out.servico.push(e._nome); continue; }
      const d = nfDestConta(contas[e.pedidos?.conta_id || e.titulos?.conta_id]);
      const ls = nfLinhasDe(r, e, d); await api.inserir('almox_nf_entrada_itens', ls);
      await api.alterar('almox_nf_entradas', `id=eq.${e.id}`, { leitura: r.leitura, ...(r.aviso ? { observacao: [e.observacao, r.aviso].filter(Boolean).join(' ') } : {}), ...(r.chave ? { nf_chave: r.chave } : {}), ...(r.nf ? { nf_numero: r.nf } : {}), ...(r.emissao ? { data_emissao: r.emissao } : {}) });
      out.lidas++; out.linhas += ls.length; } catch (err) { out.semTexto.push(e._nome + ' (' + (err.message || err) + ')'); } }
  return out;
}

const nfLinhasDe = (r, e, dest) => r.servico ? [{ entrada_id: e.id, linha: 1, descricao_nf: 'Serviço conforme NFS-e ' + (r.nf || e.nf_numero || ''), quantidade: 1, unidade: 'SV', valor_unitario: +e.valor_nf || null, valor_total: +e.valor_nf || null, destino: 'servico', codigo_fornecedor: null, ncm: null }]
  : r.itens.map(i => ({ entrada_id: e.id, linha: i.linha, codigo_fornecedor: i.codigo_fornecedor || null, descricao_nf: i.descricao_nf || '(sem descrição)', ncm: i.ncm || null, unidade: i.unidade || null, quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: i.valor_total, destino: dest }));

rota('/almox/notas', async tela => {
  nfCss(); if (typeof plCss !== 'undefined' && !document.getElementById('pl-css')) document.head.insertAdjacentHTML('beforeend', plCss);
  document.body.classList.add('pl-largo'); if (typeof vgCardsCss === 'function') vgCardsCss();
  const P = estado.params, st = P.get('status') || 'todas';
  let E, I, F, FT;
  try { [E, I, F, FT] = await Promise.all([
    api.listar('almox_nf_entradas', 'select=*,pedidos(numero,conta_id),pedido_faturamentos(numero,tipo_documento),titulos(numero,conta_id)&order=criado_em&limit=1000'),
    api.listar('almox_nf_entrada_itens', 'ativo=is.true&select=entrada_id,destino,valor_total&limit=10000'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social'),
    api.listar('pedido_faturamentos', 'cancelado_em=is.null&status=neq.cancelado&select=id,pedido_id,numero_documento,valor,data_emissao,pedidos(fornecedor_id,itens:pedido_itens(descricao))&limit=2000').catch(() => [])]); } catch (err) { falha(err); return; }
  // todo faturamento registrado no compras vira uma nota a conferir (sem itens: "Ler itens do documento" na conferência)
  const falt = FT.filter(f => !E.some(e => e.faturamento_id === f.id));
  if (falt.length && tem('administrador')) { try {
    await api.inserir('almox_nf_entradas', falt.map(f => ({ faturamento_id: f.id, pedido_id: f.pedido_id, fornecedor_id: f.pedidos?.fornecedor_id || null, nf_numero: f.numero_documento || null, valor_nf: f.valor, data_emissao: f.data_emissao, status: rcSoServico(f.pedidos?.itens) ? 'servico' : 'rascunho' })));
    return ROTAS['/almox/notas'](tela); } catch (err) { console.warn(err); } }
  E = E.filter(e => !['servico', 'cancelada'].includes(e.status));
  const forn = id => { const f = F.find(x => x.id === id); return f ? (f.nome_fantasia || f.razao_social) : '—'; };
  E.sort((a, b) => String(a.pedido_faturamentos?.numero).localeCompare(String(b.pedido_faturamentos?.numero)));
  const cont = (e, d) => I.filter(i => i.entrada_id === e.id && i.destino === d).length;
  const n = s => E.filter(e => e.status === s).length;
  const lista = E.filter(e => st === 'todas' || e.status === st), lote = tem('administrador') && st === 'rascunho';
  const card = (cor, ic, t, v, sub) => `<div class="pl-c vg-card" style="--cor:${cor}"><h3>${(typeof VG_IC !== 'undefined' && VG_IC[ic]) || ''}<span>${t}</span></h3><div class="pl-n">${v}</div><div class="pl-pct" style="text-transform:none;letter-spacing:.2px">${sub}</div></div>`;
  const vEst = I.filter(i => i.destino === 'estoque' && E.find(e => e.id === i.entrada_id)?.status === 'rascunho').reduce((s, i) => s + (+i.valor_total || 0), 0);
  tela.innerHTML = `<div class="pl-wrap">
    ${rcTopo('notas', 'Conferência pela nota fiscal ou documento anexado (não pelo pedido). Confirmar lança a entrada no estoque e, quando informada, a baixa na OS.')}
    <div class="pl-l4" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr));margin-bottom:12px">
      ${card('#E2B93B', 'ampulheta', 'Em conferência', n('rascunho'), `${brl(vEst)} em itens de estoque a lançar`)}
      ${card('#1E8E57', 'relogio', 'Confirmadas', n('confirmada'), 'entrada lançada no estoque')}
      ${card('#9AA5B1', 'alerta', 'Sem entrada no estoque', n('sem_estoque'), 'só serviço ou consumo direto')}</div>
    <div class="abas" style="margin-bottom:10px">${[['todas', 'Todas'], ['rascunho', 'Em conferência'], ['confirmada', 'Confirmadas'], ['sem_estoque', 'Sem estoque']].map(([k, t]) => `<a class="aba${st === k ? ' ativa' : ''}" href="#/almox/receber?aba=notas&status=${k}">${t}</a>`).join('')}</div>
    ${lote && lista.length ? `<div class="cartao" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;border-left:4px solid #0B8457"><div style="flex:1;min-width:260px"><b>Várias de uma vez</b><div class="muted" style="font-size:13px">Marque as notas (ou todas). <b>Ler itens</b> puxa os itens do XML/PDF das que ainda estão sem itens, já com o destino sugerido pela conta. <b>Confirmar</b> lança estoque, patrimônio e o recebimento do pedido; itens de estoque sem cadastro são cadastrados com a descrição da nota.</div></div><button type="button" class="btn" id="nf-ler-lote" disabled>Ler itens</button><button type="button" class="btn prim" id="nf-lote" disabled>Confirmar selecionadas</button></div>` : ''}
    <div class="cartao">${lista.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr>${lote ? '<th style="width:34px"><input type="checkbox" id="nf-todas" title="Selecionar todas"></th>' : ''}<th>Faturamento</th><th>Nota</th><th>Fornecedor</th><th>Pedido</th><th>Emissão</th><th class="num">Valor</th><th>Linhas</th><th>Lida de</th><th>Situação</th><th></th></tr></thead><tbody>
      ${lista.map(e => { const s = NF_ST[e.status] || [e.status, '']; return `<tr>${lote ? `<td><input type="checkbox" data-sel="${e.id}"></td>` : ''}<td class="nowrap"><b>${esc(e.pedido_faturamentos?.numero || e.titulos?.numero || '—')}</b></td><td class="nowrap">${esc(e.pedido_faturamentos?.tipo_documento || 'NF')} ${esc(e.nf_numero || '—')}${/fatura/i.test(e.pedido_faturamentos?.tipo_documento || '') ? ' <span class="tag amarelo" title="Faturamento futuro: a nota do mês será vinculada depois">aguarda NF do mês</span>' : ''}</td><td>${esc(forn(e.fornecedor_id))}</td><td class="nowrap">${esc(e.pedidos?.numero || '—')}</td>
        <td class="nowrap">${e.data_emissao ? dataBR(e.data_emissao) : '—'}</td><td class="num nowrap">${brl(e.valor_nf)}</td>
        <td class="nowrap">${I.some(i => i.entrada_id === e.id) ? ['estoque', 'patrimonio', 'consumo', 'servico', 'pendente'].filter(d => cont(e, d)).map(d => `<span class="tag ${NF_DEST[d][1]}">${cont(e, d)} ${NF_DEST[d][0].toLowerCase()}</span>`).join(' ') : '<span class="tag vermelho">sem itens</span>'}</td>
        <td class="muted">${esc(e.leitura || '—')}</td><td><span class="tag ${s[1]}">${s[0]}</span></td><td><a class="btn peq${e.status === 'rascunho' ? ' prim' : ''}" href="#/almox/notas/ver?id=${e.id}">${e.status === 'rascunho' ? 'Conferir' : 'Ver'}</a></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhuma nota nesta situação.</div>'}</div></div>`;
  if (!lote || !lista.length) return;
  const bt = $('#nf-lote'), bl = $('#nf-ler-lote'), sel = () => $$('[data-sel]:checked', tela).map(c => c.dataset.sel);
  const temIt = id => I.some(i => i.entrada_id === id), pend = id => I.some(i => i.entrada_id === id && i.destino === 'pendente');
  const atual = () => { const s = sel(), n = s.filter(id => temIt(id) && !pend(id)).length, l = s.filter(id => !temIt(id)).length;
    bt.disabled = !s.length; bt.textContent = s.length ? `Confirmar ${s.length} nota(s)` : 'Confirmar selecionadas'; bl.disabled = !l; bl.textContent = l ? `Ler itens de ${l} nota(s)` : 'Ler itens'; };
  bl.onclick = async () => { const ids = sel().filter(id => !temIt(id)); bl.disabled = bt.disabled = true;
    const PC = await api.listar('plano_contas', 'select=id,nome'), contas = Object.fromEntries(PC.map(p => [p.id, p.nome]));
    const es = E.filter(e => ids.includes(e.id)).map(e => ({ ...e, _nome: (e.pedido_faturamentos?.numero || e.titulos?.numero || '') + ' · ' + forn(e.fornecedor_id) }));
    const x = await nfLerLote(es, contas, (k, t, m) => { bl.textContent = `Lendo ${k} de ${t}${m ? ' · ' + m : '…'}`; });
    await modal(`<div><h2>Leitura dos documentos</h2><p><b>${x.lidas}</b> nota(s) lidas · <b>${x.linhas}</b> linha(s) com destino sugerido pela conta. Confira e confirme.</p>
      ${x.servico.length ? `<p><b>${x.servico.length}</b> eram nota de serviço (NFS-e) e saíram da conferência: ${x.servico.map(esc).join('; ')}.</p>` : ''}
      ${x.semTexto.length ? `<p><b>${x.semTexto.length}</b> sem itens identificáveis (só boleto/comprovante ou imagem ilegível) — abra e inclua as linhas:</p><ul>${x.semTexto.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <div class="rodape"><button type="button" class="btn prim" data-fechar>Fechar</button></div></div>`);
    ROTAS['/almox/notas'](tela); };
  $$('[data-sel]', tela).forEach(c => c.onchange = atual);
  $('#nf-todas').onchange = ev => { $$('[data-sel]:not(:disabled)', tela).forEach(c => { c.checked = ev.target.checked; }); atual(); };
  bt.onclick = async () => {
    const todasSel = sel(), cPend = todasSel.filter(id => temIt(id) && pend(id)), cSem = todasSel.filter(id => !temIt(id));
    const nm = id => { const e = E.find(x => x.id === id); return (e.pedido_faturamentos?.numero || e.titulos?.numero || '') + ' · ' + (e.pedido_faturamentos?.tipo_documento || 'NF') + ' ' + (e.nf_numero || '') + ' · ' + forn(e.fornecedor_id); };
    if (cPend.length || cSem.length) {
      const op = (n, ops) => `<select name="${n}">${ops.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`;
      const rr = await modal(`<form><h2>Antes de confirmar</h2>
        ${cPend.length ? `<p><b>${cPend.length}</b> nota(s) têm linhas "A classificar": ${cPend.map(id => esc(nm(id))).join('; ')}.</p><label class="campo largo">Essas linhas são ${op('pend', [['estoque', 'Estoque'], ['consumo', 'Consumo direto'], ['servico', 'Serviço'], ['patrimonio', 'Patrimônio / ferramental'], ['', 'Deixar essas notas de fora (vou conferir uma a uma)']])}</label>` : ''}
        ${cSem.length ? `<p><b>${cSem.length}</b> nota(s) estão sem itens (clique antes em "Ler itens"; se for foto ou escaneado, abra a nota): ${cSem.map(id => esc(nm(id))).join('; ')}.</p><label class="campo largo">Essas notas ${op('sem', [['', 'Deixar de fora (vou abrir e incluir as linhas)'], ['servico', 'São notas de serviço: tirar do almoxarifado']])}</label>` : ''}
        <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Continuar</button></div></form>`);
      if (!rr) return;
      try {
        if (cPend.length && rr.pend) await api.alterar('almox_nf_entrada_itens', `entrada_id=in.(${cPend.join(',')})&ativo=is.true&destino=eq.pendente`, { destino: rr.pend, atualizado_em: new Date().toISOString() });
        if (cSem.length && rr.sem === 'servico') await api.alterar('almox_nf_entradas', `id=in.(${cSem.join(',')})&status=eq.rascunho`, { status: 'servico', atualizado_em: new Date().toISOString() });
        I = await api.listar('almox_nf_entrada_itens', 'ativo=is.true&select=entrada_id,destino,valor_total&limit=10000');
      } catch (err) { return falha(err); }
    }
    const ids = todasSel.filter(id => temIt(id) && !pend(id)), fora = todasSel.length - ids.length, li = I.filter(i => ids.includes(i.entrada_id));
    if (!ids.length) { aviso('Nenhuma nota pronta para confirmar.'); return ROTAS['/almox/notas'](tela); }
    const est = li.filter(i => i.destino === 'estoque'), pat = li.filter(i => i.destino === 'patrimonio'), vEst = est.reduce((t, i) => t + (+i.valor_total || 0), 0);
    const r = await modal(`<form><h2>Confirmar ${ids.length} nota(s)</h2>
      <p><b>${est.length}</b> linha(s) entram no estoque (${brl(vEst)})${pat.length ? `, <b>${pat.length}</b> viram bens no Patrimônio` : ''}, com a data de emissão de cada nota. ${li.length - est.length - pat.length} linha(s) de consumo direto ou serviço só ficam registradas. O recebimento dos pedidos dessas notas também é registrado.</p>
      ${fora ? `<p class="muted">${fora} nota(s) ficam de fora (sem itens ou com linha "A classificar").</p>` : ''}
      <p class="muted">Itens ainda sem cadastro no almoxarifado são cadastrados com a descrição da nota (categoria sugerida: EPI, uniforme, material de segurança, óleos, pneus ou peças) — dá para ajustar depois em Itens e estoque. Notas confirmadas não podem ser alteradas aqui.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Confirmar ${ids.length} nota(s)</button></div></form>`);
    if (!r) return;
    bt.disabled = true; bt.textContent = 'Confirmando…';
    try { const x = await api.rpc('almox_nf_confirmar_lote', { p_entradas: ids }); estado.cache.almox_itens = null;
      await modal(`<div><h2>Pronto</h2><p><b>${x.confirmadas}</b> nota(s) confirmada(s) · <b>${x.linhas_estoque}</b> linha(s) lançadas no estoque · <b>${x.itens_novos}</b> item(ns) cadastrado(s) · <b>${x.itens_existentes}</b> vinculada(s) a item já existente.</p>
        ${x.erros.length ? `<p style="color:#C0392B"><b>${x.erros.length} nota(s) não foram confirmadas:</b></p><ul>${x.erros.map(e => `<li><b>${esc(e.nota)}</b>: ${esc(e.erro)}</li>`).join('')}</ul>` : ''}
        <div class="rodape"><button type="button" class="btn prim" data-fechar>Fechar</button></div></div>`);
      ROTAS['/almox/notas'](tela); } catch (err) { falha(err); atual(); } };
});

rota('/almox/notas/ver', async tela => {
  nfCss(); document.body.classList.add('pl-largo');
  const id = estado.params.get('id'), adm = tem('administrador');
  let e, L, its, os, F;
  try { [[e], L, its, os, F] = await Promise.all([
    api.listar('almox_nf_entradas', `id=eq.${id}&select=*,pedidos(numero,conta_id),pedido_faturamentos(numero,tipo_documento,numero_documento,valor),titulos(numero,descricao,conta_id)`),
    api.listar('almox_nf_entrada_itens', `entrada_id=eq.${id}&order=linha,criado_em`),
    itensAlmox(true), api.listar('manut_os', 'select=id,numero,status,equipamento_id,abertura:criado_em&order=criado_em.desc&limit=300').catch(() => []),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social')]); } catch (err) { falha(err); return; }
  if (!e) { tela.innerHTML = '<div class="cartao vazio">Nota não encontrada.</div>'; return; }
  const edita = adm && e.status === 'rascunho', f = F.find(x => x.id === e.fornecedor_id), s = NF_ST[e.status] || [e.status, ''];
  const ativos = L.filter(l => l.ativo), soma = d => ativos.filter(l => !d || l.destino === d).reduce((t, l) => t + (+l.valor_total || 0), 0);
  const ent = e.faturamento_id ? ['faturamento', e.faturamento_id] : ['titulo', e.titulo_id];
  const anexos = await htmlAnexos(ent[0], ent[1]).catch(() => '');
  const optItem = l => `<option value="">— escolha o item do cadastro —</option>${its.filter(i => i.ativo || i.id === l.almox_item_id).map(i => `<option value="${i.id}"${i.id === l.almox_item_id ? ' selected' : ''}>${esc((i.codigo ? i.codigo + ' · ' : '') + i.descricao)} (${esc(i.unidade)})</option>`).join('')}`;
  const optOS = l => `<option value="">— não aplicada —</option>${os.filter(o => o.status !== 'cancelada' || o.id === l.os_id).map(o => `<option value="${o.id}"${o.id === l.os_id ? ' selected' : ''}>${esc(o.numero)} · ${esc(o.status)}</option>`).join('')}`;
  const linha = l => { const it = its.find(i => i.id === l.almox_item_id), o = os.find(x => x.id === l.os_id);
    return `<tr data-l="${l.id}" class="${l.ativo ? '' : 'off'}"><td class="num">${l.linha || ''}</td>
      <td class="nf-desc"><b>${esc(l.descricao_nf)}</b><div class="nf-hint">${esc([l.codigo_fornecedor && 'cód. ' + l.codigo_fornecedor, l.ncm && 'NCM ' + l.ncm].filter(Boolean).join(' · '))}</div></td>
      <td class="num nowrap">${nfQ(l.quantidade)} ${esc(l.unidade || '')}</td><td class="num nowrap">${l.valor_unitario == null ? '—' : brl(l.valor_unitario)}</td><td class="num nowrap">${l.valor_total == null ? '—' : brl(l.valor_total)}</td>
      ${edita && l.ativo ? `<td><select data-c="destino">${Object.entries(NF_DEST).map(([k, v]) => `<option value="${k}"${k === l.destino ? ' selected' : ''}>${v[0]}</option>`).join('')}</select></td>
        <td>${l.destino === 'estoque' ? `<select data-c="almox_item_id" style="min-width:220px">${optItem(l)}</select><div><button type="button" class="btn peq" data-novo>+ cadastrar item com esta descrição</button></div>` : '<span class="muted">—</span>'}</td>
        <td>${l.destino === 'estoque' ? `<select data-c="os_id">${optOS(l)}</select>${l.os_id ? `<div class="nf-hint">qtd usada <input data-c="qtd_os" inputmode="decimal" value="${l.qtd_os ?? ''}" style="width:70px"></div>` : ''}` : '<span class="muted">—</span>'}</td>
        <td><button type="button" class="btn peq" data-rem title="Linha lida errada: tirar da nota">✕</button></td>`
      : `<td><span class="tag ${NF_DEST[l.destino]?.[1] || ''}">${NF_DEST[l.destino]?.[0] || l.destino}</span></td><td>${it ? esc((it.codigo ? it.codigo + ' · ' : '') + it.descricao) : '<span class="muted">—</span>'}</td>
        <td>${o ? esc(o.numero) + (l.qtd_os ? ' · ' + nfQ(l.qtd_os) : '') : '<span class="muted">—</span>'}</td><td>${edita && !l.ativo ? '<button type="button" class="btn peq" data-volta>Voltar</button>' : ''}</td>`}</tr>`; };
  tela.innerHTML = `<div class="pl-wrap">
    <a href="#/almox/receber?aba=${e.titulo_id ? 'sem-pedido' : 'notas'}" class="btn peq" style="margin-bottom:8px">← Compras a receber</a>
    <div class="topo"><div><h1>${esc(e.pedido_faturamentos?.tipo_documento || 'NF')} ${esc(e.nf_numero || '—')} · ${esc(f ? (f.nome_fantasia || f.razao_social) : '—')}</h1>
      <p class="sub">${e.titulo_id ? `compra sem pedido · título ${esc(e.titulos?.numero || '')}${e.titulos?.descricao ? ' (' + esc(e.titulos.descricao) + ')' : ''}` : `${esc(e.pedido_faturamentos?.numero || '')} · pedido ${esc(e.pedidos?.numero || '—')}`} · emissão ${e.data_emissao ? dataBR(e.data_emissao) : '—'} · ${brl(e.valor_nf)} · itens lidos de: ${esc(e.leitura || '—')}</p></div>
      <div class="acoes">${adm && e.status === 'servico' ? '<button type="button" class="btn" id="nf-reabrir">Não é serviço: voltar para a conferência</button>' : ''}${adm && ['confirmada', 'sem_estoque'].includes(e.status) ? '<button type="button" class="btn" id="nf-desfazer">Desfazer confirmação</button>' : ''}<span class="tag ${s[1]}" style="font-size:14px">${s[0]}</span></div></div>
    ${e.observacao ? `<div class="cartao" style="border-left:4px solid #E2B93B">${esc(e.observacao)}</div>` : ''}
    <div class="cartao"><h2>Documentos anexados</h2>${anexos}${e.nf_chave ? `<p class="muted" style="margin-top:6px">Chave: ${esc(e.nf_chave)}</p>` : ''}</div>
    <div class="cartao"><h2>Itens da nota</h2>
      <div class="nf-res"><span>Total das linhas <b>${brl(soma())}</b></span><span>Estoque <b>${brl(soma('estoque'))}</b></span><span>Consumo direto <b>${brl(soma('consumo'))}</b></span><span>Serviço <b>${brl(soma('servico'))}</b></span>
        ${Math.abs(soma() - (+e.valor_nf || 0)) > 0.05 ? `<span class="tag amarelo">diferença para o valor do faturamento: ${brl((+e.valor_nf || 0) - soma())} (frete, IPI ou desconto)</span>` : '<span class="tag verde">confere com o valor do faturamento</span>'}</div>
      ${edita && ativos.some(l => l.destino === 'pendente') ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 10px"><span class="muted">Linhas "A classificar" (${ativos.filter(l => l.destino === 'pendente').length}): marcar todas como</span><button type="button" class="btn peq" data-todas="estoque">Estoque</button><button type="button" class="btn peq" data-todas="consumo">Consumo direto</button><button type="button" class="btn peq" data-todas="servico">Serviço</button><button type="button" class="btn peq" data-todas="patrimonio">Patrimônio / ferramental</button></div>` : ''}<div class="tabela-wrap"><table class="tabela compacta nf-itens"><thead><tr><th>#</th><th>Descrição na nota</th><th class="num">Qtd</th><th class="num">Unit.</th><th class="num">Total</th><th>Destino</th><th>Item do cadastro</th><th>Já aplicada na OS</th><th></th></tr></thead>
        <tbody>${L.map(linha).join('')}</tbody></table></div>
      ${edita ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">${ativos.length ? '' : '<button type="button" class="btn prim" id="nf-ler">Ler itens do documento</button>'}<button type="button" class="btn" id="nf-add">+ ${ativos.length ? 'Linha que faltou' : 'Incluir linha manualmente'}</button><span style="flex:1"></span>
        <button type="button" class="btn" id="nf-sem">Nota sem entrada no estoque</button><button type="button" class="btn prim" id="nf-ok">Confirmar entrada</button></div>
        <p class="muted" style="margin-top:8px">Estoque = entra no almoxarifado (e, se já foi usada, sai na OS informada). Consumo direto = usado na hora, sem passar pelo estoque (ex.: móveis, ferramentas, tinta). Serviço = mão de obra. Nada é apagado: linha errada fica riscada.</p>` : ''}
      ${e.status !== 'rascunho' && e.confirmado_em ? `<p class="muted" style="margin-top:8px">Confirmada em ${new Date(e.confirmado_em).toLocaleString('pt-BR')}.</p>` : ''}</div></div>`;
  $('#nf-desfazer')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Desfazer a confirmação desta nota</h2>
      <p>O que a confirmação lançou é revertido, sem apagar nada: o estoque sai por ajuste, os bens do Patrimônio ficam baixados, a peça volta da OS (se a OS estiver aberta) e o recebimento do pedido feito pela conferência é cancelado. A nota volta para <b>Em conferência</b> para você corrigir e confirmar de novo.</p>
      <p class="muted">Se alguma peça desta nota já saiu do estoque, o sistema avisa e não desfaz.</p>
      <div class="form"><label class="campo largo">Motivo *<input name="motivo" required placeholder="ex.: chips eram consumo, não patrimônio"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Desfazer</button></div></form>`);
    if (!r?.motivo) return;
    try { const x = await api.rpc('almox_nf_estornar', { p_entrada: id, p_motivo: r.motivo }); estado.cache.almox_itens = null;
      aviso('Confirmação desfeita' + [x.estoque ? ` · ${x.estoque} item(ns) retirados do estoque` : '', x.patrimonios ? ` · ${x.patrimonios} bem(ns) baixados do Patrimônio` : '', x.os ? ` · ${x.os} peça(s) retiradas da OS` : '', x.recebimentos ? ' · recebimento do pedido cancelado' : ''].join('') + '. Corrija e confirme de novo.');
      ROTAS['/almox/notas/ver'](tela); } catch (err) { falha(err); } });
  $('#nf-reabrir')?.addEventListener('click', async () => {
    try { await api.alterar('almox_nf_entradas', `id=eq.${id}&status=in.(sem_estoque,servico)`, { status: 'rascunho', confirmado_por: null, confirmado_em: null, atualizado_em: new Date().toISOString() }); aviso('Nota reaberta: mude o destino das linhas que devem entrar no estoque e confirme de novo.'); ROTAS['/almox/notas/ver'](tela); } catch (err) { falha(err); } });
  if (!edita) return;
  const salvar = async (lid, dados) => { try { await api.alterar('almox_nf_entrada_itens', `id=eq.${lid}`, { ...dados, atualizado_em: new Date().toISOString() }); } catch (err) { falha(err); } };
  const recarregar = () => ROTAS['/almox/notas/ver'](tela);
  $$('[data-l]', tela).forEach(tr => { const lid = tr.dataset.l, l = L.find(x => x.id === lid);
    $$('[data-c]', tr).forEach(c => c.onchange = async () => { const k = c.dataset.c; let v = c.value || null;
      if (k === 'qtd_os') { v = num(v); if (v != null && (v <= 0 || v > +l.quantidade)) { aviso('Quantidade usada deve ser maior que zero e até ' + nfQ(l.quantidade) + '.'); c.value = l.qtd_os ?? ''; return; } }
      const d = { [k]: v }; if (k === 'destino' && v !== 'estoque') Object.assign(d, { almox_item_id: null, os_id: null, qtd_os: null });
      if (k === 'os_id') d.qtd_os = v ? (l.qtd_os || l.quantidade) : null;
      await salvar(lid, d); if (['destino', 'os_id'].includes(k)) recarregar(); else Object.assign(l, d); });
    tr.querySelector('[data-rem]')?.addEventListener('click', async () => { await salvar(lid, { ativo: false }); recarregar(); });
    tr.querySelector('[data-volta]')?.addEventListener('click', async () => { await salvar(lid, { ativo: true }); recarregar(); });
    tr.querySelector('[data-novo]')?.addEventListener('click', async () => {
      const cats = [...new Set([...ALMOX_CATS, ...its.map(i => i.categoria).filter(Boolean)])];
      const r = await modal(`<form><h2>Cadastrar item no almoxarifado</h2><div class="form">
        <label class="campo largo">Descrição *<input name="descricao" required value="${esc(l.descricao_nf)}"></label>
        <label class="campo">Categoria *<select name="categoria" required>${cats.map(c => `<option${c === (/C\.?A\.? ?\d|LUVA|BOTINA|CAPACETE|OCULOS|ÓCULOS|ABAFADOR|PERNEIRA|CAPUZ/i.test(l.descricao_nf) ? 'EPI' : /CAL[ÇC]A|CAMISETA|CAMISA/i.test(l.descricao_nf) ? 'Uniforme' : 'Peças') ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label class="campo">Unidade *<input name="unidade" required value="${esc((l.unidade || 'un').toLowerCase())}"></label>
        <label class="campo">Referência do fornecedor<input name="referencia" value="${esc(l.codigo_fornecedor || '')}"></label></div>
        <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Cadastrar e vincular</button></div></form>`);
      if (!r) return;
      try { const [n] = await api.inserir('almox_itens', [{ descricao: r.descricao, categoria: r.categoria, unidade: r.unidade, referencia: r.referencia || null }]);
        estado.cache.almox_itens = null; await salvar(lid, { almox_item_id: n.id }); aviso('Item cadastrado' + (n.codigo ? ' (' + n.codigo + ')' : '') + ' e vinculado.'); recarregar(); } catch (err) { falha(err); } });
  });
  $$('[data-todas]', tela).forEach(b => b.onclick = async () => { try { await api.alterar('almox_nf_entrada_itens', `entrada_id=eq.${id}&ativo=is.true&destino=eq.pendente`, { destino: b.dataset.todas, atualizado_em: new Date().toISOString() }); recarregar(); } catch (err) { falha(err); } });
  $('#nf-ler')?.addEventListener('click', async ev => { ev.target.disabled = true; ev.target.textContent = 'Lendo…';
    try { const r = await nfLerDocs(ent[0], ent[1], m => { ev.target.textContent = m; });
      if (!r) { aviso('Não consegui identificar itens nos anexos (só boleto/comprovante, ou imagem ilegível). Inclua as linhas manualmente.'); return recarregar(); }
      if (r.servico) { await api.alterar('almox_nf_entradas', `id=eq.${id}`, { status: 'servico', leitura: 'nfs-e', atualizado_em: new Date().toISOString() }); aviso('É nota de serviço (NFS-e): saiu da conferência do almoxarifado.'); location.hash = '#/almox/receber?aba=notas'; return; }
      const pc = (await api.listar('plano_contas', `id=eq.${e.pedidos?.conta_id || e.titulos?.conta_id || '00000000-0000-0000-0000-000000000000'}&select=nome`))[0];
      const ls = nfLinhasDe(r, e, nfDestConta(pc?.nome)); await api.inserir('almox_nf_entrada_itens', ls);
      await api.alterar('almox_nf_entradas', `id=eq.${id}`, { leitura: r.leitura, ...(r.aviso ? { observacao: [e.observacao, r.aviso].filter(Boolean).join(' ') } : {}), nf_chave: r.chave || e.nf_chave || null, ...(r.nf ? { nf_numero: r.nf } : {}), ...(r.emissao ? { data_emissao: r.emissao } : {}) });
      aviso(`${ls.length} linha(s) lidas (${r.leitura}), com destino sugerido pela conta.${r.aviso ? ' ' + r.aviso : ' Confira e confirme.'}`); recarregar(); } catch (err) { falha(err); recarregar(); } });
  $('#nf-add').onclick = async () => {
    const r = await modal(`<form><h2>Linha que faltou na leitura</h2><div class="form">
      <label class="campo largo">Descrição como está na nota *<input name="descricao_nf" required></label>
      <label class="campo">Quantidade *<input name="quantidade" inputmode="decimal" required></label><label class="campo">Unidade<input name="unidade" value="UN"></label>
      <label class="campo">Valor unitário<input name="valor_unitario" inputmode="decimal"></label><label class="campo">Código no fornecedor<input name="codigo_fornecedor"></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Incluir</button></div></form>`);
    if (!r) return; const q = num(r.quantidade), vu = num(r.valor_unitario);
    if (!(q > 0)) return aviso('Informe a quantidade.');
    try { await api.inserir('almox_nf_entrada_itens', [{ entrada_id: id, linha: Math.max(0, ...L.map(x => x.linha || 0)) + 1, descricao_nf: r.descricao_nf, quantidade: q, unidade: r.unidade || null, valor_unitario: vu, valor_total: vu == null ? null : +(q * vu).toFixed(2), codigo_fornecedor: r.codigo_fornecedor || null }]); recarregar(); } catch (err) { falha(err); } };
  const confirmarNota = async semEstoque => {
    const at = L.filter(x => x.ativo), pend = at.filter(x => x.destino === 'pendente'), est = at.filter(x => x.destino === 'estoque');
    if (semEstoque && est.length) return aviso('Há linhas marcadas como estoque. Mude o destino delas ou use "Confirmar entrada".');
    if (pend.length) return aviso(`Classifique ${pend.length} linha(s) ainda "A classificar".`);
    if (est.some(x => !x.almox_item_id)) return aviso('Vincule cada linha de estoque a um item do cadastro (ou cadastre o item).');
    const r = await modal(`<form><h2>${semEstoque ? 'Confirmar nota sem entrada no estoque' : 'Confirmar entrada pela nota'}</h2>
      <p>${est.length ? `<b>${est.length}</b> linha(s) entram no estoque (${brl(est.reduce((t, x) => t + (+x.valor_total || 0), 0))}) com data ${e.data_emissao ? dataBR(e.data_emissao) : 'de hoje'}${est.filter(x => x.os_id).length ? `; <b>${est.filter(x => x.os_id).length}</b> saem nas OS informadas` : ''}.` : 'Nenhuma linha entra no estoque.'}${ativos.some(x => x.destino === 'patrimonio') ? ` <b>${ativos.filter(x => x.destino === 'patrimonio').reduce((t, x) => t + (Number.isInteger(+x.quantidade) && +x.quantidade <= 100 ? +x.quantidade : 1), 0)}</b> bem(ns) serão cadastrados no Patrimônio.` : ''}${e.pedido_id ? ' O recebimento do pedido também é registrado.' : ''}</p>
      <p class="muted">Depois de confirmada a nota não pode ser alterada aqui.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Confirmar</button></div></form>`);
    if (!r) return;
    try { const x = await api.rpc('almox_nf_confirmar', { p_entrada: id }); estado.cache.almox_itens = null;
      aviso([x.entradas ? `${x.entradas} item(ns) no estoque` : '', x.aplicadas_os ? `${x.aplicadas_os} baixado(s) na OS` : '', x.patrimonios ? `${x.patrimonios} bem(ns) no Patrimônio` : '', x.recebimento === 'ok' ? 'recebimento do pedido registrado' : ''].filter(Boolean).join(' · ') || 'Nota registrada sem entrada no estoque.'); recarregar(); } catch (err) { falha(err); } };
  $('#nf-ok').onclick = () => confirmarNota(false);
  $('#nf-sem').onclick = () => confirmarNota(true);
});

// compras que não passaram pelo pedido: títulos lançados direto no contas a pagar com conta de material
rota('/almox/sem-pedido', async tela => {
  nfCss(); document.body.classList.add('pl-largo');
  const todos = estado.params.get('todos') === '1', adm = tem('administrador');
  let T, E, PC, F, FT;
  try { [T, E, PC, F, FT] = await Promise.all([
    api.listar('titulos', 'tipo=eq.pagar&status=neq.cancelado&cancelado_em=is.null&select=id,numero,origem,fornecedor_id,favorecido_nome,documento,descricao,data_emissao,valor_total,conta_id,status&order=data_emissao.desc&limit=2000'),
    api.listar('almox_nf_entradas', 'titulo_id=not.is.null&select=id,titulo_id,status'), api.listar('plano_contas', 'select=id,nome&order=nome'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social'), api.listar('pedido_faturamentos', 'select=titulo_id&titulo_id=not.is.null&limit=5000')]); } catch (err) { falha(err); return; }
  const doPedido = new Set(FT.map(x => x.titulo_id)), conta = id => PC.find(p => p.id === id)?.nome || '—';
  const MAT = /peças|pneus|EPI|máquinas|material de escrit|manutenção predial/i;
  // serviço não entra: mão de obra, montagem, conserto, recapagem, aluguel, consultoria, exames, limpeza, pintura, frete…
  const SERV = /servi[çc]o|presta[çc][ãa]o|m[ãa]o de obra|montagem|conserto|concerto|reparo|recapagem|manuten[çc][ãa]o (no|na|do|da|de)|aluguel|loca[çc][ãa]o|consultoria|exame|tratativa|instala[çc][ãa]o|limpeza base|seguran[çc]a noturna|pintura (na|base)|entrega|frete|custas|libera[çc][ãa]o|apoio/i;
  const lista = T.filter(t => !doPedido.has(t.id) && !['pedido', 'recorrente', 'fechamento', 'folha', 'reembolso', 'adiantamento'].includes(t.origem)
    && (E.some(e => e.titulo_id === t.id && e.status !== 'servico') || (todos ? true : MAT.test(conta(t.conta_id)) && !SERV.test((t.descricao || '') + ' ' + (t.documento || '')))));
  const forn = t => { const f = F.find(x => x.id === t.fornecedor_id); return f ? (f.nome_fantasia || f.razao_social) : (t.favorecido_nome || '—'); };
  tela.innerHTML = `<div class="pl-wrap">${rcTopo('sem-pedido', 'Notas de peças, EPI e materiais lançadas direto no contas a pagar, sem pedido de compra. Confira os itens para dar entrada no estoque, como nas demais.')}
    <div class="cartao"><div class="filtros" style="margin:0 0 8px;display:flex;gap:12px;align-items:center"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="sp-todos"${todos ? ' checked' : ''}> mostrar todos os títulos avulsos (inclusive serviços)</label><span style="flex:1"></span>${adm ? '<button type="button" class="btn prim" id="sp-lote" disabled>Conferir selecionados</button>' : ''}</div>
    ${lista.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr>${adm ? '<th style="width:34px"><input type="checkbox" id="sp-todas" title="Selecionar todos"></th>' : ''}<th>Título</th><th>Fornecedor</th><th>Documento</th><th>Descrição</th><th>Conta</th><th>Emissão</th><th class="num">Valor</th><th>Conferência</th><th></th></tr></thead><tbody>
      ${lista.map(t => { const e = E.find(x => x.titulo_id === t.id), s = e ? NF_ST[e.status] : null;
        return `<tr>${adm ? `<td>${e ? '' : `<input type="checkbox" data-st="${t.id}">`}</td>` : ''}<td class="nowrap"><b>${esc(t.numero)}</b></td><td>${esc(forn(t))}</td><td class="nowrap">${esc(t.documento || '—')}</td><td>${esc(t.descricao || '')}</td><td class="muted">${esc(conta(t.conta_id))}</td>
          <td class="nowrap">${t.data_emissao ? dataBR(t.data_emissao) : '—'}</td><td class="num nowrap">${brl(t.valor_total)}</td><td>${s ? `<span class="tag ${s[1]}">${s[0]}</span>` : '<span class="muted">não conferida</span>'}</td>
          <td>${e ? `<a class="btn peq" href="#/almox/notas/ver?id=${e.id}">${e.status === 'rascunho' ? 'Continuar' : 'Ver'}</a>` : adm ? `<button type="button" class="btn peq prim" data-t="${t.id}">Conferir itens</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum título avulso de material.</div>'}</div></div>`;
  $('#sp-todos').onchange = ev => { location.hash = '#/almox/receber?aba=sem-pedido' + (ev.target.checked ? '&todos=1' : ''); };
  const sps = () => $$('[data-st]:checked', tela).map(c => c.dataset.st), spb = $('#sp-lote');
  const spAt = () => { if (!spb) return; const n = sps().length; spb.disabled = !n; spb.textContent = n ? `Conferir ${n} selecionado(s)` : 'Conferir selecionados'; };
  $$('[data-st]', tela).forEach(c => c.onchange = spAt);
  $('#sp-todas')?.addEventListener('change', ev => { $$('[data-st]', tela).forEach(c => { c.checked = ev.target.checked; }); spAt(); });
  spb?.addEventListener('click', async () => { const ids = sps(); spb.disabled = true;
    try { const novos = await api.inserir('almox_nf_entradas', ids.map(i => { const t = T.find(x => x.id === i); return { titulo_id: t.id, fornecedor_id: t.fornecedor_id || null, nf_numero: t.documento || null, valor_nf: t.valor_total, data_emissao: t.data_emissao, status: 'rascunho' }; }));
      const contas = Object.fromEntries(PC.map(p => [p.id, p.nome]));
      const es = novos.map(n => { const t = T.find(x => x.id === n.titulo_id); return { ...n, titulos: { conta_id: t.conta_id }, _nome: t.numero + ' · ' + forn(t) }; });
      const x = await nfLerLote(es, contas, (k, n, m) => { spb.textContent = `Lendo ${k} de ${n}${m ? ' · ' + m : '…'}`; });
      await modal(`<div><h2>Conferência iniciada</h2><p><b>${novos.length}</b> título(s) foram para a <b>Conferência das notas</b>: <b>${x.lidas}</b> com itens lidos (${x.linhas} linhas, destino sugerido pela conta).</p>
        ${x.semTexto.length ? `<p><b>${x.semTexto.length}</b> sem itens identificáveis (só boleto/comprovante ou imagem ilegível) — abra na conferência e inclua as linhas:</p><ul>${x.semTexto.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
        <div class="rodape"><button type="button" class="btn prim" data-fechar>Ir para a conferência</button></div></div>`);
      location.hash = '#/almox/receber?aba=notas'; } catch (err) { falha(err); spAt(); } });
  $$('[data-t]', tela).forEach(b => b.onclick = async () => { const t = T.find(x => x.id === b.dataset.t); b.disabled = true;
    try { const [n] = await api.inserir('almox_nf_entradas', [{ titulo_id: t.id, fornecedor_id: t.fornecedor_id || null, nf_numero: t.documento || null, valor_nf: t.valor_total, data_emissao: t.data_emissao, status: 'rascunho' }]);
      location.hash = '#/almox/notas/ver?id=' + n.id; } catch (err) { falha(err); b.disabled = false; } });
});

// pedidos a receber: conferência do recebimento em lote; mostra quando o pedido já tem nota conferida ou um título avulso de mesmo valor (risco de duplicar)
rota('/almox/rec-pedidos', async tela => {
  nfCss(); document.body.classList.add('pl-largo');
  const pode = tem('administrador', 'almoxarifado');
  let P, F, E, T;
  try { [P, F, E, T] = await Promise.all([
    api.listar('pedidos', 'status=in.(emitido,faturado,parcialmente_recebido)&select=id,numero,status,valor_total,fornecedor_id,criado_em,previsao_entrega,req:requisicoes(numero,justificativa),itens:pedido_itens(descricao),fats:pedido_faturamentos(id,numero,status,tipo_documento,numero_documento),recs:recebimentos(entrega_completa,cancelado_em,status)&order=criado_em.desc&limit=500'),
    cad('fornecedores', 'select=id,razao_social,nome_fantasia,documento,ativo&order=razao_social'),
    api.listar('almox_nf_entradas', 'select=faturamento_id,status'),
    api.listar('titulos', 'tipo=eq.pagar&origem=in.(avulso,legado)&status=neq.cancelado&cancelado_em=is.null&select=numero,valor_total,documento,descricao&limit=3000')]); } catch (err) { falha(err); return; }
  const lista = P.map(p => { const v = (p.recs || []).filter(x => !x.cancelado_em && x.status !== 'cancelado'); return { ...p, ent: v.some(x => x.entrega_completa) ? 'completa' : v.length ? 'parcial' : 'pendente' }; }).filter(p => p.ent !== 'completa' && !rcSoServico(p.itens) && !(p.fats || []).some(f => E.some(e => e.faturamento_id === f.id && e.status === 'servico')));
  const forn = id => { const f = F.find(x => x.id === id); return f ? (f.nome_fantasia || f.razao_social) : '—'; };
  const alerta = p => { const fs = (p.fats || []).filter(f => f.status === 'registrado'), conf = fs.filter(f => E.some(e => e.faturamento_id === f.id && e.status !== 'rascunho'));
    const av = !fs.length ? T.filter(t => Math.abs(+t.valor_total - +p.valor_total) < 0.02) : [];
    return [conf.length ? '<span class="tag verde">nota já conferida no almoxarifado</span>' : '', av.length ? `<span class="tag vermelho" title="${esc(av.map(t => t.numero + ' · ' + (t.descricao || '')).join(' | '))}">possível nota lançada sem pedido: ${esc(av.map(t => t.numero).join(', '))}</span>` : ''].join(' '); };
  tela.innerHTML = `<div class="pl-wrap">${rcTopo('pedidos', 'Pedidos de produtos aguardando a chegada (pedidos só de serviço não passam pelo almoxarifado). Quando a nota do pedido é confirmada na conferência, o recebimento é registrado sozinho.')}
    ${pode && lista.length ? `<div class="cartao" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;border-left:4px solid #0B8457"><div style="flex:1;min-width:260px"><b>Confirmar recebimento de vários</b><div class="muted" style="font-size:13px">Marque os pedidos que chegaram completos. Recebimento parcial ou com avaria: abra o pedido.</div></div>
      <label class="campo" style="margin:0">Chegou em <input type="date" id="rp-data" value="${hojeISO()}" max="${hojeISO()}"></label><button type="button" class="btn prim" id="rp-lote" disabled>Confirmar recebimento</button></div>` : ''}
    <div class="cartao">${lista.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr>${pode ? '<th style="width:34px"><input type="checkbox" id="rp-todas" title="Selecionar todos"></th>' : ''}<th>Pedido</th><th>Fornecedor</th><th>Para que</th><th>Emissão</th><th class="num">Valor</th><th>Documento fiscal</th><th>Entrega</th><th>Atenção</th><th></th></tr></thead><tbody>
      ${lista.map(p => { const fs = (p.fats || []).filter(f => f.status === 'registrado');
        return `<tr>${pode ? `<td><input type="checkbox" data-rp="${p.id}"></td>` : ''}<td class="nowrap"><b>${esc(p.numero)}</b></td><td>${esc(forn(p.fornecedor_id))}</td><td>${esc(p.req?.justificativa || '')}</td>
          <td class="nowrap">${dataBR(p.criado_em.slice(0, 10))}</td><td class="num nowrap">${brl(p.valor_total)}</td>
          <td>${fs.length ? fs.map(f => `<span class="tag verde">${esc((f.tipo_documento || 'NF') + ' ' + (f.numero_documento || ''))}</span>`).join(' ') : '<span class="tag amarelo">pendente</span>'}</td>
          <td><span class="tag ${p.ent === 'parcial' ? 'amarelo' : ''}">${p.ent === 'parcial' ? 'parcial' : 'aguardando'}</span></td><td>${alerta(p)}</td>
          <td><a class="btn peq" href="#/compras/pedidos/ver/${p.id}">Abrir</a></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="vazio">Nenhum pedido aguardando entrega.</div>'}</div></div>`;
  if (!pode || !lista.length) return;
  const b = $('#rp-lote'), sel = () => $$('[data-rp]:checked', tela).map(c => c.dataset.rp);
  const at = () => { const n = sel().length; b.disabled = !n; b.textContent = n ? `Confirmar recebimento de ${n}` : 'Confirmar recebimento'; };
  $$('[data-rp]', tela).forEach(c => c.onchange = at);
  $('#rp-todas').onchange = ev => { $$('[data-rp]', tela).forEach(c => { c.checked = ev.target.checked; }); at(); };
  b.onclick = async () => { const ids = sel(), d = $('#rp-data').value || hojeISO();
    const ok = await modal(`<form><h2>Confirmar recebimento de ${ids.length} pedido(s)</h2><p>Todos os itens que faltam receber serão marcados como recebidos e conferidos em ${dataBR(d)}. O solicitante de cada compra é avisado.</p>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Confirmar</button></div></form>`);
    if (!ok) return; b.disabled = true; b.textContent = 'Confirmando…';
    try { const x = await api.rpc('almox_receber_pedidos', { p_pedidos: ids, p_data: d });
      await modal(`<div><h2>Pronto</h2><p><b>${x.recebidos}</b> pedido(s) recebido(s).</p>${x.erros.length ? `<p style="color:#C0392B"><b>${x.erros.length} não foram:</b></p><ul>${x.erros.map(e => `<li><b>${esc(e.pedido)}</b>: ${esc(e.erro)}</li>`).join('')}</ul>` : ''}<div class="rodape"><button type="button" class="btn prim" data-fechar>Fechar</button></div></div>`);
      ROTAS['/almox/rec-pedidos'](tela); } catch (err) { falha(err); at(); } };
});

// ===== Cancelar o processo de compra inteiro (no pedido) + informe por setor =====
{ const orig = ROTAS['/compras/pedidos/ver/:id'];
  if (orig && !orig.__proc) { const nova = async (tela, id) => { await orig(tela, id);
      if (!tem('administrador')) return;
      const p = await api.um('pedidos', `id=eq.${id}&select=status,numero`).catch(() => null); if (!p || p.status === 'cancelado') return;
      const [fs, rs, es] = await Promise.all([api.listar('pedido_faturamentos', `pedido_id=eq.${id}&status=eq.registrado&select=id&limit=1`).catch(() => []), api.listar('recebimentos', `pedido_id=eq.${id}&cancelado_em=is.null&status=neq.cancelado&select=id&limit=1`).catch(() => []), api.listar('almox_nf_entradas', `pedido_id=eq.${id}&status=neq.cancelada&select=id&limit=1`).catch(() => [])]);
      if (!fs.length && !rs.length && !es.length) return;   // sem nota, recebimento ou estoque: basta o "Cancelar compra"
      const ac = $('.topo .acoes', tela); if (!ac || $('#proc-cancelar', tela)) return;
      ac.insertAdjacentHTML('afterbegin', '<button class="btn perigo" id="proc-cancelar" title="Desfaz estoque, recebimento, nota, título e pedido, na ordem certa">Cancelar processo inteiro</button>');
      $('#proc-cancelar', tela).onclick = () => procCancelar(id, p.numero); };
    nova.__proc = true; rota('/compras/pedidos/ver/:id', nova); } }
const procSec = (t, linhas) => linhas.length ? `<div class="cartao" style="margin:8px 0"><h3 style="margin:0 0 6px">${t}</h3><ul style="margin:0;padding-left:18px">${linhas.map(l => `<li>${l}</li>`).join('')}</ul></div>` : '';
const procSecoes = v => [
  procSec('Compras', [`Pedido <b>${esc(v.pedido.numero)}</b> (${esc(v.pedido.fornecedor || '')}, ${brl(v.pedido.valor)}) cancelado`, v.pedido.cotacao ? `Cotação ${esc(v.pedido.cotacao)} cancelada` : '', v.pedido.requisicao ? `Requisição ${esc(v.pedido.requisicao)} cancelada — solicitante ${esc(v.pedido.solicitante || '')} avisado` : ''].filter(Boolean)),
  procSec('Financeiro', v.documentos.map(d => `${esc((d.tipo || 'Documento') + ' ' + (d.documento || ''))} (${esc(d.numero)}, ${brl(d.valor)}) cancelado${d.titulo ? ` · título <b>${esc(d.titulo)}</b> cancelado` : ''}`)),
  procSec('Almoxarifado', [...v.recebimentos.map(r => `Recebimento ${esc(r.numero || '')} de ${r.data ? dataBR(r.data) : '—'} cancelado`), ...v.estoque.map(x => `Sai do estoque: ${esc(x.item)} — ${nfQ(x.quantidade)} ${esc(x.unidade || '')} (${brl(x.valor)})`), ...v.conferencias.map(c => `Conferência da nota ${esc(c.nota || '—')} cancelada`)]),
  procSec('Patrimônio', v.patrimonio.map(b => `Bem baixado: ${esc(b.bem)} (${brl(b.valor)})`)),
  procSec('Manutenção', v.os.map(o => `Peça retirada da ${esc(o.os)}: ${esc(o.peca)} (${nfQ(o.quantidade)})`))].join('');
async function procCancelar(id, numero) {
  let v; try { v = await api.rpc('processo_cancelar_previa', { p_pedido: id }); } catch (err) { return falha(err); }
  const bloq = v.bloqueios || [];
  const r = await modal(`<form><h2>Cancelar o processo inteiro · ${esc(numero)}</h2>
    <p>Tudo é desfeito de trás para frente, sem apagar nada (fica o registro com o motivo). Cada setor impactado recebe um aviso com o informe abaixo.</p>
    ${bloq.length ? `<div class="cartao" style="border-left:4px solid #EB5757"><b>Ainda não dá para cancelar:</b><ul style="margin:6px 0 0;padding-left:18px">${bloq.map(b => `<li><b>${esc(b.setor)}:</b> ${esc(b.motivo)}</li>`).join('')}</ul></div>` : ''}
    ${procSecoes(v)}
    ${bloq.length ? '' : '<div class="form"><label class="campo largo">Motivo *<input name="motivo" required placeholder="ex.: compra lançada errada desde a requisição"></label></div>'}
    <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button>${bloq.length ? '' : '<button class="btn perigo">Cancelar tudo</button>'}</div></form>`);
  if (!r?.motivo) return;
  try { const x = await api.rpc('processo_cancelar', { p_pedido: id, p_motivo: r.motivo }); aviso('Processo cancelado. Setores avisados.'); location.hash = '#/compras/cancelamento?id=' + x.informe; } catch (err) { falha(err); }
}
// informe do cancelamento (papel timbrado da Verbo; "PDF da tela" para imprimir/enviar)
rota('/compras/cancelamento', async tela => {
  const id = estado.params.get('id');
  const c = await api.um('processo_cancelamentos', `id=eq.${id}&select=*`).catch(() => null);
  if (!c) { tela.innerHTML = '<div class="cartao vazio">Informe não encontrado ou sem acesso.</div>'; return; }
  const quem = c.criado_por ? (await api.um('usuarios', `id=eq.${c.criado_por}&select=nome`).catch(() => null))?.nome : '';
  const v = c.detalhe;
  tela.innerHTML = `<div class="pl-wrap" style="max-width:900px">
    <div style="position:relative;height:120px;border-radius:10px 10px 0 0;background:url(doc-cabecalho.jpg) center/cover"><img src="doc-logo.png" style="position:absolute;left:24px;top:30px;height:56px">
      <div style="position:absolute;right:24px;top:30px;color:#fff;text-align:right"><div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;opacity:.9">Informe aos setores</div><div style="font-size:22px;font-weight:700">Cancelamento de processo de compra</div></div></div>
    <div class="cartao" style="border-radius:0 0 10px 10px;margin-top:0">
      <p><b>Pedido ${esc(v.pedido.numero)}</b> · ${esc(v.pedido.fornecedor || '')} · ${brl(v.pedido.valor)}<br>
      Cancelado em ${new Date(c.criado_em).toLocaleString('pt-BR')}${quem ? ' por ' + esc(quem) : ''}.<br><b>Motivo:</b> ${esc(c.motivo)}</p>
      <p class="muted">Nada foi apagado: cada lançamento foi cancelado ou estornado com este motivo e continua no histórico.</p>
      ${procSecoes(v)}
    </div><div style="height:8px;background:url(doc-rodape.jpg) center/cover;border-radius:0 0 6px 6px"></div></div>`;
});

// menu do almoxarifado: uma entrada só — "Compras a receber" (sai "Entrada de material", que duplicava, e "Entrada por nota fiscal")
{ for (const h of ['#/almox/entrada', '#/almox/notas']) { const j = MENU.findIndex(m => m[1] === h); if (j >= 0) MENU.splice(j, 1); }
  const i = MENU.findIndex(m => m[1] === '#/compras/pedidos?status=a_receber');
  if (i >= 0) { MENU[i][1] = '#/almox/receber'; MENU[i][2] = RC_PERFIS; } }

// ===================== Fechamento das OS de terceiro (Ana, 01/12/2026) =====================
// OS encerrada com serviço/peça de terceiro entra sozinha em "Fechamentos da manutenção".
// Fluxo obrigatório: conferência com a medição do fornecedor → aprovação do coordenador (e da gestão, acima do limite)
// → pedido de compra gerado pelo sistema → documento fiscal anexado → conta a pagar.
const MF_ST = { conferencia: ['Em conferência', 'amarelo'], aprovacao: ['Em aprovação', 'azul'], aguardando_documentos: ['Aguardando documento fiscal', 'azul'],
  concluido: ['Concluído · no contas a pagar', 'verde'], cancelado: ['Cancelado', 'cinza'] };
const MF_ETAPA = { coordenador: 'coordenador de manutenção', gestor: 'gestão', validacao: 'validação da diretoria' };
const mfTag = f => `<span class="tag ${MF_ST[f.status]?.[1] || ''}">${MF_ST[f.status]?.[0] || f.status}${f.status === 'aprovacao' && f.etapa ? ' · ' + MF_ETAPA[f.etapa] : ''}</span>`;
const mfForn = x => x ? (x.nome_fantasia || x.razao_social || '') : '';

// bloco no topo de "Fechamentos da manutenção"
{ const orig = ROTAS['/fechamentos'];
  if (orig && !orig.__mf) { const nova = async (tela, ...a) => { await orig(tela, ...a);
      if ((estado.params.get('setor') || '') !== 'manutencao') return;
      const [pend, fs] = await Promise.all([tem('administrador', 'manutencao') ? api.rpc('manut_fech_pendentes').catch(() => []) : [],
        api.listar('manut_fechamentos', 'select=*,forn:fornecedores(razao_social,nome_fantasia)&status=neq.cancelado&order=criado_em.desc&limit=60').catch(() => [])]);
      const G = {}; (pend || []).forEach(o => { const g = G[o.fornecedor_id] = G[o.fornecedor_id] || { nome: o.fornecedor, os: [] }; g.os.push(o); });
      const grupos = Object.entries(G);
      const html = `<div class="cartao"><div class="topo" style="margin:0 0 8px"><div><h2 style="margin:0">OS de terceiro a fechar</h2>
          <p class="muted" style="margin:2px 0 0">OS encerradas com serviço ou peça de terceiro entram aqui sozinhas. Confira com a medição do fornecedor e faça o fechamento.</p></div></div>
        ${grupos.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Fornecedor</th><th class="num">OS</th><th>Liberadas de</th><th>até</th><th class="num">Valor lançado</th><th></th></tr></thead><tbody>
          ${grupos.map(([id, g]) => `<tr><td><b>${esc(g.nome || '—')}</b></td><td class="num">${g.os.length}</td><td>${dataBR((g.os[0].liberado_em || '').slice(0, 10))}</td><td>${dataBR((g.os.at(-1).liberado_em || '').slice(0, 10))}</td>
            <td class="num"><b>${brl(g.os.reduce((s, o) => s + Number(o.valor || 0), 0))}</b></td><td>${tem('administrador', 'manutencao') ? `<a class="btn prim peq" href="#/manut/fechamento/novo?forn=${id}">Fazer fechamento</a>` : ''}</td></tr>`).join('')}</tbody></table></div>`
          : '<div class="muted">Nenhuma OS de terceiro encerrada esperando fechamento.</div>'}</div>
        <div class="cartao"><h2>Fechamentos de OS de terceiro</h2>${fs.length ? `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>Nº</th><th>Fornecedor</th><th>Período</th><th class="num">Valor</th><th>Etapa</th><th></th></tr></thead><tbody>
          ${fs.map(f => `<tr><td class="nowrap"><b>${esc(f.numero)}</b></td><td>${esc(mfForn(f.forn))}</td><td class="nowrap">${dataBR(f.periodo_inicio)} a ${dataBR(f.periodo_fim)}</td>
            <td class="num">${brl(f.valor_medicao ?? f.valor_lancado)}</td><td>${mfTag(f)}</td><td><a class="btn peq" href="#/manut/fechamento/ver/${f.id}">Abrir</a></td></tr>`).join('')}</tbody></table></div>`
          : '<div class="muted">Nenhum fechamento de OS de terceiro ainda.</div>'}</div>`;
      const topo = $('.topo', tela); if (topo) topo.insertAdjacentHTML('afterend', html); };
    nova.__mf = true; rota('/fechamentos', nova); } }

// novo fechamento: fornecedor e OS escolhidas pela Manutenção (o fornecedor pode ter data de corte diferente da nossa)
rota('/manut/fechamento/novo', async tela => {
  if (!tem('administrador', 'manutencao')) { tela.innerHTML = '<div class="cartao vazio">Somente a Manutenção faz o fechamento das OS de terceiro.</div>'; return; }
  const pend = (await api.rpc('manut_fech_pendentes').catch(err => { falha(err); return []; })) || [];
  const forns = [...new Map(pend.map(o => [o.fornecedor_id, o.fornecedor])).entries()];
  if (!forns.length) { tela.innerHTML = '<div class="topo"><div><h1>Fechamento de OS de terceiro</h1></div></div><div class="cartao vazio">Nenhuma OS de terceiro encerrada esperando fechamento.</div>'; return; }
  let forn = estado.params.get('forn'); if (!forns.some(f => f[0] === forn)) forn = forns[0][0];
  const BASES = { liberado_em: 'Liberação da OS', aberta_em: 'Abertura da OS', atendimento_em: 'Início do atendimento' };
  const doF = () => pend.filter(o => o.fornecedor_id === forn);
  const dia = (o, b) => (o[b] || o.liberado_em || '').slice(0, 10);
  const ini0 = b => (doF().map(o => dia(o, b)).filter(Boolean).sort()[0] || hojeISO()).slice(0, 7) + '-01', fim0 = b => { const d = new Date(ini0(b) + 'T12:00:00'); d.setMonth(d.getMonth() + 1); d.setDate(0); return d.toISOString().slice(0, 10); };
  tela.innerHTML = `<div class="topo"><div><h1>Fechamento de OS de terceiro</h1><p class="sub">Marque as OS que o fornecedor cobrou nesta medição. Use o filtro de datas para achar as OS pelo corte do fornecedor; as desmarcadas ficam para o próximo fechamento.</p></div></div>
    <form id="mf-f"><div class="cartao"><div class="form">
      <label class="campo largo">Fornecedor *<select name="forn" class="filtro-local">${forns.map(([id, n]) => `<option value="${id}" ${id === forn ? 'selected' : ''}>${esc(n || '—')} (${pend.filter(o => o.fornecedor_id === id).length} OS)</option>`).join('')}</select></label>
      <label class="campo">Filtrar as OS pela data de *<select name="base" class="filtro-local">${Object.entries(BASES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label>
      <label class="campo">Período da medição — de *<input type="date" name="ini" required></label><label class="campo">até *<input type="date" name="fim" required></label>
      <label class="check largo"><input type="checkbox" name="so"> Mostrar só as OS dentro do período</label></div>
      <div class="acoes" style="margin-top:8px"><button type="button" class="btn" id="mf-per">Marcar as do período</button><button type="button" class="btn" id="mf-tod">Marcar todas</button><button type="button" class="btn" id="mf-nen">Desmarcar todas</button></div></div>
    <div class="cartao"><h2>OS encerradas deste fornecedor</h2><div id="mf-lista"></div></div>
    <div class="cartao"><div class="acoes"><button class="btn prim">Criar fechamento</button><a class="btn" href="#/fechamentos?setor=manutencao">Cancelar</a></div></div></form>`;
  const f = $('#mf-f'), marc = new Set();
  const noPer = o => { const d = dia(o, f.base.value); return d >= f.ini.value && d <= f.fim.value; };
  const desenhar = () => { const todas = doF(), ls = f.so.checked ? todas.filter(o => noPer(o) || marc.has(o.id)) : todas, sel = todas.filter(o => marc.has(o.id)), b = f.base.value;
    const cel = (o, k) => `<td class="nowrap" style="${k === b ? 'font-weight:600' : ''}">${o[k] ? dataBR(o[k].slice(0, 10)) : '—'}</td>`;
    $('#mf-lista').innerHTML = `<div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th><input type="checkbox" id="mf-all" title="Marcar/desmarcar as listadas" style="width:18px;height:18px" ${ls.length && ls.every(o => marc.has(o.id)) ? 'checked' : ''}></th><th>OS</th><th>Frota</th>
      ${Object.entries(BASES).map(([k, t]) => `<th style="${k === b ? 'color:var(--verde)' : ''}">${t.replace(' da OS', '')}</th>`).join('')}<th>Validação</th><th>Serviço</th><th class="num">Mão de obra</th><th class="num">Peças do terceiro</th><th class="num">Total</th></tr></thead><tbody>
      ${ls.map(o => `<tr style="${marc.has(o.id) ? '' : 'opacity:.6'}"><td><input type="checkbox" data-os="${o.id}" ${marc.has(o.id) ? 'checked' : ''} style="width:18px;height:18px"></td><td class="nowrap"><a href="#/manut/os/ver/${o.id}"><b>${esc(o.numero)}</b></a>${noPer(o) ? '' : ' <span class="tag">fora do período</span>'}</td>
        <td>${esc(o.frota || '')}</td>${cel(o, 'aberta_em')}${cel(o, 'atendimento_em')}${cel(o, 'liberado_em')}<td>${o.validacao === 'validada' ? '<span class="tag verde">validada</span>' : `<span class="tag amarelo">${esc(o.validacao || 'pendente')}</span>`}</td>
        <td>${esc(o.problema || '')}</td><td class="num">${brl(o.servico)}</td><td class="num">${brl(o.pecas)}</td><td class="num"><b>${brl(o.valor)}</b></td></tr>`).join('') || '<tr><td colspan="11" class="muted">Nenhuma OS no período. Ajuste as datas ou desligue “Mostrar só as OS dentro do período”.</td></tr>'}</tbody>
      <tfoot><tr><td colspan="10"><b>No fechamento: ${sel.length} OS</b> · ficam para o próximo: ${todas.length - sel.length}</td><td class="num"><b>${brl(sel.reduce((s, o) => s + Number(o.valor || 0), 0))}</b></td></tr></tfoot></table></div>`;
    $$('#mf-lista [data-os]').forEach(c => c.onchange = () => { c.checked ? marc.add(c.dataset.os) : marc.delete(c.dataset.os); desenhar(); });
    $('#mf-all').onchange = e => { ls.forEach(o => e.target.checked ? marc.add(o.id) : marc.delete(o.id)); desenhar(); }; };
  const doPeriodo = () => { marc.clear(); doF().filter(noPer).forEach(o => marc.add(o.id)); desenhar(); };
  f.ini.value = ini0(f.base.value); f.fim.value = fim0(f.base.value); doPeriodo();
  f.forn.onchange = () => { forn = f.forn.value; f.ini.value = ini0(f.base.value); f.fim.value = fim0(f.base.value); doPeriodo(); };
  f.base.onchange = f.so.onchange = desenhar; f.ini.onblur = f.fim.onblur = desenhar;   // datas: atualiza ao sair do campo
  $('#mf-per').onclick = doPeriodo; $('#mf-tod').onclick = () => { doF().forEach(o => marc.add(o.id)); desenhar(); }; $('#mf-nen').onclick = () => { marc.clear(); desenhar(); };
  f.onsubmit = async e => { e.preventDefault(); if (!marc.size) return aviso('Marque as OS que o fornecedor cobrou nesta medição.', true);
    if (f.fim.value < f.ini.value) return aviso('O fim do período é anterior ao início.', true);
    await ocupado(e.submitter, async () => { try { const id = await api.rpc('manut_fech_criar', { p_fornecedor: forn, p_ini: f.ini.value, p_fim: f.fim.value, p_os: [...marc] });
      aviso('Fechamento criado. Anexe a medição do fornecedor e envie para aprovação.'); location.hash = '#/manut/fechamento/ver/' + id; } catch (err) { falha(err); } }); };
});

// ---------- documentos fiscais do fechamento: várias notas e boletos, lidos do arquivo e somados ----------
const MFD_TIPOS = { NF: 'Nota fiscal', Fatura: 'Fatura', Recibo: 'Recibo', Boleto: 'Boleto', Outro: 'Outro (não soma)' };
const mfdEhNota = t => ['NF', 'Fatura', 'Recibo'].includes(t);
const mfdNum = s => { s = String(s || '').replace(/[^\d,.-]/g, ''); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, ''); const n = Number(s); return isFinite(n) ? n : null; };
const mfdData = s => { const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/) || String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); if (!m) return null; return m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2]}-${m[1]}`; };
function mfdLinha(txt) { // linha digitável de boleto bancário (47 dígitos): valor e vencimento saem dela
  const m = String(txt).replace(/[^\d\s.]/g, ' ').match(/\d{5}\.?\d{5}\s*\d{5}\.?\d{6}\s*\d{5}\.?\d{6}\s*\d\s*\d{14}/); if (!m) return null;
  const d = m[0].replace(/\D/g, ''); if (d.length !== 47) return null;
  const fator = +d.slice(33, 37), valor = +d.slice(37) / 100; let venc = null;
  if (fator >= 1000) { const v = new Date(Date.UTC(1997, 9, 7) + fator * 864e5); const n = new Date(Date.UTC(2025, 1, 22) + (fator - 1000) * 864e5); venc = (v < new Date(Date.UTC(2025, 1, 22)) && v.getUTCFullYear() < 2025 ? n : n).toISOString().slice(0, 10); }
  return { linha: d, valor: valor > 0 ? valor : null, venc };
}
async function mfdLer(file) { // lê PDF (texto) ou XML de NF-e / NFS-e e sugere tipo, número, datas e valor
  const r = { tipo: 'NF', numero: '', emissao: null, valor: null, vencimento: null, linha: null, texto: '', lido: false };
  try {
    if (/xml/i.test(file.type) || /\.xml$/i.test(file.name)) {
      const x = new DOMParser().parseFromString(await file.text(), 'application/xml'), g = (...ns) => { for (const n of ns) { const e = x.getElementsByTagName(n)[0] || x.getElementsByTagNameNS('*', n)[0]; if (e?.textContent?.trim()) return e.textContent.trim(); } return null; };
      r.numero = g('nNF', 'nNFSe', 'Numero', 'NumeroNfse') || ''; r.emissao = mfdData(g('dhEmi', 'dEmi', 'DataEmissao', 'dhProc'));
      r.valor = mfdNum(g('vNF', 'vLiq', 'ValorLiquidoNfse', 'ValorServicos', 'vServ')); r.vencimento = mfdData(g('dVenc')); r.lido = !!(r.numero || r.valor); return r;
    }
    if (/pdf/i.test(file.type) || /\.pdf$/i.test(file.name)) {
      await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise; let t = '';
      for (let p = 1; p <= Math.min(pdf.numPages, 4); p++) t += (await (await pdf.getPage(p)).getTextContent()).items.map(i => i.str).join(' ') + '\n';
      r.texto = t; const T = t.replace(/\s+/g, ' ');
      const bol = mfdLinha(T), ehBol = !!bol || /linha digit[áa]vel|ficha de compensa|nosso n[úu]mero|pag[áa]vel (em qualquer|preferencialmente)/i.test(T);
      const ehNf = /DANFE|NFS-?e|nota fiscal|documento auxiliar da nota/i.test(T);
      if (ehBol && (!ehNf || bol)) { r.tipo = 'Boleto'; if (bol) { r.linha = bol.linha; r.valor = bol.valor; r.vencimento = bol.venc; }
        if (!r.valor) r.valor = mfdNum((T.match(/valor do documento\D{0,30}([\d.]+,\d{2})/i) || [])[1]);
        if (!r.vencimento) r.vencimento = mfdData((T.match(/vencimento\D{0,20}(\d{2}\/\d{2}\/\d{4})/i) || [])[1]);
        r.numero = ((T.match(/n[úu]mero do documento\D{0,20}([\w\/.-]{1,20})/i) || [])[1] || '').trim(); }
      else { r.tipo = /fatura/i.test(T) && !ehNf ? 'Fatura' : /recibo/i.test(T) && !ehNf ? 'Recibo' : 'NF';
        r.numero = ((T.match(/(?:n[úu]mero da (?:nota|nfs-?e)|nfs-?e n[ºo°.]*|nota fiscal (?:eletr[ôo]nica )?n[ºo°.]*|\bn[ºo°]\.?)\s*[:\-]?\s*(\d[\d.]{0,12})/i) || [])[1] || '').replace(/\./g, '').replace(/^0+(?=\d)/, '');
        r.valor = mfdNum((T.match(/(?:valor total da nota|v\.? ?total da nota|valor l[íi]quido(?: da nota| da nfs-?e)?|valor total do servi[çc]o|valor dos servi[çc]os|valor total)\D{0,40}?([\d.]+,\d{2})/i) || [])[1]);
        r.emissao = mfdData((T.match(/(?:data (?:e hora )?(?:de |da )?emiss[ãa]o|emitida em|emiss[ãa]o)\D{0,25}(\d{2}\/\d{2}\/\d{4})/i) || [])[1]);
        r.vencimento = mfdData((T.match(/vencimento\D{0,20}(\d{2}\/\d{2}\/\d{4})/i) || [])[1]); if (bol) r.linha = bol.linha; }
      r.lido = !!(r.numero || r.valor);
    }
  } catch (err) { console.warn('leitura do documento', err); }
  return r;
}
async function mfdPainel(host, D, id, ed) {
  const alvo = Number(D.pedido?.valor_total ?? D.f.valor_medicao ?? D.f.valor_lancado);
  let docs = [], anx = {};
  const carregar = async () => { const [ds, as] = await Promise.all([api.listar('manut_fechamento_docs', `fechamento_id=eq.${id}&cancelado_em=is.null&order=criado_em`).catch(() => []),
    api.listar('anexos', `entidade=eq.manut_fechamento&entidade_id=eq.${id}&cancelado_em=is.null`).catch(() => [])]); docs = ds || []; anx = Object.fromEntries((as || []).map(a => [a.id, a])); };
  const somas = () => { const ns = docs.filter(d => mfdEhNota(d.tipo)), bs = docs.filter(d => d.tipo === 'Boleto');
    return { ns, bs, sn: ns.reduce((s, d) => s + Number(d.valor || 0), 0), sb: bs.reduce((s, d) => s + Number(d.valor || 0), 0),
      semBol: bs.length ? ns.filter(n => !bs.some(b => b.nf_ref === n.id)) : [], bolSem: bs.filter(b => !b.nf_ref) }; };
  const ok = v => Math.abs(v) < 0.01;
  const ligar = () => { // boleto sem nota: liga pela nota citada no texto ou pelo mesmo valor (quando só há uma candidata)
    const mud = []; const { ns, bs } = somas();
    bs.filter(b => !b.nf_ref).forEach(b => { const livres = ns.filter(n => !bs.some(x => x.nf_ref === n.id));
      let c = b._texto ? livres.filter(n => n.numero && new RegExp('\\b0*' + String(n.numero).replace(/\D/g, '') + '\\b').test(b._texto)) : [];
      if (c.length !== 1) c = livres.filter(n => Math.abs(Number(n.valor || 0) - Number(b.valor || 0)) < 0.01);
      if (c.length === 1) { b.nf_ref = c[0].id; mud.push(b); } }); return mud; };
  const salvar = async (d, campos) => { Object.assign(d, campos); try { await api.alterar('manut_fechamento_docs', `id=eq.${d.id}`, { ...campos, atualizado_em: new Date().toISOString(), atualizado_por: estado.usuario.id }); } catch (err) { falha(err); } };
  const desenhar = () => { const S = somas(), dN = S.sn - alvo, dB = S.bs.length ? S.sb - S.sn : 0, pode = ed && D.f.status === 'aguardando_documentos';
    const opNf = sel => `<option value="">— escolher a nota —</option>${S.ns.map(n => `<option value="${n.id}" ${n.id === sel ? 'selected' : ''}>${esc(MFD_TIPOS[n.tipo] + ' ' + (n.numero || 's/ nº'))} · ${brl(n.valor)}</option>`).join('')}`;
    const opOs = sel => `<option value="">—</option>${D.os.map(o => `<option value="${o.id}" ${o.id === sel ? 'selected' : ''}>${esc(o.numero)}${o.frota ? ' · ' + esc(o.frota) : ''}</option>`).join('')}`;
    const card = (t, v, cor, sub) => `<div style="flex:1 1 170px;border:1px solid var(--borda,#D7DFE5);border-left:4px solid ${cor};border-radius:10px;padding:10px 12px"><div class="muted" style="font-size:12px">${t}</div><div style="font-size:1.25rem;font-weight:800">${v}</div><div style="font-size:12px">${sub || ''}</div></div>`;
    host.innerHTML = `<div class="cartao"><h2>Documentos fiscais (${docs.length})</h2>
      <p class="muted" style="margin:2px 0 10px">Anexe <b>todas</b> as notas e boletos do fornecedor — um ou vários arquivos (PDF, XML ou foto). O sistema lê número, valor e vencimento quando consegue, liga cada boleto à sua nota e soma tudo para conferir com o valor do fechamento. Confira os campos lidos antes de concluir.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        ${card('Valor do fechamento (pedido)', brl(alvo), 'var(--verde,#02654D)', esc(D.pedido?.numero || ''))}
        ${card('Soma das notas', brl(S.sn), ok(dN) ? '#2BB673' : '#D64545', S.ns.length ? (ok(dN) ? '✔ bate com o fechamento' : `diferença ${brl(dN)}`) : 'nenhuma nota lançada')}
        ${card('Soma dos boletos', S.bs.length ? brl(S.sb) : '—', !S.bs.length ? '#9AA5B1' : ok(dB) ? '#2BB673' : '#D64545', S.bs.length ? (ok(dB) ? '✔ bate com as notas' : `diferença ${brl(dB)}`) : 'sem boleto: o vencimento vem das notas')}
        ${card('Pendências', String(S.semBol.length + S.bolSem.length), S.semBol.length + S.bolSem.length ? '#E2B93B' : '#2BB673', [S.bolSem.length && `${S.bolSem.length} boleto(s) sem nota`, S.semBol.length && `${S.semBol.length} nota(s) sem boleto`].filter(Boolean).join(' · ') || 'tudo ligado')}</div>
      ${pode ? `<label class="campo largo" id="mfd-drop" style="border:2px dashed var(--borda,#D7DFE5);border-radius:12px;padding:14px;text-align:center;cursor:pointer">📎 <b>Anexar notas e boletos</b> — clique ou arraste aqui vários arquivos de uma vez<input type="file" id="mfd-arq" multiple accept="application/pdf,image/*,.xml,text/xml" style="display:none"></label>` : ''}
      ${docs.length ? `<div class="tabela-wrap" style="margin-top:10px"><table class="tabela compacta"><thead><tr><th>Arquivo</th><th>Tipo</th><th>Número</th><th>Emissão</th><th class="num">Valor (R$)</th><th>Vencimento</th><th>Boleto da nota / linha digitável</th><th>OS (opcional)</th>${pode ? '<th></th>' : ''}</tr></thead><tbody>
        ${docs.map(d => { const a = anx[d.anexo_id]; const dis = pode ? '' : 'disabled';
          return `<tr data-d="${d.id}"><td style="max-width:180px">${a ? `<span class="anexo" data-arquivo="${esc(a.caminho_arquivo)}" title="Abrir">${/pdf/.test(a.tipo_mime || '') ? '📄' : /xml/.test(a.tipo_mime || '') ? '🧾' : '🖼️'} ${esc(a.nome_original || 'arquivo')}</span>` : '—'}${d.lido_auto ? '<div class="muted" style="font-size:11px">lido do arquivo · confira</div>' : ''}</td>
          <td><select data-c="tipo" ${dis}>${Object.entries(MFD_TIPOS).map(([k, t]) => `<option value="${k}" ${k === d.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
          <td><input data-c="numero" value="${esc(d.numero || '')}" style="width:110px" ${dis}></td>
          <td><input type="date" data-c="emissao" value="${d.emissao || ''}" ${dis}></td>
          <td class="num"><input data-c="valor" inputmode="decimal" value="${d.valor != null ? Number(d.valor).toFixed(2).replace('.', ',') : ''}" style="width:110px;text-align:right" ${dis}></td>
          <td><input type="date" data-c="vencimento" value="${d.vencimento || ''}" ${dis}></td>
          <td>${d.tipo === 'Boleto' ? `<select data-c="nf_ref" ${dis} style="${d.nf_ref ? '' : 'border-color:#E2B93B'}">${opNf(d.nf_ref)}</select><input data-c="linha_digitavel" value="${esc(d.linha_digitavel || '')}" placeholder="linha digitável" style="width:100%;margin-top:4px;font-size:12px" ${dis}>`
            : mfdEhNota(d.tipo) ? (() => { const bs = S.bs.filter(b => b.nf_ref === d.id); return bs.length ? bs.map(b => `<span class="tag verde">boleto ${brl(b.valor)} · venc. ${dataBR(b.vencimento)}</span>`).join(' ') : `<span class="muted">${S.bs.length ? 'sem boleto ligado' : 'pagamento pelo vencimento da nota'}</span>`; })() : ''}</td>
          <td><select data-c="os_id" ${dis}>${opOs(d.os_id)}</select></td>
          ${pode ? `<td class="nowrap"><button type="button" class="btn peq" data-dup="${d.id}" title="Este arquivo tem outro documento (ex.: nota e boleto no mesmo PDF)">＋ outro doc.</button> <button type="button" class="btn peq perigo" data-rm="${d.id}" title="Retirar">×</button></td>` : ''}</tr>`; }).join('')}</tbody>
        <tfoot><tr><td colspan="4"><b>Notas</b> ${S.ns.length} · <b>Boletos</b> ${S.bs.length}</td><td class="num"><b>${brl(S.sn)}</b></td><td colspan="${pode ? 4 : 3}"></td></tr></tfoot></table></div>` : '<p class="muted">Nenhum documento fiscal lançado ainda.</p>'}</div>`;
    if (!pode) return;
    const inp = $('#mfd-arq', host), drop = $('#mfd-drop', host);
    inp.onchange = () => enviar([...inp.files]);
    drop.ondragover = e => { e.preventDefault(); drop.style.borderColor = 'var(--verde,#02654D)'; }; drop.ondragleave = () => drop.style.borderColor = '';
    drop.ondrop = e => { e.preventDefault(); drop.style.borderColor = ''; enviar([...e.dataTransfer.files]); };
    $$('[data-c]', host).forEach(el => el[el.type === 'date' ? 'onblur' : 'onchange'] = async () => { if (el.type === 'date' && el.value === el.defaultValue) return;   // data: grava ao sair do campo, para não interromper a digitação
      const d = docs.find(x => x.id === el.closest('tr').dataset.d), c = el.dataset.c; let v = el.value;
      if (c === 'valor') v = num(v) || null; else if (!v) v = null; else if (c === 'linha_digitavel') { const l = mfdLinha(v); v = v.replace(/\D/g, ''); if (l && !d.vencimento) await salvar(d, { vencimento: l.venc }); }
      await salvar(d, { [c]: v }); if (c === 'tipo' && v !== 'Boleto' && d.nf_ref) await salvar(d, { nf_ref: null });
      if (c === 'tipo' || c === 'valor' || c === 'numero') for (const b of ligar()) await salvar(b, { nf_ref: b.nf_ref }); desenhar(); });
    $$('[data-rm]', host).forEach(b => b.onclick = async () => { const d = docs.find(x => x.id === b.dataset.rm); if (!await confirmar(`Retirar ${MFD_TIPOS[d.tipo]} ${d.numero || ''} da lista? O arquivo continua anexado.`, { botao: 'Retirar' })) return;
      try { await api.alterar('manut_fechamento_docs', `id=eq.${d.id}`, { cancelado_em: new Date().toISOString(), cancelado_por: estado.usuario.id });
        for (const x of docs.filter(x => x.nf_ref === d.id)) await salvar(x, { nf_ref: null }); docs = docs.filter(x => x.id !== d.id); desenhar(); } catch (err) { falha(err); } });
    $$('[data-dup]', host).forEach(b => b.onclick = async () => { const d = docs.find(x => x.id === b.dataset.dup);
      try { const [n] = await api.inserir('manut_fechamento_docs', { fechamento_id: id, anexo_id: d.anexo_id, tipo: d.tipo === 'Boleto' ? 'NF' : 'Boleto', criado_por: estado.usuario.id }); docs.push(n); desenhar(); } catch (err) { falha(err); } });
  };
  const enviar = async arqs => { if (!arqs.length) return; const tot = arqs.length; let i = 0;
    for (const original of arqs) { i++; aviso(`Lendo e anexando ${i} de ${tot}: ${original.name}`);
      try { const info = await mfdLer(original), fz = await prepararArquivo(original), caminho = `manut_fechamento/${id}/${Date.now()}-${nomeArquivo(fz.name)}`;
        await api.enviarArquivo(caminho, fz);
        const [a] = await api.inserir('anexos', { entidade: 'manut_fechamento', entidade_id: id, caminho_arquivo: caminho, nome_original: original.name, tipo_mime: fz.type || 'application/octet-stream', tamanho_bytes: fz.size, enviado_por: estado.usuario.id, descricao: 'Documento fiscal' });
        anx[a.id] = a;
        const base = { fechamento_id: id, anexo_id: a.id, criado_por: estado.usuario.id, lido_auto: info.lido };
        const [n] = await api.inserir('manut_fechamento_docs', { ...base, tipo: info.tipo, numero: info.numero || null, emissao: info.emissao, valor: info.valor, vencimento: info.vencimento, linha_digitavel: info.tipo === 'Boleto' ? info.linha : null });
        n._texto = info.texto; docs.push(n);
        if (info.tipo !== 'Boleto' && info.linha) { const l = mfdLinha(info.linha) || {}; const [b] = await api.inserir('manut_fechamento_docs', { ...base, tipo: 'Boleto', valor: l.valor ?? info.valor, vencimento: l.venc ?? info.vencimento, linha_digitavel: info.linha, nf_ref: n.id }); docs.push(b); }
      } catch (err) { falha(err); } }
    for (const b of ligar()) await salvar(b, { nf_ref: b.nf_ref });
    aviso(`${tot} arquivo(s) anexado(s). Confira número, valor e vencimento de cada documento.`); desenhar(); };
  host.mfd = { somas, alvo };
  await carregar(); desenhar();
}

// tela do fechamento
rota('/manut/fechamento/ver/:id', async (tela, id) => {
  let D; try { D = await api.rpc('manut_fech_detalhe', { p_id: id }); } catch (err) { tela.innerHTML = `<div class="cartao vazio">${esc(err.message || 'Fechamento não encontrado.')}</div>`; return; }
  const f = D.f, ed = tem('administrador', 'manutencao'), anx = await htmlAnexos('manut_fechamento', id);
  const passos = ['Conferência', 'Aprovação', 'Pedido ao fornecedor', 'Documento fiscal', 'Contas a pagar'];
  const idx = { conferencia: 0, aprovacao: 1, aguardando_documentos: 3, concluido: 5, cancelado: -1 }[f.status];
  const lanc = Number(f.valor_lancado), med = f.valor_medicao != null ? Number(f.valor_medicao) : null, dif = med != null ? med - lanc : 0;
  const regra = `Aprova o coordenador de manutenção${med != null && med > D.limites.coordenador ? `; acima de ${brl(D.limites.coordenador)} sobe para a gestão` : ''}${med != null && med > D.limites.gestor ? `; acima de ${brl(D.limites.gestor)} também para a validação da diretoria` : ''}.`;
  tela.innerHTML = `<div class="topo"><div><h1>${esc(f.numero)} · ${esc(mfForn(D.fornecedor))}</h1>
      <p class="sub">Fechamento de OS de terceiro · ${dataBR(f.periodo_inicio)} a ${dataBR(f.periodo_fim)} · ${mfTag(f)}</p></div>
      <div class="acoes">${f.status === 'conferencia' && ed ? '<button class="btn prim" id="mf-enviar">Enviar para aprovação</button>' : ''}
        ${D.posso_aprovar ? '<button class="btn ok" id="mf-aprovar">Aprovar</button><button class="btn" id="mf-devolver">Devolver</button>' : ''}
        ${D.pedido ? '<button class="btn" id="mf-pdf">⬇ PDF do pedido</button>' : ''}${f.status === 'aguardando_documentos' && ed ? '<button class="btn prim" id="mf-concluir">Concluir fechamento</button>' : ''}
        ${!['concluido', 'cancelado'].includes(f.status) && (ed && !f.pedido_id || tem('administrador')) ? '<button class="btn perigo" id="mf-cancelar">Cancelar</button>' : ''}</div></div>
    ${f.status !== 'cancelado' ? `<div class="cartao"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${passos.map((p, i) => `<span class="tag ${i < idx ? 'verde' : i === idx ? 'azul' : ''}">${i + 1}. ${p}${i < idx ? ' ✓' : ''}</span>`).join('<span class="muted">→</span>')}</div>
      ${f.devolvido_motivo && f.status === 'conferencia' ? `<p class="txt-verm" style="margin:8px 0 0"><b>Devolvido:</b> ${esc(f.devolvido_motivo)}</p>` : ''}
      ${f.status === 'aprovacao' ? `<p class="muted" style="margin:8px 0 0">Aguardando: <b>${esc((D.aprovadores || []).join(', ') || '—')}</b> (${MF_ETAPA[f.etapa]}). ${regra}</p>` : ''}
      ${f.status === 'aguardando_documentos' ? `<p class="muted" style="margin:8px 0 0">Baixe o PDF do pedido <b>${esc(D.pedido?.numero || '')}</b> e envie ao fornecedor. Quando chegarem as notas e boletos (pode ser um ou vários de cada), anexe todos em “Documentos fiscais”, confira a soma e conclua.</p>` : ''}</div>` : `<div class="cartao"><b>Cancelado:</b> ${esc(f.motivo_cancelamento || '')}</div>`}
    <div class="cartao"><div class="form">
      <div><div class="muted">Fornecedor</div><b>${esc(D.fornecedor?.razao_social || '')}</b><div class="muted">${esc(D.fornecedor?.documento || '')}</div></div>
      <div><div class="muted">Lançado nas OS</div><b>${brl(lanc)}</b></div>
      <div><div class="muted">Medição do fornecedor</div><b>${med != null ? brl(med) : '—'}</b>${med != null && Math.abs(dif) > 0.009 ? ` <span class="tag amarelo">diferença ${brl(dif)}</span>` : ''}</div>
      <div><div class="muted">Pedido de compra</div><b>${esc(D.pedido?.numero || '—')}</b></div>
      ${f.documento_numero ? `<div><div class="muted">Documento fiscal</div><b>${esc(f.documento_tipo + ' ' + f.documento_numero)}</b><div class="muted">venc. ${dataBR(f.vencimento)}</div></div>` : ''}
      ${f.justificativa_diferenca ? `<div class="largo"><div class="muted">Justificativa da diferença</div>${esc(f.justificativa_diferenca)}</div>` : ''}</div></div>
    <div class="cartao"><h2>OS do fechamento (${D.os.length})</h2><div class="tabela-wrap"><table class="tabela compacta"><thead><tr><th>OS</th><th>Frota</th><th>Liberação</th><th>Validação</th><th>Serviço</th><th class="num">Mão de obra</th><th class="num">Peças do terceiro</th><th class="num">Total</th></tr></thead><tbody>
      ${D.os.map(o => `<tr><td class="nowrap"><a href="#/manut/os/ver/${o.id}"><b>${esc(o.numero)}</b></a></td><td>${esc(o.frota || '')}</td><td class="nowrap">${dataHoraBR(o.liberado_em)}</td>
        <td>${o.validacao === 'validada' ? '<span class="tag verde">validada</span>' : `<span class="tag amarelo">${esc(o.validacao || 'pendente')}</span>`}</td><td>${esc(o.problema || '')}</td>
        <td class="num">${brl(o.servico)}</td><td class="num">${brl(o.pecas)}</td><td class="num"><b>${brl(o.valor)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="7"><b>Total lançado</b></td><td class="num"><b>${brl(lanc)}</b></td></tr></tfoot></table></div></div>
    <div class="cartao"><h2>Anexos</h2>${anx}
      ${ed && f.status === 'conferencia' ? '<label class="campo" style="margin-top:8px">Anexar a medição do fornecedor *<input type="file" id="mf-med" multiple accept="image/*,application/pdf,.xls,.xlsx,.csv"></label>' : ''}
      </div>
    ${['aguardando_documentos', 'concluido'].includes(f.status) ? '<div id="mf-docs"></div>' : ''}
    ${(f.aprovacoes || []).length ? `<div class="cartao"><h2>Aprovações</h2><ul class="lista-simples">${f.aprovacoes.map(a => `<li><span><b>${a.decisao === 'aprovado' ? '✓ Aprovado' : '↩ Devolvido'}</b> · ${esc(MF_ETAPA[a.etapa] || a.etapa)} · ${esc(D.nomes[a.por] || '')} · ${dataHoraBR(a.em)}${a.motivo ? ' · ' + esc(a.motivo) : ''}</span></li>`).join('')}</ul></div>` : ''}`;
  const anexarCom = (sel, desc) => $(sel)?.addEventListener('change', async ev => { try { await anexar('manut_fechamento', id, [...ev.target.files], desc); aviso('Anexado.'); navegar(); } catch (err) { falha(err); } });
  anexarCom('#mf-med', 'Medição do fornecedor');
  if ($('#mf-docs')) mfdPainel($('#mf-docs'), D, id, ed).catch(falha);
  $('#mf-enviar')?.addEventListener('click', async () => {
    const r = await modal(`<form><h2>Enviar para aprovação</h2><p class="muted">Lançado nas OS: <b>${brl(lanc)}</b>. Informe o valor da medição do fornecedor.</p><div class="form">
      <label class="campo">Valor da medição (R$) *<input name="valor" inputmode="decimal" required value="${(med ?? lanc).toFixed(2).replace('.', ',')}"></label>
      <label class="campo largo">Justificativa da diferença (obrigatória se a medição for diferente do lançado)<textarea name="just" rows="2">${esc(f.justificativa_diferenca || '')}</textarea></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Enviar</button></div></form>`,
      { validar: d => !(num(d.valor) > 0) ? 'Informe o valor da medição.' : Math.abs(num(d.valor) - lanc) > 0.009 && !d.just?.trim() ? 'A medição é diferente do lançado: explique a diferença.' : null });
    if (!r) return;
    try { await api.rpc('manut_fech_enviar', { p_id: id, p_valor_medicao: num(r.valor), p_justificativa: r.just || null }); aviso('Enviado para aprovação do coordenador de manutenção.'); navegar(); } catch (err) { falha(err); } });
  const decidir = async aprovar => { let motivo = null;
    if (!aprovar) { motivo = await confirmar('Devolver o fechamento para a Manutenção corrigir?', { comMotivo: true, botao: 'Devolver' }); if (!motivo) return; motivo = motivo.motivo || motivo; }
    else if (D.na_alcada === false) { motivo = await confirmar(`Aprovar o fechamento ${f.numero} de ${brl(med)} FORA da sua alçada? Justifique: fica registrado.`, { comMotivo: true, botao: 'Aprovar' }); if (!motivo) return; motivo = motivo.motivo || motivo; }
    else if (!await confirmar(`Aprovar o fechamento ${f.numero} de ${brl(med)}?`, { botao: 'Aprovar' })) return;
    try { const x = await api.rpc('manut_fech_decidir', { p_id: id, p_aprovar: aprovar, p_motivo: typeof motivo === 'string' ? motivo : null });
      aviso(!aprovar ? 'Devolvido.' : x.etapa ? `Aprovado. Segue para a ${MF_ETAPA[x.etapa]}.` : 'Aprovado. Pedido de compra gerado.'); navegar(); } catch (err) { falha(err); } };
  $('#mf-aprovar')?.addEventListener('click', () => decidir(true)); $('#mf-devolver')?.addEventListener('click', () => decidir(false));
  $('#mf-cancelar')?.addEventListener('click', async () => { const r = await confirmar(`Cancelar o fechamento ${f.numero}? As OS voltam para "a fechar".`, { comMotivo: true, botao: 'Cancelar fechamento' }); if (!r) return;
    try { await api.rpc('manut_fech_cancelar', { p_id: id, p_motivo: r.motivo || r }); aviso('Fechamento cancelado.'); navegar(); } catch (err) { falha(err); } });
  $('#mf-concluir')?.addEventListener('click', async () => { const P = $('#mf-docs')?.mfd; if (!P) return; const S = P.somas(), alvo = P.alvo;
    if (!S.ns.length) return aviso('Anexe e confira as notas fiscais (ou fatura/recibo) antes de concluir.', true);
    if (S.ns.some(n => !n.numero || !(Number(n.valor) > 0)) || S.bs.some(b => !(Number(b.valor) > 0))) return aviso('Há documento sem número ou sem valor na lista. Confira antes de concluir.', true);
    if (S.bs.length && Math.abs(S.sb - S.sn) >= 0.01) return aviso(`A soma dos boletos (${brl(S.sb)}) não bate com a soma das notas (${brl(S.sn)}).`, true);
    if (S.bs.length ? S.bs.some(b => !b.vencimento) : S.ns.some(n => !n.vencimento)) return aviso(S.bs.length ? 'Informe o vencimento de todos os boletos.' : 'Sem boleto: informe o vencimento de cada nota.', true);
    if (S.ns.some(n => !n.emissao)) return aviso('Informe a data de emissão de todas as notas.', true);
    const dif = S.sn - alvo;
    const r = await modal(`<form><h2>Concluir fechamento ${esc(f.numero)}</h2><p>${S.ns.length} nota(s) somando <b>${brl(S.sn)}</b>${S.bs.length ? ` · ${S.bs.length} boleto(s)` : ''}. A conta vai para o contas a pagar${(S.bs.length || S.ns.length) > 1 ? ' com uma parcela por vencimento' : ''}, com todos os arquivos anexados.</p>
      ${Math.abs(dif) >= 0.01 ? `<p class="txt-verm">A soma das notas está ${brl(Math.abs(dif))} ${dif > 0 ? 'acima' : 'abaixo'} do valor do fechamento (${brl(alvo)}).</p><div class="form"><label class="campo largo">Justifique a divergência *<textarea name="div" rows="2"></textarea></label></div>` : ''}
      ${S.semBol.length || S.bolSem.length ? `<p class="muted">Atenção: ${[S.bolSem.length && S.bolSem.length + ' boleto(s) sem nota ligada', S.semBol.length && S.semBol.length + ' nota(s) sem boleto'].filter(Boolean).join(' e ')}.</p>` : ''}
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Concluir</button></div></form>`,
      { validar: d => Math.abs(dif) >= 0.01 && !d.div?.trim() ? 'Explique a divergência entre as notas e o fechamento.' : null });
    if (!r) return;
    try { await api.rpc('manut_fech_concluir_docs', { p_id: id, p_divergencia: r.div || null }); aviso('Fechamento concluído. A conta foi para o contas a pagar.'); navegar(); } catch (err) { falha(err); } });
  $('#mf-pdf')?.addEventListener('click', e => ocupado(e.target, () => mfPdfPedido(D).catch(falha)));
});

// PDF do pedido gerado pelo fechamento (papel timbrado), para a Manutenção enviar ao fornecedor
async function mfPdfPedido(D) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const es = await empresasL().catch(() => []), E = es.find(x => x.id === D.pedido.empresa_id) || es[0] || {}, IMG = await imagensTimbrado(false);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), ML = 18, MR = 192, W = MR - ML, C = { texto: [37, 46, 53], cinza: [107, 115, 120], verde: [0, 104, 74], borda: [215, 219, 222] };
  molduraTimbrado(doc, E, IMG); let y = 46;
  const T = (t, s = 10, c = C.texto, b = 'bold', x = ML) => { doc.setFont('helvetica', b); doc.setFontSize(s); doc.setTextColor(...c); doc.text(t, x, y); };
  T(`Pedido de compra ${D.pedido.numero}`, 16); y += 6; T(`Emitido em ${dataBR(D.pedido.criado_em.slice(0, 10))} · referente ao fechamento ${D.f.numero}`, 9, C.cinza, 'normal'); y += 8;
  doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR }, theme: 'grid', styles: { fontSize: 8.5, cellPadding: 1.6, lineColor: C.borda, lineWidth: 0.15, textColor: C.texto },
    headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold' }, head: [['Comprador', 'Fornecedor']],
    body: [[`${E.razao_social || E.nome_fantasia || ''}\nCNPJ ${E.cnpj || E.documento || ''}`, `${D.fornecedor.razao_social || ''}\nCNPJ ${D.fornecedor.documento || ''}`]] }); y = doc.lastAutoTable.finalY + 6;
  doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR }, theme: 'grid', styles: { fontSize: 8.5, cellPadding: 1.6, lineColor: C.borda, lineWidth: 0.15, textColor: C.texto },
    headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold' }, head: [['OS', 'Frota', 'Liberação', 'Mão de obra', 'Peças', 'Total']],
    body: D.os.map(o => [o.numero, o.frota || '', dataBR((o.liberado_em || '').slice(0, 10)), brl(o.servico), brl(o.pecas), brl(o.valor)]),
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } }); y = doc.lastAutoTable.finalY + 6;
  doc.autoTable({ startY: y, margin: { left: ML, right: 210 - MR }, theme: 'grid', styles: { fontSize: 9, cellPadding: 1.8, lineColor: C.borda, lineWidth: 0.15, textColor: C.texto, halign: 'center' },
    headStyles: { fillColor: C.verde, textColor: 255, fontStyle: 'bold' }, head: [['Período da medição', 'Lançado nas OS', 'Valor do pedido']],
    body: [[`${dataBR(D.f.periodo_inicio)} a ${dataBR(D.f.periodo_fim)}`, brl(D.f.valor_lancado), brl(D.pedido.valor_total)]] }); y = doc.lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...C.texto);
  const obs = doc.splitTextToSize(`Emitir o documento fiscal no valor do pedido, citando o número ${D.pedido.numero}. ${D.f.justificativa_diferenca ? 'Diferença da medição: ' + D.f.justificativa_diferenca : ''}`, W);
  doc.text(obs, ML, y);
  paginarTimbrado(doc, false); doc.save(`Pedido ${D.pedido.numero} ${D.f.numero}.pdf`);
}

// bloco nas Aprovações: fechamentos de OS de terceiro esperando a minha aprovação
{ const orig = ROTAS['/aprovacoes'];
  if (orig && !orig.__mf) { const nova = async (tela, ...a) => { await orig(tela, ...a);
      const ls = (await api.rpc('manut_fech_minhas_aprovacoes').catch(() => [])) || [];
      // administrador vê também os que estão na alçada de outra pessoa (decide só em emergência, com justificativa)
      const fora = tem('administrador') ? ((await api.listar('manut_fechamentos', 'status=eq.aprovacao&select=id,numero,etapa,valor_medicao,valor_lancado,forn:fornecedores(razao_social,nome_fantasia)&order=enviado_em').catch(() => [])) || [])
        .filter(f => !ls.some(x => x.id === f.id)) : [];
      if (!ls.length && !fora.length) return;
      const topo = $('.topo', tela); if (!topo) return;
      if (fora.length) topo.insertAdjacentHTML('afterend', `<div class="cartao" style="border-left:4px solid #E2B93B"><h2>Fechamentos de OS de terceiro · fora da minha alçada (${fora.length})</h2>
        <p class="muted" style="margin:0 0 8px">Estão com outro aprovador. Como administradora você acompanha e só decide em emergência, com justificativa.</p>
        <ul class="lista-simples">${fora.map(x => `<li><span><b>${esc(x.numero)}</b> · ${esc(mfForn(x.forn))} · ${brl(x.valor_medicao ?? x.valor_lancado)} <span class="muted">· aguardando ${esc(MF_ETAPA[x.etapa] || x.etapa || '')}</span></span><a class="btn peq" href="#/manut/fechamento/ver/${x.id}">Ver</a></li>`).join('')}</ul></div>`);
      if (ls.length) { $$('.cartao.vazio', tela).forEach(x => x.remove());
        topo.insertAdjacentHTML('afterend', `<div class="cartao"><h2>Fechamentos de OS de terceiro (${ls.length})</h2><ul class="lista-simples">${ls.map(x => `<li><span><b>${esc(x.numero)}</b> · ${esc(x.fornecedor || '')} · ${brl(x.valor)} <span class="muted">· ${esc(MF_ETAPA[x.etapa] || '')}</span></span><a class="btn peq prim" href="#/manut/fechamento/ver/${x.id}">Analisar</a></li>`).join('')}</ul></div>`); } };
    nova.__mf = true; rota('/aprovacoes', nova); } }

/* ===== Plano de contas e centro de custo da contabilidade (v312): obrigatórios em todos os lançamentos e recado de sugestão ===== */
const PCC_CONTA = ['conta_id', 'conta', 'g_conta', 'plano'], PCC_CC = ['centro_custo_id', 'cc', 'fx_cc', 'g_cc'];
const pccSugestao = (conta, cc) => {
  if (!conta || !cc) return '';
  const k = conta.codigo || '', c = cc.codigo || '', tp = conta.tipo;
  const ccNome = cod => (estado.cache.centros_custo || []).find(x => x.codigo === cod)?.nome || cod;
  if ((tp === 'receita' || tp === 'deducao') && c !== '2.1.1.1') return `Receita normalmente vai no centro <b>${esc(ccNome('2.1.1.1'))}</b>.`;
  if (c === '2.1.1.1' && tp !== 'receita' && tp !== 'deducao') return 'O centro <b>Receita</b> é só para receitas. Para despesa, use o centro da área que gerou o gasto.';
  if (/^4\.1\.1\.01\.00[12]/.test(k) && c === '2.1.9.2') return 'Combustível de veículo de apoio: a conta mais adequada é <b>4.1.1.01.003 Combustível veículos de apoio</b>.';
  if (k === '4.1.1.01.003' && /^2\.1\.1\.[34]/.test(c)) return 'Combustível de cavalo/carreta: a conta mais adequada é <b>4.1.1.01.001 Diesel S10</b> (ou S500).';
  if (/^4\.2\.1/.test(k) && c !== '2.1.1.2') return `Pessoal da frota normalmente vai no centro <b>${esc(ccNome('2.1.1.2'))}</b>. Se for pessoal administrativo, a conta é do grupo <b>5.1.1</b>.`;
  if (/^5\.1\.1/.test(k) && c === '2.1.1.2') return 'Motoristas: a conta mais adequada é do grupo <b>4.2.1 Pessoal da frota</b>.';
  if (/^4\./.test(k) && /^1\./.test(c)) {
    const s = /^4\.1\.2/.test(k) ? '2.1.9.5' : /^4\.1\.3/.test(k) ? '2.1.9.6' : /^4\.1\.5|^4\.2\.1/.test(k) ? '2.1.1.2' : /^4\.3\.1\.01\.003/.test(k) ? '2.1.9.3' : '2.1.1.3';
    return `Custo da operação lançado em centro administrativo. Confira; o mais comum é <b>${esc(ccNome(s))}</b>.`; }
  if (/^5\.1/.test(k) && /^2\.1\.1\.[234]/.test(c)) return 'Despesa administrativa em centro de frota/motoristas. Confira; o mais comum é o centro administrativo da área (1.1.1.x) ou <b>2.1.9.1 Administrativo</b> da unidade.';
  if (/^4\.1\.3/.test(k) && !/^2\.1\.(9\.6|1\.[34])/.test(c)) return `Pneus normalmente vão no centro <b>${esc(ccNome('2.1.9.6'))}</b> ou no do cavalo/carreta.`;
  if (/^4\.1\.2/.test(k) && !/^2\.1\.(9\.[56]|1\.[34]|9\.2)/.test(c)) return `Manutenção de frota normalmente vai no centro <b>${esc(ccNome('2.1.9.5'))}</b> ou no do cavalo/carreta.`;
  return '';
};
async function pccAvaliar(el) {
  const box = el.closest('tr') || el.closest('form') || el.closest('.modal') || document;
  const sc = PCC_CONTA.map(n => box.querySelector(`select[name="${n}"]`)).find(Boolean), sk = PCC_CC.map(n => box.querySelector(`select[name="${n}"]`)).find(Boolean);
  const alvo = sk || sc; if (!alvo) return;
  const [cs, ccs] = await Promise.all([contas().catch(() => []), centros().catch(() => [])]);
  const conta = sc && cs.find(c => c.id === sc.value), cc = sk && (estado.cache.centros_custo || ccs).find(c => c.id === sk.value);
  let msg = pccSugestao(conta, cc);
  const fsel = box.querySelector('select[name="fornecedor_id"], select[name="fornecedor"]');
  if (!msg && conta && fsel?.value) { const f = (estado.cache.fornecedores || []).find(x => x.id === fsel.value);
    const pad = f?.conta_padrao_id && cs.find(c => c.id === f.conta_padrao_id);
    if (pad && pad.id !== conta.id && pad.codigo.split('.').slice(0, 2).join('.') !== conta.codigo.split('.').slice(0, 2).join('.')) msg = `Este fornecedor costuma ser lançado em <b>${esc(pad.codigo + ' ' + pad.nome)}</b>. Confira se a conta escolhida está certa.`; }
  let n = alvo.parentElement.querySelector(':scope > .pcc-aviso');
  if (!msg) { n?.remove(); return; }
  if (!n) { n = document.createElement('div'); n.className = 'pcc-aviso'; n.style.cssText = 'margin-top:4px;padding:6px 8px;border-radius:6px;background:#FFF7E0;border:1px solid #F0C36D;color:#6B4E00;font-size:12px;font-weight:400;line-height:1.35'; alvo.after(n); }
  n.innerHTML = '💡 Sugestão: ' + msg;
}
function pccPreparar(raiz) {
  if (/^#\/(cadastros\/(plano_contas|centros_custo)|config)/.test(location.hash)) return;
  $$('select', raiz).forEach(s => {
    if (s.dataset.pcc || !(PCC_CONTA.includes(s.name) || PCC_CC.includes(s.name))) return;
    { const ids = new Set([...s.options].map(o => o.value).filter(Boolean)); const base = PCC_CONTA.includes(s.name) ? (estado.cache.plano_contas || []) : (estado.cache.centros_custo || []);
      if (ids.size && !base.some(c => ids.has(c.id))) return; }
    if (s.closest('.filtros, form.filtros, [data-livre]')) return;
    s.dataset.pcc = '1';
    if (![...s.options].some(o => o.value === '')) { const o = new Option('Selecione…', ''); s.insertBefore(o, s.firstChild); if (![...s.options].some(x => x.defaultSelected)) s.value = ''; }
    else if (/^(—|Nenhum)$/.test(s.options[0]?.text || '')) s.options[0].text = 'Selecione…';
    s.required = true;
    const lab = s.closest('label'); if (lab && !lab.querySelector('.pcc-obr')) { const t = [...lab.childNodes].find(x => x.nodeType === 3 && x.textContent.trim()); if (t) t.after(Object.assign(document.createElement('span'), { className: 'pcc-obr', textContent: ' *', style: 'color:#C0392B' })); }
    s.addEventListener('change', () => pccAvaliar(s));
    if (s.value) pccAvaliar(s);
  });
}
new MutationObserver(ms => { if (ms.some(m => m.addedNodes.length)) pccPreparar(document); }).observe(document.body, { childList: true, subtree: true });
document.addEventListener('change', e => { const f = e.target.closest?.('select[name="fornecedor_id"], select[name="fornecedor"]'); if (f) { const box = f.closest('form') || document; const s = box.querySelector('select[data-pcc]'); if (s) pccAvaliar(s); } });
/* obrigatório só quando o campo está visível (seções escondidas do formulário não travam o envio) */
document.addEventListener('click', e => { if (e.target.closest?.('button[type="submit"], form button:not([type]), input[type="submit"]')) $$('select[data-pcc]').forEach(s => { s.required = !!s.offsetParent && !s.disabled; }); }, true);
