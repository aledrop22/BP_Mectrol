import { loginManualNavegador, perfilDirParaConta } from './portal_browser_session.js'

const contaArg = process.argv.find((arg) => arg.startsWith('--conta='))?.split('=')[1] || 'croqui'

loginManualNavegador({ profileDir: perfilDirParaConta(contaArg) })
  .then(() => {
    console.log(`Sessão do portal salva no perfil de automação (${contaArg}). A coleta voltará a atualizar sozinha.`)
    process.exit(0)
  })
  .catch((error) => {
    console.error(`Falha no login manual: ${error.message}`)
    process.exit(1)
  })
