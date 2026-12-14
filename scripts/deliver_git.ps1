<#
.SYNOPSIS
    Diretiva Mestre §13 — entrega Git com gate: commit e push do branch recovery/core-remediation.
.DESCRIPTION
    1. Recusa se a validação nativa mais recente (docs\engineering\evidence\ONTABS_MASTER_EVOLUTIONARY_CLOSURE\
       windows_native_*\summary.json) não existir ou tiver qualquer etapa reprovada.
    2. Recusa se o branch atual não for recovery/core-remediation.
    3. Adiciona SOMENTE os arquivos listados em scripts\git_delivery_manifest.txt (nada de "git add .").
    4. Mostra o resumo do que será commitado e pede confirmação (S/N).
    5. Faz o commit e o push SEM force (git push -u origin recovery/core-remediation).
    6. Grava o recibo (SHA local, SHA remoto) na pasta de evidências.
    NÃO faz merge em main: o merge é o Human Gate final, decidido pelo CTO.
#>
[CmdletBinding()]
param([switch]$Yes)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
$branch = 'recovery/core-remediation'
$evRoot = Join-Path $repo 'docs\engineering\evidence\ONTABS_MASTER_EVOLUTIONARY_CLOSURE'

function Fail([string]$m) { Write-Host "[X] $m" -ForegroundColor Red; exit 1 }

# 1. Gate da validação nativa
$latest = Get-ChildItem -Path $evRoot -Directory -Filter 'windows_native_*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
if (-not $latest) { Fail "Nenhuma validação nativa encontrada. Rode VALIDAR_ONTABS_WINDOWS.bat primeiro." }
$summary = Get-Content (Join-Path $latest.FullName 'summary.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $summary.steps) { Fail "summary.json de $($latest.Name) é do formato antigo (sem opções nem impressão digital). Rode VALIDAR_ONTABS_WINDOWS.bat de novo." }
$steps = @($summary.steps)
$failed = @($steps | Where-Object { -not $_.ok })
$required = @('01_npm_ci','02_tsc','03_lint','04_vitest_run1','05_vitest_run2','06_build','07_e2e_closure','08_launcher_cycle1','08_launcher_cycle2','08_launcher_cycle3','09_port_collision','10_orphans','11_job_object_kill','12_backup_restore','13_security')
$absent = @($required | Where-Object { ($steps | ForEach-Object { $_.step }) -notcontains $_ })
if ($failed.Count -gt 0 -or $absent.Count -gt 0) {
    $steps | Format-Table step, exitCode, note -AutoSize | Out-String | Write-Host
    Fail "Validação $($latest.Name) incompleta: $($failed.Count) etapa(s) reprovada(s); ausentes: $($absent -join ', ')."
}
# V-16: validação feita com atalhos (sem túnel/E2E) não libera a entrega
if ($summary.flags.skipTunnel -or $summary.flags.skipE2E) { Fail "A validação $($latest.Name) pulou o túnel ou o E2E. Rode a validação completa." }
# V-16: a validação precisa ser do MESMO conteúdo que será commitado
. (Join-Path $PSScriptRoot 'manifest_hash.ps1')
$nowHash = Get-ManifestContentHash -Repo $repo
if ($summary.manifestContentHash -ne $nowHash) { Fail "Os arquivos mudaram depois da validação $($latest.Name). Rode VALIDAR_ONTABS_WINDOWS.bat de novo." }
Write-Host "[OK] Validação nativa aprovada: $($latest.Name)" -ForegroundColor Green

# 2. Branch
$cur = (& git branch --show-current).Trim()
if ($cur -ne $branch) { Fail "Branch atual é '$cur'; esperado '$branch'." }

# 3. Manifesto explícito
$manifest = Join-Path $repo 'scripts\git_delivery_manifest.txt'
$files = @(Get-Content $manifest -Encoding UTF8 | Where-Object { $_ -and -not $_.StartsWith('#') })
# A validação nativa que liberou o gate também vai no commit, como evidência
$files += @(Get-ChildItem -LiteralPath $latest.FullName -Recurse -File | ForEach-Object { $_.FullName.Substring($repo.Length + 1).Replace('\', '/') })
# V-17: arquivo ausente só é aceito se já for rastreado (a entrega registra a exclusão); senão é erro
$tracked = @(& git ls-files)
$missing = @($files | Where-Object { -not (Test-Path -LiteralPath (Join-Path $repo $_)) -and ($tracked -notcontains $_) })
if ($missing.Count) { Fail "Arquivos do manifesto ausentes e não rastreados: $($missing -join ', ')" }
for ($i = 0; $i -lt $files.Count; $i += 40) {
    $chunk = $files[$i..([math]::Min($i + 39, $files.Count - 1))]
    & git add -A -- @chunk
    if ($LASTEXITCODE -ne 0) { Fail "git add falhou no lote que começa em $($chunk[0])" }
}

# 4. Revisão
Write-Host "`nResumo do que será commitado:" -ForegroundColor Cyan
& git diff --cached --stat | Select-Object -Last 3
$staged = @(& git diff --cached --name-only)
$outside = @($staged | Where-Object { $files -notcontains $_ })
if ($outside.Count) { Fail "Há arquivos no índice fora do manifesto (já estavam staged): $($outside -join ', '). Revise com 'git status'." }
if (-not $Yes) {
    $ans = Read-Host "`nConfirmar commit de $($staged.Count) arquivos e push para origin/$branch (sem force)? [S/N]"
    if ($ans -notmatch '^[sS]') { Write-Host "Cancelado. Nada foi commitado (os arquivos continuam no índice: 'git restore --staged <arquivo>' para retirar)." ; exit 2 }
}

# 5. Commit e push (sem force)
& git commit -F (Join-Path $repo 'scripts\git_delivery_commit_message.txt')
if ($LASTEXITCODE -ne 0) { Fail "git commit falhou." }
$sha = (& git rev-parse HEAD).Trim()
& git push -u origin $branch
$pushCode = $LASTEXITCODE
$remote = ''
if ($pushCode -eq 0) { $remote = ((& git ls-remote origin "refs/heads/$branch") -split "\s+")[0] }

# 6. Recibo
$receipt = [ordered]@{
    at = (Get-Date).ToString('o'); branch = $branch; localCommit = $sha; pushExitCode = $pushCode
    remoteCommit = $remote; pushVerified = ($remote -eq $sha); filesCommitted = $staged.Count
    nativeValidation = $latest.Name; merge = 'NÃO REALIZADO — Human Gate do CTO'
}
$receipt | ConvertTo-Json | Set-Content -Encoding UTF8 (Join-Path $evRoot "git_delivery_receipt_$(Get-Date -Format yyyyMMdd_HHmmss).json")
$receipt | Format-List | Out-String | Write-Host
if ($pushCode -ne 0 -or $remote -ne $sha) { Fail "Commit $sha feito localmente, mas o push NÃO foi confirmado no remoto." }
Write-Host "[OK] Commit $sha publicado em origin/$branch. Merge em main: aguardando o Human Gate." -ForegroundColor Green
exit 0
