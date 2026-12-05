// Motor puro de ordenação de fila, cálculo de posição por prioridade (Alta, Média, Baixa),
// mesclagem de vendedores por filial (férias/cobertura), monitoramento do histórico de manutenção
// (Laudo de Manutenção de Fuso [Início] e Laudo Manutenção Final [Fim]) e Fura-Fila da Diretoria.

import {
  FILIAIS_DB_INICIAL,
  EQUIPE_DEPTO_PROJETO,
  COLUNA_A_ATIVIDADES,
  COLUNA_B_TIPOS_DESENHO,
  COLUNA_D_PROCESSOS,
} from '../data/dados.js';
import {
  DATA_REFERENCIA_PADRAO,
  dataBRParaIso,
  formatarDataHoraBR,
  obterDataReferenciaIso,
} from './dataReferencia.js';

export const PESO_PRIORIDADE = {
  ALTA: 3,
  MEDIA: 2,
  BAIXA: 1,
};

export const ROTULO_PRIORIDADE = {
  ALTA: 'Alta (Urgente)',
  MEDIA: 'Média (Programada)',
  BAIXA: 'Baixa (Normal)',
};

/**
 * Ordena a lista de BPs seguindo a regra de negócio da MECTROL:
 * 1. BPs ativos vêm antes de BPs "Concluído".
 * 2. No topo absoluto (#1): BPs com `diretoriaOverride === true` (aprovados pela Diretoria / Fura-Fila),
 *    ordenados pelo mais recente comando da diretoria (`diretoriaTimestamp` desc).
 * 3. Em seguida, ordena por faixa de prioridade: ALTA > MEDIA > BAIXA.
 * 4. Dentro da mesma faixa de prioridade, segue ordem estrita de chegada da solicitação
 *    (`solicitadoEmOrder` asc — quem solicitou primeiro fica na frente).
 */
export function ordenarFilaBPs(listaBps) {
  return [...listaBps].sort((a, b) => {
    const aConcluido = a.status === 'Concluído' ? 1 : 0;
    const bConcluido = b.status === 'Concluído' ? 1 : 0;
    if (aConcluido !== bConcluido) return aConcluido - bConcluido;

    const aDir = a.diretoriaOverride ? 1 : 0;
    const bDir = b.diretoriaOverride ? 1 : 0;
    if (aDir !== bDir) return bDir - aDir;
    if (aDir && bDir) {
      return (b.diretoriaTimestamp || 0) - (a.diretoriaTimestamp || 0);
    }

    const pesoA = PESO_PRIORIDADE[a.prioridade] || 1;
    const pesoB = PESO_PRIORIDADE[b.prioridade] || 1;
    if (pesoA !== pesoB) return pesoB - pesoA;

    return (a.solicitadoEmOrder || 9999) - (b.solicitadoEmOrder || 9999);
  });
}

/**
 * Calcula quantas pessoas/BPs já estão na frente quando alguém seleciona uma prioridade
 * (ALTA, MEDIA ou BAIXA) para um BP específico ou nova solicitação.
 */
export function calcularPosicaoNaFila(listaBps, bpAlvo, prioridadeEscolhida = 'ALTA') {
  const prio = ['ALTA', 'MEDIA', 'BAIXA'].includes(prioridadeEscolhida)
    ? prioridadeEscolhida
    : 'ALTA';

  const ativos = ordenarFilaBPs(listaBps).filter(
    (item) => item.status !== 'Concluído' && String(item.bp) !== String(bpAlvo)
  );

  const naMesmaPrioridade = ativos.filter(
    (item) => !item.diretoriaOverride && item.prioridade === prio
  );
  const pessoasNaFrenteNaFaixa = naMesmaPrioridade.length;
  const posicaoNaFaixa = pessoasNaFrenteNaFaixa + 1;

  const pesoEscolhido = PESO_PRIORIDADE[prio];
  const naFrenteGeral = ativos.filter((item) => {
    if (item.diretoriaOverride) return true;
    const pesoItem = PESO_PRIORIDADE[item.prioridade] || 1;
    return pesoItem >= pesoEscolhido;
  });

  const pessoasNaFrenteGeral = naFrenteGeral.length;
  const posicaoGeral = pessoasNaFrenteGeral + 1;

  const nomeFaixa =
    prio === 'ALTA' ? 'Alta (Urgente)' : prio === 'MEDIA' ? 'Média' : 'Baixa';

  let mensagemPrincipal = '';
  if (pessoasNaFrenteNaFaixa === 0) {
    mensagemPrincipal = `1º da fila na Prioridade ${nomeFaixa} — nenhuma solicitação anterior nesta faixa.`;
  } else if (pessoasNaFrenteNaFaixa === 1) {
    mensagemPrincipal = `2º da fila na Prioridade ${nomeFaixa} — 1 solicitação na frente nesta faixa.`;
  } else {
    mensagemPrincipal = `Prioridade ${nomeFaixa}: ${pessoasNaFrenteNaFaixa} solicitações na frente (${posicaoNaFaixa}º da fila nesta faixa).`;
  }

  return {
    prioridade: prio,
    pessoasNaFrenteNaFaixa,
    posicaoNaFaixa,
    pessoasNaFrenteGeral,
    posicaoGeral,
    diretoriaNoTopoCount: ativos.filter((i) => i.diretoriaOverride).length,
    tempoEstimadoHoras: Math.max(1.5, Number((posicaoGeral * 1.5).toFixed(1))),
    mensagemPrincipal,
  };
}

/**
 * Aplica alteração de prioridade normal (Alta, Média, Baixa) solicitada por vendedor/usuário.
 */
export function solicitarPrioridadeFila(listaBps, bpAlvo, novaPrioridade, solicitante = 'Depto. Comercial') {
  const maxOrder = listaBps.reduce(
    (max, item) => Math.max(max, Number(item.solicitadoEmOrder) || 0),
    0
  );
  const agora = new Date();
  const horaStr = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const atualizada = listaBps.map((item) => {
    if (String(item.bp) !== String(bpAlvo)) return item;
    return {
      ...item,
      prioridade: novaPrioridade,
      urgencia: novaPrioridade === 'ALTA' ? 'ALTA' : 'NORMAL',
      diretoriaOverride: false,
      solicitadoEmOrder: maxOrder + 1,
      solicitadoEm: `Hoje às ${horaStr}`,
      solicitadoPor: solicitante || item.vendedor,
    };
  });

  return ordenarFilaBPs(atualizada);
}

/**
 * Aplica o "Fura-Fila da Diretoria" (passa na frente de TODOS os BPs).
 */
export function aplicarFuraFilaDiretoria(
  listaBps,
  bpAlvo,
  { autorizador, motivo, emailComprovante, perfilAtivo }
) {
  const temPermissaoDireta = perfilAtivo === 'DIRETORIA';
  const temComprovanteValido = Boolean(
    emailComprovante && String(emailComprovante).trim().length > 0
  );

  if (!temPermissaoDireta && !temComprovanteValido) {
    throw new Error(
      'Para passar na frente de toda a fila, é obrigatório anexar o e-mail de validação da Diretoria ou aprovar pelo Pipeline da Diretoria.'
    );
  }

  if (!motivo || !String(motivo).trim()) {
    throw new Error('Informe a justificativa ou alinhamento comercial para o Fura-Fila da Diretoria.');
  }

  const maxDirTs = listaBps.reduce(
    (max, item) => Math.max(max, Number(item.diretoriaTimestamp) || 0),
    100
  );

  const atualizada = listaBps.map((item) => {
    if (String(item.bp) !== String(bpAlvo)) return item;
    return {
      ...item,
      prioridade: 'ALTA',
      urgencia: 'ALTA',
      diretoriaOverride: true,
      diretoriaAutorizador: autorizador || 'Diretoria Executiva',
      diretoriaMotivo: String(motivo).trim(),
      diretoriaTimestamp: maxDirTs + 1,
      emailComprovante: emailComprovante || item.emailComprovante || 'Aprovação Direta no Pipeline Diretoria',
    };
  });

  return ordenarFilaBPs(atualizada);
}

/**
 * Classifica o status de monitoramento do histórico do Depto. Manutenção (6ª -> 7ª etapa):
 * - Se tem `laudoFinalConclusao` ou `laudo === 'Concluído'`:
 *   "Laudo Finalizado" (mostra início do Laudo de Fuso e fim do Laudo Final)
 * - Se tem apenas `laudoDifusoInicio` e ainda não tem `laudoFinalConclusao`:
 *   "Depto. Manutenção Iniciado"
 * - Se não tem nenhum dos dois:
 *   "Parado na 6ª Etapa • Aguardando Movimentação p/ Depto. Manutenção (7ª Etapa)"
 */
export function obterStatusMonitoramentoManutencao(item) {
  const temInicio = Boolean(item.laudoDifusoInicio && String(item.laudoDifusoInicio).trim());
  const temFim = Boolean(item.laudoFinalConclusao && String(item.laudoFinalConclusao).trim());
  const laudoConcluido = item.laudo === 'Concluído' || temFim;

  if (laudoConcluido) {
    return {
      codigo: 'FINALIZADO',
      curto: 'Depto. Manutenção Finalizado',
      detalhe: `Início: ${item.laudoDifusoInicio || 'Registrado'} · Final: ${item.laudoFinalConclusao || 'Concluído'}`,
      cor: 'emerald',
    };
  }

  if (temInicio) {
    return {
      codigo: 'INICIADO',
      curto: 'Depto. Manutenção (Laudo Fuso)',
      detalhe: `Iniciou: ${item.laudoDifusoInicio} · Aguardando Laudo Final`,
      cor: 'sky',
    };
  }

  return {
    codigo: 'AGUARDANDO_ETAPA_6',
    curto: 'Aguardando Mov. p/ Depto. Manutenção (6ª→7ª)',
    detalhe: 'Parado na 6ª etapa · Próxima etapa: entrada no Depto. Manutenção',
    cor: 'amber',
  };
}

/**
 * Mescla / transfere os BPs de um vendedor (ex: saiu de férias) para outro vendedor substituto
 * dentro da mesma filial responsável.
 */
export function mesclarVendedorPorFerias(listaBps, filialCodigoOuNome, vendedorOrigem, vendedorDestino) {
  if (!vendedorOrigem || !vendedorDestino || vendedorOrigem === vendedorDestino) {
    throw new Error('Selecione o vendedor titular e um vendedor substituto diferente na mesma filial.');
  }

  return listaBps.map((item) => {
    const mesmaFilial =
      !filialCodigoOuNome ||
      item.filial.includes(filialCodigoOuNome);
    if (mesmaFilial && item.vendedor === vendedorOrigem) {
      return {
        ...item,
        vendedorOriginal: item.vendedorOriginal || item.vendedor,
        vendedor: vendedorDestino,
        coberturaFerias: `${vendedorDestino} (cobrindo ${item.vendedorOriginal || vendedorOrigem})`,
      };
    }
    return item;
  });
}

/**
 * Gera o nome padronizado de pasta e arquivo .ZIP na rede MECTROL.
 */
export function gerarNomePastaPadrao(item) {
  const fuso =
    item.diametro && item.passo
      ? ` - Fuso ${item.diametro}x${item.passo}${item.compTotal ? `x${item.compTotal}` : ''}`
      : ' - Fuso Pendente';
  return `BP ${item.bp} - NF ${item.nf}${fuso}`;
}

/**
 * Agrupa os BPs nas 3 visões visuais principais solicitadas para o Dashboard:
 * 1. Demanda Prioritária do Dia (Diretoria #1 + Prioridade Alta)
 * 2. Próxima Etapa do Fluxo (6ª -> 7ª etapa: Aguardando movimentação ou em bancada no Depto. Manutenção)
 * 3. Laudo Concluído pelo Depto. Manutenção — Liberado para Fila de Croqui (Depto. Projeto)
 */
export function agruparDashboardVisual(listaBps) {
  const ordenados = ordenarFilaBPs(listaBps);
  const ativos = ordenados.filter((item) => item.status !== 'Concluído');
  const concluidos = ordenados.filter((item) => item.status === 'Concluído');

  const paraFazerHoje = ativos.filter(
    (item) => item.diretoriaOverride || item.prioridade === 'ALTA'
  );

  const jaDeuProximaEtapa = ativos.filter(
    (item) => obterStatusMonitoramentoManutencao(item).codigo !== 'FINALIZADO'
  );

  const prontosParaTirarCroqui = ativos.filter(
    (item) => obterStatusMonitoramentoManutencao(item).codigo === 'FINALIZADO'
  );

  return {
    ativos,
    concluidos,
    paraFazerHoje,
    jaDeuProximaEtapa,
    prontosParaTirarCroqui,
    pecasProntasCroqui: prontosParaTirarCroqui.reduce(
      (acc, item) => acc + (Number(item.quantidade) || 1),
      0
    ),
    pecasHoje: paraFazerHoje.reduce(
      (acc, item) => acc + (Number(item.quantidade) || 1),
      0
    ),
    pecasProximaEtapa: jaDeuProximaEtapa.reduce(
      (acc, item) => acc + (Number(item.quantidade) || 1),
      0
    ),
  };
}

/**
 * Classifica cada BP em uma das 6 etapas macro do fluxo industrial (BP Dash 1, 2 e 3):
 * - PRE_BP: Pré-BP / Chegando (Depto. Fiscal -> Depto. Manutenção)
 * - AGUARDANDO_LAUDO: Aguardando Laudo (Depto. Manutenção)
 * - FILA_CROQUI: Fila de Croqui (Depto. Projeto)
 * - FILA_DESENHO_FINAL: Projeto Final Desenho (Depto. Projeto)
 * - EM_MANUTENCAO: Depto. Manutenção (reparo físico no fuso)
 * - CONCLUIDO: Concluídos (todas as etapas finalizadas)
 */
export function obterEtapaMacroBP(item) {
  if (item.status === 'Concluído' || item.etapaMacro === 'CONCLUIDO') {
    return 'CONCLUIDO';
  }
  if (item.etapaMacro && [
    'PRE_BP',
    'AGUARDANDO_LAUDO',
    'FILA_CROQUI',
    'FILA_DESENHO_FINAL',
    'EM_MANUTENCAO',
    'CONCLUIDO',
  ].includes(item.etapaMacro)) {
    return item.etapaMacro;
  }
  const hist = obterStatusMonitoramentoManutencao(item);
  if (hist.codigo !== 'FINALIZADO') {
    return 'AGUARDANDO_LAUDO';
  }
  const temCroqui = Boolean(item.diametro && item.passo && item.compTotal);
  return temCroqui ? 'FILA_DESENHO_FINAL' : 'FILA_CROQUI';
}

/**
 * Calcula o resumo completo das 6 etapas (BPs + Fusos), gargalos, realizado vs. para fazer,
 * e o acompanhamento por Filial (Depto. Comercial).
 */
export function obterEquipeFilial(filialStr, filiaisDb = FILIAIS_DB_INICIAL) {
  const texto = String(filialStr || '');
  const encontrada =
    filiaisDb.find((f) => texto.includes(f.codigo) || texto.toLowerCase().includes(f.curto.toLowerCase())) ||
    filiaisDb[0];
  return {
    codigo: encontrada.codigo,
    nome: encontrada.nome,
    curto: encontrada.curto,
    coordenador: encontrada.coordenador || 'Coordenador Regional',
    assistente: encontrada.assistente || 'Assistente Comercial',
    vendedores: encontrada.vendedores || [],
  };
}

export function calcularResumoSeisEtapas(listaBps, filiaisDb = FILIAIS_DB_INICIAL) {
  const etapas = {
    PRE_BP: { bps: 0, fusos: 0, itens: [] },
    AGUARDANDO_LAUDO: { bps: 0, fusos: 0, itens: [] },
    FILA_CROQUI: { bps: 0, fusos: 0, itens: [] },
    FILA_DESENHO_FINAL: { bps: 0, fusos: 0, itens: [] },
    EM_MANUTENCAO: { bps: 0, fusos: 0, itens: [] },
    CONCLUIDO: { bps: 0, fusos: 0, itens: [] },
  };

  const mapaFiliais = {};
  for (const fil of filiaisDb) {
    mapaFiliais[fil.codigo] = {
      codigo: fil.codigo,
      nome: fil.nome,
      curto: fil.curto,
      cidade: fil.cidade,
      coordenador: fil.coordenador,
      assistente: fil.assistente,
      vendedores: fil.vendedores,
      totalBps: 0,
      totalFusos: 0,
      PRE_BP: 0,
      AGUARDANDO_LAUDO: 0,
      FILA_CROQUI: 0,
      FILA_DESENHO_FINAL: 0,
      EM_MANUTENCAO: 0,
      CONCLUIDO: 0,
    };
  }

  let totalBps = 0;
  let totalFusos = 0;

  for (const item of listaBps) {
    const etapa = obterEtapaMacroBP(item);
    const qtd = Number(item.quantidade) || 1;
    totalBps += 1;
    totalFusos += qtd;

    if (etapas[etapa]) {
      etapas[etapa].bps += 1;
      etapas[etapa].fusos += qtd;
      etapas[etapa].itens.push(item);
    }

    const eq = obterEquipeFilial(item.filial, filiaisDb);
    const codFilial = eq.codigo;

    if (mapaFiliais[codFilial]) {
      mapaFiliais[codFilial].totalBps += 1;
      mapaFiliais[codFilial].totalFusos += qtd;
      mapaFiliais[codFilial][etapa] = (mapaFiliais[codFilial][etapa] || 0) + qtd;
    }
  }

  const concluidosBps = etapas.CONCLUIDO.bps;
  const concluidosFusos = etapas.CONCLUIDO.fusos;
  const paraFazerBps = totalBps - concluidosBps;
  const paraFazerFusos = totalFusos - concluidosFusos;

  const gargalos = listaBps.filter(
    (i) =>
      obterEtapaMacroBP(i) !== 'CONCLUIDO' &&
      (i.gargaloCritico ||
        i.diretoriaOverride ||
        obterEtapaMacroBP(i) === 'AGUARDANDO_LAUDO' ||
        String(i.prazoEnvio || '').includes('Expirando') ||
        String(i.prazoEnvio || '').includes('Imediato'))
  );

  return {
    etapas,
    porFilial: Object.values(mapaFiliais),
    totalBps,
    totalFusos,
    concluidosBps,
    concluidosFusos,
    paraFazerBps,
    paraFazerFusos,
    gargalos,
  };
}

/**
 * Avança ou altera a etapa macro de um BP no fluxo (Ex: Fila de Croqui -> Projeto Final Desenho -> Concluído).
 */
export function avancarEtapaFluxoBP(listaBps, bpAlvo, novaEtapaMacro) {
  return listaBps.map((item) => {
    if (String(item.bp) !== String(bpAlvo)) return item;
    const isConcluido = novaEtapaMacro === 'CONCLUIDO';
    const isLaudoPronto = ['FILA_CROQUI', 'FILA_DESENHO_FINAL', 'EM_MANUTENCAO', 'CONCLUIDO'].includes(novaEtapaMacro);
    // Horário real da ação (antes era uma data fixa inventada).
    const agoraBR = formatarDataHoraBR();
    return {
      ...item,
      etapaMacro: novaEtapaMacro,
      status: isConcluido ? 'Concluído' : item.status === 'Concluído' ? 'Em Andamento' : item.status,
      laudo: isLaudoPronto ? 'Concluído' : 'Pendente',
      laudoDifusoInicio: isLaudoPronto ? (item.laudoDifusoInicio || agoraBR) : item.laudoDifusoInicio,
      laudoFinalConclusao: isLaudoPronto ? (item.laudoFinalConclusao || agoraBR) : '',
      prazoEnvio: isConcluido ? 'Enviado' : item.prazoEnvio === 'Enviado' ? '2 dias' : item.prazoEnvio,
      responsavelTecnico:
        novaEtapaMacro === 'FILA_CROQUI'
          ? 'Depto. Projeto (Croqui)'
          : novaEtapaMacro === 'FILA_DESENHO_FINAL'
          ? 'Depto. Projeto (Desenho Final)'
          : novaEtapaMacro === 'EM_MANUTENCAO'
          ? 'Depto. Manutenção'
          : novaEtapaMacro === 'CONCLUIDO'
          ? 'Concluído (Depto. Projeto & Depto. Manutenção)'
          : 'Depto. Manutenção (Laudo)',
    };
  });
}

/**
 * Calcula o resumo clínico e analítico (estilo Power BI sem valores financeiros, apenas números/quantidades)
 * para os 3 Acessos de Sincronização do Next BP:
 * - SINCRONIZADA (Sincronização Geral)
 * - CONTA_1_TOTAL (Sincronização Total)
 * - CONTA_2_CROQUI (Sincronização Croqui)
 *
 * Agrupa por:
 * - Atividade
 * - Tipo de Desenho (NOVO DESENHO COM CADASTRO vs ATUALIZAÇÃO DE DESENHO)
 * - Prioridade (ALTA -> MEDIA -> BAIXA) com lista completa de demanda e peças
 * - Processo (ADAPTAÇÃO vs CADASTRO OU ATUALIZAÇÃO DE DESENHOS)
 * - Equipe Depto. Projeto (Alexandre C., João Pavani e Willian Sabino)
 */
export function calcularResumoOlharClinicoNextBP(listaBps = [], contaSelecionada = 'SINCRONIZADA') {
  // Filtra apenas os BPs ativos no espelho do Next BP (quando encerra no Next BP, sai da fila ativa)
  const todosAtivos = ordenarFilaBPs(listaBps).filter(
    (item) => obterEtapaMacroBP(item) !== 'CONCLUIDO' && item.status !== 'Concluído' && item.status !== 'Concluída'
  );

  const ativosConta = todosAtivos.filter((item) => {
    const contaItem = item.contaNextBP || 'CONTA_1_TOTAL';
    if (contaSelecionada === 'CONTA_1_TOTAL') return contaItem === 'CONTA_1_TOTAL';
    if (contaSelecionada === 'CONTA_2_CROQUI') return contaItem === 'CONTA_2_CROQUI';
    return true; // SINCRONIZADA mostra ambas sincronizadas
  });

  // Contadores de sincronização
  const qtdConta1Total = todosAtivos.filter((i) => (i.contaNextBP || 'CONTA_1_TOTAL') === 'CONTA_1_TOTAL').length;
  const qtdConta2Croqui = todosAtivos.filter((i) => i.contaNextBP === 'CONTA_2_CROQUI').length;

  // Atividades
  const mapaAtividades = {};
  for (const ativ of COLUNA_A_ATIVIDADES) {
    mapaAtividades[ativ] = { atividade: ativ, bps: 0, pecas: 0, alta: 0, media: 0, baixa: 0, itens: [] };
  }

  // Tipo de Desenho
  const mapaTipoDesenho = {};
  for (const td of COLUNA_B_TIPOS_DESENHO) {
    mapaTipoDesenho[td] = { tipoDesenho: td, bps: 0, pecas: 0 };
  }

  // Segmentação de Demanda por Prioridade (ALTA -> MÉDIA -> BAIXA)
  const mapaPrioridades = {
    ALTA: {
      prioridade: 'ALTA',
      rotulo: 'Prioridade Alta',
      curto: 'ALTA',
      descricao: 'Demanda urgente e crítica em topo de fila',
      bps: 0,
      pecas: 0,
      fusos: 0,
      guias: 0,
      adaptacoesBps: 0,
      cadastroBps: 0,
      novoDesenhoBps: 0,
      atualizacaoDesenhoBps: 0,
      itens: [],
    },
    MEDIA: {
      prioridade: 'MEDIA',
      rotulo: 'Prioridade Média',
      curto: 'MÉDIA',
      descricao: 'Demanda programada em fluxo normal',
      bps: 0,
      pecas: 0,
      fusos: 0,
      guias: 0,
      adaptacoesBps: 0,
      cadastroBps: 0,
      novoDesenhoBps: 0,
      atualizacaoDesenhoBps: 0,
      itens: [],
    },
    BAIXA: {
      prioridade: 'BAIXA',
      rotulo: 'Prioridade Baixa',
      curto: 'BAIXA',
      descricao: 'Demanda regular com prazo estendido',
      bps: 0,
      pecas: 0,
      fusos: 0,
      guias: 0,
      adaptacoesBps: 0,
      cadastroBps: 0,
      novoDesenhoBps: 0,
      atualizacaoDesenhoBps: 0,
      itens: [],
    },
  };

  // Processo
  const mapaProcessos = {};
  for (const proc of COLUNA_D_PROCESSOS) {
    mapaProcessos[proc] = { processo: proc, bps: 0, pecas: 0 };
  }

  // Equipe Depto. Projeto (Alexandre C., João Pavani e Willian Sabino)
  const mapaEquipeProjeto = {};
  for (const membro of EQUIPE_DEPTO_PROJETO) {
    mapaEquipeProjeto[membro.nome] = {
      ...membro,
      bps: 0,
      pecas: 0,
      alta: 0,
      media: 0,
      baixa: 0,
      adaptacoesBps: 0,
      cadastroAtualizacaoBps: 0,
      novoDesenhoBps: 0,
      atualizacaoDesenhoBps: 0,
      atividadesAtuais: new Set(),
      itens: [],
    };
  }

  let totalBpsAtivos = 0;
  let totalPecasAtivas = 0;
  let fusosAdaptadosPecas = 0;
  let guiasAdaptadasPecas = 0;

  for (const item of ativosConta) {
    const qtd = Number(item.quantidade) || 1;
    const ativ = item.atividade || 'CONFECCIONAR DESENHO - ETAPA 01';
    const tipoDes = item.tipoDesenho || 'NOVO DESENHO COM CADASTRO';
    const prio = ['ALTA', 'MEDIA', 'BAIXA'].includes(item.prioridade) ? item.prioridade : 'MEDIA';
    const proc = item.processo || 'ADAPTAÇÃO';
    const rawResp = item.responsavelProjeto || 'Alexandre C.';
    const resp =
      rawResp === 'Alexandre Cardoso'
        ? 'Alexandre C.'
        : rawResp === 'Iara Sabino'
        ? 'Willian Sabino'
        : rawResp;
    const comp = String(item.tipoComponente || 'Fuso Esférico Adaptado');
    const isGuia = comp.toLowerCase().includes('guia');

    totalBpsAtivos += 1;
    totalPecasAtivas += qtd;

    if (isGuia) {
      guiasAdaptadasPecas += qtd;
    } else {
      fusosAdaptadosPecas += qtd;
    }

    if (!mapaAtividades[ativ]) {
      mapaAtividades[ativ] = { atividade: ativ, bps: 0, pecas: 0, alta: 0, media: 0, baixa: 0, itens: [] };
    }
    mapaAtividades[ativ].bps += 1;
    mapaAtividades[ativ].pecas += qtd;
    if (prio === 'ALTA') mapaAtividades[ativ].alta += 1;
    else if (prio === 'MEDIA') mapaAtividades[ativ].media += 1;
    else mapaAtividades[ativ].baixa += 1;
    mapaAtividades[ativ].itens.push(item);

    if (!mapaTipoDesenho[tipoDes]) {
      mapaTipoDesenho[tipoDes] = { tipoDesenho: tipoDes, bps: 0, pecas: 0 };
    }
    mapaTipoDesenho[tipoDes].bps += 1;
    mapaTipoDesenho[tipoDes].pecas += qtd;

    const pBucket = mapaPrioridades[prio];
    pBucket.bps += 1;
    pBucket.pecas += qtd;
    if (isGuia) pBucket.guias += qtd;
    else pBucket.fusos += qtd;
    if (proc === 'ADAPTAÇÃO') pBucket.adaptacoesBps += 1;
    else pBucket.cadastroBps += 1;
    if (tipoDes === 'NOVO DESENHO COM CADASTRO') pBucket.novoDesenhoBps += 1;
    else pBucket.atualizacaoDesenhoBps += 1;
    pBucket.itens.push({ ...item, responsavelProjeto: resp });

    if (!mapaProcessos[proc]) {
      mapaProcessos[proc] = { processo: proc, bps: 0, pecas: 0 };
    }
    mapaProcessos[proc].bps += 1;
    mapaProcessos[proc].pecas += qtd;

    if (!mapaEquipeProjeto[resp]) {
      mapaEquipeProjeto[resp] = {
        id: resp.toLowerCase().replace(/\s+/g, '-'),
        nome: resp,
        cargo: 'Depto. Projeto',
        iniciais: resp.slice(0, 2).toUpperCase(),
        corHex: '#38BDF8',
        bps: 0,
        pecas: 0,
        alta: 0,
        media: 0,
        baixa: 0,
        adaptacoesBps: 0,
        cadastroAtualizacaoBps: 0,
        novoDesenhoBps: 0,
        atualizacaoDesenhoBps: 0,
        atividadesAtuais: new Set(),
        itens: [],
      };
    }

    const m = mapaEquipeProjeto[resp];
    m.bps += 1;
    m.pecas += qtd;
    if (prio === 'ALTA') m.alta += 1;
    else if (prio === 'MEDIA') m.media += 1;
    else m.baixa += 1;
    if (proc === 'ADAPTAÇÃO') m.adaptacoesBps += 1;
    else m.cadastroAtualizacaoBps += 1;
    if (tipoDes === 'NOVO DESENHO COM CADASTRO') m.novoDesenhoBps += 1;
    else m.atualizacaoDesenhoBps += 1;
    m.atividadesAtuais.add(ativ);
    m.itens.push({ ...item, responsavelProjeto: resp });
  }

  const equipeProjeto = Object.values(mapaEquipeProjeto).map((m) => ({
    ...m,
    atividadesAtuais: Array.from(m.atividadesAtuais),
  }));

  // Indicadores clínicos consolidados das atividades
  const pcpAdaptacaoBps = mapaAtividades['AVALIAÇÃO DA ADAPTAÇÃO - PCP']?.bps || 0;
  const confeccionarDesenhoBps =
    (mapaAtividades['CONFECCIONAR DESENHO - ETAPA 01']?.bps || 0) +
    (mapaAtividades['CONFECCIONAR DESENHO - ETAPA 02']?.bps || 0);
  const ajustarNaoAprovadoBps =
    (mapaAtividades['AJUSTAR DESENHO NÃO APROVADO']?.bps || 0) +
    (mapaAtividades['AJUSTAR DESENHO NÃO APROVADO - ETAPA 02']?.bps || 0);
  const conferirECadastrarBps = mapaAtividades['CONFERIR E CADASTRAR']?.bps || 0;
  const anexarNoSistemaBps = mapaAtividades['ANEXAR DESENHO NO SISTEMA']?.bps || 0;
  const croquiBasicoBps = mapaAtividades['DESENVOLVIMENTO DE CROQUI']?.bps || 0;

  return {
    contaSelecionada,
    qtdConta1Total,
    qtdConta2Croqui,
    totalBpsAtivos,
    totalPecasAtivas,
    fusosAdaptadosPecas,
    guiasAdaptadasPecas,
    pcpAdaptacaoBps,
    confeccionarDesenhoBps,
    ajustarNaoAprovadoBps,
    conferirECadastrarBps,
    anexarNoSistemaBps,
    croquiBasicoBps,
    porAtividade: Object.values(mapaAtividades),
    porTipoDesenho: Object.values(mapaTipoDesenho),
    porPrioridade: Object.values(mapaPrioridades),
    porProcesso: Object.values(mapaProcessos),
    equipeProjeto,
    itensAtivosOrdenados: ativosConta,
  };
}

/**
 * Simula o encerramento de uma atividade lá no Next BP:
 * Quando uma atividade/BP é encerrada no Next BP, na atualização de 1 minuto ela sai automaticamente da fila ativa do Dext.
 */
export function encerrarAtividadeEspelhoNextBP(listaBps = [], bpAlvo) {
  return ordenarFilaBPs(
    listaBps.map((item) => {
      if (String(item.bp) !== String(bpAlvo)) return item;
      return {
        ...item,
        status: 'Concluído',
        etapaMacro: 'CONCLUIDO',
        tempoParado: 'Finalizado no Next BP',
        prazoEnvio: 'Enviado',
      };
    })
  );
}

const DIAS_SEMANA_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/**
 * Deriva a data ISO (YYYY-MM-DD) de entrada do BP para o calendário dos últimos 7 dias.
 */
export function obterDataEntradaIsoBP(item, dataReferenciaPadrao = DATA_REFERENCIA_PADRAO) {
  if (!item) return dataReferenciaPadrao;
  if (item.dataISO && /^\d{4}-\d{2}-\d{2}$/.test(item.dataISO)) {
    return item.dataISO;
  }
  // A data absoluta da chegada tem prioridade: diasAtras é apenas uma estimativa relativa.
  const chegadaIso = dataBRParaIso(item.chegada);
  if (chegadaIso) return chegadaIso;
  if (typeof item.diasAtras === 'number' && !Number.isNaN(item.diasAtras)) {
    const base = new Date(`${dataReferenciaPadrao}T12:00:00Z`);
    base.setUTCDate(base.getUTCDate() - Math.max(0, Math.round(item.diasAtras)));
    return base.toISOString().slice(0, 10);
  }
  return dataReferenciaPadrao;
}

/**
 * Classifica a urgência real de prazo (SLA) de um BP para tomada de decisão:
 * - CRITICO_HOJE: Emergência #1 Diretoria, Gargalo Crítico, prazo "Imediato", "Expirando", "1 dia" ou atrasado em Prioridade Alta
 * - ATENCAO_48H: Prazo "2 dias" ou Prioridade Alta/Média que vence em até 48h
 * - NO_PRAZO: Prazo >= 3 dias e dentro do cronograma
 * - CONCLUIDO: Etapa finalizada
 */
export function classificarJanelaPrazoBP(item) {
  const etapa = obterEtapaMacroBP(item);
  if (etapa === 'CONCLUIDO' || item.status === 'Concluído' || item.status === 'Concluída') {
    return 'CONCLUIDO';
  }
  const prazoStr = String(item.prazoEnvio || '').toLowerCase();
  const isPrazoCritico =
    Boolean(item.diretoriaOverride) ||
    Boolean(item.gargaloCritico) ||
    prazoStr.includes('imediato') ||
    prazoStr.includes('expirando') ||
    prazoStr.includes('1 dia') ||
    (item.prioridade === 'ALTA' && String(item.status || '').toLowerCase().includes('atras'));

  if (isPrazoCritico) {
    return 'CRITICO_HOJE';
  }

  const isAtencao48h =
    prazoStr.includes('2 dias') ||
    item.prioridade === 'ALTA' ||
    (item.prioridade === 'MEDIA' && etapa === 'AGUARDANDO_LAUDO');

  if (isAtencao48h) {
    return 'ATENCAO_48H';
  }

  return 'NO_PRAZO';
}

/**
 * Motor analítico puro para a Gestão à Vista:
 * 1. Calendário dos Últimos 7 Dias (quantidade de BPs e Fusos que entraram dia a dia, separados em Alta, Média e Baixa).
 * 2. Cruzamento Quantidade de BPs × Quantidade de Fusos (por Prioridade, por Etapa e por Processo, com densidade Fusos/BP).
 * 3. Dados estruturados para Gráfico de Pizza (por Prioridade, por SLA de Prazo e por Processo).
 * 4. Radar de Tomada de Decisão por Prazo (O que precisa ser feito Hoje, em 24h-48h e Recomendações do Turno).
 */
export function calcularAnaliticoSeteDiasEPrazos(
  listaBps = [],
  dataBaseCalendarioIso = DATA_REFERENCIA_PADRAO
) {
  const refIso =
    dataBaseCalendarioIso && /^\d{4}-\d{2}-\d{2}$/.test(dataBaseCalendarioIso)
      ? dataBaseCalendarioIso
      : obterDataReferenciaIso();

  // 1. Constrói os 7 dias do calendário (D-6 até D-0 = refIso)
  const diasMapa = {};
  const diasOrdenados = [];

  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date(`${refIso}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() - offset);
    const iso = dt.toISOString().slice(0, 10);
    const [, mm, dd] = iso.split('-');
    const diaSemana = DIAS_SEMANA_CURTOS[dt.getUTCDay()];
    const objDia = {
      dataIso: iso,
      dataCurta: `${dd}/${mm}`,
      diaSemana,
      rotuloDia: `${diaSemana} ${dd}/${mm}`,
      bpsTotal: 0,
      fusosTotal: 0,
      bpsAlta: 0,
      fusosAlta: 0,
      bpsMedia: 0,
      fusosMedia: 0,
      bpsBaixa: 0,
      fusosBaixa: 0,
      itens: [],
    };
    diasMapa[iso] = objDia;
    diasOrdenados.push(objDia);
  }

  let totalBps7Dias = 0;
  let totalFusos7Dias = 0;
  let alta7DiasBps = 0;
  let alta7DiasFusos = 0;
  let media7DiasBps = 0;
  let media7DiasFusos = 0;
  let baixa7DiasBps = 0;
  let baixa7DiasFusos = 0;

  // Acumuladores gerais para cruzamento BPs x Fusos e Pizza
  const cruzPrioridade = {
    ALTA: { id: 'ALTA', rotulo: 'Prioridade Alta', curto: 'Alta', corHex: '#EF4444', bps: 0, fusos: 0 },
    MEDIA: { id: 'MEDIA', rotulo: 'Prioridade Média', curto: 'Média', corHex: '#F59E0B', bps: 0, fusos: 0 },
    BAIXA: { id: 'BAIXA', rotulo: 'Prioridade Baixa', curto: 'Baixa', corHex: '#38BDF8', bps: 0, fusos: 0 },
  };

  const cruzEtapa = {
    PRE_BP: { id: 'PRE_BP', rotulo: 'Pré-BP / Chegando', curto: 'Pré-BP', corHex: '#64748B', bps: 0, fusos: 0 },
    AGUARDANDO_LAUDO: { id: 'AGUARDANDO_LAUDO', rotulo: 'Aguardando Laudo', curto: 'Aguard. Laudo', corHex: '#EF4444', bps: 0, fusos: 0 },
    FILA_CROQUI: { id: 'FILA_CROQUI', rotulo: 'Fila de Croqui', curto: 'Fila Croqui', corHex: '#F97316', bps: 0, fusos: 0 },
    FILA_DESENHO_FINAL: { id: 'FILA_DESENHO_FINAL', rotulo: 'Desenho Final', curto: 'Desenho Final', corHex: '#38BDF8', bps: 0, fusos: 0 },
    EM_MANUTENCAO: { id: 'EM_MANUTENCAO', rotulo: 'Depto. Manutenção', curto: 'Manutenção', corHex: '#EAB308', bps: 0, fusos: 0 },
    CONCLUIDO: { id: 'CONCLUIDO', rotulo: 'Concluídos', curto: 'Concluídos', corHex: '#22C55E', bps: 0, fusos: 0 },
  };

  const cruzProcesso = {
    ADAPTACAO: { id: 'ADAPTAÇÃO', rotulo: 'Adaptação (Fusos/Guias)', curto: 'Adaptação', corHex: '#F59E0B', bps: 0, fusos: 0 },
    CADASTRO: { id: 'CADASTRO OU ATUALIZAÇÃO DE DESENHOS', rotulo: 'Cadastro / Atualização', curto: 'Cad. / Atual.', corHex: '#22C55E', bps: 0, fusos: 0 },
  };

  const janelasPrazo = {
    CRITICO_HOJE: {
      id: 'CRITICO_HOJE',
      rotulo: 'Ação Imediata / Prazo Crítico (Hoje)',
      curto: 'Crítico / Hoje',
      corHex: '#EF4444',
      bps: 0,
      fusos: 0,
      itens: [],
    },
    ATENCAO_48H: {
      id: 'ATENCAO_48H',
      rotulo: 'Janela 24h–48h (Vence em 1 a 2 dias)',
      curto: 'Vence 24h–48h',
      corHex: '#F59E0B',
      bps: 0,
      fusos: 0,
      itens: [],
    },
    NO_PRAZO: {
      id: 'NO_PRAZO',
      rotulo: 'Dentro do Prazo (3+ dias)',
      curto: 'No Prazo (3d+)',
      corHex: '#38BDF8',
      bps: 0,
      fusos: 0,
      itens: [],
    },
    CONCLUIDO: {
      id: 'CONCLUIDO',
      rotulo: 'Concluídos / Enviados',
      curto: 'Concluídos',
      corHex: '#22C55E',
      bps: 0,
      fusos: 0,
      itens: [],
    },
  };

  const ordenados = ordenarFilaBPs(listaBps);
  let totalBpsBase = 0;
  let totalFusosBase = 0;

  for (const item of ordenados) {
    const qtd = Number(item.quantidade) || 1;
    const prio = ['ALTA', 'MEDIA', 'BAIXA'].includes(item.prioridade) ? item.prioridade : 'MEDIA';
    const etapa = obterEtapaMacroBP(item);
    const procKey = item.processo === 'ADAPTAÇÃO' ? 'ADAPTACAO' : 'CADASTRO';
    const dataEntrada = obterDataEntradaIsoBP(item, refIso);
    const janela = classificarJanelaPrazoBP(item);

    totalBpsBase += 1;
    totalFusosBase += qtd;

    // Cruzamento Prioridade
    cruzPrioridade[prio].bps += 1;
    cruzPrioridade[prio].fusos += qtd;

    // Cruzamento Etapa
    if (cruzEtapa[etapa]) {
      cruzEtapa[etapa].bps += 1;
      cruzEtapa[etapa].fusos += qtd;
    }

    // Cruzamento Processo
    cruzProcesso[procKey].bps += 1;
    cruzProcesso[procKey].fusos += qtd;

    // Janela de Prazo / SLA
    janelasPrazo[janela].bps += 1;
    janelasPrazo[janela].fusos += qtd;
    janelasPrazo[janela].itens.push(item);

    // Calendário dos últimos 7 dias
    if (diasMapa[dataEntrada]) {
      const slot = diasMapa[dataEntrada];
      slot.bpsTotal += 1;
      slot.fusosTotal += qtd;
      slot.itens.push(item);

      totalBps7Dias += 1;
      totalFusos7Dias += qtd;

      if (prio === 'ALTA') {
        slot.bpsAlta += 1;
        slot.fusosAlta += qtd;
        alta7DiasBps += 1;
        alta7DiasFusos += qtd;
      } else if (prio === 'MEDIA') {
        slot.bpsMedia += 1;
        slot.fusosMedia += qtd;
        media7DiasBps += 1;
        media7DiasFusos += qtd;
      } else {
        slot.bpsBaixa += 1;
        slot.fusosBaixa += qtd;
        baixa7DiasBps += 1;
        baixa7DiasFusos += qtd;
      }
    }
  }

  const baseBpsSegura = Math.max(1, totalBpsBase);
  const baseFusosSegura = Math.max(1, totalFusosBase);

  const enriquecerCruzamento = (lista) =>
    lista.map((c) => ({
      ...c,
      mediaFusosPorBp: c.bps > 0 ? Number((c.fusos / c.bps).toFixed(1)) : 0,
      pctBps: Math.round((c.bps / baseBpsSegura) * 100),
      pctFusos: Math.round((c.fusos / baseFusosSegura) * 100),
    }));

  const porPrioridadeCruz = enriquecerCruzamento(Object.values(cruzPrioridade));
  const porEtapaCruz = enriquecerCruzamento(Object.values(cruzEtapa));
  const porProcessoCruz = enriquecerCruzamento(Object.values(cruzProcesso));
  const porPrazoSlaCruz = enriquecerCruzamento(Object.values(janelasPrazo));

  const picoDia = [...diasOrdenados].sort(
    (a, b) => b.bpsTotal - a.bpsTotal || b.fusosTotal - a.fusosTotal
  )[0] || diasOrdenados[diasOrdenados.length - 1];

  // Recomendações automáticas de Tomada de Decisão baseadas nos prazos reais
  const criticos = janelasPrazo.CRITICO_HOJE.itens;
  const laudoTravado = janelasPrazo.CRITICO_HOJE.itens
    .concat(janelasPrazo.ATENCAO_48H.itens)
    .filter((i) => obterEtapaMacroBP(i) === 'AGUARDANDO_LAUDO');
  const revisoesDesenho = ordenados.filter(
    (i) =>
      obterEtapaMacroBP(i) !== 'CONCLUIDO' &&
      String(i.atividade || '').includes('AJUSTAR DESENHO NÃO APROVADO')
  );

  const recomendacoesDecisao = [
    {
      id: 'ACAO_PRAZO_HOJE',
      ordem: '1ª Prioridade do Turno',
      titulo: `Atuar nos ${janelasPrazo.CRITICO_HOJE.bps} BPs com Prazo Crítico / Entrega Hoje (${janelasPrazo.CRITICO_HOJE.fusos} fusos)`,
      descricao:
        criticos.length > 0
          ? `Focar imediatamente em ${criticos
              .slice(0, 3)
              .map((c) => `BP #${c.bp} (${c.cliente})`)
              .join(', ')} para evitar rompimento de SLA.`
          : 'Nenhum BP com prazo crítico vencendo hoje.',
      metaPrazo: 'Prazo: Hoje / Imediato',
      corHex: '#EF4444',
      janelaAlvo: 'CRITICO_HOJE',
      bpDestaque: criticos[0]?.bp || null,
    },
    {
      id: 'DESTRAVAR_LAUDO_CROQUI',
      ordem: '2ª Prioridade • Gargalo Interdepartamental',
      titulo: `Destravar ${laudoTravado.length} BPs Aguardando Laudo p/ Liberar Croqui (${laudoTravado.reduce((a, b) => a + (Number(b.quantidade) || 1), 0)} fusos)`,
      descricao:
        laudoTravado.length > 0
          ? `Acionar Depto. Manutenção ou antecipar Croqui Pré-Laudo em ${laudoTravado
              .slice(0, 2)
              .map((l) => `BP #${l.bp} (${l.cliente})`)
              .join(' e ')}.`
          : 'Fluxo de laudos do Depto. Manutenção está em dia.',
      metaPrazo: 'Meta: Liberar em até 4h',
      corHex: '#F59E0B',
      janelaAlvo: 'ATENCAO_48H',
      bpDestaque: laudoTravado[0]?.bp || null,
    },
    {
      id: 'REVISAO_DESENHO_ALTA_DENSIDADE',
      ordem: '3ª Prioridade • Depto. Projeto',
      titulo: `Concluir ${revisoesDesenho.length} Revisões de Desenho Não Aprovado (${revisoesDesenho.reduce((a, b) => a + (Number(b.quantidade) || 1), 0)} peças)`,
      descricao:
        revisoesDesenho.length > 0
          ? `Priorizar ajustes técnicos com ${revisoesDesenho
              .slice(0, 2)
              .map((r) => `${r.responsavelProjeto || 'Alexandre C.'} (BP #${r.bp})`)
              .join(' e ')} antes do vencimento de 48h.`
          : 'Nenhuma revisão pendente de desenho não aprovado.',
      metaPrazo: 'Janela: 24h a 48h',
      corHex: '#38BDF8',
      janelaAlvo: 'ATENCAO_48H',
      bpDestaque: revisoesDesenho[0]?.bp || null,
    },
  ];

  return {
    dataBaseCalendarioIso: refIso,
    inicio7DiasIso: diasOrdenados[0]?.dataIso || refIso,
    fim7DiasIso: diasOrdenados[diasOrdenados.length - 1]?.dataIso || refIso,
    diasSeteDias: diasOrdenados,
    totalBps7Dias,
    totalFusos7Dias,
    alta7DiasBps,
    alta7DiasFusos,
    media7DiasBps,
    media7DiasFusos,
    baixa7DiasBps,
    baixa7DiasFusos,
    mediaDiariaBps: Number((totalBps7Dias / 7).toFixed(1)),
    mediaDiariaFusos: Number((totalFusos7Dias / 7).toFixed(1)),
    picoDia,
    totalBpsBase,
    totalFusosBase,
    mediaGeralFusosPorBp: Number((totalFusosBase / baseBpsSegura).toFixed(1)),
    cruzamentoBpsFusos: {
      porPrioridade: porPrioridadeCruz,
      porEtapa: porEtapaCruz,
      porProcesso: porProcessoCruz,
    },
    pizzaDados: {
      PRIORIDADE: porPrioridadeCruz,
      PRAZO_SLA: porPrazoSlaCruz,
      PROCESSO: porProcessoCruz,
      ETAPA: porEtapaCruz,
    },
    tomadaDecisaoPrazos: {
      janelas: janelasPrazo,
      porPrazoSla: porPrazoSlaCruz,
      recomendacoesDecisao,
    },
  };
}

/**
 * Extrai o código da região do assistente baseado no código da filial.
 * Exemplo: "03.01" -> "01" (Bauru), "03.02" -> "02" (São Paulo)
 * O prefixo "03" é ignorado conforme especificação do usuário.
 */
export function extrairCodigoRegiaoAssistente(codigoFilial) {
  if (!codigoFilial) return null;
  const partes = String(codigoFilial).split('.');
  if (partes.length >= 2) {
    return partes[partes.length - 1]; // Retorna o último número após o ponto
  }
  return null;
}

/**
 * Obtém o nome da região baseado no código extraído.
 * Mapeamento: 01=Bauru, 02=São Paulo, 03=SJC/Vale, 04=Campinas, 05=BH, 06=Joinville, 07=Manaus, 08=Curitiba, 09=Porto Alegre, 10=Recife
 */
export function obterNomeRegiaoPorCodigo(codigoRegiao) {
  const mapaRegioes = {
    '01': 'Bauru',
    '02': 'São Paulo',
    '03': 'SJC/Vale',
    '04': 'Campinas',
    '05': 'Belo Horizonte',
    '06': 'Joinville',
    '07': 'Manaus',
    '08': 'Curitiba',
    '09': 'Porto Alegre',
    '10': 'Recife',
    '11': 'Outra Região',
  };
  return mapaRegioes[String(codigoRegiao)] || 'Região Desconhecida';
}

/**
 * Calcula os dias parados desde a data de chegada até a data atual.
 * Retorna uma string formatada como "X dias parado" ou "X dias parados".
 */
export function calcularDiasParados(item, dataReferencia = new Date()) {
  if (!item.chegada) return '0 dias parado';
  
  try {
    // Parse da data de chegada no formato brasileiro (DD/MM/YYYY)
    const partes = item.chegada.split('/');
    if (partes.length !== 3) return 'Data inválida';
    
    const [dia, mes, ano] = partes.map(Number);
    const dataChegada = new Date(ano, mes - 1, dia);
    
    const diffTime = Math.abs(dataReferencia - dataChegada);
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    
    return diffDays === 1 ? '1 dia parado' : `${diffDays} dias parados`;
  } catch (e) {
    return 'Erro no cálculo';
  }
}

/**
 * Calcula o tempo total de um processo específico em dias.
 * Usa os dados do objeto gantt para cada etapa.
 */
export function calcularTempoProcesso(item, processo) {
  const g = item.gantt || {};
  const tempos = {
    laudo: g.laudo || 0,
    croqui: g.croqui || 0,
    desenho: g.desenho || 0,
    manut: g.manut || 0,
  };
  
  return tempos[processo] || 0;
}

/**
 * Calcula o tempo total do início até a finalização.
 * Soma todos os tempos do gantt (inicio + laudo + croqui + desenho + manut).
 */
export function calcularTempoTotalProcesso(item) {
  const g = item.gantt || {};
  const total = (g.inicio || 0) + (g.laudo || 0) + (g.croqui || 0) + (g.desenho || 0) + (g.manut || 0);
  return total;
}

/**
 * Formata o tempo em dias para exibição amigável.
 */
export function formatarTempoDias(dias) {
  if (dias === 0) return '0 dias';
  if (dias === 1) return '1 dia';
  return `${dias} dias`;
}

/**
 * Obtém informações detalhadas do assistente baseado na filial.
 * Inclui nome, código da região e nome da região.
 */
export function obterInfoAssistente(filialStr, filiaisDb = FILIAIS_DB_INICIAL) {
  const eq = obterEquipeFilial(filialStr, filiaisDb);
  const codigoRegiao = extrairCodigoRegiaoAssistente(eq.codigo);
  const nomeRegiao = obterNomeRegiaoPorCodigo(codigoRegiao);
  
  return {
    ...eq,
    codigoRegiao,
    nomeRegiao,
    regionalCompleta: `Comercial ${nomeRegiao}`,
  };
}



