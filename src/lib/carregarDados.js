import { DADOS_INICIAIS } from '../data/dados.js';
import { ordenarFilaBPs, calcularDiasParados, calcularTempoTotalProcesso } from './filaEngine.js';
import { dataBRParaIso, diasEntreIsos } from './dataReferencia.js';

// Texto exibido quando a informação não existe na base. Nunca é preenchido com valor inventado.
export const TEXTO_NAO_INFORMADO = 'Não informado';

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

// Primeiro valor preenchido, na ordem de preferência. O CSV vem sempre antes do cadastro demo.
function escolher(...valores) {
  for (const v of valores) {
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function mapearLinhaComEnriquecimento(cabecalho, valores, idx) {
  const reg = Object.fromEntries(cabecalho.map((h, i) => [h.trim(), (valores[i] || '').trim()]));
  const bpNum = reg.BP || reg.Bp || reg.bp || String(55000 + idx);
  // Cadastro demo com o mesmo número de BP: só preenche campos que o CSV não traz.
  const base = DADOS_INICIAIS.find((d) => String(d.bp) === String(bpNum)) || {};

  const chegada = escolher(reg.Chegada, base.chegada);
  // Dias desde a chegada são calculados a partir da data real (não mais um número fixo).
  const diasAtras = diasEntreIsos(dataBRParaIso(chegada)) ?? (typeof base.diasAtras === 'number' ? base.diasAtras : 0);

  const laudo = escolher(reg.Laudo, base.laudo) || 'Pendente';
  const status = escolher(reg.Status, base.status) || 'Em Andamento';
  const prioridade = normalizarPrioridade(escolher(reg.Prioridade, reg.Urgencia, base.prioridade));

  const atividade = escolher(reg.Atividade, reg.Coluna_A, base.atividade) || TEXTO_NAO_INFORMADO;
  const tipoDesenho = escolher(reg.Tipo_de_Desenho, reg.TipoDesenho, reg.Coluna_B, base.tipoDesenho) || TEXTO_NAO_INFORMADO;
  const processo = escolher(reg.Processo, reg.Coluna_D, base.processo) || TEXTO_NAO_INFORMADO;

  const respBruto = escolher(reg.Responsavel_Projeto, reg.Responsavel, base.responsavelProjeto);
  const responsavelProjeto =
    respBruto === 'Alexandre Cardoso' ? 'Alexandre C.'
    : respBruto === 'Iara Sabino' ? 'Willian Sabino'
    : respBruto || 'Não atribuído';

  const contaNextBP =
    escolher(reg.Conta, base.contaNextBP) ||
    (atividade === 'DESENVOLVIMENTO DE CROQUI' ? 'CONTA_2_CROQUI' : 'CONTA_1_TOTAL');

  const vendedor = escolher(reg.Vendedor, base.vendedor) || TEXTO_NAO_INFORMADO;
  const filial = escolher(reg.Filial, base.filial) || TEXTO_NAO_INFORMADO;
  const cliente = escolher(reg.Cliente, base.cliente) || TEXTO_NAO_INFORMADO;

  const registro = {
    ...base,
    bp: bpNum,
    cliente,
    razao: escolher(reg.Razao_Social, base.razao, reg.Cliente) || TEXTO_NAO_INFORMADO,
    nf: escolher(reg.Nota_Fiscal, base.nf),
    // Quantidade de fusos: o CSV não traz esse campo. Assume 1 por BP (antes era 2 fixo).
    quantidade: Number(escolher(reg.Quantidade, base.quantidade)) || 1,
    motivoRecebimento: escolher(reg.Motivo_Recebimento, base.motivoRecebimento) || TEXTO_NAO_INFORMADO,
    tipoServico: escolher(base.tipoServico) || TEXTO_NAO_INFORMADO,
    filial,
    vendedor,
    vendedorOriginal: vendedor,
    chegada,
    diasAtras,
    prazo: escolher(reg.Prazo, base.prazo),
    atraso: escolher(reg.Atraso, base.atraso) || '—',
    status,
    laudo,
    dimensionalStatus: base.dimensionalStatus || (laudo === 'Concluído' ? 'Completo' : 'Aguardando Laudo'),
    etapaMacro: base.etapaMacro || (laudo === 'Concluído' ? 'FILA_CROQUI' : 'AGUARDANDO_LAUDO'),
    // Datas de laudo: só o que existe no CSV ou no cadastro. Nada é inventado.
    laudoDifusoInicio: escolher(reg.Laudo_Manutencao_Difuso, base.laudoDifusoInicio),
    laudoFinalConclusao: escolher(reg.Laudo_Manutencao_Final, base.laudoFinalConclusao),
    urgencia: prioridade,
    prioridade,
    atividade,
    tipoDesenho,
    processo,
    responsavelProjeto,
    contaNextBP,
    tipoComponente: escolher(reg.Tipo_Componente, base.tipoComponente) || TEXTO_NAO_INFORMADO,
    solicitadoEmOrder: base.solicitadoEmOrder || idx + 1,
    solicitadoEm: escolher(base.solicitadoEm),
    solicitadoPor: escolher(base.solicitadoPor, vendedor),
    diametro: escolher(reg.Diametro_Primitivo, base.diametro),
    passo: escolher(reg.Passo, base.passo),
    compTotal: escolher(reg.Comp_Total, base.compTotal),
    precisao: escolher(reg.Precisao, base.precisao),
    diretoriaOverride: Boolean(base.diretoriaOverride),
    diretoriaAutorizador: base.diretoriaAutorizador || '',
    diretoriaMotivo: base.diretoriaMotivo || '',
    diretoriaTimestamp: base.diretoriaTimestamp || 0,
    emailComprovante: base.emailComprovante || '',
    // Tempos por etapa e prazo de envio só existem no cadastro demo. Para BPs reais ficam vazios.
    gantt: base.gantt || null,
    tempoParado: base.tempoParado || '',
    prazoEnvio: base.prazoEnvio || '',
    dataFinalizacao: base.dataFinalizacao || '',
    usuarioFinalizacao: base.usuarioFinalizacao || '',
    primeiroAcesso: chegada,
    historicoProcessos: base.historicoProcessos || [],
  };

  return {
    ...registro,
    tempoTotalProcesso: calcularTempoTotalProcesso(registro),
    diasParadosCalculados: calcularDiasParados(registro),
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
