import React, { useState, useMemo, useEffect } from 'react';
import {
  RefreshCw,
  Layers,
  UserCheck,
  Filter,
  Eye,
  Clock,
  Flame,
} from 'lucide-react';
import {
  CONTAS_NEXT_BP_CONFIG,
  COLUNA_B_TIPOS_DESENHO,
  COLUNA_D_PROCESSOS,
} from '../data/dados';
import {
  calcularResumoOlharClinicoNextBP,
  obterEquipeFilial,
} from '../lib/filaEngine';

const COR_POR_ATIVIDADE = {
  'AVALIAÇÃO DA ADAPTAÇÃO - PCP': '#F59E0B',
  'CONFECCIONAR DESENHO - ETAPA 01': '#38BDF8',
  'CONFECCIONAR DESENHO - ETAPA 02': '#0284C7',
  'CONFERIR E CADASTRAR': '#A855F7',
  'AJUSTAR DESENHO NÃO APROVADO': '#EF4444',
  'AJUSTAR DESENHO NÃO APROVADO - ETAPA 02': '#DC2626',
  'ANEXAR DESENHO NO SISTEMA': '#22C55E',
  'DESENVOLVIMENTO DE CROQUI': '#F97316',
};

export default function PainelOlharClinicoNextBP({
  bps = [],
  filiaisDb = [],
  contaNextBP = 'SINCRONIZADA',
  onMudarContaNextBP = () => {},
  bpSelecionadoId,
  onSelecionarBp = () => {},
  onSincronizarEspelhoAgora = () => {},
}) {
  // Filtros clínicos de Atividade, Tipo de Desenho, Prioridade (Alta -> Média -> Baixa), Processo e Responsável Depto. Projeto
  const [filtroAtividade, setFiltroAtividade] = useState('TODAS');
  const [filtroTipoDesenho, setFiltroTipoDesenho] = useState('TODOS');
  const [filtroPrioridade, setFiltroPrioridade] = useState('TODAS');
  const [filtroProcesso, setFiltroProcesso] = useState('TODOS');
  const [filtroResponsavelProjeto, setFiltroResponsavelProjeto] = useState('TODOS');
  // Paginação da tabela clínica: exibe apenas os 20 primeiros itens por padrão para otimizar o espaço na tela
  const [limiteTabelaClinica, setLimiteTabelaClinica] = useState(20);

  // Cronômetro real de 60 segundos (1 minuto) para espelhamento automático do Next BP
  const [segundosRestantes, setSegundosRestantes] = useState(60);
  const [ultimaLeituraHora, setUltimaLeituraHora] = useState('12:04:00');

  useEffect(() => {
    const agora = new Date();
    setUltimaLeituraHora(
      agora.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );

    const timer = setInterval(() => {
      setSegundosRestantes((prev) => {
        if (prev <= 1) {
          const novoAgora = new Date();
          setUltimaLeituraHora(
            novoAgora.toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })
          );
          onSincronizarEspelhoAgora(true);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onSincronizarEspelhoAgora]);

  const handleForcarSyncManual = () => {
    const agora = new Date();
    setUltimaLeituraHora(
      agora.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
    setSegundosRestantes(60);
    onSincronizarEspelhoAgora(false);
  };

  // Resumo calculado pelos 3 acessos de sincronização
  const resumoClinico = useMemo(
    () => calcularResumoOlharClinicoNextBP(bps, contaNextBP),
    [bps, contaNextBP]
  );

  // Lista filtrada pelas seleções de Atividade, Tipo de Desenho, Prioridade (Alta -> Média -> Baixa), Processo e Responsável Depto. Projeto
  const linhasClinicasFiltradas = useMemo(() => {
    return resumoClinico.itensAtivosOrdenados.filter((item) => {
      const rawResp = item.responsavelProjeto || 'Alexandre C.';
      const respNorm =
        rawResp === 'Alexandre Cardoso'
          ? 'Alexandre C.'
          : rawResp === 'Iara Sabino'
          ? 'Willian Sabino'
          : rawResp;
      const matchAtiv =
        filtroAtividade === 'TODAS' || item.atividade === filtroAtividade;
      const matchTipo =
        filtroTipoDesenho === 'TODOS' || item.tipoDesenho === filtroTipoDesenho;
      const matchPrio =
        filtroPrioridade === 'TODAS' || item.prioridade === filtroPrioridade;
      const matchProc =
        filtroProcesso === 'TODOS' || item.processo === filtroProcesso;
      const matchResp =
        filtroResponsavelProjeto === 'TODOS' ||
        respNorm === filtroResponsavelProjeto;
      return matchAtiv && matchTipo && matchPrio && matchProc && matchResp;
    });
  }, [
    resumoClinico.itensAtivosOrdenados,
    filtroAtividade,
    filtroTipoDesenho,
    filtroPrioridade,
    filtroProcesso,
    filtroResponsavelProjeto,
  ]);

  const limparFiltrosClinicos = () => {
    setFiltroAtividade('TODAS');
    setFiltroTipoDesenho('TODOS');
    setFiltroPrioridade('TODAS');
    setFiltroProcesso('TODOS');
    setFiltroResponsavelProjeto('TODOS');
  };

  const temFiltroAtivo =
    filtroAtividade !== 'TODAS' ||
    filtroTipoDesenho !== 'TODOS' ||
    filtroPrioridade !== 'TODAS' ||
    filtroProcesso !== 'TODOS' ||
    filtroResponsavelProjeto !== 'TODOS';

  const prioridadeAtivaObj = useMemo(
    () =>
      resumoClinico.porPrioridade.find((p) => p.prioridade === filtroPrioridade) ||
      null,
    [resumoClinico.porPrioridade, filtroPrioridade]
  );

  return (
    <section
      aria-label="Olhar Clínico Next BP: Sincronização, Demanda por Prioridade e Equipe Depto. Projeto"
      className="rounded-xl border p-3.5 space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* CABEÇALHO DO ESPELHO VISUAL NEXT BP + 3 ACESSOS DE SINCRONIZAÇÃO + CICLO DE 1 MINUTO */}
      <div
        className="pb-3 border-b flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--accent-text)' }}
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Olhar Clínico • Sincronização Next BP em Tempo Real</span>
            </span>
            <span
              className="text-[11px] font-mono font-bold px-2 py-0.5 rounded border"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              100% Visual • Sem necessidade de abrir BP por BP
            </span>
          </div>
          <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            As atividades são executadas dentro do <strong>Next BP</strong>. Quando encerradas lá, saem automaticamente desta visão na atualização a cada <strong>1 minuto</strong>.
          </p>
        </div>

        {/* Seletor dos 3 Acessos de Sincronização + Cronômetro de 1 Minuto */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {CONTAS_NEXT_BP_CONFIG.map((c) => {
              const ativa = contaNextBP === c.id;
              const badgeCount =
                c.id === 'SINCRONIZADA'
                  ? resumoClinico.qtdConta1Total + resumoClinico.qtdConta2Croqui
                  : c.id === 'CONTA_1_TOTAL'
                  ? resumoClinico.qtdConta1Total
                  : resumoClinico.qtdConta2Croqui;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onMudarContaNextBP(c.id)}
                  className="px-2.5 py-1 rounded-md text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5"
                  style={{
                    backgroundColor: ativa ? 'var(--accent-primary)' : 'transparent',
                    color: ativa ? '#FFFFFF' : 'var(--text-secondary)',
                  }}
                  title={c.descricao}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>{c.curto}</span>
                  <span
                    className="font-mono text-[10px] px-1.5 py-0.2 rounded"
                    style={{
                      backgroundColor: ativa ? 'rgba(255,255,255,0.2)' : 'var(--bg-elevated)',
                      color: ativa ? '#FFFFFF' : 'var(--text-primary)',
                    }}
                  >
                    {badgeCount}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Indicador de Atualização a Cada 1 Minuto (60s) */}
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono tabular-nums"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              Sync 1 min: <strong className="text-sky-400">{segundosRestantes}s</strong>
            </span>
            <span aria-hidden="true" style={{ color: 'var(--border-strong)' }}>|</span>
            <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              {ultimaLeituraHora}
            </span>
            <button
              type="button"
              onClick={handleForcarSyncManual}
              className="p-1 rounded hover:opacity-80 transition"
              style={{ color: 'var(--accent-text)' }}
              title="Atualizar espelho do Next BP agora"
              aria-label="Atualizar espelho do Next BP agora"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 1. FAIXA SUPERIOR DE INDICADORES POR ATIVIDADE (TOTAL ATIVOS, ADAPTAÇÃO, CONFECÇÃO, AJUSTAR, CONFERIR/ANEXAR, CROQUI) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {[
          {
            id: 'TODOS_ATIVOS',
            titulo: 'Total Ativos (Next BP)',
            valor: resumoClinico.totalBpsAtivos,
            unidade: 'BPs',
            detalhe: `${resumoClinico.totalPecasAtivas} peças (${resumoClinico.fusosAdaptadosPecas} fusos · ${resumoClinico.guiasAdaptadasPecas} guias)`,
            cor: '#38BDF8',
            onClick: limparFiltrosClinicos,
            ativo: !temFiltroAtivo,
          },
          {
            id: 'PCP_ADAPTACAO',
            titulo: 'Avaliação Adaptação - PCP',
            valor: resumoClinico.pcpAdaptacaoBps,
            unidade: 'BPs',
            detalhe: 'Adaptações em avaliação técnica',
            cor: '#F59E0B',
            onClick: () =>
              setFiltroAtividade((prev) =>
                prev === 'AVALIAÇÃO DA ADAPTAÇÃO - PCP' ? 'TODAS' : 'AVALIAÇÃO DA ADAPTAÇÃO - PCP'
              ),
            ativo: filtroAtividade === 'AVALIAÇÃO DA ADAPTAÇÃO - PCP',
          },
          {
            id: 'CONFECCIONAR_DESENHO',
            titulo: 'Confeccionar Desenho (01/02)',
            valor: resumoClinico.confeccionarDesenhoBps,
            unidade: 'BPs',
            detalhe: 'Etapa 01 + Etapa 02 em execução',
            cor: '#0284C7',
            onClick: () =>
              setFiltroAtividade((prev) =>
                prev === 'CONFECCIONAR DESENHO - ETAPA 01'
                  ? 'CONFECCIONAR DESENHO - ETAPA 02'
                  : prev === 'CONFECCIONAR DESENHO - ETAPA 02'
                  ? 'TODAS'
                  : 'CONFECCIONAR DESENHO - ETAPA 01'
              ),
            ativo:
              filtroAtividade === 'CONFECCIONAR DESENHO - ETAPA 01' ||
              filtroAtividade === 'CONFECCIONAR DESENHO - ETAPA 02',
          },
          {
            id: 'AJUSTAR_NAO_APROVADO',
            titulo: 'Ajustar Não Aprovado (01/02)',
            valor: resumoClinico.ajustarNaoAprovadoBps,
            unidade: 'BPs',
            detalhe: 'Desenhos p/ revisão técnica',
            cor: '#EF4444',
            onClick: () =>
              setFiltroAtividade((prev) =>
                prev === 'AJUSTAR DESENHO NÃO APROVADO'
                  ? 'AJUSTAR DESENHO NÃO APROVADO - ETAPA 02'
                  : prev === 'AJUSTAR DESENHO NÃO APROVADO - ETAPA 02'
                  ? 'TODAS'
                  : 'AJUSTAR DESENHO NÃO APROVADO'
              ),
            ativo:
              filtroAtividade === 'AJUSTAR DESENHO NÃO APROVADO' ||
              filtroAtividade === 'AJUSTAR DESENHO NÃO APROVADO - ETAPA 02',
          },
          {
            id: 'CONFERIR_E_ANEXAR',
            titulo: 'Conferir, Cadastrar & Anexar',
            valor: resumoClinico.conferirECadastrarBps + resumoClinico.anexarNoSistemaBps,
            unidade: 'BPs',
            detalhe: `${resumoClinico.conferirECadastrarBps} Conferir · ${resumoClinico.anexarNoSistemaBps} Anexar`,
            cor: '#22C55E',
            onClick: () =>
              setFiltroAtividade((prev) =>
                prev === 'CONFERIR E CADASTRAR'
                  ? 'ANEXAR DESENHO NO SISTEMA'
                  : prev === 'ANEXAR DESENHO NO SISTEMA'
                  ? 'TODAS'
                  : 'CONFERIR E CADASTRAR'
              ),
            ativo:
              filtroAtividade === 'CONFERIR E CADASTRAR' ||
              filtroAtividade === 'ANEXAR DESENHO NO SISTEMA',
          },
          {
            id: 'CROQUI_SINCRONIZADO',
            titulo: 'Desenvolvimento de Croqui',
            valor: resumoClinico.croquiBasicoBps,
            unidade: 'BPs',
            detalhe: 'Sincronização Croqui • Fila ativa',
            cor: '#F97316',
            onClick: () =>
              setFiltroAtividade((prev) =>
                prev === 'DESENVOLVIMENTO DE CROQUI' ? 'TODAS' : 'DESENVOLVIMENTO DE CROQUI'
              ),
            ativo: filtroAtividade === 'DESENVOLVIMENTO DE CROQUI',
          },
        ].map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={card.onClick}
            className="text-left rounded-xl border p-2.5 transition flex flex-col justify-between"
            style={{
              backgroundColor: card.ativo ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
              borderColor: card.ativo ? card.cor : 'var(--border-subtle)',
            }}
          >
            <span
              className="text-[11px] font-extrabold block truncate"
              style={{ color: card.cor }}
            >
              {card.titulo}
            </span>
            <div className="my-1 flex items-baseline gap-1.5">
              <span
                className="text-2xl font-extrabold font-mono tabular-nums leading-none"
                style={{ color: 'var(--text-primary)' }}
              >
                {card.valor}
              </span>
              <span
                className="text-[11px] font-mono font-bold"
                style={{ color: 'var(--text-secondary)' }}
              >
                {card.unidade}
              </span>
            </div>
            <span
              className="text-[10px] block truncate"
              style={{ color: 'var(--text-muted)' }}
            >
              {card.detalhe}
            </span>
          </button>
        ))}
      </div>

      {/* 2. SEGMENTAÇÃO DE DEMANDA POR PRIORIDADE (ORDEM DA MAIOR PARA A MENOR: ALTA → MÉDIA → BAIXA) */}
      <div
        className="rounded-xl border p-3 space-y-3"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-red-400 shrink-0" />
            <div>
              <h3
                className="text-xs font-extrabold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                Demanda por Prioridade — Peças e BPs (Alta → Média → Baixa)
              </h3>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Clique em <strong>Prioridade Alta</strong>, <strong>Prioridade Média</strong> ou <strong>Prioridade Baixa</strong> para inspecionar todos os BPs e peças dentro daquela faixa
              </p>
            </div>
          </div>

          {filtroPrioridade !== 'TODAS' && (
            <button
              type="button"
              onClick={() => setFiltroPrioridade('TODAS')}
              className="px-2.5 py-1 rounded-lg text-xs font-bold border transition"
              style={{
                backgroundColor: 'var(--accent-primary)',
                borderColor: 'var(--accent-primary)',
                color: '#FFFFFF',
              }}
            >
              Mostrar Todas as Prioridades ({resumoClinico.totalBpsAtivos} BPs · {resumoClinico.totalPecasAtivas} peças)
            </button>
          )}
        </div>

        {/* 3 Cards Dedicados: ALTA -> MÉDIA -> BAIXA */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {resumoClinico.porPrioridade.map((p) => {
            const ativo = filtroPrioridade === p.prioridade;
            const cor =
              p.prioridade === 'ALTA'
                ? '#EF4444'
                : p.prioridade === 'MEDIA'
                ? '#F59E0B'
                : '#38BDF8';
            const bgDestaque =
              p.prioridade === 'ALTA'
                ? 'rgba(239, 68, 68, 0.12)'
                : p.prioridade === 'MEDIA'
                ? 'rgba(245, 158, 11, 0.12)'
                : 'rgba(56, 189, 248, 0.12)';
            const totalPecasBase = Math.max(1, resumoClinico.totalPecasAtivas);
            const pctPecas = Math.round((p.pecas / totalPecasBase) * 100);

            return (
              <div
                key={p.prioridade}
                onClick={() =>
                  setFiltroPrioridade(ativo ? 'TODAS' : p.prioridade)
                }
                className="rounded-xl border p-3 space-y-2.5 cursor-pointer transition hover:opacity-95 flex flex-col justify-between"
                style={{
                  backgroundColor: ativo ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                  borderColor: ativo ? cor : 'var(--border-subtle)',
                }}
              >
                {/* Topo do Card de Prioridade */}
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className="text-xs font-extrabold uppercase tracking-wider px-2 py-0.5 rounded inline-block"
                      style={{
                        backgroundColor: bgDestaque,
                        color: cor,
                        border: `1px solid ${cor}`,
                      }}
                    >
                      {p.rotulo}
                    </span>
                    <span
                      className="text-[10px] block mt-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {p.descricao}
                    </span>
                  </div>

                  {/* Quantidade de Peças e BPs na Prioridade */}
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span
                      className="text-2xl font-extrabold block leading-none"
                      style={{ color: cor }}
                    >
                      {p.pecas} <span className="text-xs">peças</span>
                    </span>
                    <span
                      className="text-xs font-bold block mt-0.5"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {p.bps} BPs ({pctPecas}%)
                    </span>
                  </div>
                </div>

                {/* Barra de Proporção de Peças + Divisão Fusos/Guias e Processos */}
                <div className="space-y-1.5">
                  <div
                    className="w-full h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(8, pctPecas)}%`,
                        backgroundColor: cor,
                      }}
                    />
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span>
                      Fusos: <strong style={{ color: 'var(--text-primary)' }}>{p.fusos}</strong> · Guias:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>{p.guias}</strong>
                    </span>
                    <span>
                      Adaptação: <strong style={{ color: 'var(--text-primary)' }}>{p.adaptacoesBps}</strong> · Cad/Atual.:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>{p.cadastroBps}</strong>
                    </span>
                  </div>
                </div>

                {/* Amostra rápida dos BPs dentro desta Prioridade */}
                <div
                  className="pt-2 border-t space-y-1"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span style={{ color: 'var(--text-muted)' }}>
                      Demanda em {p.rotulo}:
                    </span>
                    <span style={{ color: cor }}>
                      {ativo ? 'Exibindo tudo abaixo ✓' : 'Clique p/ ver todos →'}
                    </span>
                  </div>
                  {(p.itens || []).slice(0, 3).map((itemPrio) => (
                    <div
                      key={itemPrio.bp}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFiltroPrioridade(p.prioridade);
                        onSelecionarBp(itemPrio.bp);
                      }}
                      className="rounded-lg border px-2 py-1 text-[11px] flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <span
                        className="font-mono font-bold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        BP #{itemPrio.bp} · <span className="font-sans">{itemPrio.cliente}</span>
                      </span>
                      <span
                        className="font-mono text-[10px] font-bold shrink-0"
                        style={{ color: cor }}
                      >
                        {itemPrio.quantidade} pçs · {itemPrio.responsavelProjeto}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Painel Expandido ao Clicar em Alta, Média ou Baixa mostrando TUDO que tem dentro daquela Prioridade */}
        {prioridadeAtivaObj && (
          <div
            className="rounded-xl border p-3 space-y-2.5"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor:
                prioridadeAtivaObj.prioridade === 'ALTA'
                  ? '#EF4444'
                  : prioridadeAtivaObj.prioridade === 'MEDIA'
                  ? '#F59E0B'
                  : '#38BDF8',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span
                  className="text-xs font-extrabold uppercase tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Detalhamento Completo — {prioridadeAtivaObj.rotulo} ({prioridadeAtivaObj.bps} BPs · {prioridadeAtivaObj.pecas} Peças em Demanda)
                </span>
                <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Todos os BPs ativos classificados em {prioridadeAtivaObj.rotulo}, com atividade, tipo de desenho, processo e responsável do Depto. Projeto
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFiltroPrioridade('TODAS')}
                className="text-xs font-bold underline"
                style={{ color: 'var(--accent-text)' }}
              >
                Fechar seleção de prioridade
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
              {prioridadeAtivaObj.itens.map((bpItem) => {
                const eq = obterEquipeFilial(bpItem.filial, filiaisDb);
                return (
                  <div
                    key={bpItem.bp}
                    onClick={() => onSelecionarBp(bpItem.bp)}
                    className="rounded-lg border p-2.5 space-y-1 cursor-pointer transition hover:opacity-95"
                    style={{
                      backgroundColor:
                        bpSelecionadoId === bpItem.bp
                          ? 'var(--bg-elevated)'
                          : 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <strong
                        className="truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        BP #{bpItem.bp} · <span className="font-sans">{bpItem.cliente}</span>
                      </strong>
                      <span
                        className="font-extrabold text-[11px] shrink-0"
                        style={{ color: 'var(--accent-text)' }}
                      >
                        {bpItem.quantidade} pçs
                      </span>
                    </div>
                    <div
                      className="text-[11px] font-extrabold truncate"
                      style={{
                        color:
                          COR_POR_ATIVIDADE[bpItem.atividade] ||
                          'var(--accent-text)',
                      }}
                    >
                      {bpItem.atividade}
                    </div>
                    <div
                      className="text-[10px] truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {bpItem.tipoDesenho} · {bpItem.processo}
                    </div>
                    <div
                      className="pt-1 border-t flex items-center justify-between text-[10px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span>
                        Depto. Projeto: <strong style={{ color: 'var(--text-primary)' }}>{bpItem.responsavelProjeto}</strong>
                      </span>
                      <span>{eq.curto} ({bpItem.vendedor})</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. QUEM ESTÁ EXECUTANDO NO DEPTO. PROJETO: ALEXANDRE C., JOÃO PAVANI E WILLIAN SABINO */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
              Depto. Projeto — Equipe em Execução no Next BP (Alexandre C. • João Pavani • Willian Sabino)
            </h3>
          </div>
          {filtroResponsavelProjeto !== 'TODOS' && (
            <button
              type="button"
              onClick={() => setFiltroResponsavelProjeto('TODOS')}
              className="text-xs font-bold underline"
              style={{ color: 'var(--accent-text)' }}
            >
              Mostrar os 3 integrantes do Depto. Projeto
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {resumoClinico.equipeProjeto.map((membro) => {
            const selecionado = filtroResponsavelProjeto === membro.nome;
            return (
              <div
                key={membro.id}
                onClick={() =>
                  setFiltroResponsavelProjeto(selecionado ? 'TODOS' : membro.nome)
                }
                className="rounded-xl border p-3 space-y-2.5 cursor-pointer transition hover:opacity-95"
                style={{
                  backgroundColor: selecionado ? 'var(--bg-elevated)' : 'var(--bg-subtle)',
                  borderColor: selecionado ? membro.corHex : 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-extrabold text-white shrink-0"
                      style={{ backgroundColor: membro.corHex }}
                    >
                      {membro.iniciais}
                    </div>
                    <div className="min-w-0">
                      <span
                        className="text-sm font-extrabold block truncate"
                        style={{ color: 'var(--text-primary)' }}
                        title={membro.nomeCompleto || membro.nome}
                      >
                        {membro.nome}
                      </span>
                      <span
                        className="text-[10px] block truncate"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {membro.cargo}
                      </span>
                    </div>
                  </div>

                  <div className="text-right font-mono tabular-nums shrink-0">
                    <span
                      className="text-lg font-extrabold block leading-none"
                      style={{ color: membro.corHex }}
                    >
                      {membro.bps} BPs
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {membro.pecas} peças
                    </span>
                  </div>
                </div>

                {/* Resumo por Prioridade e Processo */}
                <div
                  className="pt-1.5 border-t flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono tabular-nums"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <span>
                    Alta: <strong className="text-red-400">{membro.alta}</strong>
                    {' · '}
                    Média: <strong className="text-amber-400">{membro.media}</strong>
                    {' · '}
                    Baixa: <strong className="text-sky-400">{membro.baixa}</strong>
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Adaptação: <strong>{membro.adaptacoesBps}</strong> · Cad/Atual.: <strong>{membro.cadastroAtualizacaoBps}</strong>
                  </span>
                </div>

                {/* Lista rápida dos BPs que o integrante está fazendo agora */}
                <div className="space-y-1">
                  {membro.itens.slice(0, 3).map((bpItem) => (
                    <div
                      key={bpItem.bp}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelecionarBp(bpItem.bp);
                      }}
                      className="rounded-lg border px-2 py-1 text-[11px] flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <span className="font-mono font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                        BP #{bpItem.bp} · <span className="font-sans">{bpItem.cliente}</span>
                      </span>
                      <span
                        className="text-[10px] font-semibold truncate shrink-0"
                        style={{
                          color:
                            COR_POR_ATIVIDADE[bpItem.atividade] || 'var(--accent-text)',
                        }}
                      >
                        {bpItem.atividade}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. VISUAIS ANALÍTICOS: FUNIL DE ATIVIDADES + CÍRCULOS DE TIPO DE DESENHO E PROCESSO (SEM PRIORIDADE MISTURADA) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Funil Proporcional de Atividades em Andamento (7 colunas) */}
        <div
          className="xl:col-span-7 rounded-xl border p-3 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Atividades em Andamento no Next BP (Clique para Filtrar)
              </h3>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Proporção numérica de BPs e peças (Fusos e Guias) por atividade em execução
              </p>
            </div>
            {filtroAtividade !== 'TODAS' && (
              <button
                type="button"
                onClick={() => setFiltroAtividade('TODAS')}
                className="text-xs font-bold underline"
                style={{ color: 'var(--accent-text)' }}
              >
                Todas as atividades
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {resumoClinico.porAtividade.map((itemAtiv) => {
              const totalBase = Math.max(1, resumoClinico.totalBpsAtivos);
              const pct = Math.round((itemAtiv.bps / totalBase) * 100);
              const larguraBarra = itemAtiv.bps > 0 ? Math.max(14, pct) : 4;
              const corBarra = COR_POR_ATIVIDADE[itemAtiv.atividade] || '#38BDF8';
              const selecionada = filtroAtividade === itemAtiv.atividade;

              return (
                <button
                  key={itemAtiv.atividade}
                  type="button"
                  onClick={() =>
                    setFiltroAtividade(
                      selecionada ? 'TODAS' : itemAtiv.atividade
                    )
                  }
                  className="w-full text-left rounded-lg border px-2.5 py-1.5 transition space-y-1"
                  style={{
                    backgroundColor: selecionada
                      ? 'var(--bg-elevated)'
                      : 'var(--bg-surface)',
                    borderColor: selecionada ? corBarra : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className="font-extrabold truncate"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {itemAtiv.atividade}
                    </span>
                    <span className="font-mono font-bold tabular-nums shrink-0 text-[11px]" style={{ color: corBarra }}>
                      {itemAtiv.bps} BPs · {itemAtiv.pecas} pçs ({pct}%)
                    </span>
                  </div>
                  <div
                    className="w-full h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${larguraBarra}%`,
                        backgroundColor: corBarra,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Painel de Círculos Proporcionais: Tipo de Desenho e Processo (5 colunas — separado de Prioridade) */}
        <div
          className="xl:col-span-5 rounded-xl border p-3 flex flex-col justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                Tipo de Desenho e Processo
              </h3>
              <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Volume de BPs e peças (Fusos e Guias) por categoria técnica
              </p>
            </div>
            {(filtroTipoDesenho !== 'TODOS' || filtroProcesso !== 'TODOS') && (
              <button
                type="button"
                onClick={() => {
                  setFiltroTipoDesenho('TODOS');
                  setFiltroProcesso('TODOS');
                }}
                className="text-xs font-bold underline"
                style={{ color: 'var(--accent-text)' }}
              >
                Resetar seleção
              </button>
            )}
          </div>

          {/* Círculos Proporcionais na Vertical: Tipo de Desenho (acima) & Processo (abaixo) */}
          <div className="flex flex-col gap-2.5 flex-1 justify-center">
            {/* Tipo de Desenho */}
            <div
              className="rounded-xl border p-3 space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider block" style={{ color: 'var(--accent-text)' }}>
                Tipo de Desenho
              </span>
              <div className="flex items-center justify-around gap-4 py-1">
                {resumoClinico.porTipoDesenho.map((td, idx) => {
                  const ativo = filtroTipoDesenho === td.tipoDesenho;
                  const cor = idx === 0 ? '#38BDF8' : '#A855F7';
                  return (
                    <button
                      key={td.tipoDesenho}
                      type="button"
                      onClick={() =>
                        setFiltroTipoDesenho(ativo ? 'TODOS' : td.tipoDesenho)
                      }
                      className="flex flex-col items-center text-center group"
                    >
                      <div
                        className="w-20 h-20 rounded-full border-2 flex flex-col items-center justify-center font-mono tabular-nums transition"
                        style={{
                          borderColor: cor,
                          backgroundColor: ativo
                            ? 'rgba(56, 189, 248, 0.18)'
                            : 'var(--bg-subtle)',
                        }}
                      >
                        <span className="text-lg font-extrabold leading-none" style={{ color: 'var(--text-primary)' }}>
                          {td.bps} <span className="text-[10px]">BPs</span>
                        </span>
                        <span className="text-[10px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {td.pecas} peças
                        </span>
                      </div>
                      <span
                        className="text-[11px] font-bold mt-1.5 leading-tight"
                        style={{ color: ativo ? cor : 'var(--text-secondary)' }}
                      >
                        {td.tipoDesenho === 'NOVO DESENHO COM CADASTRO'
                          ? 'Novo Desenho c/ Cadastro'
                          : 'Atualização de Desenho'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Processo (Adaptação vs Cadastro/Atualização) */}
            <div
              className="rounded-xl border p-3 space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <span className="text-[11px] font-extrabold uppercase tracking-wider block text-amber-400">
                Processo
              </span>
              <div className="flex items-center justify-around gap-4 py-1">
                {resumoClinico.porProcesso.map((pr, idx) => {
                  const ativo = filtroProcesso === pr.processo;
                  const cor = idx === 0 ? '#F59E0B' : '#22C55E';
                  return (
                    <button
                      key={pr.processo}
                      type="button"
                      onClick={() =>
                        setFiltroProcesso(ativo ? 'TODOS' : pr.processo)
                      }
                      className="flex flex-col items-center text-center"
                    >
                      <div
                        className="w-20 h-20 rounded-full border-2 flex flex-col items-center justify-center font-mono tabular-nums transition"
                        style={{
                          borderColor: cor,
                          backgroundColor: ativo
                            ? 'rgba(245, 158, 11, 0.18)'
                            : 'var(--bg-subtle)',
                        }}
                      >
                        <span className="text-lg font-extrabold leading-none" style={{ color: 'var(--text-primary)' }}>
                          {pr.bps} <span className="text-[10px]">BPs</span>
                        </span>
                        <span className="text-[10px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {pr.pecas} peças
                        </span>
                      </div>
                      <span
                        className="text-[11px] font-bold mt-1.5 leading-tight"
                        style={{ color: ativo ? cor : 'var(--text-secondary)' }}
                      >
                        {pr.processo === 'ADAPTAÇÃO'
                          ? 'Adaptação (Fusos / Guias)'
                          : 'Cadastro ou Atualização'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div
            className="rounded-lg border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <span>
              Fusos Adaptados: <strong style={{ color: 'var(--text-primary)' }}>{resumoClinico.fusosAdaptadosPecas} pçs</strong>
            </span>
            <span>
              Guias Adaptadas: <strong style={{ color: 'var(--text-primary)' }}>{resumoClinico.guiasAdaptadasPecas} pçs</strong>
            </span>
          </div>
        </div>
      </div>

      {/* 5. TABELA DE DEMANDA ESPELHADA DO NEXT BP */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <h3 className="text-xs font-extrabold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
              Relação Sincronizada Next BP — Atividade • Tipo de Desenho • Prioridade • Processo
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por Prioridade"
              value={filtroPrioridade}
              onChange={(e) => setFiltroPrioridade(e.target.value)}
              className="rounded px-2 py-1 text-[11px] font-semibold border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="TODAS">Prioridade: Todas (Alta → Média → Baixa)</option>
              <option value="ALTA">Prioridade Alta</option>
              <option value="MEDIA">Prioridade Média</option>
              <option value="BAIXA">Prioridade Baixa</option>
            </select>

            <select
              aria-label="Filtrar por Tipo de Desenho"
              value={filtroTipoDesenho}
              onChange={(e) => setFiltroTipoDesenho(e.target.value)}
              className="rounded px-2 py-1 text-[11px] font-semibold border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="TODOS">Tipo de Desenho: Todos</option>
              {COLUNA_B_TIPOS_DESENHO.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>

            <select
              aria-label="Filtrar por Processo"
              value={filtroProcesso}
              onChange={(e) => setFiltroProcesso(e.target.value)}
              className="rounded px-2 py-1 text-[11px] font-semibold border"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="TODOS">Processo: Todos</option>
              {COLUNA_D_PROCESSOS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>

            {temFiltroAtivo && (
              <button
                type="button"
                onClick={limparFiltrosClinicos}
                className="px-2 py-1 rounded text-[11px] font-bold border"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  borderColor: 'var(--accent-primary)',
                  color: '#FFFFFF',
                }}
              >
                Limpar Filtros ({linhasClinicasFiltradas.length} BPs)
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] table-fixed text-left border-collapse text-xs">
            <colgroup>
              <col className="w-[22%]" />
              <col className="w-[12%]" />
              <col className="w-[14%]" />
              <col className="w-[12%]" />
              <col className="w-[8%]" />
              <col className="w-[12%]" />
              <col className="w-[8%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead>
              <tr
                className="border-b text-[11px] font-bold"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="py-2 px-2.5 whitespace-nowrap">BP / Cliente / Filial</th>
                <th className="py-2 px-2 whitespace-nowrap">Sincronização</th>
                <th className="py-2 px-2 whitespace-nowrap">Atividade</th>
                <th className="py-2 px-2 whitespace-nowrap">Tipo de Desenho</th>
                <th className="py-2 px-2 whitespace-nowrap">Prioridade</th>
                <th className="py-2 px-2 whitespace-nowrap">Processo</th>
                <th className="py-2 px-2 whitespace-nowrap">Peças / Escopo</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Depto. Projeto (Responsável)</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {linhasClinicasFiltradas.length > 0 ? (
                linhasClinicasFiltradas.slice(0, limiteTabelaClinica).map((item) => {
                  const eq = obterEquipeFilial(item.filial, filiaisDb);
                  const selecionado = bpSelecionadoId === item.bp;
                  const corAtiv = COR_POR_ATIVIDADE[item.atividade] || '#38BDF8';
                  const prioRotulo =
                    item.prioridade === 'ALTA'
                      ? 'ALTA'
                      : item.prioridade === 'BAIXA'
                      ? 'BAIXA'
                      : 'MÉDIA';
                  const prioCor =
                    item.prioridade === 'ALTA'
                      ? '#EF4444'
                      : item.prioridade === 'BAIXA'
                      ? '#38BDF8'
                      : '#F59E0B';
                  const rawResp = item.responsavelProjeto || 'Alexandre C.';
                  const respExibido =
                    rawResp === 'Alexandre Cardoso'
                      ? 'Alexandre C.'
                      : rawResp === 'Iara Sabino'
                      ? 'Willian Sabino'
                      : rawResp;

                  return (
                    <tr
                      key={item.bp}
                      onClick={() => onSelecionarBp(item.bp)}
                      className="cursor-pointer transition hover:opacity-95"
                      style={{
                        backgroundColor: selecionado ? 'var(--bg-elevated)' : 'transparent',
                      }}
                    >
                      <td className="py-2 px-2.5 align-top">
                        <div className="font-mono font-extrabold break-words leading-tight" style={{ color: 'var(--text-primary)' }}>
                          BP #{item.bp} · <span className="font-sans">{item.cliente}</span>
                        </div>
                        <div className="text-[10px] break-words leading-tight mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {eq.curto} ({item.vendedor}) · Sup: {eq.coordenador}
                        </div>
                      </td>

                      <td className="py-2 px-2 align-top text-[11px] font-semibold break-words leading-tight">
                        <span
                          style={{
                            color:
                              item.contaNextBP === 'CONTA_2_CROQUI'
                                ? '#F97316'
                                : '#38BDF8',
                          }}
                        >
                          {item.contaNextBP === 'CONTA_2_CROQUI'
                            ? 'Sincronização Croqui'
                            : 'Sincronização Total'}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-top break-words leading-tight">
                        <span
                          className="font-extrabold text-[11px]"
                          style={{ color: corAtiv }}
                        >
                          {item.atividade}
                        </span>
                      </td>

                      <td className="py-2 px-2 align-top text-[11px] font-semibold break-words leading-tight" style={{ color: 'var(--text-primary)' }}>
                        {item.tipoDesenho}
                      </td>

                      <td className="py-2 px-2 align-top font-mono font-extrabold text-[11px]">
                        <span style={{ color: prioCor }}>{prioRotulo}</span>
                      </td>

                      <td className="py-2 px-2 align-top text-[11px] font-semibold break-words leading-tight" style={{ color: 'var(--text-secondary)' }}>
                        {item.processo}
                      </td>

                      <td className="py-2 px-2 align-top font-mono tabular-nums text-[11px] break-words">
                        <strong style={{ color: 'var(--text-primary)' }}>{item.quantidade} un.</strong>
                        <span className="block text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>
                          {item.tipoComponente || 'Fuso Esférico'}
                        </span>
                      </td>

                      <td className="py-2 px-2.5 align-top break-words">
                        <div className="font-extrabold text-xs leading-tight" style={{ color: 'var(--text-primary)' }}>
                          {respExibido}
                        </div>
                        <div className="text-[10px] leading-tight mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          Depto. Projeto · Em execução no Next BP
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="py-6 text-center text-xs"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Nenhum BP ativo encontrado para os filtros selecionados.{' '}
                    <button
                      type="button"
                      onClick={limparFiltrosClinicos}
                      className="font-bold underline ml-1"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      Limpar filtros
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Barra Inferior de Otimização de Espaço: Exibir 20 primeiros itens + Carregar mais dados */}
        <div
          className="px-3.5 py-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            Exibindo{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {Math.min(limiteTabelaClinica, linhasClinicasFiltradas.length)}
            </strong>{' '}
            de{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {linhasClinicasFiltradas.length}
            </strong>{' '}
            BPs ativos (padrão: 20 primeiros para otimizar a tela)
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {linhasClinicasFiltradas.length > limiteTabelaClinica && (
              <button
                type="button"
                onClick={() => setLimiteTabelaClinica((prev) => prev + 20)}
                className="px-3 py-1 rounded-lg text-xs font-extrabold transition"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: '#FFFFFF',
                }}
              >
                Carregar mais dados (+{linhasClinicasFiltradas.length - limiteTabelaClinica} BPs restantes)
              </button>
            )}

            {limiteTabelaClinica > 20 && (
              <button
                type="button"
                onClick={() => setLimiteTabelaClinica(20)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border transition"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-secondary)',
                }}
              >
                Mostrar apenas os 20 primeiros
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
