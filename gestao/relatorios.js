// Verbo Gestão — Relatórios (PDF e Excel) de qualquer tela
// Lê o que está na tela (título, cartões de indicadores, filtros aplicados e a tabela já filtrada)
// e gera um relatório com a identidade da Verbo: cabeçalho, indicadores, resumos por agrupamento
// com barras, tabela completa com totais, rodapé com quem gerou e paginação.
'use strict';

const REL_COR = { verde: '#02654D', escuro: '#0C1D18', ouro: '#DDA936', claro: '#E2F0EB', cinza: '#5A6A77', borda: '#D7DFE5', zebra: '#F6F9F8' };
const RE_MOEDA = /^-?R\$\s?-?[\d.]+,\d{2}$/;
const RE_DATA = /^\d{2}\/\d{2}\/\d{4}$/;
const txtCel = el => { if (!el) return ''; const tags = el.querySelectorAll('.tag');
  if (tags.length > 1 && !el.querySelector('a, b')) return [...tags].map(t => t.innerText.trim()).filter(Boolean).join(' · ');
  return (el.innerText || '').replace(/\s*\n\s*/g, ' · ').replace(/\s+/g, ' ').trim(); };
const moedaNum = v => { const n = Number(String(v).replace(/[^\d,-]/g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };
const dataISOdeBR = v => { const [d, m, a] = v.split('/'); return new Date(Number(a), Number(m) - 1, Number(d)); };

// ---------- Coleta ----------
function coletarRelatorio(tela, table) {
  const titulo = $('h1', tela)?.innerText.trim() || 'Relatório';
  const h2 = table.closest('.cartao')?.querySelector('h2')?.innerText.trim();
  const secao = h2 && h2 !== titulo ? h2 : '';
  const subtitulo = $('.topo .sub', tela)?.innerText.trim() || '';

  // colunas úteis (sem caixa de seleção e sem coluna só de botões)
  const ths = $$('thead th', table);
  const linhasEl = $$('tbody tr', table).filter(tr => !tr.hidden);
  const usar = ths.map((th, i) => {
    if (th.querySelector('input[type=checkbox]')) return false;
    const rot = th.innerText.trim();
    const temTexto = linhasEl.some(tr => txtCel(tr.children[i]) && !tr.children[i]?.querySelector('input[type=checkbox]'));
    return !!(rot || temTexto) && !(linhasEl.length && linhasEl.every(tr => !txtCel(tr.children[i]) || tr.children[i]?.querySelector('button, input[type=checkbox]')));
  });
  const colunas = ths.map((th, i) => ({ i, nome: th.innerText.trim() || ' ' })).filter(c => usar[c.i]);
  const linhas = linhasEl.map(tr => colunas.map(c => txtCel(tr.children[c.i])));
  // tipo de cada coluna
  colunas.forEach((c, k) => {
    const vals = linhas.map(l => l[k]).filter(Boolean);
    const frac = re => vals.length ? vals.filter(v => re.test(v)).length / vals.length : 0;
    c.tipo = frac(RE_MOEDA) >= .8 ? 'moeda' : frac(RE_DATA) >= .8 ? 'data' : 'texto';
  });
  const totais = colunas.map((c, k) => c.tipo === 'moeda' ? linhas.reduce((s, l) => s + moedaNum(l[k]), 0) : null);

  // cartões de indicadores da tela
  const kpis = $$('.kpi, .pd-met', tela).filter(k => !k.closest('.modal') && !k.closest('[hidden]')).map(k => ({
    valor: ($('.n, .pd-num', k)?.innerText || '').trim(), rotulo: ($('.r, .pd-rot', k)?.innerText || '').trim(), alerta: k.classList.contains('alerta') || !!k.querySelector('.pd-num.erro') })).filter(k => k.valor);

  // filtros aplicados (da barra de filtros da tela e do formulário de busca)
  const filtros = [];
  $$('.filtro-local .flm', tela).forEach(m => { const v = $$('.flm-ops input:checked', m).map(c => c.value); if (v.length) filtros.push(`${m.dataset.rot}: ${v.join(', ')}`); });
  $$('.filtro-local [data-fl]', tela).forEach(i => {
    if (!i.value) return;
    if (i.tagName === 'SELECT') filtros.push(i.selectedOptions[0].text);
    else if (i.type === 'date') filtros.push(`${i.dataset.fl === 'de' ? 'De' : 'Até'} ${dataBR(i.value)}`);
    else filtros.push(`Busca: “${i.value}”`);
  });
  $$('form.filtros', tela).forEach(f => [...f.elements].forEach(i => {
    if (!i.name || !i.value) return;
    if (i.tagName === 'SELECT') { if (i.selectedIndex > 0 || !/todos|qualquer/i.test(i.selectedOptions[0]?.text || '')) filtros.push(i.selectedOptions[0].text); }
    else if (i.type === 'date') filtros.push(`${/ate|fim/.test(i.name) ? 'Até' : 'De'} ${dataBR(i.value)}`);
    else if (i.type !== 'hidden') filtros.push(`Busca: “${i.value}”`);
  }));

  // resumos automáticos: colunas de texto com poucos valores diferentes (colaborador, categoria, situação…)
  const kValor = colunas.findIndex(c => c.tipo === 'moeda' && /valor|saldo|total|sa[ií]da/i.test(c.nome));
  const kV = kValor >= 0 ? kValor : colunas.findIndex(c => c.tipo === 'moeda');
  const resumos = [];
  if (linhas.length >= 3) {
    colunas.forEach((c, k) => {
      if (c.tipo !== 'texto' || /^n[ºo°]|descri|motivo|observa|t[ií]tulo$/i.test(c.nome)) return;
      const grupos = {};
      linhas.forEach(l => { const g = l[k] || '—'; (grupos[g] ||= { n: 0, v: 0 }); grupos[g].n++; if (kV >= 0) grupos[g].v += moedaNum(l[kV]); });
      const qtd = Object.keys(grupos).length;
      if (qtd < 2 || qtd > 15 || qtd > linhas.length * .7) return;
      resumos.push({ nome: c.nome, itens: Object.entries(grupos).map(([g, x]) => ({ g, ...x })).sort((a, b) => (b.v - a.v) || (b.n - a.n)) });
    });
  }
  return { titulo, secao, subtitulo, colunas, linhas, totais, kpis, filtros, resumos: resumos.slice(0, 3), kV,
           nomeValor: kV >= 0 ? colunas[kV].nome : '' };
}

// ---------- PDF ----------
// Papel timbrado da Verbo (mesma moldura dos documentos), em paisagem, gerado direto em PDF:
// imagens em alta resolução, cabeçalho e rodapé em todas as páginas e "Página x de y".
async function exportarPDF(table, titulo, subtitulo) {
  const tela = table.closest('#tela') || document;
  const R = coletarRelatorio(tela, table);
  // CNPJ que emite (dados do cadastro da empresa); com mais de um CNPJ, pergunta
  const es = await empresasL().catch(() => []);
  let E = es[0] || {};
  if (es.length > 1) {
    const r = await modal(`<form><h2>Relatório em PDF</h2><div class="form"><label class="campo largo">CNPJ que emite<select name="empresa">${es.map(e => `<option value="${e.id}">${esc(rotEmpresa(e))}</option>`).join('')}</select></label></div>
      <div class="rodape"><button type="button" class="btn" data-fechar>Voltar</button><button class="btn prim">Gerar PDF</button></div></form>`);
    if (!r) return; E = es.find(e => e.id === r.empresa) || E;
  }
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const IMG = await imagensTimbrado(true);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = 297, ML = 20, MR = W - 20, TOPO = 40, BASE = 182;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], ouro: hex(REL_COR.ouro), verde: hex(REL_COR.verde), escuro: hex(REL_COR.escuro), claro: hex(REL_COR.claro), borda: hex(REL_COR.borda), zebra: hex(REL_COR.zebra) };
  const desenhadas = new Set();
  const moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (desenhadas.has(pg)) return; desenhadas.add(pg); molduraTimbrado(doc, E, IMG); };
  const agora = dataHoraBR(new Date().toISOString());
  const nomeRel = R.secao ? `${R.titulo} — ${R.secao}` : R.titulo;
  const totalGeral = R.kV >= 0 ? R.totais[R.kV] : null;

  moldura();
  // faixa de identificação (como "Correspondência oficial" do modelo)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...C.ouro);
  const rot = 'RELATÓRIO GERENCIAL'; let px = MR - [...rot].reduce((w, ch) => w + doc.getTextWidth(ch) + 1.5, 0) + 1.5;
  for (const ch of rot) { doc.text(ch, px, 36); px += doc.getTextWidth(ch) + 1.5; }
  let y = 44;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...C.texto);
  const tl = doc.splitTextToSize(nomeRel, 180); doc.text(tl, ML, y); y += tl.length * 6;
  const sub = R.subtitulo || subtitulo;
  if (sub) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...C.cinza); const sl = doc.splitTextToSize(sub, 180); doc.text(sl, ML, y); y += sl.length * 4.2; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...C.cinza);
  doc.text(`Gerado em ${agora}`, MR, 44, { align: 'right' }); doc.text(`por ${estado.usuario?.nome || ''}`, MR, 48, { align: 'right' });
  y += 1;
  const fl = doc.splitTextToSize(R.filtros.length ? 'Filtros aplicados: ' + R.filtros.join(' · ') : 'Sem filtros — todos os registros da tela', MR - ML);
  doc.setFontSize(8); doc.text(fl, ML, y); y += fl.length * 3.8 + 3;
  doc.setDrawColor(...C.borda); doc.setLineWidth(0.2); doc.line(ML, y - 1.5, MR, y - 1.5); y += 2;

  // indicadores
  const kpis = R.kpis.length ? R.kpis.map(k => ({ v: k.valor, r: k.rotulo, alerta: k.alerta }))
    : [{ v: String(R.linhas.length), r: 'registro(s)' }, ...(totalGeral != null ? [{ v: brl(totalGeral), r: 'total · ' + R.nomeValor.toLowerCase(), destaque: true }] : [])];
  if (kpis.length) {
    const porLinha = Math.min(6, kpis.length), gap = 4, kw = (MR - ML - gap * (porLinha - 1)) / porLinha, kh = 15;
    kpis.forEach((k, i) => {
      const col = i % porLinha; if (i && !col) y += kh + gap;
      const x = ML + col * (kw + gap);
      doc.setFillColor(...(k.destaque ? C.escuro : [255, 255, 255])); doc.setDrawColor(...C.borda); doc.setLineWidth(0.2); doc.roundedRect(x, y, kw, kh, 1.5, 1.5, 'FD');
      doc.setFillColor(...(k.alerta ? [180, 35, 24] : k.destaque ? C.ouro : C.verde)); doc.rect(x, y, kw, 0.9, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...(k.destaque ? [255, 255, 255] : k.alerta ? [180, 35, 24] : C.escuro));
      doc.text(doc.splitTextToSize(k.v, kw - 6)[0], x + 3, y + 7);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...(k.destaque ? [201, 213, 209] : C.cinza));
      doc.text(doc.splitTextToSize(k.r.toUpperCase(), kw - 6)[0], x + 3, y + 11.8);
    });
    y += kh + 6;
  }

  // resumos por agrupamento (até 3, lado a lado, com barras)
  if (R.resumos.length && y < BASE - 45) {
    const nR = R.resumos.length, gap = 5, rw = (MR - ML - gap * (nR - 1)) / nR; let fim = y;
    R.resumos.forEach((rs, k) => {
      const max = Math.max(...rs.itens.map(i => R.kV >= 0 ? Math.abs(i.v) : i.n), 1);
      const tot = rs.itens.reduce((s, i) => s + (R.kV >= 0 ? i.v : i.n), 0) || 1;
      const cabe = Math.max(3, Math.floor((BASE - y - 10) / 4.6));
      const itens = rs.itens.length > cabe ? [...rs.itens.slice(0, cabe - 1), rs.itens.slice(cabe - 1).reduce((a, i) => ({ g: 'Outros', n: a.n + i.n, v: a.v + i.v }), { g: 'Outros', n: 0, v: 0 })] : rs.itens;
      const body = itens.map(i => { const b = R.kV >= 0 ? i.v : i.n; return [i.g, Math.min(100, Math.max(2, Math.abs(b) / max * 100)), String(i.n), ...(R.kV >= 0 ? [brl(i.v)] : []), (b / tot * 100).toFixed(1).replace('.', ',') + '%']; });
      doc.autoTable({ startY: y, margin: { left: ML + k * (rw + gap), right: W - (ML + k * (rw + gap) + rw), top: TOPO, bottom: 210 - BASE }, tableWidth: rw, pageBreak: 'avoid',
        head: [[{ content: 'Por ' + rs.nome.toLowerCase(), colSpan: R.kV >= 0 ? 5 : 4 }]], body, theme: 'plain',
        styles: { font: 'helvetica', fontSize: 7.5, textColor: C.texto, cellPadding: { top: 1.1, bottom: 1.1, left: 1.5, right: 1.5 }, overflow: 'ellipsize' },
        headStyles: { textColor: C.verde, fontStyle: 'bold', fontSize: 7.5, lineWidth: { bottom: 0.3 }, lineColor: C.verde },
        columnStyles: { 0: { cellWidth: rw * .34 }, 1: { cellWidth: rw * .22 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', textColor: C.cinza } },
        didParseCell: d => { if (d.section === 'body' && d.column.index === 1) d.cell.text = ['']; },
        didDrawCell: d => { if (d.section === 'body' && d.column.index === 1) { const pct = Number(d.row.raw[1]) / 100;
          doc.setFillColor(...C.verde); doc.roundedRect(d.cell.x + 1, d.cell.y + d.cell.height / 2 - 1.1, Math.max(0.8, (d.cell.width - 2) * pct), 2.2, 1, 1, 'F'); } },
        willDrawPage: moldura });
      fim = Math.max(fim, doc.lastAutoTable.finalY);
    });
    y = fim + 7;
  }

  // detalhamento
  doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.setTextColor(...C.verde);
  if (y > BASE - 20) { doc.addPage(); moldura(); y = TOPO + 4; }
  doc.text(`DETALHAMENTO · ${R.linhas.length} REGISTRO(S)`, ML, y); y += 2.5;
  const colSt = {}; R.colunas.forEach((c, k) => { colSt[k] = c.tipo === 'moeda' ? { halign: 'right', cellWidth: 'wrap' } : c.tipo === 'data' ? { cellWidth: 'wrap' } : {}; });
  const temTotais = R.totais.some(t => t != null);
  doc.autoTable({ startY: y, margin: { left: ML, right: W - MR, top: TOPO, bottom: 210 - BASE },
    head: [R.colunas.map(c => c.nome.toUpperCase())], body: R.linhas.length ? R.linhas : [[{ content: 'Nenhum registro com os filtros aplicados.', colSpan: R.colunas.length, styles: { halign: 'center', textColor: C.cinza } }]],
    foot: temTotais && R.linhas.length ? [R.colunas.map((c, k) => k === 0 ? `Total · ${R.linhas.length} registro(s)` : R.totais[k] != null ? brl(R.totais[k]) : '')] : undefined,
    showFoot: 'lastPage', theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.8, textColor: C.texto, lineColor: [230, 236, 234], lineWidth: { bottom: 0.15 }, cellPadding: 1.8, valign: 'top' },
    headStyles: { fillColor: C.escuro, textColor: 255, fontStyle: 'bold', fontSize: 7, lineWidth: 0 },
    footStyles: { fillColor: C.claro, textColor: C.escuro, fontStyle: 'bold', lineWidth: { top: 0.4 }, lineColor: C.verde },
    alternateRowStyles: { fillColor: C.zebra }, columnStyles: colSt,
    didParseCell: d => { if (d.section !== 'body' && R.colunas[d.column.index]?.tipo === 'moeda') d.cell.styles.halign = 'right'; },
    willDrawPage: moldura });
  paginarTimbrado(doc, true);
  doc.save(`${nomeRel.replace(/[\\/:*?"<>|]/g, '')} ${hojeISO()}.pdf`);
}

// ---------- Excel ----------
async function _exportarExcelV1(table, titulo) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js');
  const tela = table.closest('#tela') || document;
  const R = coletarRelatorio(tela, table);
  const ctx = await contextoDocumento(null).catch(() => ({ empresa: {} }));
  const emp = ctx.empresa || {};
  const nomeRel = R.secao ? `${R.titulo} — ${R.secao}` : R.titulo;
  const wb = new ExcelJS.Workbook(); wb.creator = estado.usuario.nome; wb.created = new Date();
  const fill = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + c.replace('#', '') } });
  const borda = { top: { style: 'thin', color: { argb: 'FFD7DFE5' } }, bottom: { style: 'thin', color: { argb: 'FFD7DFE5' } }, left: { style: 'thin', color: { argb: 'FFD7DFE5' } }, right: { style: 'thin', color: { argb: 'FFD7DFE5' } } };
  const FMT_MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
  const ncol = Math.max(R.colunas.length, 4);
  let logoId = null;
  try { const b = await (await fetch('logo.png')).arrayBuffer(); logoId = wb.addImage({ buffer: b, extension: 'png' }); } catch { /* sem logo */ }

  // --- Aba principal
  const ws = wb.addWorksheet('Relatório', { views: [{ showGridLines: false }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  ws.mergeCells(1, 1, 3, 2); if (logoId != null) ws.addImage(logoId, { tl: { col: 0.15, row: 0.2 }, ext: { width: 150, height: 44 } });
  ws.mergeCells(1, 3, 1, ncol); ws.getCell(1, 3).value = nomeRel;
  ws.getCell(1, 3).font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FF0C1D18' } };
  ws.mergeCells(2, 3, 2, ncol); ws.getCell(2, 3).value = [emp.razao_social || emp.nome_fantasia || 'Verbo Logística', emp.cnpj && 'CNPJ ' + emp.cnpj].filter(Boolean).join(' · ');
  ws.getCell(2, 3).font = { size: 10, color: { argb: 'FF5A6A77' } };
  ws.mergeCells(3, 3, 3, ncol); ws.getCell(3, 3).value = `Gerado em ${dataHoraBR(new Date().toISOString())} por ${estado.usuario.nome}${R.subtitulo ? ' · ' + R.subtitulo : ''}`;
  ws.getCell(3, 3).font = { size: 9, italic: true, color: { argb: 'FF5A6A77' } };
  ws.getRow(1).height = 24; ws.getRow(2).height = 16; ws.getRow(3).height = 16;
  for (let c = 1; c <= ncol; c++) ws.getCell(4, c).border = { bottom: { style: 'medium', color: { argb: 'FF02654D' } } };
  let lin = 6;
  ws.mergeCells(lin, 1, lin, ncol);
  ws.getCell(lin, 1).value = R.filtros.length ? 'Filtros aplicados: ' + R.filtros.join(' · ') : 'Sem filtros — todos os registros da tela';
  ws.getCell(lin, 1).font = { size: 9, color: { argb: 'FF02654D' }, bold: true };
  lin += 2;

  // indicadores em "cartões"
  const kpis = R.kpis.length ? R.kpis : [{ valor: String(R.linhas.length), rotulo: 'registro(s)' }, ...(R.kV >= 0 ? [{ valor: brl(R.totais[R.kV]), rotulo: 'total · ' + R.nomeValor.toLowerCase() }] : [])];
  const porLinha = Math.min(kpis.length, Math.max(2, Math.floor(ncol / 2)));
  for (let i = 0; i < kpis.length; i += porLinha) {
    kpis.slice(i, i + porLinha).forEach((k, j) => {
      const c = 1 + j * 2;
      ws.mergeCells(lin, c, lin, c + 1); ws.mergeCells(lin + 1, c, lin + 1, c + 1);
      const cv = ws.getCell(lin, c), cr = ws.getCell(lin + 1, c);
      const num = RE_MOEDA.test(k.valor) ? moedaNum(k.valor) : null;
      cv.value = num != null ? num : k.valor; if (num != null) cv.numFmt = FMT_MOEDA;
      cv.font = { size: 14, bold: true, color: { argb: k.alerta ? 'FFB42318' : 'FF0C1D18' } };
      cr.value = k.rotulo.toUpperCase(); cr.font = { size: 8, color: { argb: 'FF5A6A77' } };
      [cv, cr].forEach(x => { x.fill = fill('#F2F7F5'); x.alignment = { vertical: 'middle', horizontal: 'left', indent: 1, wrapText: true }; });
      cv.border = { top: { style: 'thick', color: { argb: k.alerta ? 'FFB42318' : 'FF02654D' } } };
    });
    ws.getRow(lin).height = 24; ws.getRow(lin + 1).height = 18; lin += 3;
  }

  // tabela de dados
  const iniTab = lin;
  const cab = ws.getRow(lin); R.colunas.forEach((c, k) => { const x = cab.getCell(k + 1); x.value = c.nome.toUpperCase();
    x.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }; x.fill = fill(REL_COR.escuro); x.alignment = { vertical: 'middle', horizontal: c.tipo === 'moeda' ? 'right' : 'left', wrapText: true }; x.border = borda; });
  cab.height = 22; lin++;
  R.linhas.forEach((l, n) => {
    const row = ws.getRow(lin);
    l.forEach((v, k) => {
      const x = row.getCell(k + 1), t = R.colunas[k].tipo;
      if (t === 'moeda' && v) { x.value = moedaNum(v); x.numFmt = FMT_MOEDA; x.alignment = { horizontal: 'right' }; }
      else if (t === 'data' && RE_DATA.test(v)) { x.value = dataISOdeBR(v); x.numFmt = 'dd/mm/yyyy'; }
      else x.value = v;
      x.border = borda; x.font = { size: 10 };
      if (n % 2) x.fill = fill(REL_COR.zebra);
      if (t === 'texto') x.alignment = { wrapText: v.length > 40, vertical: 'top' };
    });
    lin++;
  });
  if (R.totais.some(t => t != null) && R.linhas.length) {
    const row = ws.getRow(lin);
    R.colunas.forEach((c, k) => { const x = row.getCell(k + 1);
      if (k === 0) x.value = `TOTAL · ${R.linhas.length} registro(s)`;
      else if (R.totais[k] != null) { const L = ws.getColumn(k + 1).letter; x.value = { formula: `SUBTOTAL(9,${L}${iniTab + 1}:${L}${lin - 1})`, result: R.totais[k] }; x.numFmt = FMT_MOEDA; x.alignment = { horizontal: 'right' }; }
      x.font = { bold: true, color: { argb: 'FF0C1D18' } }; x.fill = fill(REL_COR.claro); x.border = { top: { style: 'medium', color: { argb: 'FF02654D' } } }; });
    lin++;
  }
  if (R.linhas.length) { ws.autoFilter = { from: { row: iniTab, column: 1 }, to: { row: iniTab + R.linhas.length, column: R.colunas.length } };
                         ws.views = [{ showGridLines: false, state: 'frozen', ySplit: iniTab }]; }
  R.colunas.forEach((c, k) => { const larg = Math.max(c.nome.length + 2, ...R.linhas.slice(0, 400).map(l => (l[k] || '').length * (c.tipo === 'texto' ? 1 : 1.1)));
    ws.getColumn(k + 1).width = Math.min(c.tipo === 'texto' ? 55 : 18, Math.max(c.tipo === 'moeda' ? 15 : 10, larg)); });
  for (let c = R.colunas.length + 1; c <= ncol; c++) ws.getColumn(c).width = 14;

  // --- Aba de resumos
  if (R.resumos.length) {
    const rs = wb.addWorksheet('Resumo', { views: [{ showGridLines: false }] });
    rs.getCell('A1').value = `${nomeRel} — resumo`; rs.getCell('A1').font = { size: 14, bold: true, color: { argb: 'FF0C1D18' } };
    let r = 3;
    R.resumos.forEach(g => {
      rs.getCell(r, 1).value = 'POR ' + g.nome.toUpperCase(); rs.getCell(r, 1).font = { bold: true, color: { argb: 'FF02654D' } }; r++;
      ['Agrupamento', 'Qtde', ...(R.kV >= 0 ? [R.nomeValor] : []), '% do total'].forEach((h, k) => { const x = rs.getCell(r, k + 1); x.value = h.toUpperCase();
        x.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }; x.fill = fill(REL_COR.escuro); x.border = borda; });
      const ini = r + 1; r++;
      const tot = g.itens.reduce((s, i) => s + (R.kV >= 0 ? i.v : i.n), 0) || 1;
      g.itens.forEach((i, n) => {
        const vals = [i.g, i.n, ...(R.kV >= 0 ? [i.v] : []), (R.kV >= 0 ? i.v : i.n) / tot];
        vals.forEach((v, k) => { const x = rs.getCell(r, k + 1); x.value = v; x.border = borda; if (n % 2) x.fill = fill(REL_COR.zebra);
          if (R.kV >= 0 && k === 2) x.numFmt = FMT_MOEDA; if (k === vals.length - 1) x.numFmt = '0.0%'; });
        r++;
      });
      // barras de dados no valor
      const colV = R.kV >= 0 ? 'C' : 'B';
      rs.addConditionalFormatting({ ref: `${colV}${ini}:${colV}${r - 1}`, rules: [{ type: 'dataBar', cfvo: [{ type: 'min' }, { type: 'max' }], color: { argb: 'FF02654D' }, gradient: true }] });
      r += 2;
    });
    rs.getColumn(1).width = 42; rs.getColumn(2).width = 10; rs.getColumn(3).width = 18; rs.getColumn(4).width = 12;
  }

  const buf = await wb.xlsx.writeBuffer();
  baixarArquivo(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `${nomeRel.replace(/[\\/:*?"<>|]/g, '')} ${hojeISO()}.xlsx`);
}

// Botões em cima de cada tabela (substitui a versão simples)
function ferramentasExportacao(tela) {
  $$('.tabela-wrap', tela).forEach(w => {
    if (w.previousElementSibling?.classList.contains('exportar') || w.closest('.modal') || w.closest('.resumo-gestao')) return;
    const t = $('table', w); if (!t || $$('tbody tr', t).length === 0) return;
    const barra = document.createElement('div'); barra.className = 'exportar';
    barra.innerHTML = '<button type="button" class="btn peq" data-x="xls" title="Planilha com indicadores, filtros, totais e resumo">⬇ Excel</button><button type="button" class="btn peq" data-x="pdf" title="Relatório pronto para imprimir ou salvar em PDF">⬇ PDF</button>';
    barra.onclick = async e => { const b = e.target.closest('[data-x]'); if (!b) return;
      await ocupado(b, async () => { try { b.dataset.x === 'xls' ? await exportarExcel(t) : await exportarPDF(t); } catch (err) { falha(err); } }); };
    if (w.hasAttribute('data-rel-frota') && typeof relatorioPendenciasFrota === 'function') {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'btn peq'; b.textContent = '⬇ Pendências de documentação';
      b.title = 'Frotas com documentação ou informação principal pendente × frotas completas (PDF vertical ou horizontal, ou Excel)';
      b.onclick = e => { e.stopPropagation(); ocupado(b, async () => { try { await relatorioPendenciasFrota(); } catch (err) { falha(err); } }); };
      barra.prepend(b);
    }
    w.before(barra);
  });
  exportarTelaBarra(tela);
}

// ---------- Exportar a tela inteira (toda tela com título ganha PDF e Excel, mesmo sem tabela ou com tabela vazia) ----------
const EXP_TELA_FORA = /^#\/(menu|perfil|clima|config\/importar)(\?|$)|\/nov[oa](\?|$)/;
function exportarTelaBarra(tela) {
  if (EXP_TELA_FORA.test(location.hash) || $('.exp-tela', tela)) return;
  const h1 = $('h1', tela); if (!h1) return;
  const topo = $('.topo', tela);
  const ja = $$('button', topo || tela).some(b => /excel|pdf/i.test(b.innerText) && !b.closest('.exportar'));
  if (ja) return;   // a tela já tem os botões dela (painéis)
  const box = document.createElement('div'); box.className = 'exp-tela'; box.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap';
  box.innerHTML = '<button type="button" class="btn peq" data-xt="pdf" title="Relatório em PDF, em papel timbrado, com indicadores, filtros aplicados e tabelas">Relatório PDF</button><button type="button" class="btn peq" data-xt="xls" title="Planilha com indicadores, tabelas no formato de tabela do Excel e tabela dinâmica">Relatório Excel</button>';
  let acoes = topo && $('.acoes', topo); if (topo && !acoes) { acoes = document.createElement('div'); acoes.className = 'acoes'; topo.append(acoes); }
  if (acoes) acoes.append(box); else h1.after(box);
  box.onclick = e => { const b = e.target.closest('[data-xt]'); if (!b) return;
    ocupado(b, async () => { try { b.dataset.xt === 'pdf' ? await exportarTelaPDF(tela) : await exportarTelaExcel(tela); } catch (err) { falha(err); } }); };
}
// filtros visíveis da tela (período, situação...) — vão no cabeçalho do PDF e no Resumo do Excel
const telaFiltros = tela => $$('form.filtros input, form.filtros select, .filtros input, .filtros select', tela).filter(i => !i.hidden && i.type !== 'hidden' && i.type !== 'search' && (i.value || '').trim())
  .map(i => { const l = i.closest('label')?.childNodes[0]?.textContent?.trim() || i.getAttribute('aria-label') || i.name || '';
    const v = i.tagName === 'SELECT' ? i.options[i.selectedIndex]?.text : i.type === 'date' ? dataBR(i.value) : i.type === 'datetime-local' ? dataHoraBR(new Date(i.value).toISOString()) : i.type === 'checkbox' ? (i.checked ? 'sim' : '') : i.value;
    return v ? (l ? `${l}: ${v}` : v) : ''; }).filter(Boolean);
const telaNome = tela => ($('h1', tela)?.innerText.trim() || 'Relatório').replace(/[\\/:*?"<>|]/g, '-');
async function _exportarTelaPDFV1(tela) {
  if (!window.html2canvas) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  const cv = await html2canvas(tela, { scale: 2, useCORS: true, backgroundColor: '#FFFFFF', logging: false, windowWidth: 1400,
    onclone: d => { const t = d.getElementById('tela'); if (!t) return; t.style.width = '1300px';
      t.querySelectorAll('.exportar,.exp-tela,.acoes,.filtros button,.btn-voltar,[data-fechar]').forEach(x => x.remove()); } });
  const pdf = new jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }), W = 210, H = 297, m = 10, cab = 16;
  const fil = telaFiltros(tela), quando = `Gerado em ${dataHoraBR(new Date().toISOString())} por ${estado.usuario?.nome || ''}`;
  const pxPorMm = cv.width / (W - 2 * m), fatia = Math.floor((H - 2 * m - cab) * pxPorMm);
  for (let y = 0, p = 0; y < cv.height; y += fatia, p++) {
    if (p) pdf.addPage(); pdf.setFontSize(9); pdf.setTextColor(90); pdf.text(`${$('h1', tela)?.innerText.trim() || ''} · ${quando}`, m, m + 3);
    if (fil.length) pdf.text(pdf.splitTextToSize('Filtros / período: ' + fil.join(' · '), W - 2 * m)[0], m, m + 8);
    pdf.text(`Página ${p + 1}`, W - m, H - 5, { align: 'right' });
    const c = document.createElement('canvas'); c.width = cv.width; c.height = Math.min(fatia, cv.height - y); c.getContext('2d').drawImage(cv, 0, -y);
    pdf.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', m, m + cab, W - 2 * m, c.height / pxPorMm); }
  pdf.save(`${telaNome(tela)} ${hojeISO()}.pdf`);
}
async function _exportarTelaExcelV1(tela) {
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const wb = XLSX.utils.book_new(), usados = new Set(), nomeAba = n => { let b = (n || 'Tabela').replace(/[\\/?*[\]:]/g, ' ').slice(0, 28).trim() || 'Tabela', x = b, i = 2; while (usados.has(x)) x = `${b} ${i++}`; usados.add(x); return x; };
  const res = [[$('h1', tela)?.innerText.trim() || 'Relatório'], [`Gerado em ${dataHoraBR(new Date().toISOString())} por ${estado.usuario?.nome || ''}`], ...telaFiltros(tela).map(f => [f]), []];
  $$('.cartao, .pl-c, .card, .kpi', tela).filter(c => !$('table', c) && !c.closest('.modal')).forEach(c => {
    const tit = $('h2, h3, h4', c)?.innerText.trim() || '', txt = c.innerText.replace(tit, '').split('\n').map(x => x.trim()).filter(Boolean).join(' · ');
    if (tit || txt) res.push([tit, txt]); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(res), nomeAba('Resumo'));
  $$('table', tela).filter(t => !t.closest('.modal')).forEach(t => { const tit = t.closest('.cartao, .pl-c')?.querySelector('h2, h3')?.innerText.trim();
    const c = t.cloneNode(true); c.querySelectorAll('button, .exportar').forEach(x => x.remove());
    // caixas de marcar viram "Sim"/"Não" (o clone não guarda o que está marcado na tela)
    const cbO = $$('input[type=checkbox]', t), cbC = $$('input[type=checkbox]', c);
    cbC.forEach((x, i) => { const cel = x.closest('td, th'); if (!cel) return; const col = cel.cellIndex; cel.textContent = cbO[i]?.checked ? 'Sim' : 'Não';
      const th = c.tHead?.rows[0]?.cells[col]; if (th && cel.tagName === 'TD' && !th.textContent.trim()) th.textContent = 'Marcado'; });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.table_to_sheet(c, { raw: true }), nomeAba(tit)); });
  XLSX.writeFile(wb, `${telaNome(tela)} ${hojeISO()}.xlsx`);
}


// =====================================================================================
// Relatórios v2 (Excel e PDF) — conteúdo da tela em dados, não captura de imagem.
// Excel: números, valores, percentuais e datas gravados como número (permitem cálculo);
// cada tabela no formato de tabela do Excel (filtro, linha de total) e uma tabela dinâmica
// ligada à tabela, atualizada ao abrir o arquivo e ao acrescentar ou remover linhas.
// =====================================================================================
const RE_NUM_BR = /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
const RE_PCT = /^-?[\d.]+(,\d+)?\s?%$/;
const RE_DATAHORA = /^\d{2}\/\d{2}\/\d{4},?\s\d{2}:\d{2}(:\d{2})?$/;
const REL_FMT = { moeda: '"R$" #,##0.00;[Red]-"R$" #,##0.00', pct: '0.0%', dec: '#,##0.00', int: '#,##0', data: 'dd/mm/yyyy', datahora: 'dd/mm/yyyy hh:mm' };
const REL_TEXTO_FIXO = /fatura|^n[ºo°.]|n[úu]mero|c[óo]digo|cpf|cnpj|placa|telefone|celular|cep|documento|chave|nota|matr[íi]cula|renavam|chassi|^id$/i;
function relTipar(v) {
  if (typeof v === 'number') return { v, t: Number.isInteger(v) ? 'int' : 'dec' };
  if (v instanceof Date) return { v, t: 'data' };
  const s = String(v ?? '').replace(/\u00a0/g, ' ').trim();
  if (!s || s === '—' || s === '-') return { v: null, t: 'vazio' };
  if (RE_MOEDA.test(s.replace(/\s/g, ''))) return { v: moedaNum(s), t: 'moeda' };
  if (RE_PCT.test(s)) { const n = Number(s.replace(/[%\s.]/g, '').replace(',', '.')); if (!isNaN(n)) return { v: n / 100, t: 'pct' }; }
  if (RE_DATA.test(s)) { const [d, m, a] = s.split('/').map(Number); return { v: new Date(Date.UTC(a, m - 1, d)), t: 'data' }; }
  if (RE_DATAHORA.test(s)) { const [dt, hr] = s.replace(',', '').split(/\s+/); const [d, m, a] = dt.split('/').map(Number); const [h, mi, se] = hr.split(':').map(Number); return { v: new Date(Date.UTC(a, m - 1, d, h, mi, se || 0)), t: 'datahora' }; }
  if (RE_NUM_BR.test(s) && !(/^0\d/.test(s) && !s.includes(','))) { const n = Number(s.replace(/\./g, '').replace(',', '.')); if (!isNaN(n)) return { v: n, t: s.includes(',') ? 'dec' : 'int' }; }
  return { v: s, t: 'texto' };
}
// define o tipo de cada coluna (80% dos valores do mesmo tipo) e converte as células
function relTiparTabela(T0) {
  // linhas de total/subtotal da tela não entram na tabela do Excel (a tabela tem a própria linha de total)
  const T = { ...T0, linhas: (T0.linhas || []).filter(l => !/^(total|subtotal)\b/i.test(String(l[0] ?? '').trim())) };
  const usados = new Set();
  const cols = T.colunas.map((c, k) => {
    let nome = String(c.nome || '').replace(/\s+/g, ' ').trim() || `Coluna ${k + 1}`, x = nome, i = 2; while (usados.has(x.toLowerCase())) x = `${nome} ${i++}`; usados.add(x.toLowerCase());
    if (c.fixo) return { nome: x, tipo: c.tipo };
    let tipo = 'texto';
    if (!REL_TEXTO_FIXO.test(nome)) {
      const tp = T.linhas.map(l => relTipar(l[k])).filter(y => y.t !== 'vazio'), cont = {};
      tp.forEach(y => { cont[y.t] = (cont[y.t] || 0) + 1; });
      if (cont.int && cont.dec) { cont.dec += cont.int; delete cont.int; }
      if (cont.data && cont.datahora) { cont.datahora += cont.data; delete cont.data; }
      const top = Object.entries(cont).sort((a, b) => b[1] - a[1])[0];
      if (top && top[0] !== 'texto' && top[1] / tp.length >= 0.8) tipo = top[0];
    }
    return { nome: x, tipo };
  });
  const linhas = T.linhas.map(l => cols.map((c, k) => {
    const v = l[k];
    if (c.tipo === 'texto') return v == null || v === '' ? '—' : String(v);
    const y = relTipar(v);
    if (y.t === 'vazio') return null;
    const ok = y.t === c.tipo || (c.tipo === 'dec' && y.t === 'int') || (c.tipo === 'moeda' && (y.t === 'int' || y.t === 'dec')) || (c.tipo === 'datahora' && y.t === 'data');
    return ok ? y.v : String(v);
  }));
  return { nome: T.nome, cols, linhas };
}
async function relBibliotecaExcel() {
  if (window.__XLSP) return window.__XLSP;
  const temPivo = () => { try { return !!window.ExcelJS && typeof new ExcelJS.Workbook().addWorksheet('x').addPivotTable === 'function'; } catch { return false; } };
  try { await carregarScript('https://cdn.jsdelivr.net/npm/exceljs@4.4.1-prerelease.0/dist/exceljs.min.js'); } catch { /* sem tabela dinâmica */ }
  if (!temPivo()) await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js');
  window.__XLSP = window.ExcelJS; window.__XLSP.__pivo = temPivo();
  return window.__XLSP;
}
// escolhe uma tabela dinâmica quando a tela não define uma: agrupa por uma coluna de texto (linhas) e outra (colunas) e soma um valor
function relDinamicaAuto(tabs) {
  let best = null;
  tabs.forEach(T => {
    const n = T.linhas.length; if (n < 4) return;
    const kv = T.cols.findIndex(c => c.tipo === 'moeda'); if (kv < 0) return;
    const cand = T.cols.map((c, k) => ({ c, d: new Set(T.linhas.map(r => r[k])).size }))
      .filter(x => x.c.tipo === 'texto' && x.d >= 2 && x.d < n && x.d <= 40 && !/descri|observa|motivo|hist[óo]rico/i.test(x.c.nome));
    if (cand.length < 2) return;
    const col = [...cand].sort((a, b) => a.d - b.d).find(x => x.d <= 12), row = [...cand].sort((a, b) => b.d - a.d).find(x => x !== col);
    if (!col || !row) return;
    if (!best || n > best.n) best = { tabela: T.nome, linhas: row.c.nome, colunas: col.c.nome, valor: T.cols[kv].nome, n };
  });
  return best;
}
// R = { nome, subtitulo, filtros: [], kpis: [{ valor, rotulo }], tabelas: [{ nome, colunas: [{ nome, tipo?, fixo? }], linhas: [[]] }], dinamica?: { tabela, linhas, colunas, valor } }
async function relExcel(R) {
  const X = await relBibliotecaExcel();
  const ctx = await contextoDocumento(null).catch(() => ({ empresa: {} })), emp = ctx.empresa || {};
  const wb = new X.Workbook(); wb.creator = estado.usuario?.nome || ''; wb.created = new Date();
  const verde = 'FF02654D', cinza = 'FF5A6A77';
  // --- Resumo (identificação, filtros, indicadores e conteúdo)
  const rs = wb.addWorksheet('Resumo', { views: [{ showGridLines: false }] });
  rs.getColumn(1).width = 46; rs.getColumn(2).width = 22; rs.getColumn(3).width = 40;
  try { const b = await (await fetch('logo.png')).arrayBuffer(); rs.addImage(wb.addImage({ buffer: b, extension: 'png' }), { tl: { col: 0.1, row: 0.2 }, ext: { width: 150, height: 44 } }); } catch { /* sem logo */ }
  rs.getRow(1).height = 22; rs.getRow(2).height = 18; rs.getRow(3).height = 14;
  rs.getCell('A5').value = R.nome; rs.getCell('A5').font = { size: 15, bold: true, color: { argb: 'FF0C1D18' } };
  rs.getCell('A6').value = [emp.razao_social || emp.nome_fantasia || 'Verbo Logística', emp.cnpj && 'CNPJ ' + emp.cnpj].filter(Boolean).join(' · '); rs.getCell('A6').font = { size: 10, color: { argb: cinza } };
  rs.getCell('A7').value = `Gerado em ${dataHoraBR(new Date().toISOString())} por ${estado.usuario?.nome || ''}${R.subtitulo ? ' · ' + R.subtitulo : ''}`; rs.getCell('A7').font = { size: 9, italic: true, color: { argb: cinza } };
  rs.getCell('A8').value = R.filtros?.length ? 'Filtros aplicados: ' + R.filtros.join(' · ') : 'Sem filtros aplicados'; rs.getCell('A8').font = { size: 9, bold: true, color: { argb: verde } };
  let lin = 10;
  if (R.kpis?.length) {
    ['Indicador', 'Valor'].forEach((h, k) => { const c = rs.getCell(lin, k + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: verde } }; });
    lin++;
    R.kpis.forEach(k => { const y = relTipar(k.valor); rs.getCell(lin, 1).value = k.rotulo;
      const c = rs.getCell(lin, 2); c.value = y.t === 'vazio' ? '—' : y.v; if (REL_FMT[y.t]) c.numFmt = REL_FMT[y.t]; c.alignment = { horizontal: 'right' };
      if (k.alerta) c.font = { bold: true, color: { argb: 'FFB42318' } };
      [1, 2].forEach(i => { rs.getCell(lin, i).border = { bottom: { style: 'thin', color: { argb: 'FFD7DFE5' } } }; }); lin++; });
    lin++;
  }
  // --- uma planilha por tabela, no formato de tabela do Excel
  const usadasAba = new Set(['resumo']), usadasTab = new Set();
  const nomeAba = n => { let b = String(n || 'Tabela').replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim(); if (b.length > 31) { b = b.slice(0, 32).replace(/\s+\S*$/, ''); while (/\s(da|de|do|das|dos|e|a|o|em|–|-|·)$/i.test(b)) b = b.replace(/\s+\S+$/, ''); } b = b || 'Tabela'; let x = b, i = 2; while (usadasAba.has(x.toLowerCase())) x = `${b.slice(0, 25)} ${i++}`; usadasAba.add(x.toLowerCase()); return x; };
  const nomeTab = n => { let b = 'T_' + (String(n || 'Tabela').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'Tabela'), x = b, i = 2; while (usadasTab.has(x)) x = `${b}_${i++}`; usadasTab.add(x); return x; };
  const tabs = (R.tabelas || []).filter(T => T.colunas?.length).map(relTiparTabela);
  const D = R.dinamica || relDinamicaAuto(tabs);
  const conteudo = [];
  tabs.forEach(T => {
    const aba = nomeAba(T.nome), tnome = nomeTab(T.nome), fonte = D && D.tabela === T.nome;
    const ws = wb.addWorksheet(aba, { views: [{ state: 'frozen', ySplit: 1 }] });
    const somar = c => ['moeda', 'int', 'dec'].includes(c.tipo) && !/^(ano|m[êe]s|semana|dia)$/i.test(c.nome);
    const tot = !fonte && T.linhas.length > 1 && T.cols.some(somar);
    ws.addTable({ name: tnome, ref: 'A1', headerRow: true, totalsRow: tot, style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: T.cols.map((c, k) => ({ name: c.nome, filterButton: true, ...(tot ? (k === 0 && !somar(c) ? { totalsRowLabel: 'Total' } : somar(c) ? { totalsRowFunction: 'sum' } : {}) : {}) })),
      rows: T.linhas.length ? T.linhas : [T.cols.map(() => null)] });
    T.cols.forEach((c, k) => { const col = ws.getColumn(k + 1); if (REL_FMT[c.tipo]) col.numFmt = REL_FMT[c.tipo];
      const larg = Math.max(c.nome.length + 4, ...T.linhas.slice(0, 300).map(l => l[k] instanceof Date ? 11 : typeof l[k] === 'number' ? 14 : String(l[k] ?? '').length + 1));
      col.width = Math.min(c.tipo === 'texto' ? 50 : 18, Math.max(c.tipo === 'moeda' ? 15 : 10, larg)); });
    T.ws = ws; T.tnome = tnome; conteudo.push([aba, `${T.linhas.length} ${T.linhas.length === 1 ? 'linha' : 'linhas'}`]);
  });
  // --- tabela dinâmica (uma por arquivo), ligada à tabela de origem
  let pivo = null;
  if (D && X.__pivo) {
    const T = tabs.find(t => t.nome === D.tabela);
    if (T && T.linhas.length) {
      const pv = wb.addWorksheet(nomeAba('Tabela dinâmica'));
      try { pv.addPivotTable({ sourceSheet: T.ws, rows: [D.linhas], columns: [D.colunas], values: [D.valor], metric: 'sum' }); pivo = T.tnome;
        conteudo.push([pv.name, `Soma de ${D.valor} por ${D.linhas} e ${D.colunas}, com base na planilha ${T.ws.name}`]);
      } catch (e) { wb.removeWorksheet(pv.id); }
    }
  }
  if (conteudo.length) {
    ['Planilha', 'Conteúdo'].forEach((h, k) => { const c = rs.getCell(lin, k + 1); c.value = h; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: verde } }; });
    lin++; conteudo.forEach(([a, d]) => { rs.getCell(lin, 1).value = a; rs.getCell(lin, 2).value = d; lin++; });
    if (pivo) { lin++; rs.getCell(lin, 1).value = 'A tabela dinâmica é atualizada ao abrir o arquivo. Após incluir ou excluir linhas na tabela de origem, utilize Dados › Atualizar tudo.'; rs.getCell(lin, 1).font = { size: 9, italic: true, color: { argb: cinza } }; }
  }
  let buf = await wb.xlsx.writeBuffer();
  if (pivo) {   // a tabela dinâmica passa a usar a tabela do Excel como origem (acompanha inclusões e exclusões de linhas)
    try { await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const z = await JSZip.loadAsync(buf), arq = Object.keys(z.files).find(f => /pivotCacheDefinition\d*\.xml$/.test(f));
      if (arq) { const x = await z.file(arq).async('string'); z.file(arq, x.replace(/<worksheetSource[^>]*\/>/, `<worksheetSource name="${pivo}"/>`)); buf = await z.generateAsync({ type: 'arraybuffer' }); }
    } catch { /* mantém a origem por intervalo */ }
  }
  baixarArquivo(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${R.nome.replace(/[\\/:*?"<>|]/g, '-')} ${hojeISO()}.xlsx`);
}
// Excel de uma tabela (botão "Excel" em cima da tabela)
async function exportarExcel(table) {
  const tela = table.closest('#tela') || document, C = coletarRelatorio(tela, table);
  const nome = C.secao ? `${C.titulo} — ${C.secao}` : C.titulo;
  await relExcel({ nome, subtitulo: C.subtitulo, filtros: C.filtros, kpis: C.kpis, tabelas: [{ nome: C.secao || C.titulo, colunas: C.colunas, linhas: C.linhas }] });
}
// tabelas visíveis da tela, já lidas (sem botões e sem colunas vazias)
function relTabelasTela(tela) {
  return $$('table', tela).filter(t => !t.closest('.modal') && !t.closest('[hidden]') && $$('tbody tr', t).length).map(t => {
    const C = coletarRelatorio(tela, t), nome = t.closest('.cartao, .pl-c')?.querySelector('h2, h3')?.innerText.trim() || C.titulo;
    return { nome, colunas: C.colunas, linhas: C.linhas, totais: C.totais };
  });
}
function relCabecalhoTela(tela) {
  const C = coletarRelatorio(tela, document.createElement('table'));
  return { nome: ($('h1', tela)?.innerText.trim() || 'Relatório') + (($('.abas a.ativa', tela)?.innerText || '').trim() ? ' — ' + $('.abas a.ativa', tela).innerText.trim() : ''),
           subtitulo: C.subtitulo, filtros: telaFiltros(tela), kpis: C.kpis };
}
async function exportarTelaExcel(tela) {
  const H = relCabecalhoTela(tela), extra = $('.topo', tela)?.__relDados;
  await relExcel({ ...H, tabelas: [...relTabelasTela(tela), ...(extra?.tabelas || [])], dinamica: extra?.dinamica });
}
// PDF da tela: papel timbrado, indicadores, filtros e cada tabela da tela em formato de relatório
async function exportarTelaPDF(tela) {
  const H = relCabecalhoTela(tela), tabs = relTabelasTela(tela);
  const es = await empresasL().catch(() => []); const E = es[0] || {};
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const IMG = await imagensTimbrado(true);
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape' });
  const W = 297, ML = 20, MR = W - 20, TOPO = 40, BASE = 182;
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const C = { texto: [37, 46, 53], cinza: [107, 115, 120], ouro: hex(REL_COR.ouro), verde: hex(REL_COR.verde), escuro: hex(REL_COR.escuro), claro: hex(REL_COR.claro), borda: hex(REL_COR.borda), zebra: hex(REL_COR.zebra) };
  const desenhadas = new Set();
  const moldura = () => { const pg = doc.getCurrentPageInfo().pageNumber; if (desenhadas.has(pg)) return; desenhadas.add(pg); molduraTimbrado(doc, E, IMG); };
  moldura();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...C.ouro);
  const rot = 'RELATÓRIO GERENCIAL'; let px = MR - [...rot].reduce((w, ch) => w + doc.getTextWidth(ch) + 1.5, 0) + 1.5;
  for (const ch of rot) { doc.text(ch, px, 36); px += doc.getTextWidth(ch) + 1.5; }
  let y = 44;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.setTextColor(...C.texto);
  const tl = doc.splitTextToSize(H.nome, 180); doc.text(tl, ML, y); y += tl.length * 6;
  if (H.subtitulo) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...C.cinza); const sl = doc.splitTextToSize(H.subtitulo, 180); doc.text(sl, ML, y); y += sl.length * 4.2; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...C.cinza);
  doc.text(`Gerado em ${dataHoraBR(new Date().toISOString())}`, MR, 44, { align: 'right' }); doc.text(`por ${estado.usuario?.nome || ''}`, MR, 48, { align: 'right' });
  y += 1;
  const fl = doc.splitTextToSize(H.filtros.length ? 'Filtros aplicados: ' + H.filtros.join(' · ') : 'Sem filtros aplicados', MR - ML);
  doc.setFontSize(8); doc.text(fl, ML, y); y += fl.length * 3.8 + 3;
  doc.setDrawColor(...C.borda); doc.setLineWidth(0.2); doc.line(ML, y - 1.5, MR, y - 1.5); y += 2;
  if (H.kpis.length) {
    const porLinha = Math.min(6, H.kpis.length), gap = 4, kw = (MR - ML - gap * (porLinha - 1)) / porLinha, kh = 15;
    H.kpis.forEach((k, i) => {
      const col = i % porLinha; if (i && !col) y += kh + gap;
      const x = ML + col * (kw + gap);
      doc.setFillColor(255, 255, 255); doc.setDrawColor(...C.borda); doc.setLineWidth(0.2); doc.roundedRect(x, y, kw, kh, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...(k.alerta ? [180, 35, 24] : C.escuro));
      doc.text(doc.splitTextToSize(k.valor, kw - 6)[0], x + 3, y + 7);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...C.cinza);
      doc.text(doc.splitTextToSize(k.rotulo, kw - 6)[0], x + 3, y + 11.8);
    });
    y += kh + 7;
  }
  tabs.forEach(T => {
    if (y > BASE - 25) { doc.addPage(); moldura(); y = TOPO + 4; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...C.verde);
    doc.text(T.nome.toUpperCase(), ML, y); y += 2.5;
    const colSt = {}; T.colunas.forEach((c, k) => { colSt[k] = c.tipo === 'moeda' ? { halign: 'right', cellWidth: 'wrap' } : c.tipo === 'data' ? { cellWidth: 'wrap' } : {}; });
    const temTot = T.linhas.length > 1 && T.totais.some(t => t != null) && !T.linhas.some(l => /^total/i.test(l[0] || ''));
    doc.autoTable({ startY: y, margin: { left: ML, right: W - MR, top: TOPO, bottom: 210 - BASE },
      head: [T.colunas.map(c => c.nome)], body: T.linhas,
      foot: temTot ? [T.colunas.map((c, k) => k === 0 ? 'Total' : T.totais[k] != null ? brl(T.totais[k]) : '')] : undefined,
      showFoot: 'lastPage', theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.8, textColor: C.texto, lineColor: [230, 236, 234], lineWidth: { bottom: 0.15 }, cellPadding: 1.8, valign: 'top' },
      headStyles: { fillColor: C.escuro, textColor: 255, fontStyle: 'bold', fontSize: 7.2, lineWidth: 0 },
      footStyles: { fillColor: C.claro, textColor: C.escuro, fontStyle: 'bold', lineWidth: { top: 0.4 }, lineColor: C.verde },
      alternateRowStyles: { fillColor: C.zebra }, columnStyles: colSt,
      didParseCell: d => { if (d.section !== 'body' && T.colunas[d.column.index]?.tipo === 'moeda') d.cell.styles.halign = 'right';
        if (d.section === 'body' && /^(total|subtotal)/i.test(String(d.row.raw?.[0] || ''))) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = C.claro; } },
      willDrawPage: moldura });
    y = doc.lastAutoTable.finalY + 8;
  });
  if (!tabs.length && !H.kpis.length) { doc.setFontSize(9); doc.setTextColor(...C.cinza); doc.text('Não há dados para os filtros aplicados.', ML, y); }
  paginarTimbrado(doc, true);
  doc.save(`${H.nome.replace(/[\\/:*?"<>|]/g, '-')} ${hojeISO()}.pdf`);
}
