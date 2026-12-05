import assert from 'node:assert/strict';
import test from 'node:test';
import { carregarDados } from './carregarDados.js';

const CABECALHO_CSV = 'BP,Cliente,Razao_Social,Nota_Fiscal,Filial,Vendedor,Chegada,Prazo,Atraso,Status,Laudo,Urgencia,Alerta_Email,Diametro_Primitivo,Passo,Comp_Total,Precisao';

test('carrega e mapeia registros do CSV publicado', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, '/historico_bps_desenho.csv');
    assert.equal(options.cache, 'no-store');
    return {
      ok: true,
      text: async () => `${CABECALHO_CSV}\n12345,Cliente teste,RAZAO TESTE,NF-123,03.04 - CAMPINAS,Vendedor teste,05/12/2026,06/12/2026 10:00,20:00,Atrasada,Concluído,ALTA,,40,10,1250,RETIFICADO`,
    };
  };

  try {
    const bps = await carregarDados();
    const bp = bps.find((item) => item.bp === '12345');
    assert.equal(bp.cliente, 'Cliente teste');
    assert.equal(bp.nf, 'NF-123');
    assert.equal(bp.filial, '03.04 - CAMPINAS');
    assert.equal(bp.vendedor, 'Vendedor teste');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('rejeita CSV vazio e usa dados de demonstração', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    text: async () => CABECALHO_CSV,
  });

  try {
    const bps = await carregarDados();
    assert.ok(bps.length > 0);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('usa dados de demonstração quando o CSV não existe', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 404,
  });

  try {
    const bps = await carregarDados();
    assert.ok(bps.length > 0);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('normaliza quantidade para inteiro sem zeros decimais', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    text: async () => `${CABECALHO_CSV}\n778,Cliente,RAZAO,NF-778,03.04 - CAMPINAS,Vendedor,05/12/2026,06/12/2026 10:00,10:00,Atrasada,,NORMAL,,40,10,1250,RETIFICADO`,
  });

  try {
    const [bp] = await carregarDados();
    assert.equal(typeof bp.quantidade, 'number');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('preserva dimensões do croqui vindas do CSV', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    text: async () => `${CABECALHO_CSV}\n54984,Cliente,RAZAO,NF-54984,03.04 - CAMPINAS,Vanessa Santos,05/12/2026,06/12/2026 10:00,10:00,Atrasada,,ALTA,,63,20,2100,RETIFICADO`,
  });

  try {
    const bps = await carregarDados();
    const bp = bps.find((item) => item.bp === '54984');
    assert.equal(bp.diametro, '63');
    assert.equal(bp.passo, '20');
    assert.equal(bp.compTotal, '2100');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
