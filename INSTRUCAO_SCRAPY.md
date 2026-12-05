# Coleta local de BPs

## Coleta local

O portal Beta é uma aplicação autenticada e renderizada em JavaScript. O spider Scrapy existente não faz login nem carrega as atividades reais, por isso não deve ser usado para atualizar os dados.

`python scripts/run_scrapy.py` interrompe a execução intencionalmente: o spider ainda não suporta a autenticação e o fluxo da aplicação Beta. A coleta autenticada usa a API do portal em `scripts/sync_portal_api.js`.

O coletor grava os registros em `local_data/historico_bps_desenho.json` (conta croqui) e `local_data/historico_bps_desenho_total.json` (conta de acesso total) somente quando há alterações. Os caches de comparação ficam em `local_data/portal-sync-cache-<conta>.json`; todos esses arquivos, assim como o log local, são ignorados pelo Git e não devem ser movidos para `public/` manualmente, enviados ao Supabase ou commitados — a publicação em `public/` é feita pelo próprio sincronizador.

Se o log indicar que o token de sessão expirou ou é inválido, o sincronizador tenta entrar novamente sozinho usando as credenciais salvas. Para configurar e-mail e senha do portal uma única vez, abra o painel local (`npm run dev`), expanda "Configuração da Coleta (login automático do portal)" no topo da página e salve as credenciais — elas ficam no Windows Credential Manager (`BP_MECTROL_PORTAL_USER` e `BP_MECTROL_PORTAL_PASS`), nunca em arquivo do projeto. Depois, execute `scripts/run_portal_sync.ps1` para validar a coleta; a tarefa agendada retomará as tentativas automaticamente. Enquanto a API rejeitar a sessão, o último JSON válido é preservado.

## Atualização automática e painel

A tarefa `Mectrol BP dashboard sync` executa a coleta a cada um minuto enquanto a conta do Windows estiver conectada, 100% invisível: o agendador chama `wscript.exe` com `scripts/run_portal_sync_hidden.vbs`, que roda o PowerShell sem criar janela de console (sem flash na tela). Para instalar ou verificar a tarefa, execute `scripts/install_portal_sync_task.ps1`. Cada ciclo roda o sincronizador duas vezes — uma por conta do portal (`--conta=croqui` e `--conta=total`) — e depois publica os JSONs alterados em um único commit/push. Cada sincronização consulta as quatro listas e reutiliza detalhes sem alterações. Uma falha não sobrescreve o último JSON válido; o log fica em `local_data/portal-sync.log`.

O painel integra as duas contas: BPs visíveis nas duas aparecem uma única vez com selo "Contas: ...", e o filtro "Conta" separa as atividades por usuário de origem. O painel se auto-atualiza a cada 60 segundos.

Se a sessão do portal expirar, o sincronizador renova o token sozinho: primeiro tenta as credenciais salvas (`BP_MECTROL_PORTAL_USER`/`BP_MECTROL_PORTAL_PASS`, sufixo `_2` para a conta total) e, na falta delas, abre um Chrome invisível com o perfil da conta (`local_data/portal-browser-profile` para croqui, `local_data/portal-browser-profile-total` para acesso total), onde o portal renova o login automaticamente. Para refazer o login de um perfil uma única vez, execute `node scripts/portal_browser_login.js` (croqui) ou `node scripts/portal_browser_login.js --conta=total` (acesso total).

Para abrir o painel sem senha própria, execute `npm run dev` e acesse `http://127.0.0.1:3000`. Ele lê os JSONs locais e atualiza a tela a cada 60 segundos. O token de sessão e as credenciais de login ficam no Windows Credential Manager porque o portal de origem exige autenticação; não são senhas do painel nem segredos da Vercel.
