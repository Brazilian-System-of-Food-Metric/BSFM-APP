# Sobe o BSFM v2 inteiro no computador: API (.NET 10) + front (Vite).
#
# Uso:
#   1. edite as duas chaves abaixo (ou deixe vazio);
#   2. .\dev.ps1
#
# Sem BSFM_GEMINI_API_KEY, o reconhecimento por foto fica desligado -- mas a chave
# pode ser colada direto no app, em Perfil > Reconhecimento IA.
# Sem BSFM_GOOGLE_MAPS_KEY, o mapa mostra o aviso e a lista/rotas continuam.

# --- chaves (opcional) -------------------------------------------------------
if (-not $env:BSFM_GEMINI_API_KEY)  { $env:BSFM_GEMINI_API_KEY  = '' }
if (-not $env:BSFM_GOOGLE_MAPS_KEY) { $env:BSFM_GOOGLE_MAPS_KEY = '' }
$env:BSFM_GEMINI_MODEL = 'gemini-2.5-flash'

# --- ambiente ----------------------------------------------------------------
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:BSFM_BD_PROVIDER = 'sqlite'   # banco local em arquivo; nada de Postgres aqui
$env:PORT = '5100'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:BSFM_ORIGENS_PERMITIDAS = 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173'

$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$api = Join-Path $raiz 'v2\backend\BSFM.Api'
$web = Join-Path $raiz 'v2\web'

# Ferramentas recém-instaladas não estão no PATH deste processo: recarrega do
# registro antes de verificar, senão o script acusa "node não encontrado" logo
# depois de instalar o Node.
$env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' +
            [Environment]::GetEnvironmentVariable('Path', 'User') + ';' + $env:Path

if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw 'dotnet nao encontrado. Instale o SDK .NET 10.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'node nao encontrado. Instale o Node.js LTS.' }

if (-not (Test-Path (Join-Path $web 'node_modules'))) {
  Write-Host 'Instalando dependencias do front...'
  Push-Location $web; npm install --no-audit --no-fund; Pop-Location
}

Write-Host 'Subindo API em http://127.0.0.1:5100 ...'
$processoApi = Start-Process -FilePath 'dotnet' -ArgumentList @('run', '--project', $api) `
  -WorkingDirectory $raiz -PassThru -NoNewWindow

Start-Sleep -Seconds 6

Write-Host 'Subindo front em http://127.0.0.1:5173 ...'
$npm = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
if (-not $npm) { $npm = 'npm.cmd' }
$processoWeb = Start-Process -FilePath $npm -ArgumentList @('run', 'dev', '--', '--host', '127.0.0.1', '--port', '5173') `
  -WorkingDirectory $web -PassThru -NoNewWindow

Write-Host ''
Write-Host '---------------------------------------------'
Write-Host ' App:  http://127.0.0.1:5173'
Write-Host ' API:  http://127.0.0.1:5100/api/configuracoes'
Write-Host ' Login de teste: ana@bsfm.dev / SenhaForte#2026'
Write-Host ' Ctrl+C encerra os dois.'
Write-Host '---------------------------------------------'

try {
  Wait-Process -Id $processoApi.Id, $processoWeb.Id
} finally {
  Stop-Process -Id $processoApi.Id, $processoWeb.Id -Force -ErrorAction SilentlyContinue
}
