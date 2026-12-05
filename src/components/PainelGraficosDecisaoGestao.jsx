import React, { useEffect, useState, useMemo } from 'react';
import { DATA_REFERENCIA_PADRAO } from '../lib/dataReferencia';
import {
  Calendar,
  BarChart3,
  TrendingUp,
  PieChart,
  Target,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Layers,
} from 'lucide-react';
import {
  calcularAnaliticoSeteDiasEPrazos,
  obterEtapaMacroBP,
  obterEquipeFilial,
} from '../lib/filaEngine';
import { formatarDataBR } from '../lib/comparativoExportEngine';
import { dataBRParaIso } from '../lib/dataReferencia';

/**
 * Gráfico de Pizza / Donut em SVG puro, sucinto e interativo.
 */
function GraficoPizzaSVG({ fatias = [], totalBps = 0, totalFusos = 0, fatiaAtivaId, onSelecionarFatia }) {
  const soma = fatias.reduce((acc, f) => acc + (Number(f.bps) || 0), 0);
  const raio = 40;
  const circunferencia = 2 * Math.PI * raio;
  let acumuladoPct = 0;

  return (
    <div className="flex flex-col items-stretch gap-3 w-full min-w-0">
      <div className="relative w-36 h-36 mx-auto shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90 overflow-visible">
          <circle
            cx="50"
            cy="50"
            r={raio}
            fill="transparent"
            stroke="var(--bg-subtle)"
            strokeWidth="16"
          />
          {soma > 0 &&
            fatias.map((f) => {
              const valor = Number(f.bps) || 0;
              if (valor <= 0) return null;
              const frac = valor / soma;
              const compArco = frac * circunferencia;
              const offsetArco = -acumuladoPct * circunferencia;
              acumuladoPct += frac;
              const selecionada = fatiaAtivaId === f.id;

              return (
                <circle
                  key={f.id}
                  cx="50"
                  cy="50"
                  r={raio}
                  fill="transparent"
                  stroke={f.corHex}
                  strokeWidth={selecionada ? '19' : '16'}
                  strokeDasharray={`${compArco} ${circunferencia}`}
                  strokeDashoffset={offsetArco}
                  className="cursor-pointer transition-all hover:opacity-90"
                  onClick={() => onSelecionarFatia(selecionada ? null : f.id)}
                >
                  <title>{`${f.rotulo}: ${f.bps} BPs (${f.fusos} fusos) • ${f.pctBps}%`}</title>
                </circle>
              );
            })}
        </svg>

        {/* Centro do Gráfico de Pizza */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span
            className="text-xl font-extrabold font-mono tabular-nums leading-none"
            style={{ color: 'var(--text-primary)' }}
          >
            {totalBps}
          </span>
          <span className="text-[10px] font-bold uppercase" style={{ color: 'var(--text-secondary)' }}>
            BPs Totais
          </span>
          <span className="text-[10px] font-mono font-bold mt-0.5" style={{ color: 'var(--accent-text)' }}>
            {totalFusos} fusos
          </span>
        </div>
      </div>

      {/* Legenda Interativa das Fatias da Pizza */}
      <div className="flex-1 w-full space-y-1.5">
        {fatias.map((f) => {
          const ativa = fatiaAtivaId === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => onSelecionarFatia(ativa ? null : f.id)}
              className="w-full min-w-0 text-left rounded-lg border px-2.5 py-1.5 transition flex flex-col items-stretch gap-1 text-xs"
              style={{
                backgroundColor: ativa ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                borderColor: ativa ? f.corHex : 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-sm shrink-0"
                  style={{ backgroundColor: f.corHex }}
                />
                <span className="font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                  {f.curto || f.rotulo}
                </span>
              </div>
              <div className="font-mono tabular-nums text-[10px] min-w-0 flex items-center justify-between gap-1.5">
                <strong style={{ color: f.corHex }}>{f.bps} BPs</strong>
                <span style={{ color: 'var(--text-secondary)' }}>({f.fusos} fusos)</span>
                <span
                  className="px-1.5 py-0.2 rounded text-[10px] font-extrabold"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {f.pctBps}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function PainelGraficosDecisaoGestao({
  bps = [],
  filiaisDb = [],
  bpSelecionadoId,
  onSelecionarBp = () => {},
  onMudarEtapaBP = () => {},
}) {
  const dataRefComDados = useMemo(() => {
    const datas = (bps || [])
      .map((item) => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(String(item.dataISO || ''))) {
          return String(item.dataISO);
        }
        return dataBRParaIso(item.chegada);
      })
      .filter((data) => /^\d{4}-\d{2}-\d{2}$/.test(data));

    return datas.sort().at(-1) || DATA_REFERENCIA_PADRAO;
  }, [bps]);

  // Usa a última data real da base para que os últimos 7 dias tenham dados.
  const [dataRefCalendario, setDataRefCalendario] = useState(dataRefComDados);

  useEffect(() => {
    setDataRefCalendario(dataRefComDados);
  }, [dataRefComDados]);
  const [diaSelecionadoIso, setDiaSelecionadoIso] = useState(null);
  // Métrica da Linha sobreposta no gráfico dos 7 dias: 'FUSOS' | 'BPS'
  const [metricaLinha7Dias, setMetricaLinha7Dias] = useState('FUSOS');
  // Dimensão do Gráfico de Cruzamento BPs x Fusos: 'PRIORIDADE' | 'ETAPA'
  const [dimensaoCruzamento, setDimensaoCruzamento] = useState('PRIORIDADE');
  // Dimensão do Gráfico de Pizza: 'PRIORIDADE' | 'PRAZO_SLA' | 'PROCESSO'
  const [dimensaoPizza, setDimensaoPizza] = useState('PRIORIDADE');
  const [fatiaPizzaAtiva, setFatiaPizzaAtiva] = useState(null);
  // Filtro rápido da Matriz de Tomada de Decisão por Prazo
  const [janelaPrazoFoco, setJanelaPrazoFoco] = useState('TODAS');

  const analitico = useMemo(
    () => calcularAnaliticoSeteDiasEPrazos(bps, dataRefCalendario),
    [bps, dataRefCalendario]
  );

  const diaCalendarioAtivo = useMemo(
    () =>
      analitico.diasSeteDias.find((d) => d.dataIso === diaSelecionadoIso) || null,
    [analitico.diasSeteDias, diaSelecionadoIso]
  );

  // Coordenadas da Linha SVG sobre o gráfico de barras dos 7 dias
  const maxBpsDia = Math.max(
    ...analitico.diasSeteDias.map((d) => d.bpsTotal),
    4
  );
  const maxLinhaDia = Math.max(
    ...analitico.diasSeteDias.map((d) =>
      metricaLinha7Dias === 'FUSOS' ? d.fusosTotal : d.bpsTotal
    ),
    4
  );

  const pontosLinha7Dias = analitico.diasSeteDias.map((d, idx) => {
    const val = metricaLinha7Dias === 'FUSOS' ? d.fusosTotal : d.bpsTotal;
    const x = ((idx + 0.5) / 7) * 100;
    const y = 84 - (val / maxLinhaDia) * 66;
    return { x, y, val, dataCurta: d.dataCurta, dataIso: d.dataIso };
  });

  const polylinePoints7Dias = pontosLinha7Dias
    .map((p) => `${p.x},${p.y}`)
    .join(' ');

  // Dados ativos para o Gráfico de Cruzamento BPs x Fusos
  const listaCruzamentoAtiva =
    dimensaoCruzamento === 'PRIORIDADE'
      ? analitico.cruzamentoBpsFusos.porPrioridade
      : analitico.cruzamentoBpsFusos.porEtapa;
  const maxValorCruzamento = Math.max(
    ...listaCruzamentoAtiva.map((i) => Math.max(i.bps, i.fusos)),
    5
  );

  // Dados ativos para o Gráfico de Pizza
  const fatiasPizzaAtivas =
    analitico.pizzaDados[dimensaoPizza] || analitico.pizzaDados.PRIORIDADE;

  return (
    <section
      aria-label="Gráficos Diretos de Entrada (7 Dias), Cruzamento BPs x Fusos, Pizza e Tomada de Decisão por Prazo"
      className="space-y-3"
    >
      {/* =====================================================================
          LINHA 1 DE GRÁFICOS (3 PAINÉIS SUCINTOS E DIRETOS):
          1. Calendário 7 Dias: Gráfico de Barras (Alta/Média/Baixa) + Linha de Entrada (5 colunas)
          2. Cruzamento Quantidade de BPs × Quantidade de Fusos (4 colunas)
          3. Gráfico de Pizza Interativo (Prioridade / SLA Prazo / Processo) (3 colunas)
         ===================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* 1. CALENDÁRIO DOS ÚLTIMOS 7 DIAS + GRÁFICO DE BARRAS (PRIORIDADE) E LINHA (ENTRADA DE BPs E FUSOS) */}
        <div
          className="xl:col-span-5 rounded-xl border p-3.5 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {/* Cabeçalho com Seletor de Calendário 7 Dias */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-sky-400 shrink-0" />
                <h2
                  className="text-xs font-extrabold uppercase tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Entrada de BPs nos Últimos 7 Dias (Barras + Linha)
                </h2>
              </div>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Calendário de {formatarDataBR(analitico.inicio7DiasIso)} a{' '}
                {formatarDataBR(analitico.fim7DiasIso)} • Separado em{' '}
                <strong className="text-red-400">Alta</strong>,{' '}
                <strong className="text-amber-400">Média</strong> e{' '}
                <strong className="text-sky-400">Baixa</strong>
              </p>
            </div>

            {/* Calendário para escolher a data-base dos 7 dias + Alternador da Linha */}
            <div className="flex flex-wrap items-center gap-1.5">
              <label className="flex items-center gap-1 text-[10px] font-bold">
                <span style={{ color: 'var(--text-muted)' }}>Até:</span>
                <input
                  type="date"
                  aria-label="Data base do calendário dos últimos 7 dias"
                  value={dataRefCalendario}
                  min={`${new Date().getFullYear()}-01-01`}
                  max={`${new Date().getFullYear()}-12-31`}
                  onChange={(e) => {
                    setDataRefCalendario(e.target.value || DATA_REFERENCIA_PADRAO);
                    setDiaSelecionadoIso(null);
                  }}
                  className="rounded px-1.5 py-0.5 text-[11px] font-mono border"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  setMetricaLinha7Dias((prev) =>
                    prev === 'FUSOS' ? 'BPS' : 'FUSOS'
                  )
                }
                className="px-2 py-0.5 rounded text-[10px] font-bold border transition"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--accent-text)',
                }}
                title="Alternar curva da linha entre Quantidade de Fusos e Total de BPs"
              >
                Linha: {metricaLinha7Dias === 'FUSOS' ? 'Fusos/Dia' : 'BPs/Dia'}
              </button>
            </div>
          </div>

          {/* Resumo Rápido de Entrada nos 7 Dias por Prioridade (Alta, Média, Baixa) */}
          <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
            <div
              className="rounded-lg border p-1.5"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <span className="text-[10px] font-sans font-bold block" style={{ color: 'var(--text-muted)' }}>
                Total 7 Dias
              </span>
              <strong className="text-sm font-extrabold block" style={{ color: 'var(--text-primary)' }}>
                {analitico.totalBps7Dias} BPs
              </strong>
              <span className="text-[10px]" style={{ color: 'var(--accent-text)' }}>
                {analitico.totalFusos7Dias} fusos
              </span>
            </div>

            <div
              className="rounded-lg border p-1.5"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.08)',
                borderColor: 'rgba(239, 68, 68, 0.35)',
              }}
            >
              <span className="text-[10px] font-sans font-bold text-red-400 block">
                Entraram Alta
              </span>
              <strong className="text-sm font-extrabold text-red-400 block">
                {analitico.alta7DiasBps} BPs
              </strong>
              <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {analitico.alta7DiasFusos} fusos
              </span>
            </div>

            <div
              className="rounded-lg border p-1.5"
              style={{
                backgroundColor: 'rgba(245, 158, 11, 0.08)',
                borderColor: 'rgba(245, 158, 11, 0.35)',
              }}
            >
              <span className="text-[10px] font-sans font-bold text-amber-400 block">
                Entraram Média
              </span>
              <strong className="text-sm font-extrabold text-amber-400 block">
                {analitico.media7DiasBps} BPs
              </strong>
              <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {analitico.media7DiasFusos} fusos
              </span>
            </div>

            <div
              className="rounded-lg border p-1.5"
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.08)',
                borderColor: 'rgba(56, 189, 248, 0.35)',
              }}
            >
              <span className="text-[10px] font-sans font-bold text-sky-400 block">
                Entraram Baixa
              </span>
              <strong className="text-sm font-extrabold text-sky-400 block">
                {analitico.baixa7DiasBps} BPs
              </strong>
              <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {analitico.baixa7DiasFusos} fusos
              </span>
            </div>
          </div>

          {/* Gráfico Combinado: Barras Empilhadas por Prioridade (Alta/Média/Baixa) + Linha SVG de Tendência */}
          <div
            className="rounded-xl border p-2.5 space-y-2 relative"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="relative h-36 pt-4 pb-1 px-1">
              {/* Linha SVG Sobreposta conectando os 7 dias */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-10 overflow-visible"
              >
                <polyline
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="1.6"
                  strokeDasharray="2.5 1.5"
                  points={polylinePoints7Dias}
                />
                {pontosLinha7Dias.map((pt) => (
                  <circle
                    key={pt.dataIso}
                    cx={pt.x}
                    cy={pt.y}
                    r="2.2"
                    fill="#38BDF8"
                    stroke="#FFFFFF"
                    strokeWidth="0.8"
                  />
                ))}
              </svg>

              {/* 7 Colunas do Calendário Diário */}
              <div className="grid grid-cols-7 gap-1.5 h-full items-end relative z-0">
                {analitico.diasSeteDias.map((dia) => {
                  const selecionado = diaSelecionadoIso === dia.dataIso;
                  const alturaTotalPct =
                    dia.bpsTotal > 0
                      ? Math.max(18, Math.round((dia.bpsTotal / maxBpsDia) * 85))
                      : 6;
                  const totalDiaSeg = Math.max(1, dia.bpsTotal);
                  const pctAlta = (dia.bpsAlta / totalDiaSeg) * 100;
                  const pctMedia = (dia.bpsMedia / totalDiaSeg) * 100;
                  const pctBaixa = (dia.bpsBaixa / totalDiaSeg) * 100;

                  return (
                    <button
                      key={dia.dataIso}
                      type="button"
                      onClick={() =>
                        setDiaSelecionadoIso(selecionado ? null : dia.dataIso)
                      }
                      className="h-full flex flex-col items-center justify-end group rounded-lg px-1 py-0.5 transition"
                      style={{
                        backgroundColor: selecionado
                          ? 'var(--bg-elevated)'
                          : 'transparent',
                        border: selecionado
                          ? '1px solid var(--accent-primary)'
                          : '1px solid transparent',
                      }}
                      title={`${dia.rotuloDia}: ${dia.bpsTotal} BPs (${dia.fusosTotal} fusos) • Alta: ${dia.bpsAlta}, Média: ${dia.bpsMedia}, Baixa: ${dia.bpsBaixa}`}
                    >
                      <span
                        className="text-[10px] font-mono font-extrabold tabular-nums mb-1 leading-none"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {dia.bpsTotal}BP
                        <span className="block text-[9px] font-normal" style={{ color: 'var(--accent-text)' }}>
                          {dia.fusosTotal}f
                        </span>
                      </span>

                      {/* Barra Vertical Empilhada por Prioridade */}
                      <div
                        className="w-full max-w-[26px] rounded-t-md overflow-hidden flex flex-col justify-end transition-all"
                        style={{
                          height: `${alturaTotalPct}%`,
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        {dia.bpsTotal > 0 ? (
                          <>
                            {dia.bpsAlta > 0 && (
                              <div
                                style={{
                                  height: `${pctAlta}%`,
                                  backgroundColor: '#EF4444',
                                }}
                              />
                            )}
                            {dia.bpsMedia > 0 && (
                              <div
                                style={{
                                  height: `${pctMedia}%`,
                                  backgroundColor: '#F59E0B',
                                }}
                              />
                            )}
                            {dia.bpsBaixa > 0 && (
                              <div
                                style={{
                                  height: `${pctBaixa}%`,
                                  backgroundColor: '#38BDF8',
                                }}
                              />
                            )}
                          </>
                        ) : (
                          <div className="w-full h-1 bg-slate-700/40" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Faixa Inferior do Calendário de 7 Dias (Seg a Dom com DD/MM) */}
            <div
              className="grid grid-cols-7 gap-1.5 pt-1.5 border-t text-center"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {analitico.diasSeteDias.map((dia) => {
                const selecionado = diaSelecionadoIso === dia.dataIso;
                return (
                  <button
                    key={dia.dataIso}
                    type="button"
                    onClick={() =>
                      setDiaSelecionadoIso(selecionado ? null : dia.dataIso)
                    }
                    className="rounded py-0.5 transition"
                    style={{
                      backgroundColor: selecionado
                        ? 'var(--accent-primary)'
                        : 'transparent',
                      color: selecionado ? '#FFFFFF' : 'var(--text-secondary)',
                    }}
                  >
                    <span className="text-[9px] font-bold uppercase block leading-none">
                      {dia.diaSemana}
                    </span>
                    <span className="text-[10px] font-mono font-extrabold block mt-0.5 leading-none">
                      {dia.dataCurta}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Legenda Compacta das Barras + Linha */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] font-semibold">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex items-center gap-1 text-red-400">
                  <span className="w-2.5 h-2.5 rounded-xs bg-red-500 inline-block" />
                  Alta
                </span>
                <span className="flex items-center gap-1 text-amber-400">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
                  Média
                </span>
                <span className="flex items-center gap-1 text-sky-400">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-400 inline-block" />
                  Baixa
                </span>
                <span className="flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                  <span>---● Linha ({metricaLinha7Dias === 'FUSOS' ? 'Fusos' : 'BPs'})</span>
                </span>
              </div>
              <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                Média: {analitico.mediaDiariaBps} BP/dia ({analitico.mediaDiariaFusos}f)
              </span>
            </div>
          </div>

          {/* Detalhe ao Clicar em um Dia do Calendário dos 7 Dias */}
          {diaCalendarioAtivo && (
            <div
              className="rounded-lg border p-2.5 space-y-1.5"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--accent-primary)',
              }}
            >
              <div className="flex items-center justify-between text-xs">
                <strong style={{ color: 'var(--text-primary)' }}>
                  Entradas em {diaCalendarioAtivo.rotuloDia}: {diaCalendarioAtivo.bpsTotal} BPs ({diaCalendarioAtivo.fusosTotal} fusos)
                </strong>
                <button
                  type="button"
                  onClick={() => setDiaSelecionadoIso(null)}
                  className="text-[11px] font-bold underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Fechar dia
                </button>
              </div>
              {diaCalendarioAtivo.itens.length > 0 ? (
                <div className="space-y-1">
                  {diaCalendarioAtivo.itens.map((itemDia) => (
                    <div
                      key={itemDia.bp}
                      onClick={() => onSelecionarBp(itemDia.bp)}
                      className="rounded border px-2 py-1 text-[11px] flex items-center justify-between gap-2 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <span className="font-mono font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                        BP #{itemDia.bp} · <span className="font-sans">{itemDia.cliente}</span>
                      </span>
                      <span className="font-mono text-[10px] shrink-0">
                        <strong>{itemDia.quantidade} fusos</strong> ·{' '}
                        <span
                          style={{
                            color:
                              itemDia.prioridade === 'ALTA'
                                ? '#EF4444'
                                : itemDia.prioridade === 'MEDIA'
                                ? '#F59E0B'
                                : '#38BDF8',
                          }}
                        >
                          {itemDia.prioridade}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Nenhum BP registrado nesta data.
                </p>
              )}
            </div>
          )}
        </div>

        {/* 2. GRÁFICO DE CRUZAMENTO: QUANTIDADE DE BPs × QUANTIDADE DE FUSOS (BARRAS DUPLAS + DENSIDADE FUSOS/BP) */}
        <div
          className="xl:col-span-4 rounded-xl border p-3.5 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-amber-400 shrink-0" />
                <h2
                  className="text-xs font-extrabold uppercase tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Cruzamento: Qtd de BPs × Qtd de Fusos
                </h2>
              </div>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Comparativo direto entre volume de BPs, total de fusos e densidade média (Fusos/BP)
              </p>
            </div>

            <div
              className="flex items-center gap-1 p-0.5 rounded-lg border text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                type="button"
                onClick={() => setDimensaoCruzamento('PRIORIDADE')}
                className="px-2 py-0.5 rounded transition"
                style={{
                  backgroundColor:
                    dimensaoCruzamento === 'PRIORIDADE'
                      ? 'var(--accent-primary)'
                      : 'transparent',
                  color:
                    dimensaoCruzamento === 'PRIORIDADE'
                      ? '#FFFFFF'
                      : 'var(--text-secondary)',
                }}
              >
                Por Prioridade
              </button>
              <button
                type="button"
                onClick={() => setDimensaoCruzamento('ETAPA')}
                className="px-2 py-0.5 rounded transition"
                style={{
                  backgroundColor:
                    dimensaoCruzamento === 'ETAPA'
                      ? 'var(--accent-primary)'
                      : 'transparent',
                  color:
                    dimensaoCruzamento === 'ETAPA'
                      ? '#FFFFFF'
                      : 'var(--text-secondary)',
                }}
              >
                Por Etapa
              </button>
            </div>
          </div>

          {/* Barras Duplas Comparativas: BPs vs Fusos + Índice de Cruzamento (Fusos/BP) */}
          <div className="space-y-2.5 my-auto">
            {listaCruzamentoAtiva.map((item) => {
              const largBps =
                item.bps > 0
                  ? Math.max(10, Math.round((item.bps / maxValorCruzamento) * 100))
                  : 3;
              const largFusos =
                item.fusos > 0
                  ? Math.max(14, Math.round((item.fusos / maxValorCruzamento) * 100))
                  : 3;

              return (
                <div
                  key={item.id}
                  className="rounded-lg border p-2 space-y-1.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                      <span
                        className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                        style={{ backgroundColor: item.corHex }}
                      />
                      <span>{item.rotulo}</span>
                    </span>
                    <span
                      className="text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: item.corHex,
                      }}
                    >
                      Média: {item.mediaFusosPorBp} fusos/BP
                    </span>
                  </div>

                  {/* Barra 1: Quantidade de BPs */}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span style={{ color: 'var(--text-secondary)' }}>Qtd BPs</span>
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {item.bps} BPs ({item.pctBps}%)
                      </strong>
                    </div>
                    <div
                      className="w-full h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${largBps}%`,
                          backgroundColor: '#38BDF8',
                        }}
                      />
                    </div>
                  </div>

                  {/* Barra 2: Quantidade de Fusos */}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span style={{ color: 'var(--text-secondary)' }}>Qtd Fusos</span>
                      <strong style={{ color: item.corHex }}>
                        {item.fusos} fusos ({item.pctFusos}%)
                      </strong>
                    </div>
                    <div
                      className="w-full h-2 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${largFusos}%`,
                          backgroundColor: item.corHex,
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Rodapé Resumo do Cruzamento Geral */}
          <div
            className="rounded-lg border px-2.5 py-1.5 text-[11px] font-mono tabular-nums flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              Total: <strong style={{ color: 'var(--text-primary)' }}>{analitico.totalBpsBase} BPs</strong> ×{' '}
              <strong style={{ color: 'var(--accent-text)' }}>{analitico.totalFusosBase} fusos</strong>
            </span>
            <span>
              Densidade Global: <strong style={{ color: 'var(--text-primary)' }}>{analitico.mediaGeralFusosPorBp} fusos/BP</strong>
            </span>
          </div>
        </div>

        {/* 3. GRÁFICO DE PIZZA INTERATIVO (DISTRIBUIÇÃO POR PRIORIDADE, PRAZO SLA OU PROCESSO) */}
        <div
          className="xl:col-span-3 min-w-0 overflow-hidden rounded-xl border p-3.5 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-purple-400 shrink-0" />
                <h2
                  className="text-xs font-extrabold uppercase tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Gráfico de Pizza — Proporção
                </h2>
              </div>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Clique em uma fatia para destacar a proporção de BPs e fusos
              </p>
            </div>

            <select
              aria-label="Selecionar dimensão do Gráfico de Pizza"
              value={dimensaoPizza}
              onChange={(e) => {
                setDimensaoPizza(e.target.value);
                setFatiaPizzaAtiva(null);
              }}
              className="rounded px-2 py-0.5 text-[10px] font-bold border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="PRIORIDADE">Pizza: Por Prioridade (Alta/Média/Baixa)</option>
              <option value="PRAZO_SLA">Pizza: Por Prazo / SLA de Entrega</option>
              <option value="PROCESSO">Pizza: Por Processo (Adaptação/Cadastro)</option>
            </select>
          </div>

          <div className="my-auto">
            <GraficoPizzaSVG
              fatias={fatiasPizzaAtivas}
              totalBps={analitico.totalBpsBase}
              totalFusos={analitico.totalFusosBase}
              fatiaAtivaId={fatiaPizzaAtiva}
              onSelecionarFatia={setFatiaPizzaAtiva}
            />
          </div>

          <div
            className="rounded-lg border px-2.5 py-1.5 text-[10px] flex items-center justify-between"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span>Visão direta de participação no volume total</span>
            {fatiaPizzaAtiva && (
              <button
                type="button"
                onClick={() => setFatiaPizzaAtiva(null)}
                className="font-bold underline"
                style={{ color: 'var(--accent-text)' }}
              >
                Limpar fatia
              </button>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          LINHA 2: RADAR DE TOMADA DE DECISÃO POR PRAZO (O QUE REALMENTE PRECISA SER FEITO DENTRO DOS PRAZOS)
         ===================================================================== */}
      <div
        className="rounded-xl border p-3.5 space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-400 shrink-0" />
            <div>
              <h2
                className="text-xs font-extrabold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                Radar de Tomada de Decisão por Prazo — O Que Precisa Ser Feito Agora (SLA Operacional)
              </h2>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Separação automática dos BPs por janela de vencimento e plano de ação imediato para cumprimento dos prazos estabelecidos
              </p>
            </div>
          </div>

          {/* Filtro Rápido das 3 Janelas de Prazo */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'TODAS', label: `Todas as Janelas (${analitico.totalBpsBase} BPs)` },
              {
                id: 'CRITICO_HOJE',
                label: `🔥 Ação Hoje (${analitico.tomadaDecisaoPrazos.janelas.CRITICO_HOJE.bps} BPs)`,
              },
              {
                id: 'ATENCAO_48H',
                label: `⏱️ Vence 24h–48h (${analitico.tomadaDecisaoPrazos.janelas.ATENCAO_48H.bps} BPs)`,
              },
              {
                id: 'NO_PRAZO',
                label: `✅ No Prazo 3d+ (${analitico.tomadaDecisaoPrazos.janelas.NO_PRAZO.bps} BPs)`,
              },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setJanelaPrazoFoco(btn.id)}
                className="px-2.5 py-1 rounded-md text-[11px] font-bold border transition"
                style={{
                  backgroundColor:
                    janelaPrazoFoco === btn.id
                      ? 'var(--accent-primary)'
                      : 'var(--bg-subtle)',
                  borderColor:
                    janelaPrazoFoco === btn.id
                      ? 'var(--accent-primary)'
                      : 'var(--border-subtle)',
                  color:
                    janelaPrazoFoco === btn.id
                      ? '#FFFFFF'
                      : 'var(--text-secondary)',
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* Top 3 Recomendações Diretas de Tomada de Decisão do Turno */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {analitico.tomadaDecisaoPrazos.recomendacoesDecisao.map((rec) => (
            <div
              key={rec.id}
              className="rounded-xl border p-3 flex flex-col justify-between gap-2"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                borderLeft: `4px solid ${rec.corHex}`,
              }}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[10px] font-extrabold uppercase tracking-wider"
                    style={{ color: rec.corHex }}
                  >
                    {rec.ordem}
                  </span>
                  <span
                    className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {rec.metaPrazo}
                  </span>
                </div>
                <h3
                  className="text-xs font-extrabold leading-snug"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {rec.titulo}
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {rec.descricao}
                </p>
              </div>

              {rec.bpDestaque && (
                <div className="pt-1 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setJanelaPrazoFoco(rec.janelaAlvo);
                      onSelecionarBp(rec.bpDestaque);
                    }}
                    className="text-[11px] font-extrabold inline-flex items-center gap-1 hover:underline"
                    style={{ color: rec.corHex }}
                  >
                    <span>Inspecionar BP #{rec.bpDestaque} agora</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Semáforo Operacional de Prazos: 3 Colunas (1. Fazer Hoje / Prazo Crítico, 2. Vence em 24h-48h, 3. Dentro do Prazo 3+ Dias) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {[
            {
              chave: 'CRITICO_HOJE',
              icone: AlertTriangle,
              subtitulo: 'Prioridade máxima • Risco imediato de atraso se não concluído hoje',
              acaoLabel: 'Avançar / Concluir Etapa',
            },
            {
              chave: 'ATENCAO_48H',
              icone: Clock,
              subtitulo: 'Janela de 24h a 48h • Preparar liberação de Laudo, Croqui ou Desenho',
              acaoLabel: 'Adiantar Fluxo',
            },
            {
              chave: 'NO_PRAZO',
              icone: CheckCircle2,
              subtitulo: 'Horizonte de 3+ dias • Execução cadenciada dentro do SLA estabelecido',
              acaoLabel: 'Ver no Inspetor',
            },
          ]
            .filter(
              (col) =>
                janelaPrazoFoco === 'TODAS' || janelaPrazoFoco === col.chave
            )
            .map((col) => {
              const dadosJanela = analitico.tomadaDecisaoPrazos.janelas[col.chave];
              const Icone = col.icone;

              return (
                <div
                  key={col.chave}
                  className="rounded-xl border p-3 space-y-2.5 flex flex-col justify-between"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: dadosJanela.corHex,
                  }}
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5"
                        style={{ color: dadosJanela.corHex }}
                      >
                        <Icone className="w-4 h-4 shrink-0" />
                        <span>{dadosJanela.rotulo}</span>
                      </span>
                      <span
                        className="font-mono text-xs font-extrabold px-2 py-0.5 rounded"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: dadosJanela.corHex,
                        }}
                      >
                        {dadosJanela.bps} BPs · {dadosJanela.fusos} fusos
                      </span>
                    </div>
                    <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {col.subtitulo}
                    </p>
                  </div>

                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {dadosJanela.itens.length > 0 ? (
                      dadosJanela.itens.slice(0, 6).map((item) => {
                        const eq = obterEquipeFilial(item.filial, filiaisDb);
                        const etapaAtual = obterEtapaMacroBP(item);
                        const proxEtapa =
                          etapaAtual === 'AGUARDANDO_LAUDO' || etapaAtual === 'PRE_BP'
                            ? 'FILA_CROQUI'
                            : etapaAtual === 'FILA_CROQUI'
                            ? 'FILA_DESENHO_FINAL'
                            : 'CONCLUIDO';

                        return (
                          <div
                            key={item.bp}
                            onClick={() => onSelecionarBp(item.bp)}
                            className="rounded-lg border p-2 text-[11px] space-y-1 cursor-pointer transition hover:opacity-95"
                            style={{
                              backgroundColor:
                                bpSelecionadoId === item.bp
                                  ? 'var(--bg-elevated)'
                                  : 'var(--bg-surface)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <strong
                                className="font-mono truncate"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                BP #{item.bp} · <span className="font-sans">{item.cliente}</span>
                              </strong>
                              <span
                                className="font-mono text-[10px] font-extrabold shrink-0"
                                style={{ color: dadosJanela.corHex }}
                              >
                                {item.quantidade} fusos · Prazo: {item.prazoEnvio}
                              </span>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                                {item.atividade || 'DESENVOLVIMENTO DE CROQUI'}
                              </span>
                              <span className="font-bold shrink-0" style={{ color: 'var(--text-primary)' }}>
                                {item.responsavelProjeto || 'Alexandre C.'}
                              </span>
                            </div>

                            <div
                              className="pt-1 border-t flex items-center justify-between gap-2 text-[10px]"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <span style={{ color: 'var(--text-muted)' }}>
                                {eq.curto} ({item.vendedor}) · Parado: {item.tempoParado}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMudarEtapaBP(item.bp, proxEtapa);
                                }}
                                className="px-2 py-0.5 rounded font-bold text-[10px] transition"
                                style={{
                                  backgroundColor: 'var(--bg-subtle)',
                                  color: 'var(--accent-text)',
                                  border: '1px solid var(--border-strong)',
                                }}
                              >
                                {etapaAtual === 'AGUARDANDO_LAUDO'
                                  ? 'Liberar p/ Croqui →'
                                  : etapaAtual === 'FILA_CROQUI'
                                  ? 'Enviar p/ Desenho →'
                                  : 'Concluir BP ✓'}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs py-3 text-center" style={{ color: 'var(--text-muted)' }}>
                        Nenhum BP nesta faixa de prazo.
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </section>
  );
}
