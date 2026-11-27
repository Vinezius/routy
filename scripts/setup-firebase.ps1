<#
  Configura o Firebase do Routy em um comando (Windows PowerShell).
  Pré-requisitos:
    1. firebase-tools instalado e logado (firebase login)
    2. Termos do Google Cloud aceitos uma vez em https://console.cloud.google.com/

  Uso:
    powershell -ExecutionPolicy Bypass -File scripts/setup-firebase.ps1
    powershell -ExecutionPolicy Bypass -File scripts/setup-firebase.ps1 -ProjectId meu-id -Location southamerica-east1
#>
param(
  [string]$ProjectId = 'routy-habitos',
  [string]$Location = 'southamerica-east1'
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) $Path), $Text, (New-Object System.Text.UTF8Encoding $false))
}

function Invoke-FirebaseJson([string[]]$FirebaseArgs) {
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $raw = & firebase @FirebaseArgs --json 2>$null } finally { $ErrorActionPreference = $prev }
  $json = ($raw -join "`n") | ConvertFrom-Json
  if ($json.status -ne 'success') { throw ($json.error | Out-String) }
  return $json.result
}

Write-Host "1/5 Projeto $ProjectId" -ForegroundColor Cyan
$projects = Invoke-FirebaseJson @('projects:list')
if (-not ($projects | Where-Object { $_.projectId -eq $ProjectId })) {
  try {
    try {
      Invoke-FirebaseJson @('projects:create', $ProjectId, '--display-name', 'Routy') | Out-Null
    } catch {
      # o projeto pode já existir no Google Cloud sem o Firebase: tenta só adicionar o Firebase
      Invoke-FirebaseJson @('projects:addfirebase', $ProjectId) | Out-Null
    }
  } catch {
    Write-Host ""
    Write-Host "Não consegui criar o projeto. As causas mais comuns:" -ForegroundColor Yellow
    Write-Host "  - Termos do Google Cloud ainda não aceitos: abra https://console.cloud.google.com/ e aceite."
    Write-Host "  - ID '$ProjectId' já usado por outra pessoa: rode de novo com -ProjectId outro-id"
    throw
  }
  Write-Host "   criado"
} else {
  Write-Host "   já existe"
}

Write-Utf8NoBom .firebaserc (@{ projects = @{ default = $ProjectId } } | ConvertTo-Json)

Write-Host "2/5 App web" -ForegroundColor Cyan
$apps = Invoke-FirebaseJson @('apps:list', 'WEB', '--project', $ProjectId)
$app = $apps | Where-Object { $_.displayName -eq 'Routy Web' } | Select-Object -First 1
if (-not $app) {
  $app = Invoke-FirebaseJson @('apps:create', 'WEB', 'Routy Web', '--project', $ProjectId)
  Write-Host "   criado"
}
$appId = $app.appId

Write-Host "3/5 Configuração (.env.local)" -ForegroundColor Cyan
$cfg = (Invoke-FirebaseJson @('apps:sdkconfig', 'WEB', $appId, '--project', $ProjectId)).sdkConfig
$vapid = ''
if (Test-Path .env.local) {
  $old = Get-Content .env.local | Where-Object { $_ -match '^VITE_FIREBASE_VAPID_KEY=' }
  if ($old) { $vapid = ($old -split '=', 2)[1] }
}
$envText = @"
VITE_FIREBASE_API_KEY=$($cfg.apiKey)
VITE_FIREBASE_AUTH_DOMAIN=$($cfg.projectId).web.app
VITE_FIREBASE_PROJECT_ID=$($cfg.projectId)
VITE_FIREBASE_STORAGE_BUCKET=$($cfg.storageBucket)
VITE_FIREBASE_MESSAGING_SENDER_ID=$($cfg.messagingSenderId)
VITE_FIREBASE_APP_ID=$($cfg.appId)
VITE_FIREBASE_VAPID_KEY=$vapid
"@
Write-Utf8NoBom .env.local $envText

Write-Host "4/5 Firestore em $Location" -ForegroundColor Cyan
try {
  Invoke-FirebaseJson @('firestore:databases:create', '(default)', '--location', $Location, '--project', $ProjectId) | Out-Null
  Write-Host "   criado"
} catch {
  if ("$_" -match 'already exists|ALREADY_EXISTS') { Write-Host "   já existe" } else { throw }
}

Write-Host "5/5 Regras de segurança" -ForegroundColor Cyan
& firebase deploy --only firestore:rules,firestore:indexes --project $ProjectId --non-interactive
if ($LASTEXITCODE -ne 0) { throw 'Falha ao publicar as regras do Firestore.' }

Write-Host ""
Write-Host "Pronto! Falta só 1 passo manual:" -ForegroundColor Green
Write-Host "  Console > Authentication > Começar > Método de login > Google > Ativar"
Write-Host "  https://console.firebase.google.com/project/$ProjectId/authentication/providers"
Write-Host ""
Write-Host "E, para o login funcionar no iPhone com o app instalado, adicione ao cliente OAuth Web:" -ForegroundColor Yellow
Write-Host "  https://$ProjectId.web.app/__/auth/handler   (Google Auth Platform > Clientes)"
