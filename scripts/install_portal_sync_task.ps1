$ErrorActionPreference = 'Stop'

$taskName = 'Mectrol BP dashboard sync'
$wrapper = Join-Path $PSScriptRoot 'run_portal_sync_hidden.vbs'
$taskAction = "wscript.exe //B //Nologo `"$wrapper`""

& schtasks.exe /Create /TN $taskName /SC MINUTE /MO 1 /TR $taskAction /F /IT | Out-Null
if ($LASTEXITCODE -ne 0) {
  throw "Não foi possível criar a tarefa agendada (código $LASTEXITCODE)."
}

& schtasks.exe /Query /TN $taskName /V /FO LIST
if ($LASTEXITCODE -ne 0) {
  throw 'A tarefa foi criada, mas não pôde ser verificada.'
}
