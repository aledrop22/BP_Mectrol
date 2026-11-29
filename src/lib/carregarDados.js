import { ordenarFilaBPs } from './filaEngine.js';

function mapearRegistro(reg, idx) {
  const bpNum = String(reg.BP || '').trim();
  if (!bpNum) return null;

  const quantidade = reg.Quantidade === '' || reg.Quantidade == null
    ? null
    : Number(String(reg.Quantidade).replace(',', '.'));
  if (quantidade !== null && !Number.isFinite(quantidade)) {
    throw new Error(`Quantidade inválida no registro BP ${bpNum}.`);
  }

  return {
    bp: bpNum,
    solicitacao: reg.Solicitacao || bpNum,
    cliente: reg.Cliente || '',
    razao: reg.Razao_Social || '',
    nf: reg.Nota_Fiscal || '',
    quantidade: quantidade === null ? null : Math.round(quantidade),
    motivoRecebimento: reg.Motivo_Recebimento || '',
    defeito: reg.Defeito || '',
    tipoServico: '',
    filial: reg.Filial || '',
    assistente: reg.Assistente || '',
    vendedor: reg.Vendedor || '',
    vendedorOriginal: reg.Vendedor || '',
    chegada: reg.Chegada || '',
    diasAtras: 0,
    prazo: reg.Prazo || '',
    atraso: reg.Atraso || '',
    tempoParado: '',
    prazoEnvio: '',
    gargaloCritico: false,
    status: reg.Status || '',
    laudo: reg.Laudo || '',
    dimensionalStatus: reg.Dimensional_Status || '',
    etapaMacro: reg.Etapa_Macro || '',
    laudoDifusoInicio: reg.Laudo_Manutencao_Difuso || '',
    laudoFinalConclusao: reg.Laudo_Manutencao_Final || '',
    urgencia: (reg.Urgencia || 'NORMAL').toUpperCase(),
    prioridade: (reg.Prioridade || 'MEDIA').toUpperCase(),
    solicitadoEmOrder: idx + 1,
    solicitadoEm: reg.Solicitado_Em || '',
    solicitadoPor: reg.Solicitante || '',
    responsavel: reg.Responsavel || '',
    categoriaSolicitacao: reg.Categoria_Solicitacao || '',
    atividade: reg.Atividade || '',
    historico: Array.isArray(reg.Historico) ? reg.Historico : [],
    descricao: reg.Descricao || '',
    diametro: reg.Diametro_Primitivo || '',
    passo: reg.Passo || '',
    compUtil: reg.Comp_Util || '',
    compTotal: reg.Comp_Total || '',
    precisao: reg.Precisao || '',
    diretoriaOverride: false,
    diretoriaAutorizador: '',
    diretoriaMotivo: '',
    diretoriaTimestamp: 0,
    emailComprovante: '',
    gantt: { inicio: 0, laudo: 0, croqui: 0, desenho: 0, manut: 0, limite: 0 },
  };
}

const FONTES_BPS = [
  {
    conta: 'croqui',
    contaNome: 'Conta Croqui',
    urls: ['/api/bps', '/historico_bps_desenho.json'],
  },
  {
    conta: 'total',
    contaNome: 'Conta Acesso Total',
    urls: ['/historico_bps_desenho_total.json'],
  },
];

const CAMPOS_COMPLETUDE = [
  'Cliente',
  'Nota_Fiscal',
  'Filial',
  'Vendedor',
  'Descricao',
  'Defeito',
  'Motivo_Recebimento',
];

function completudeRegistro(reg) {
  const campos = CAMPOS_COMPLETUDE.filter(
    (campo) => reg[campo] != null && String(reg[campo]).trim() !== ''
  ).length;
  const historico = Array.isArray(reg.Historico) ? reg.Historico.length : 0;
  return campos + historico;
}

async function buscarFonte(fonte) {
  let ultimoErro;
  for (const origem of fonte.urls) {
    try {
      const resp = await fetch(origem, { cache: 'no-store' });
      if (resp.ok) {
        const payload = await resp.json();
        if (payload && Array.isArray(payload.registros) && payload.registros.length) {
          return {
            ...payload,
            conta: payload.conta || fonte.conta,
            contaNome: payload.contaNome || fonte.contaNome,
          };
        }
        ultimoErro = new Error('O armazenamento não retornou registros de BP válidos.');
      } else {
        ultimoErro = new Error(`Não foi possível carregar os dados de BPs (HTTP ${resp.status}).`);
        ultimoErro.status = resp.status;
      }
    } catch (error) {
      ultimoErro = error;
    }
  }
  return { erro: ultimoErro };
}

export async function carregarDados() {
  const fontes = await Promise.all(FONTES_BPS.map(buscarFonte));
  const payloads = fontes.filter((fonte) => fonte && Array.isArray(fonte.registros));
  const ultimoErro = fontes.map((fonte) => fonte?.erro).find(Boolean);

  if (!payloads.length) {
    throw ultimoErro || new Error('Não foi possível carregar os dados de BPs.');
  }

  const porBp = new Map();
  for (const payload of payloads) {
    for (const reg of payload.registros) {
      const bp = String(reg.BP || reg.Solicitacao || '').trim();
      if (!bp) continue;
      const existente = porBp.get(bp);
      if (!existente) {
        porBp.set(bp, {
          reg,
          contas: [payload.conta],
          contaNomes: [payload.contaNome],
        });
      } else {
        if (!existente.contas.includes(payload.conta)) {
          existente.contas.push(payload.conta);
          existente.contaNomes.push(payload.contaNome);
        }
        if (completudeRegistro(reg) > completudeRegistro(existente.reg)) {
          existente.reg = reg;
        }
      }
    }
  }

  const registros = [...porBp.values()].sort((a, b) => Number(a.reg.BP) - Number(b.reg.BP));
  if (!registros.length) throw new Error('O armazenamento não retornou registros de BP válidos.');

  const mapeados = registros
    .map((item, idx) => {
      const mapped = mapearRegistro(item.reg, idx);
      if (!mapped) return null;
      mapped.contas = item.contas;
      mapped.contaNomes = item.contaNomes;
      return mapped;
    })
    .filter(Boolean);
  if (!mapeados.length) throw new Error('O armazenamento não retornou registros de BP válidos.');
  return ordenarFilaBPs(mapeados);
}
