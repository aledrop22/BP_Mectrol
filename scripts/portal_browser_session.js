import { chromium } from 'playwright-core'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const portalProfileDir = path.join(root, 'local_data', 'portal-browser-profile')
export const portalProfileDirTotal = path.join(root, 'local_data', 'portal-browser-profile-total')
export const portalUrl = 'https://bp.mectrol.com.br/'

const TOKEN_REGEX = /^[A-Za-z0-9._-]{20,512}$/
const DEFAULT_TIMEOUT_MS = 90000

export function perfilDirParaConta(conta = 'croqui') {
  return conta === 'total' ? portalProfileDirTotal : portalProfileDir
}

async function launchPortalContext({ headless, profileDir = portalProfileDir }) {
  const options = {
    headless,
    viewport: { width: 1366, height: 768 },
    args: ['--disable-blink-features=AutomationControlled'],
  }
  try {
    return await chromium.launchPersistentContext(profileDir, { ...options, channel: 'chrome' })
  } catch {
    return await chromium.launchPersistentContext(profileDir, { ...options, channel: 'msedge' })
  }
}

function extrairTokenDaPagina(page) {
  return page.evaluate(() => {
    const candidatos = [
      window.WS && window.WS.token,
      window.App && window.App.sessao && window.App.sessao.token,
    ]
    return candidatos.find((value) => typeof value === 'string' && value.length >= 20) || null
  }).catch(() => null)
}

export async function obterTokenViaNavegador({ headless = true, timeoutMs = DEFAULT_TIMEOUT_MS, profileDir = portalProfileDir } = {}) {
  const context = await launchPortalContext({ headless, profileDir })
  let tokenHeader = null
  try {
    const page = context.pages()[0] || (await context.newPage())
    page.on('request', (request) => {
      if (tokenHeader) return
      const header = request.headers()['x-auth-token']
      if (header && TOKEN_REGEX.test(header)) tokenHeader = header
    })

    await page.goto(portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })

    const deadline = Date.now() + timeoutMs
    let token = null
    while (Date.now() < deadline && !token) {
      token = (await extrairTokenDaPagina(page)) || tokenHeader
      if (token && TOKEN_REGEX.test(token)) break
      token = null
      await page.waitForTimeout(1000)
    }

    if (!token || !TOKEN_REGEX.test(token)) {
      const formularioLoginVisivel = await page
        .evaluate(() => {
          const form = document.querySelector('.form_login_padrao')
          return Boolean(form && form.offsetParent !== null)
        })
        .catch(() => false)
      if (formularioLoginVisivel) {
        const contaArg = profileDir === portalProfileDirTotal ? ' --conta=total' : ''
        throw new Error(
          `A sessão do navegador de automação expirou e o portal pediu login. Rode "node scripts/portal_browser_login.js${contaArg}" e entre uma vez no navegador que abrir.`
        )
      }
      throw new Error('O navegador de automação não retornou um token de sessão do portal dentro do tempo limite.')
    }

    return token
  } finally {
    await context.close().catch(() => {})
  }
}

export async function loginManualNavegador({ profileDir = portalProfileDir } = {}) {
  const context = await launchPortalContext({ headless: false, profileDir })
  try {
    const page = context.pages()[0] || (await context.newPage())
    let tokenHeader = null
    page.on('request', (request) => {
      if (tokenHeader) return
      const header = request.headers()['x-auth-token']
      if (header && TOKEN_REGEX.test(header)) tokenHeader = header
    })

    await page.goto(portalUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
    console.log('Faça login no portal na janela que abriu.')
    console.log('Dica: marque "Memorizar senha" e "Entrar automaticamente" para a renovação futura ser automática.')
    console.log('Esta janela pode ser fechada depois que o painel carregar. Aguardando sessão...')

    const deadline = Date.now() + 10 * 60 * 1000
    while (Date.now() < deadline) {
      const token = (await extrairTokenDaPagina(page)) || tokenHeader
      if (token && TOKEN_REGEX.test(token)) {
        console.log('Login realizado e sessão capturada com sucesso.')
        return token
      }
      if (page.isClosed()) {
        throw new Error('A janela do navegador foi fechada antes do login ser concluído.')
      }
      await page.waitForTimeout(1000).catch(() => {})
    }
    throw new Error('Tempo limite de 10 minutos para login excedido.')
  } finally {
    await context.close().catch(() => {})
  }
}
