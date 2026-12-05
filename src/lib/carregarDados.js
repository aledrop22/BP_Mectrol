import {
  DADOS_INICIAIS,
  EQUIPE_DEPTO_PROJETO,
  COLUNA_A_ATIVIDADES,
  COLUNA_B_TIPOS_DESENHO,
  COLUNA_D_PROCESSOS,
} from '../data/dados';
import { ordenarFilaBPs, calcularDiasParados, calcularTempoTotalProcesso } from './filaEngine';

export function parseCSV(texto) {
  const linhas = [];
  let campo = '', linha = [], emAspas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (emAspas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') emAspas = false;
      else campo += c;
    } else if (c === '"') emAspas = true;
    else if (c === ',' || c === ';') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo); campo = '';
      if (linha.length > 1 || linha[0] !== '') linhas.push(linha);
      linha = [];
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

function normalizarPrioridade(valor) {
  const v = String(valor || '').trim().toUpperCase();
  if (v.includes('ALT')) return 'ALTA';
  if (v.includes('BAIX')) return 'BAIXA';
  return 'MEDIA';
}

function mapearLinhaComEnriquecimento(cabecalho, valores, idx) {
  const reg = Object.fromEntries(cabecalho.map((h, i) => [h.trim(), (valores[i] || '').trim()]));
  const bpNum = reg.BP || reg.Bp || reg.bp || String(55000 + idx);
  const baseEnriquecida = DADOS_INICIAIS.find((d) => String(d.bp) === String(bpNum)) || {};

  const urgenciaCsv = (reg.Urgencia || reg.Prioridade || baseEnriquecida.urgencia || 'NORMAL').toUpperCase();
  const prioridade = reg.Prioridade
    ? normalizarPrioridade(reg.Prioridade)
    : baseEnriquecida.prioridade || (urgenciaCsv === 'ALTA' ? 'ALTA' : 'MEDIA');
  const laudoStr = baseEnriquecida.laudo || reg.Laudo || 'Pendente';

  const nomesProjeto = EQUIPE_DEPTO_PROJETO.map((e) => e.nome);
  const respPadrao = nomesProjeto[idx % nomesProjeto.length];

  const atividadeVal =
    reg.Atividade ||
    reg.Coluna_A ||
    baseEnriquecida.atividade ||
    COLUNA_A_ATIVIDADES[idx % (COLUNA_A_ATIVIDADES.length - 1)];

  const tipoDesenhoVal =
    reg.Tipo_de_Desenho ||
    reg.TipoDesenho ||
    reg.Coluna_B ||
    baseEnriquecida.tipoDesenho ||
    COLUNA_B_TIPOS_DESENHO[idx % COLUNA_B_TIPOS_DESENHO.length];

  const processoVal =
    reg.Processo ||
    reg.Coluna_D ||
    baseEnriquecida.processo ||
    COLUNA_D_PROCESSOS[idx % COLUNA_D_PROCESSOS.length];

  const rawResp =
    reg.Responsavel_Projeto ||
    reg.Responsavel ||
    baseEnriquecida.responsavelProjeto ||
    respPadrao;
  const responsavelProjetoVal =
    rawResp === 'Alexandre Cardoso'
      ? 'Alexandre C.'
      : rawResp === 'Iara Sabino'
      ? 'Willian Sabino'
      : rawResp;

  const contaNextBPVal =
    reg.Conta ||
    baseEnriquecida.contaNextBP ||
    (atividadeVal === 'DESENVOLVIMENTO DE CROQUI' ? 'CONTA_2_CROQUI' : 'CONTA_1_TOTAL');

  return {
    ...baseEnriquecida,
    bp: bpNum,
    cliente: reg.Cliente || baseEnriquecida.cliente || 'CLIENTE INDUSTRIAL',
    razao: reg.Razao_Social || baseEnriquecida.razao || reg.Cliente || 'CLIENTE INDUSTRIAL LTDA',
    nf: reg.Nota_Fiscal || baseEnriquecida.nf || String(800000 + idx),
    quantidade: Number(baseEnriquecida.quantidade || reg.Quantidade || 2),
    motivoRecebimento: baseEnriquecida.motivoRecebimento || reg.Motivo_Recebimento || 'Manutenção',
    tipoServico: baseEnriquecida.tipoServico || 'Depto. Manutenção + Depto. Projeto',
    filial: baseEnriquecida.filial || reg.Filial || '03.04 - CAMPINAS',
    vendedor: baseEnriquecida.vendedor || reg.Vendedor || 'Vanessa Santos',
    vendedorOriginal: baseEnriquecida.vendedorOriginal || reg.Vendedor || 'Vanessa Santos',
    chegada: reg.Chegada || baseEnriquecida.chegada || '12/11/2026',
    diasAtras: baseEnriquecida.diasAtras ?? 10,
    prazo: reg.Prazo || baseEnriquecida.prazo || '16/11/2026 16:00',
    atraso: baseEnriquecida.atraso || reg.Atraso || 'No Prazo',
    tempoParado: baseEnriquecida.tempoParado || '1 dia',
    prazoEnvio: baseEnriquecida.prazoEnvio || '2 dias',
    gargaloCritico: Boolean(baseEnriquecida.gargaloCritico),
    status: baseEnriquecida.status || reg.Status || 'Em Andamento',
    laudo: laudoStr,
    dimensionalStatus:
      baseEnriquecida.dimensionalStatus ||
      (laudoStr === 'Concluído' ? 'Completo' : 'Aguardando Laudo'),
    etapaMacro:
      baseEnriquecida.etapaMacro ||
      (laudoStr === 'Concluído' ? 'FILA_CROQUI' : 'AGUARDANDO_LAUDO'),
    laudoDifusoInicio:
      reg.Laudo_Manutencao_Difuso ||
      baseEnriquecida.laudoDifusoInicio ||
      (laudoStr === 'Concluído' ? `${reg.Chegada || '28/10/2026'} 09:00` : ''),
    laudoFinalConclusao:
      reg.Laudo_Manutencao_Final ||
      baseEnriquecida.laudoFinalConclusao ||
      (laudoStr === 'Concluído' ? `${reg.Chegada || '28/10/2026'} 15:30` : ''),
    urgencia: urgenciaCsv,
    prioridade,
    atividade: atividadeVal,
    tipoDesenho: tipoDesenhoVal,
    processo: processoVal,
    responsavelProjeto: responsavelProjetoVal,
    contaNextBP: contaNextBPVal,
    tipoComponente:
      reg.Tipo_Componente ||
      baseEnriquecida.tipoComponente ||
      (processoVal === 'ADAPTAÇÃO' ? 'Fuso Esférico Adaptado' : 'Fuso Retificado'),
    solicitadoEmOrder: baseEnriquecida.solicitadoEmOrder || idx + 1,
    solicitadoEm: baseEnriquecida.solicitadoEm || '12/11/2026 09:00',
    solicitadoPor: baseEnriquecida.solicitadoPor || reg.Vendedor || 'Depto. Comercial',
    diametro: reg.Diametro_Primitivo !== undefined && reg.Diametro_Primitivo !== '' ? reg.Diametro_Primitivo : (baseEnriquecida.diametro || ''),
    passo: reg.Passo !== undefined && reg.Passo !== '' ? reg.Passo : (baseEnriquecida.passo || ''),
    compTotal: reg.Comp_Total !== undefined && reg.Comp_Total !== '' ? reg.Comp_Total : (baseEnriquecida.compTotal || ''),
    precisao: reg.Precisao !== undefined && reg.Precisao !== '' ? reg.Precisao : (baseEnriquecida.precisao || ''),
    diretoriaOverride: Boolean(baseEnriquecida.diretoriaOverride),
    diretoriaAutorizador: baseEnriquecida.diretoriaAutorizador || '',
    diretoriaMotivo: baseEnriquecida.diretoriaMotivo || '',
    diretoriaTimestamp: baseEnriquecida.diretoriaTimestamp || 0,
    emailComprovante: baseEnriquecida.emailComprovante || '',
    gantt: baseEnriquecida.gantt || { inicio: 2, laudo: 2, croqui: 2, desenho: 2, manut: 2, limite: 12 },
    // Campos de rastreamento adicionais
    dataFinalizacao: baseEnriquecida.dataFinalizacao || (laudoStr === 'Concluído' ? reg.Chegada || baseEnriquecida.chegada : ''),
    usuarioFinalizacao: baseEnriquecida.usuarioFinalizacao || (laudoStr === 'Concluído' ? baseEnriquecida.responsavelProjeto || 'Não informado' : ''),
    primeiroAcesso: baseEnriquecida.primeiroAcesso || reg.Chegada || baseEnriquecida.chegada || '',
    tempoTotalProcesso: calcularTempoTotalProcesso(baseEnriquecida),
    diasParadosCalculados: calcularDiasParados(baseEnriquecida),
    historicoProcessos: baseEnriquecida.historicoProcessos || [],
  };
}

export async function carregarDados() {
  try {
    const resp = await fetch('/historico_bps_desenho.csv', { cache: 'no-store' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const texto = await resp.text();
    const [cabecalho, ...linhas] = parseCSV(texto);
    if (!cabecalho || !linhas.length) throw new Error('CSV vazio');
    const mapeados = linhas.map((vals, idx) => mapearLinhaComEnriquecimento(cabecalho, vals, idx));
    const bpsMapeadosSet = new Set(mapeados.map((m) => String(m.bp)));
    const extras = DADOS_INICIAIS.filter((d) => !bpsMapeadosSet.has(String(d.bp)));
    return ordenarFilaBPs([...mapeados, ...extras]);
  } catch (err) {
    console.warn('Não foi possível carregar o CSV; usando dados de demonstração.', err);
    return ordenarFilaBPs(DADOS_INICIAIS);
  }
}
