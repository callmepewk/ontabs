# Impressão digital do conteúdo que será commitado (arquivos de scripts\git_delivery_manifest.txt).
# Usada pela validação nativa (grava) e pela entrega Git (confere): a validação precisa ser do mesmo conteúdo.
function Get-ManifestContentHash {
  param([Parameter(Mandatory)][string]$Repo)
  $manifest = Join-Path $Repo 'scripts\git_delivery_manifest.txt'
  if (-not (Test-Path $manifest)) { return '' }
  $lines = Get-Content $manifest -Encoding UTF8 | Where-Object { $_ -and -not $_.StartsWith('#') } | Sort-Object
  $acc = foreach ($f in $lines) {
    $full = Join-Path $Repo $f
    if (Test-Path -LiteralPath $full) { "$f=$((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash)" } else { "$f=MISSING" }
  }
  $sha = [Security.Cryptography.SHA256]::Create()
  return ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($acc -join "`n")))) -replace '-', '')
}
