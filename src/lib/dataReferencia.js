// Data de referência única do sistema.
// Antes, a data fixa 2026-11-18 estava espalhada em dezenas de pontos do código.
// Agora todos os pontos leem daqui, e a referência é sempre o dia atual (fuso local).

export function obterDataReferenciaIso(agora = new Date()) {
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

// Converte "DD/MM/AAAA" em "AAAA-MM-DD". Retorna '' se o formato não bater.
export function dataBRParaIso(texto) {
  const m = String(texto || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return '';
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// Dias corridos entre uma data ISO e a referência (positivo = passado).
export function diasEntreIsos(isoAnterior, isoReferencia = obterDataReferenciaIso()) {
  if (!isoAnterior || !/^\d{4}-\d{2}-\d{2}$/.test(isoAnterior)) return null;
  const a = new Date(`${isoAnterior}T12:00:00Z`);
  const b = new Date(`${isoReferencia}T12:00:00Z`);
  return Math.round((b - a) / 86400000);
}

// Data e hora no formato "DD/MM/AAAA HH:MM" (formato usado nos campos de texto do BP).
export function formatarDataHoraBR(agora = new Date()) {
  const dd = String(agora.getDate()).padStart(2, '0');
  const mm = String(agora.getMonth() + 1).padStart(2, '0');
  const hh = String(agora.getHours()).padStart(2, '0');
  const mi = String(agora.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${agora.getFullYear()} ${hh}:${mi}`;
}

export const DATA_REFERENCIA_PADRAO = obterDataReferenciaIso();
