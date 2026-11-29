import assert from 'node:assert/strict';
import test from 'node:test';
import { carregarDados } from './carregarDados.js';

test('carrega e mapeia registros do JSON local', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url === '/historico_bps_desenho_total.json') return { ok: false, status: 404 };
    assert.equal(url, '/api/bps');
    assert.equal(options.cache, 'no-store');
    return {
      ok: true,
      json: async () => ({
        registros: [{
          BP: '12345',
          Cliente: 'Cliente teste',
          Nota_Fiscal: 'NF-123',
          Quantidade: 2,
          Filial: 'Campinas',
          Vendedor: 'Vendedor teste',
          Defeito: 'Defeito teste',
          Status: 'Pendente',
          Categoria_Solicitacao: 'PENDENCIAS',
        }],
      }),
    };
  };

  try {
    const [bp] = await carregarDados();
    assert.equal(bp.bp, '12345');
    assert.equal(bp.cliente, 'Cliente teste');
    assert.equal(bp.nf, 'NF-123');
    assert.equal(bp.quantidade, 2);
    assert.equal(bp.categoriaSolicitacao, 'PENDENCIAS');
    assert.deepEqual(bp.contas, ['croqui']);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('rejeita JSON sem registros válidos', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ registros: [] }),
  });

  try {
    await assert.rejects(carregarDados(), /não retornou registros de BP válidos/);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('usa o JSON estático quando a API local não existe', async () => {
  const fetchOriginal = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(url);
    if (url === '/api/bps') return { ok: false, status: 404 };
    if (url === '/historico_bps_desenho_total.json') return { ok: false, status: 404 };
    return {
      ok: true,
      json: async () => ({
        registros: [{ BP: '777', Cliente: 'Cliente publicado', Quantidade: 3 }],
      }),
    };
  };

  try {
    const [bp] = await carregarDados();
    assert.deepEqual([...urls].sort(), [
      '/api/bps',
      '/historico_bps_desenho.json',
      '/historico_bps_desenho_total.json',
    ].sort());
    assert.equal(bp.bp, '777');
    assert.deepEqual(bp.contas, ['croqui']);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('mescla o mesmo BP vindo de duas contas sem duplicar', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url === '/api/bps') {
      return {
        ok: true,
        json: async () => ({
          conta: 'croqui',
          contaNome: 'Conta Croqui',
          registros: [{ BP: '900', Cliente: 'Cliente croqui', Quantidade: 1 }],
        }),
      };
    }
    if (url === '/historico_bps_desenho_total.json') {
      return {
        ok: true,
        json: async () => ({
          conta: 'total',
          contaNome: 'Conta Acesso Total',
          registros: [
            { BP: '900', Cliente: 'Cliente total', Quantidade: 1, Defeito: 'Completo' },
            { BP: '901', Cliente: 'Só na total', Quantidade: 2 },
          ],
        }),
      };
    }
    return { ok: false, status: 404 };
  };

  try {
    const bps = await carregarDados();
    assert.equal(bps.length, 2);
    const bp900 = bps.find((item) => item.bp === '900');
    assert.deepEqual(bp900.contas.sort(), ['croqui', 'total']);
    assert.deepEqual(bp900.contaNomes.sort(), ['Conta Acesso Total', 'Conta Croqui']);
    assert.equal(bp900.defeito, 'Completo');
    const bp901 = bps.find((item) => item.bp === '901');
    assert.deepEqual(bp901.contas, ['total']);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('normaliza quantidade para inteiro sem zeros decimais', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url === '/historico_bps_desenho_total.json') return { ok: false, status: 404 };
    return {
      ok: true,
      json: async () => ({
        registros: [{ BP: '778', Quantidade: '10.0' }],
      }),
    };
  };

  try {
    const [bp] = await carregarDados();
    assert.equal(bp.quantidade, 10);
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});

test('preserva assistente e histórico recebido da API', async () => {
  const fetchOriginal = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url === '/historico_bps_desenho_total.json') return { ok: false, status: 404 };
    return {
      ok: true,
      json: async () => ({
        registros: [{
          BP: '54984',
          Solicitacao: '54984',
          Assistente: 'Vanessa Santos',
          Etapa_Macro: 'FILA_CROQUI',
          Historico: [{
            Atividade: 'INFORMAÇÕES PARA RECEBIMENTO',
            Executor: 'Vanessa Santos',
          }],
        }],
      }),
    };
  };

  try {
    const [bp] = await carregarDados();
    assert.equal(bp.solicitacao, '54984');
    assert.equal(bp.assistente, 'Vanessa Santos');
    assert.equal(bp.etapaMacro, 'FILA_CROQUI');
    assert.equal(bp.historico[0].Executor, 'Vanessa Santos');
  } finally {
    globalThis.fetch = fetchOriginal;
  }
});
