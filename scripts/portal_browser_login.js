import { loginManualNavegador } from './portal_browser_session.js'

loginManualNavegador()
  .then(() => {
    console.log('Sessão do portal salva no perfil de automação. A coleta voltará a atualizar sozinha.')
    process.exit(0)
  })
  .catch((error) => {
    console.error(`Falha no login manual: ${error.message}`)
    process.exit(1)
  })
