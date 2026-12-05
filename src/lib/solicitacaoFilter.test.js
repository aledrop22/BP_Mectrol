import test from 'node:test';
import assert from 'node:assert/strict';
import { obterEquipeFilial } from './filaEngine.js';

test('nome da filial prevalece sobre código divergente no portal', () => {
  const curitiba = obterEquipeFilial('03.08 - COMERCIAL CURITIBA');
  const campinas = obterEquipeFilial('03.04 - COMERCIAL CAMPINAS');

  assert.equal(curitiba.curto, 'Curitiba');
  assert.equal(curitiba.assistente, 'Helena Viana');
  assert.equal(campinas.curto, 'Campinas');
});
