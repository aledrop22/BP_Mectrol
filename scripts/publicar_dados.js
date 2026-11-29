import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (args) =>
  spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000 })

const arquivos = [
  'public/historico_bps_desenho.json',
  'public/historico_bps_desenho_total.json',
]

try {
  git(['add', '--', ...arquivos])
  const staged = git(['diff', '--cached', '--quiet', '--', ...arquivos])
  if (staged.status === 0) {
    console.log('Dados do portal sem alterações para publicar.')
    process.exit(0)
  }
  const commit = git([
    'commit',
    '-m',
    'Sincronizar BPs do portal automaticamente',
    '--',
    ...arquivos,
  ])
  if (commit.status !== 0) {
    console.error(`Commit automático dos dados falhou: ${(commit.stderr || commit.stdout || '').trim()}`)
    process.exit(1)
  }
  const push = git(['push'])
  if (push.status !== 0) {
    console.error(`Push automático dos dados falhou: ${(push.stderr || push.stdout || '').trim()}`)
    process.exit(1)
  }
  console.log('Dados do portal publicados no GitHub.')
} catch (error) {
  console.error(`Publicação automática dos dados falhou: ${error.message}`)
  process.exit(1)
}
