$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$localData = Join-Path $root 'local_data'
$logPath = Join-Path $localData 'portal-sync.log'

New-Item -ItemType Directory -Force -Path $localData | Out-Null
Set-Location $root

$falhas = 0

& node.exe (Join-Path $PSScriptRoot 'sync_portal_api.js') --conta=croqui *>> $logPath
if ($LASTEXITCODE -ne 0) { $falhas++ }

& node.exe (Join-Path $PSScriptRoot 'sync_portal_api.js') --conta=total *>> $logPath
if ($LASTEXITCODE -ne 0) { $falhas++ }

& node.exe (Join-Path $PSScriptRoot 'publicar_dados.js') *>> $logPath
if ($LASTEXITCODE -ne 0) { $falhas++ }

exit $falhas
