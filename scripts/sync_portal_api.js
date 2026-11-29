import { spawnSync } from 'node:child_process'
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { needsDetailRefresh, recordsChanged, sourceFingerprint } from './portal_sync_cache.js'
import { portalApiValidationError } from './portal_api_response.js'
import { obterTokenViaNavegador, perfilDirParaConta } from './portal_browser_session.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const localDir = path.join(root, 'local_data')
const publicDir = path.join(root, 'public')
const credentialScript = path.join(root, 'scripts', 'credential_manager.ps1')
const apiBase = 'https://bp.mectrol.com.br/webservice/index.php/'
const requestTimeoutMs = 30000
const portalProcess = 'RECEBIMENTO DE MATERIAL EM ESTOQUE'
const portalProcessoIdTotal = '59'

const CONTAS = {
  croqui: {
    arquivo: 'historico_bps_desenho.json',
    nome: 'Conta Croqui',
    session: 'BP_MECTROL_PORTAL_SESSION',
    user: 'BP_MECTROL_PORTAL_USER',
    pass: 'BP_MECTROL_PORTAL_PASS',
  },
  total: {
    arquivo: 'historico_bps_desenho_total.json',
    nome: 'Conta Acesso Total',
    session: 'BP_MECTROL_PORTAL_SESSION_2',
    user: 'BP_MECTROL_PORTAL_USER_2',
    pass: 'BP_MECTROL_PORTAL_PASS_2',
    filtrarProcessoPortal: true,
  },
}

const contaArg = process.argv.find((arg) => arg.startsWith('--conta='))?.split('=')[1] || 'croqui'
const conta = CONTAS[contaArg]
if (!conta) {
  console.error(`Conta desconhecida: ${contaArg}. Use --conta=croqui ou --conta=total.`)
  process.exit(1)
}

const outputPath = path.join(localDir, conta.arquivo)
const publicOutputPath = path.join(publicDir, conta.arquivo)
const cachePath = path.join(localDir, `portal-sync-cache-${contaArg}.json`)
const lockPath = path.join(localDir, `portal-sync-${contaArg}.lock`)
const loginBackoffPath = path.join(localDir, `portal-login-backoff-${contaArg}.json`)
const profileDir = perfilDirParaConta(contaArg)
const credentialTargets = {
  session: conta.session,
  user: conta.user,
  pass: conta.pass,
}
const listTypes = [
  { tipo: 0, category: 'PENDENCIAS', status: 'Pendente', priority: 0 },
  { tipo: 2, category: 'EM_ANDAMENTO', status: 'Em andamento', priority: 1 },
  { tipo: 9, category: 'ATIVIDADES_EXECUTADAS', status: 'Concluído', priority: 2 },
  { tipo: 1, category: 'CONCLUIDAS', status: 'Concluído', priority: 3 },
]

function readCredential(target) {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', credentialScript, '-Mode', 'Read', '-Target', target],
    { encoding: 'utf8', windowsHide: true }
  )
  if (result.error || result.status !== 0) return null
  const value = result.stdout
  return value && value.trim().length > 0 ? value : null
}

function storeCredential(target, value) {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', credentialScript, '-Mode', 'Store', '-Target', target],
    { input: value, encoding: 'utf8', windowsHide: true }
  )
  if (result.error) throw new Error(`Não foi possível gravar a credencial ${target}: ${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`Não foi possível gravar a credencial ${target} no Windows Credential Manager: ${result.stderr.trim()}`)
  }
}

function readPortalToken() {
  const token = readCredential(credentialTargets.session)
  if (!token || !/^[A-Za-z0-9._-]{20,512}$/.test(token)) return null
  return token
}

function base64Utf8(value) {
  return Buffer.from(value, 'utf8').toString('base64')
}

async function lerBackoffLogin() {
  try {
    const state = JSON.parse(await readFile(loginBackoffPath, 'utf8'))
    if (state && Number.isFinite(state.nextAttemptAt)) return state
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return null
}

async function registrarFalhaLogin() {
  const previous = await lerBackoffLogin()
  const failures = (previous?.consecutiveFailures || 0) + 1
  const delayMs = Math.min(15 * 60 * 1000 * 2 ** (failures - 1), 12 * 60 * 60 * 1000)
  await salvarJsonAtomico(loginBackoffPath, {
    consecutiveFailures: failures,
    nextAttemptAt: Date.now() + delayMs,
  })
}

function erroLoginConsumiuTentativa(message) {
  const error = new Error(message)
  error.loginConsumiuTentativa = true
  return error
}

async function loginPortal() {
  const backoff = await lerBackoffLogin()
  if (backoff && Date.now() < backoff.nextAttemptAt) {
    const proxima = new Date(backoff.nextAttemptAt).toLocaleString('pt-BR')
    throw new Error(`Login do portal em espera após ${backoff.consecutiveFailures} falha(s). Próxima tentativa às ${proxima}.`)
  }

  const username = readCredential(credentialTargets.user)
  const password = readCredential(credentialTargets.pass)
  if (!username || !password) {
    throw new Error(
      'Credenciais do portal não configuradas. Salve o e-mail e a senha do portal no painel local (Configuração da Coleta) ou no Windows Credential Manager.'
    )
  }

  try {
    const body = new URLSearchParams({
      username: base64Utf8(username),
      senha: base64Utf8(password),
      token: '',
      servidor_ldap_id: '0',
    })
    const response = await fetch(`${apiBase}login/validar/`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Frontend': 'legado',
      },
      body,
      signal: AbortSignal.timeout(requestTimeoutMs),
    })
    if (!response.ok) {
      throw new Error(`Login do portal respondeu HTTP ${response.status}.`)
    }
    let payload
    try {
      payload = await response.json()
    } catch {
      throw erroLoginConsumiuTentativa('Login do portal retornou JSON inválido.')
    }
    const validationError = portalApiValidationError(payload)
    if (validationError) throw erroLoginConsumiuTentativa(validationError)

    const token = typeof payload?.token === 'string' ? payload.token.trim() : ''
    if (!/^[A-Za-z0-9._-]{20,512}$/.test(token)) {
      throw erroLoginConsumiuTentativa('Login do portal não retornou um token de sessão válido.')
    }
    storeCredential(credentialTargets.session, token)
    await rm(loginBackoffPath, { force: true })
    return token
  } catch (error) {
    if (error.loginConsumiuTentativa) await registrarFalhaLogin()
    throw error
  }
}

function isTokenExpirado(error) {
  return /token de sess[aã]o do portal expirou|token inv[aá]lido/i.test(error?.message || '')
}

function getText(value) {
  if (value == null) return ''
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value).trim()
  }
  if (Array.isArray(value)) return value.map(getText).filter(Boolean).join(', ')
  for (const key of ['valor', 'value', 'text', 'descricao', 'label', 'nome']) {
    if (value[key] != null) return getText(value[key])
  }
  return ''
}

function normalizar(value) {
  return getText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

function formatarData(value) {
  const texto = getText(value)
  if (!texto) return ''
  const iso = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/)
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}${iso[4] ? ` ${iso[4]}` : ''}`
  return texto
}

function numeroBP(row) {
  const numero = getText(row.numero).replace(/\D/g, '')
  if (!numero) throw new Error('A API retornou um processo de BP sem número válido.')
  return numero
}

async function lerCache() {
  let fingerprints = {}
  try {
    const state = JSON.parse(await readFile(cachePath, 'utf8'))
    const validSignatures = state.assinaturas &&
      typeof state.assinaturas === 'object' &&
      !Array.isArray(state.assinaturas) &&
      Object.values(state.assinaturas).every((value) => /^[a-f0-9]{64}$/.test(value))
    if (state.schemaVersion !== 1 || !validSignatures) {
      throw new Error('O cache local de sincronização possui um formato inválido.')
    }
    fingerprints = state.assinaturas
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  try {
    const previousPayload = JSON.parse(await readFile(outputPath, 'utf8'))
    if (!Array.isArray(previousPayload.registros)) {
      throw new Error('O histórico local de BPs possui um formato inválido.')
    }
    const cachedByBp = {}
    for (const record of previousPayload.registros) {
      const aliases = [record.BP, record.Solicitacao].filter(Boolean).map((value) => String(value))
      for (const alias of aliases) {
        cachedByBp[alias] = {
          record,
          sourceFingerprint: fingerprints[record.BP] ?? fingerprints[record.Solicitacao] ?? null,
        }
      }
    }
    return {
      cachedByBp,
      previousPayload,
    }
  } catch (error) {
    if (error.code === 'ENOENT') return { cachedByBp: {}, previousPayload: null }
    throw error
  }
}

async function salvarJsonAtomico(filePath, value) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temporaryPath, filePath)
}

async function requestJson(url, token, attempt = 0) {
  let response
  try {
    response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'X-Auth-Token': token,
        'X-Frontend': 'beta',
      },
      signal: AbortSignal.timeout(requestTimeoutMs),
    })
  } catch (error) {
    if (attempt === 0) return requestJson(url, token, attempt + 1)
    throw error
  }
  if (!response.ok) throw new Error(`API do portal respondeu HTTP ${response.status} em ${url.pathname}.`)
  let payload
  try {
    payload = await response.json()
  } catch {
    throw new Error(`API do portal retornou JSON inválido em ${url.pathname}.`)
  }
  const validationError = portalApiValidationError(payload)
  if (validationError) throw new Error(validationError)
  return payload
}

async function listarProcessos(token, listType) {
  const processos = []
  let skip = 0
  let total = Infinity

  while (skip < total) {
    const url = new URL('solicitacao/listar_todas/', apiBase)
    url.searchParams.set('tipo_listagem', String(listType.tipo))
    if (conta.filtrarProcessoPortal) url.searchParams.set('processo_id', portalProcessoIdTotal)
    url.searchParams.set('tela_listagem', '1')
    url.searchParams.set('dx_grid', 'true')
    url.searchParams.set('skip', String(skip))
    url.searchParams.set('take', '100')
    url.searchParams.set('requireTotalCount', 'true')

    const response = await requestJson(url, token)
    if (!Array.isArray(response.data)) {
      throw new Error(`API do portal não retornou uma lista para tipo ${listType.tipo}.`)
    }
    if (Number.isFinite(Number(response.totalCount))) total = Number(response.totalCount)
    processos.push(...response.data)
    if (!response.data.length) break
    skip += response.data.length
  }

  return processos
}

function mapearElementos(detail) {
  const grupos = detail.formulario?.grupos || detail.grupos || []
  const elementos = grupos.flatMap((grupo) => grupo.elementos || [])
  return elementos
}

function valorCampo(elementos, id) {
  const elemento = elementos.find((item) => item.id_elemento === id)
  return elemento ? getText(elemento.valor) : ''
}

function lerQuantidade(elementos) {
  const tabela = elementos.find((item) => item.id_elemento === 'tab_itens_nf')
  if (!tabela) return null

  const quantidadeCampo = (tabela.campos || []).find((campo) => campo.id_elemento === 'qtde')
  if (!quantidadeCampo) return null
  const chave = String(quantidadeCampo.elem_key)
  const valores = (tabela.valor || []).filter((item) => String(item.elem_key) === chave)
  if (!valores.length) return null

  return valores.reduce((total, item) => {
    const texto = getText(item.valor).replace(/\s/g, '')
    let quantidade
    if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(texto) || /^\d{1,3}(?:\.\d{3})+$/.test(texto)) {
      quantidade = Number(texto.replace(/\./g, '').replace(',', '.'))
    } else {
      quantidade = Number(texto.replace(',', '.'))
    }
    if (!Number.isFinite(quantidade)) throw new Error('A API retornou uma quantidade inválida no detalhe do BP.')
    return total + Math.round(quantidade)
  }, 0)
}

function extractArrival(description) {
  const match = getText(description).match(/DATA\s+DE\s+CHEGADA\s*[:\-]\s*([^\r\n,;]+)/i)
  return match ? match[1].trim() : ''
}

function normalizarTextoHistorico(value) {
  return getText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
}

function lerHistorico(detail) {
  const historico = detail.solicitacao?.historico
  return Array.isArray(historico) ? historico : []
}

function encontrarAtividadeHistorico(historico, termo) {
  const alvo = normalizarTextoHistorico(termo)
  return historico.find((item) =>
    normalizarTextoHistorico(
      item.versao_processo_atividade_descricao ||
      item.versao_processo_atividade_descricao ||
      item.atividade
    ).includes(alvo)
  )
}

function atividadeConcluidaHistorico(historico, termo) {
  const atividade = encontrarAtividadeHistorico(historico, termo)
  return Boolean(atividade && (atividade.entrega || atividade.update_hora))
}

function mapearEtapaPorHistorico(historico, category) {
  if (category === 'CONCLUIDAS') return 'CONCLUIDO'

  const entradaNf = encontrarAtividadeHistorico(historico, 'ENTRADA DE NOTA FISCAL')
  const entradaNfConcluida = Boolean(entradaNf && (entradaNf.entrega || entradaNf.update_hora))
  if (!entradaNfConcluida) return 'PRE_BP'

  const laudoDifuso = encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENÇÃO DE FUSOS')
  const laudoFinal = encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENÇÃO - FINAL') ||
    encontrarAtividadeHistorico(historico, 'LAUDO MANUTENÇÃO-FINAL') ||
    encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENCAO-FINAL')
  const laudoDifusoConcluido = Boolean(laudoDifuso && (laudoDifuso.entrega || laudoDifuso.update_hora))
  const laudoFinalConcluido = Boolean(laudoFinal && (laudoFinal.entrega || laudoFinal.update_hora))

  const croqui = encontrarAtividadeHistorico(historico, 'REALIZAÇÃO DE CROQUI')
  const croquiConcluido = Boolean(croqui && (croqui.entrega || croqui.update_hora))
  if (croquiConcluido) return 'FILA_DESENHO_FINAL'
  if (laudoDifusoConcluido && laudoFinalConcluido) return 'FILA_CROQUI'

  return 'AGUARDANDO_LAUDO'
}

async function detalharProcesso(row, token, category) {
  const id = getText(row.solicitacao_atividade_id)
  if (!id) throw new Error(`O BP ${numeroBP(row)} não possui identificador para consulta de detalhe.`)

  const url = new URL('solicitacao/objeto/', apiBase)
  url.searchParams.set('solicitacao_atividade_id', id)
  const response = await requestJson(url, token)
  const detail = response.formulario
    ? response
    : response.objeto || (typeof response.data === 'object' && response.data) || response
  const elementos = mapearElementos(detail)
  const descricao = getText(row.descricao)
  const info = listTypes.find((item) => item.category === category)
  const entrega = formatarData(row.entrega)
  const prazo = formatarData(row.prazo_execucao)
  const bpSolicitacao = getText(detail.solicitacao_id)
  const bpNumero = bpSolicitacao ? bpSolicitacao.replace(/\D/g, '') : numeroBP(row)
  const historico = lerHistorico(detail)
  const recebimento = historico.find((item) =>
    normalizarTextoHistorico(item.versao_processo_atividade_descricao).includes('INFORMACOES PARA RECEBIMENTO')
  )
  const assistente = getText(recebimento?.executor_nome || recebimento?.usuario_nome)
  const laudoDifuso = encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENÇÃO DE FUSOS')
  const laudoFinal = encontrarAtividadeHistorico(historico, 'LAUDO MANUTENÇÃO-FINAL') ||
    encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENCAO-FINAL') ||
    encontrarAtividadeHistorico(historico, 'LAUDO DE MANUTENCAO - FINAL')
  const etapaMacro = mapearEtapaPorHistorico(historico, category)

  return {
    BP: bpNumero,
    Solicitacao: bpSolicitacao,
    Cliente: valorCampo(elementos, 'cliente_nome') || getText(row.cliente_nome),
    Razao_Social: valorCampo(elementos, 'razao_social'),
    Nota_Fiscal: valorCampo(elementos, 'n_da_nota_f'),
    Quantidade: lerQuantidade(elementos),
    Motivo_Recebimento: valorCampo(elementos, 'motivo_recebimento'),
    Defeito: valorCampo(elementos, 'descreva_o_defeito_'),
    Filial: valorCampo(elementos, 'grupo_comercial_resp'),
    Assistente: assistente,
    Vendedor: valorCampo(elementos, 'vendedor'),
    Chegada: extractArrival(descricao),
    Prazo: prazo,
    Entrega: entrega,
    Atraso: '',
    Status: info.status,
    Solicitado_Em: formatarData(row.data || row.data_solicitacao),
    Solicitante: getText(row.usuario_solicitacao_nome),
    Responsavel: getText(row.usuario_responsavel_nome),
    Categoria_Solicitacao: category,
    Atividade: getText(row.atividade_descricao),
    Descricao: descricao,
    Etapa_Macro: etapaMacro,
    Laudo_Manutencao_Difuso: laudoDifuso?.entrega || laudoDifuso?.update_hora || '',
    Laudo_Manutencao_Final: laudoFinal?.entrega || laudoFinal?.update_hora || '',
    Historico: historico.map((item) => ({
      Atividade: getText(item.versao_processo_atividade_descricao),
      Usuario: getText(item.usuario_nome),
      Executor: getText(item.executor_nome),
      Inicio: formatarData(item.data),
      Entrega: formatarData(item.entrega),
      Concluido: Boolean(item.entrega || item.update_hora),
    })),
  }
}

async function acquireLock() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const lock = await open(lockPath, 'wx')
      await lock.writeFile(String(process.pid))
      return lock
    } catch (error) {
      if (error.code !== 'EEXIST') throw error

      let contents
      let lockInfo
      try {
        [contents, lockInfo] = await Promise.all([
          readFile(lockPath, 'utf8'),
          stat(lockPath),
        ])
      } catch (readError) {
        if (readError.code === 'ENOENT') continue
        throw readError
      }

      const pid = Number(contents.trim())
      let processExists = false
      if (Number.isSafeInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0)
          processExists = true
        } catch (processError) {
          if (processError.code === 'EPERM') processExists = true
          else if (processError.code !== 'ESRCH') throw processError
        }
      } else if (Date.now() - lockInfo.mtimeMs < 120000) {
        processExists = true
      }

      if (processExists) {
        throw new Error('Já existe uma sincronização do portal em andamento.')
      }
      await rm(lockPath, { force: true })
    }
  }
  throw new Error('Não foi possível obter o bloqueio para sincronização do portal.')
}

async function sincronizar(token) {
  const { cachedByBp, previousPayload } = await lerCache()
  const latestByBp = new Map()
  for (const listType of listTypes) {
    const processes = await listarProcessos(token, listType)
    const bpProcesses = processes.filter(
      (row) => normalizar(row.processo_nome).replace(/\s+\d+$/, '') === portalProcess
    )
    for (const row of bpProcesses) {
      const bpSolicitacao = getText(row.solicitacao_id).replace(/\D/g, '')
      const bp = bpSolicitacao || numeroBP(row)
      const previous = latestByBp.get(bp)
      if (!previous || listType.priority < previous.listType.priority) {
        latestByBp.set(bp, { row, listType })
      }
    }
  }

  if (!latestByBp.size) throw new Error('O portal não retornou processos do tipo BP esperado.')

  const records = []
  const nextFingerprints = {}
  let detailedCount = 0
  let reusedCount = 0
  for (const [bp, { row, listType }] of latestByBp) {
    const fingerprint = sourceFingerprint(row, listType.category)
    const previous = cachedByBp[bp]
    let record
    if (needsDetailRefresh(previous, listType.category, fingerprint) ||
        !previous?.record?.Solicitacao ||
        !Object.prototype.hasOwnProperty.call(previous?.record || {}, 'Historico')) {
      record = await detalharProcesso(row, token, listType.category)
      detailedCount += 1
    } else {
      record = previous.record
      reusedCount += 1
    }
    record.Conta = conta.nome
    records.push(record)
    nextFingerprints[record.BP] = fingerprint
  }
  records.sort((a, b) => Number(a.BP) - Number(b.BP))

  const dadosAlterados = recordsChanged(previousPayload?.registros, records)
  const payload = {
    schemaVersion: 1,
    conta: contaArg,
    contaNome: conta.nome,
    atualizadoEm: dadosAlterados
      ? new Date().toISOString()
      : previousPayload.atualizadoEm,
    total: records.length,
    registros: records,
  }
  if (dadosAlterados) await salvarJsonAtomico(outputPath, payload)
  await salvarJsonAtomico(publicOutputPath, payload)
  await salvarJsonAtomico(cachePath, { schemaVersion: 1, assinaturas: nextFingerprints })

  const coverage = Object.fromEntries(
    ['Cliente', 'Nota_Fiscal', 'Quantidade', 'Filial', 'Vendedor', 'Defeito'].map((field) => [
      field,
      records.filter((record) => record[field] !== '' && record[field] != null).length,
    ])
  )
  console.log(JSON.stringify({
    atualizadoEm: payload.atualizadoEm,
    total: records.length,
    dadosAlterados,
    detalhados: detailedCount,
    reutilizados: reusedCount,
    categorias: Object.fromEntries(
      [...latestByBp.values()].reduce((counts, item) => {
        counts.set(item.listType.category, (counts.get(item.listType.category) || 0) + 1)
        return counts
      }, new Map())
    ),
    cobertura: coverage,
  }))
}

async function tentarRenovarToken(mensagemErro) {
  const erros = []
  try {
    return await loginPortal()
  } catch (error) {
    erros.push(error.message)
  }
  try {
    const token = await obterTokenViaNavegador({ profileDir })
    storeCredential(credentialTargets.session, token)
    return token
  } catch (error) {
    erros.push(error.message)
  }
  const detalhes = erros.filter(Boolean).join(' | ')
  throw new Error(detalhes ? `${mensagemErro} Detalhes: ${detalhes}` : mensagemErro)
}

async function obterToken() {
  const token = readPortalToken()
  if (token) return token
  return tentarRenovarToken('Não foi possível obter uma sessão válida do portal.')
}

async function main() {
  await mkdir(localDir, { recursive: true })
  await mkdir(publicDir, { recursive: true })
  const lock = await acquireLock()
  try {
    let token = await obterToken()
    try {
      await sincronizar(token)
    } catch (error) {
      if (!isTokenExpirado(error)) throw error
      token = await tentarRenovarToken('A sessão do portal expirou e não foi possível renová-la.')
      await sincronizar(token)
    }
  } finally {
    await lock.close()
    await rm(lockPath, { force: true })
  }
}

main().catch((error) => {
  console.error(`Sincronização do portal falhou: ${error.message}`)
  process.exitCode = 1
})
