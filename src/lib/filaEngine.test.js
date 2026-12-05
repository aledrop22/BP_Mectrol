import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ordenarFilaBPs,
  calcularPosicaoNaFila,
  obterStatusMonitoramentoManutencao,
  mesclarVendedorPorFerias,
  agruparDashboardVisual,
  obterEtapaMacroBP,
  calcularResumoSeisEtapas,
  avancarEtapaFluxoBP,
  obterEquipeFilial,
  calcularResumoOlharClinicoNextBP,
  encerrarAtividadeEspelhoNextBP,
} from './filaEngine.js';
import {
  DADOS_INICIAIS,
  FILIAIS_DB_INICIAL,
  EQUIPE_DEPTO_PROJETO,
  COLUNA_A_ATIVIDADES,
  COLUNA_B_TIPOS_DESENHO,
  COLUNA_D_PROCESSOS,
} from '../data/dados.js';
import { PALETAS_TEMAS, obterVariaveisTema } from '../data/temas.js';
import {
  filtrarBPsPorPeriodoOuCalendario,
  calcularComparativoDatas,
  gerarPlanilhaExcelXLS,
  gerarRelatorioPDFBinario,
} from './comparativoExportEngine.js';
import { DATA_REFERENCIA_PADRAO } from './dataReferencia.js';

test('calcularPosicaoNaFila retorna 1º da fila quando não há ninguém na frente na prioridade', () => {
  const filaVazia = [];
  const res = calcularPosicaoNaFila(filaVazia, '99999', 'ALTA');
  assert.equal(res.pessoasNaFrenteNaFaixa, 0);
  assert.equal(res.posicaoNaFaixa, 1);
  assert.ok(res.mensagemPrincipal.includes('1º da fila'));
});

test('calcularPosicaoNaFila reproduz o cenário de prioridade Alta e Baixa', () => {
  const resAlta = calcularPosicaoNaFila(DADOS_INICIAIS, '54680', 'ALTA');
  assert.ok(resAlta.pessoasNaFrenteNaFaixa >= 5);
  assert.ok(resAlta.posicaoNaFaixa >= 6);
  assert.ok(resAlta.mensagemPrincipal.includes('solicitações na frente'));

  const resBaixa = calcularPosicaoNaFila(DADOS_INICIAIS, '54680', 'BAIXA');
  assert.ok(resBaixa.pessoasNaFrenteNaFaixa >= 2);
});

test('monitoramento do histórico da manutenção diferencia 6ª->7ª etapa, laudo difuso iniciado e laudo final concluído', () => {
  const concluido = DADOS_INICIAIS.find((b) => b.bp === '53193');
  const iniciado = DADOS_INICIAIS.find((b) => b.bp === '54680');
  const paradoEtapa6 = DADOS_INICIAIS.find((b) => b.bp === '54538');

  assert.equal(obterStatusMonitoramentoManutencao(concluido).codigo, 'FINALIZADO');
  assert.equal(obterStatusMonitoramentoManutencao(iniciado).codigo, 'INICIADO');
  assert.equal(obterStatusMonitoramentoManutencao(paradoEtapa6).codigo, 'AGUARDANDO_ETAPA_6');
});

test('mesclarVendedorPorFerias transfere BPs do vendedor titular para o substituto dentro da filial', () => {
  const mesclado = mesclarVendedorPorFerias(
    DADOS_INICIAIS,
    '03.04',
    'Vanessa Santos',
    'Rafael Oliveira'
  );
  const bpCampinas = mesclado.find((b) => b.bp === '53193');
  assert.equal(bpCampinas.vendedor, 'Rafael Oliveira');
  assert.equal(bpCampinas.vendedorOriginal, 'Vanessa Santos');
});

test('todos os BPs possuem quantidade, motivo de recebimento e 10 filiais vinculadas com supervisor e assistente', () => {
  for (const item of DADOS_INICIAIS) {
    assert.ok(item.quantidade >= 1);
    assert.ok(item.motivoRecebimento.length > 0);
    const eq = obterEquipeFilial(item.filial, FILIAIS_DB_INICIAL);
    assert.ok(eq.coordenador.length > 0);
    assert.ok(eq.assistente.length > 0);
  }
  assert.equal(FILIAIS_DB_INICIAL.length, 10);
});

test('3 modelos de tema possuem 2 temas dark (Dark 1, Dark 2) e 1 tema white (White 1)', () => {
  assert.equal(PALETAS_TEMAS.length, 3);
  const darkCount = PALETAS_TEMAS.filter((p) => p.modoPadrao === 'dark').length;
  const lightCount = PALETAS_TEMAS.filter((p) => p.modoPadrao === 'light').length;
  assert.equal(darkCount, 2);
  assert.equal(lightCount, 1);
});

test('calcularResumoSeisEtapas contabiliza corretamente as 6 etapas, fusos totais e acompanhamento das 10 filiais', () => {
  const resumo = calcularResumoSeisEtapas(DADOS_INICIAIS, FILIAIS_DB_INICIAL);
  assert.equal(resumo.totalBps, DADOS_INICIAIS.length);
  assert.ok(resumo.totalFusos > resumo.totalBps);
  assert.ok(resumo.etapas.PRE_BP.bps >= 1);
  assert.ok(resumo.etapas.AGUARDANDO_LAUDO.bps >= 1);
  assert.ok(resumo.etapas.FILA_CROQUI.bps >= 1);
  assert.ok(resumo.etapas.FILA_DESENHO_FINAL.bps >= 1);
  assert.ok(resumo.etapas.EM_MANUTENCAO.bps >= 1);
  assert.ok(resumo.etapas.CONCLUIDO.bps >= 1);
  assert.equal(resumo.porFilial.length, 10);

  const atualizado = avancarEtapaFluxoBP(DADOS_INICIAIS, '53193', 'FILA_DESENHO_FINAL');
  const bp53193 = atualizado.find((b) => b.bp === '53193');
  assert.equal(obterEtapaMacroBP(bp53193), 'FILA_DESENHO_FINAL');
});

test('filtrarBPsPorPeriodoOuCalendario e calcularComparativoDatas funcionam desde 01/01/2026 e geram Excel/PDF válidos', () => {
  const porCalendarioAno = filtrarBPsPorPeriodoOuCalendario(DADOS_INICIAIS, {
    filtroPeriodo: 'CALENDARIO',
    dataInicio: '2026-01-01',
    dataFim: DATA_REFERENCIA_PADRAO,
    incluirHistorico2026: true,
  });
  assert.ok(porCalendarioAno.length >= DADOS_INICIAIS.length);

  const compMes = calcularComparativoDatas(DADOS_INICIAIS, FILIAIS_DB_INICIAL, {
    modoComparativo: 'MES_A_MES',
    mesA: '2026-01',
    mesB: '2026-11',
  });
  assert.ok(compMes.pontoA.totalBps >= 1);
  assert.ok(compMes.pontoB.totalBps >= 1);
  assert.equal(compMes.serieMensal2026.length, 11);

  const resumo = calcularResumoSeisEtapas(porCalendarioAno, FILIAIS_DB_INICIAL);
  const xls = gerarPlanilhaExcelXLS({
    bps: porCalendarioAno,
    resumoFluxo: resumo,
    comparativo: compMes,
    periodoLabel: 'Calendário: 01/01/2026 a 18/11/2026',
    observacoesAnalise: 'Análise consolidada 2026',
    filiaisDb: FILIAIS_DB_INICIAL,
  });
  assert.ok(xls.includes('MECTROL BP'));
  assert.ok(xls.includes('Análise consolidada 2026'));

  const pdfBytes = gerarRelatorioPDFBinario({
    bps: porCalendarioAno,
    resumoFluxo: resumo,
    comparativo: compMes,
    periodoLabel: 'Calendário: 01/01/2026 a 18/11/2026',
    observacoesAnalise: 'Análise consolidada 2026',
    filiaisDb: FILIAIS_DB_INICIAL,
  });
  assert.ok(pdfBytes instanceof Uint8Array);
  assert.ok(pdfBytes.length > 500);
});

test('calcularResumoOlharClinicoNextBP valida sincronização, segmentação por prioridade (Alta -> Média -> Baixa) e equipe Alexandre C., João Pavani e Willian Sabino', () => {
  assert.equal(EQUIPE_DEPTO_PROJETO.length, 3);
  const nomes = EQUIPE_DEPTO_PROJETO.map((e) => e.nome);
  assert.deepEqual(nomes, ['Alexandre C.', 'João Pavani', 'Willian Sabino']);

  const sync = calcularResumoOlharClinicoNextBP(DADOS_INICIAIS, 'SINCRONIZADA');
  assert.ok(sync.totalBpsAtivos >= 15);
  assert.ok(sync.qtdConta1Total >= 10);
  assert.ok(sync.qtdConta2Croqui >= 3);
  assert.equal(sync.totalBpsAtivos, sync.qtdConta1Total + sync.qtdConta2Croqui);
  assert.equal(sync.porTipoDesenho.length, COLUNA_B_TIPOS_DESENHO.length);
  assert.equal(sync.porProcesso.length, COLUNA_D_PROCESSOS.length);
  assert.equal(sync.porAtividade.length, COLUNA_A_ATIVIDADES.length);

  // Verifica ordem da maior para a menor prioridade: ALTA -> MEDIA -> BAIXA e lista de itens por prioridade
  assert.deepEqual(
    sync.porPrioridade.map((p) => p.prioridade),
    ['ALTA', 'MEDIA', 'BAIXA']
  );
  for (const prioObj of sync.porPrioridade) {
    assert.ok(prioObj.bps >= 1);
    assert.ok(prioObj.pecas >= prioObj.bps);
    assert.equal(prioObj.itens.length, prioObj.bps);
  }

  for (const membro of sync.equipeProjeto) {
    assert.ok(membro.bps >= 1, `${membro.nome} deve ter BPs ativos atribuídos`);
  }

  // Quando encerra uma atividade no Next BP, ela sai da fila ativa do espelho
  const aposEncerrar = encerrarAtividadeEspelhoNextBP(DADOS_INICIAIS, '53193');
  const syncApos = calcularResumoOlharClinicoNextBP(aposEncerrar, 'SINCRONIZADA');
  assert.equal(syncApos.totalBpsAtivos, sync.totalBpsAtivos - 1);
});

test('calcularAnaliticoSeteDiasEPrazos calcula calendário de 7 dias por prioridade (Alta, Média, Baixa), cruzamento BPs x Fusos, gráfico de pizza e matriz de decisão por prazo', async () => {
  const { calcularAnaliticoSeteDiasEPrazos, classificarJanelaPrazoBP } = await import('./filaEngine.js');
  const analitico = calcularAnaliticoSeteDiasEPrazos(DADOS_INICIAIS, DATA_REFERENCIA_PADRAO);

  // 7 dias no calendário terminando na referência única do sistema
  assert.equal(analitico.diasSeteDias.length, 7);
  assert.equal(analitico.fim7DiasIso, DATA_REFERENCIA_PADRAO);
  assert.ok(analitico.totalBps7Dias >= 0);
  assert.ok(analitico.totalFusos7Dias >= analitico.totalBps7Dias);
  assert.equal(
    analitico.totalBps7Dias,
    analitico.alta7DiasBps + analitico.media7DiasBps + analitico.baixa7DiasBps
  );

  // Cruzamento BPs x Fusos
  assert.equal(analitico.cruzamentoBpsFusos.porPrioridade.length, 3);
  assert.equal(analitico.cruzamentoBpsFusos.porEtapa.length, 6);
  for (const p of analitico.cruzamentoBpsFusos.porPrioridade) {
    assert.ok(p.bps >= 1);
    assert.ok(p.fusos >= p.bps);
    assert.ok(p.mediaFusosPorBp >= 1);
  }

  // Gráfico de pizza e radar de tomada de decisão por prazo
  assert.equal(analitico.pizzaDados.PRIORIDADE.length, 3);
  assert.equal(analitico.pizzaDados.PRAZO_SLA.length, 4);
  assert.equal(analitico.tomadaDecisaoPrazos.recomendacoesDecisao.length, 3);
  assert.ok(analitico.tomadaDecisaoPrazos.janelas.CRITICO_HOJE.bps >= 1);

  const bpCritico = DADOS_INICIAIS.find((b) => b.bp === '53193');
  assert.equal(classificarJanelaPrazoBP(bpCritico), 'CRITICO_HOJE');
});

