<#
.SYNOPSIS
    Validação NATIVA no Windows do OnTabs, com evidência gravada (Diretiva Mestre, §8).
.DESCRIPTION
    Etapas (cada uma grava log, código de saída e duração):
      01 npm ci                     08 inicializador: 3 ciclos completos com túnel (-TestOnly)
      02 npx tsc -b                 09 colisão de porta: 3001 ocupada → o inicializador recusa com mensagem
      03 npm run lint               10 órfãos: nenhum processo do OnTabs/cloudflared sobra após os ciclos
      04 npx vitest run (1ª)        11 Job Object: matar o PowerShell do inicializador derruba os filhos
      05 npx vitest run (2ª; detecta instabilidade sem esconder)
      12 backup + restauração verificada (destino temporário)   13 passada adversarial isolada (banco temporário)
      06 npm run build
      07 E2E do fechamento (backend + build, Chrome)
      07b Jornada real do produto com a conta demo (D011)   07c Cobertura de todas as rotas, visitante × demo (D011)
      08 (D011) nos ciclos 1 e 2 a mesma jornada roda PELO TÚNEL, cada ciclo com uma URL nova
      14 (D011) conta demo provisionada e íntegra no banco do teste

    O que altera: node_modules (npm ci), dist\ (build), data\test-*.json (fixtures dos testes) e a pasta de
    evidências. Abre e fecha um Quick Tunnel temporário nas etapas 08 e 11 (URL descartável).
    Não altera o Windows, serviços, firewall nem o AEGIS; não faz commit, push nem deploy.
    D011: todas as etapas que sobem o servidor usam banco e uploads TEMPORÁRIOS (%TEMP%\ontabs-qa-<data>);
    o banco real (data\) e os uploads reais não são abertos para escrita durante a validação.

    Uso (PowerShell, na pasta do ontabs-app):
        powershell -ExecutionPolicy Bypass -File .\scripts\validate_native_windows.ps1
    Opções: -SkipSecurityBaseline  -SkipTunnel (ciclos só locais)  -SkipE2E
#>
[CmdletBinding()]
param([switch]$SkipSecurityBaseline, [switch]$SkipTunnel, [switch]$SkipE2E, [string]$OutDir)

$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$out = if ($OutDir) { $OutDir } else { Join-Path $repo "docs\engineering\evidence\ONTABS_MASTER_EVOLUTIONARY_CLOSURE\windows_native_$stamp" }
New-Item -ItemType Directory -Force -Path $out | Out-Null

$nodeVer = "$((& node -v) 2>$null)".Trim()
$npmVer = "$((& npm -v) 2>$null)".Trim()
$cfVer = "$((& cloudflared --version 2>&1 | Select-Object -First 1))".Trim()
$os = Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, OSArchitecture
[ordered]@{
  collectedAt = (Get-Date).ToString('o'); kind = 'WINDOWS_NATIVE'
  node = $nodeVer; npm = $npmVer; cloudflared = $cfVer; os = $os; psVersion = $PSVersionTable.PSVersion.ToString()
  gitHead = "$((& git rev-parse HEAD) 2>$null)".Trim(); gitBranch = "$((& git branch --show-current) 2>$null)".Trim()
  gitStatusEntries = @(& git status --porcelain 2>$null).Count
} | ConvertTo-Json -Depth 4 | Out-File -Encoding utf8 (Join-Path $out '00_environment.json')

$results = @()
function Add-Result($name, $command, $code, $secs, $log, $note) {
  $script:results += [pscustomobject]@{ step = $name; command = $command; exitCode = $code; ok = ($code -eq 0); seconds = [math]::Round($secs, 1); log = $log; note = $note }
  $color = if ($code -eq 0) { 'Green' } else { 'Red' }
  Write-Host ("    código {0} em {1:N1} s {2}" -f $code, $secs, $note) -ForegroundColor $color
}
function Invoke-Step([string]$name, [string]$command) {
  Write-Host "`n[+] $name  ($command)" -ForegroundColor Cyan
  $log = Join-Path $out "$name.log"
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', "$command > `"$log`" 2>&1" -WorkingDirectory $repo -NoNewWindow -PassThru -Wait
  $sw.Stop()
  Get-Content $log -Tail 5 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray }
  Add-Result $name $command $p.ExitCode $sw.Elapsed.TotalSeconds "$name.log" ''
  return ($p.ExitCode -eq 0)
}
function Get-OnTabsProcesses {
  # V-15: só processos DESTE repositório (node com o caminho do repo na linha de comando) e o cloudflared
  # apontado para a porta do OnTabs; antes contava qualquer cloudflared/node da máquina.
  $repoLow = $repo.ToLower()
  @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
      $cl = "$($_.CommandLine)".ToLower()
      ($_.Name -eq 'cloudflared.exe' -and $cl.Contains('127.0.0.1:3001')) -or
      ($_.Name -eq 'node.exe' -and $cl.Contains($repoLow) -and $cl.Contains('server.ts'))
    } | Select-Object ProcessId, Name, CommandLine)
}
. (Join-Path $PSScriptRoot 'manifest_hash.ps1')
function Test-PortListening([int]$p) { [bool](Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }
function Invoke-Launcher([string]$name, [string[]]$launcherArgs) {
  $log = Join-Path $out "$name.log"
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $repo 'scripts\start_tunnel.ps1')) + $launcherArgs
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList $argList -WorkingDirectory $repo -NoNewWindow -PassThru -Wait `
        -RedirectStandardOutput $log -RedirectStandardError (Join-Path $out "$name.err.log")
  $sw.Stop()
  return @{ code = $p.ExitCode; secs = $sw.Elapsed.TotalSeconds; log = $log }
}

$nodeMajor = 0
[void][int]::TryParse(($nodeVer -replace '^v', '').Split('.')[0], [ref]$nodeMajor)
if ($nodeMajor -lt 20) {
  Write-Host "Node.js $nodeVer encontrado; o OnTabs precisa do v20 ou mais novo." -ForegroundColor Red
  Add-Result '00_node_version' 'node -v' 1 0 '' "node=$nodeVer"
} elseif (Invoke-Step '01_npm_ci' 'npm ci') {
  [void](Invoke-Step '02_tsc' 'npx tsc -b')
  [void](Invoke-Step '03_lint' 'npm run lint')
  [void](Invoke-Step '04_vitest_run1' 'npx vitest run')
  [void](Invoke-Step '05_vitest_run2' 'npx vitest run')
  $built = Invoke-Step '06_build' 'npm run build'

  # 07 — E2E: backend servindo o build (mesma forma do túnel), Chrome via Playwright
  if (-not $SkipE2E -and $built) {
    Write-Host "`n[+] 07_e2e (backend + build, Chrome)" -ForegroundColor Cyan
    $env:PORT = '3001'; $env:HOST = '127.0.0.1'
    # E2E contra banco e uploads TEMPORÁRIOS: não cria contas nem arquivos nos dados reais
    $e2eSandbox = Join-Path $env:TEMP "ontabs-e2e-$stamp"
    New-Item -ItemType Directory -Force -Path $e2eSandbox | Out-Null
    $env:ONTABS_DB_PATH = Join-Path $e2eSandbox 'store.json'; $env:ONTABS_UPLOADS_DIR = Join-Path $e2eSandbox 'uploads'
    $srv = Start-Process -FilePath 'node' -ArgumentList 'node_modules/tsx/dist/cli.mjs', 'src/server/server.ts' -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
            -RedirectStandardOutput (Join-Path $out '07_e2e_backend.out.log') -RedirectStandardError (Join-Path $out '07_e2e_backend.err.log')
    $ok = $false
    for ($i = 0; $i -lt 60 -and -not $ok; $i++) { Start-Sleep -Milliseconds 500; try { $ok = ((Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:3001/api/health' -TimeoutSec 2).StatusCode -eq 200) } catch { } }
    if (-not $env:CHROME_PATH) {
      foreach ($c in @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe")) {
        if (Test-Path $c) { $env:CHROME_PATH = $c; break }
      }
    }
    $env:ONTABS_URL = 'http://127.0.0.1:3001'
    $env:ONTABS_E2E_EVIDENCE_DIR = Join-Path $out '07_e2e'
    if ($ok) {
      [void](Invoke-Step '07_e2e_closure' 'npx tsx scripts/verifyDirective007ClosureE2E.ts')
      # D011: jornada do produto como usuário (login demo → conversão → edição → áudio medido → salvar → refresh → exportar → sair)
      [void](Invoke-Step '07b_product_journey' "node scripts\e2e\d011ProductJourney.mjs --base http://127.0.0.1:3001 --out `"$(Join-Path $out '07b_product_journey')`"")
      [void](Invoke-Step '07c_route_coverage' "node scripts\e2e\d011RouteCoverage.mjs --base http://127.0.0.1:3001 --out `"$(Join-Path $out '07c_route_coverage')`"")
    }
    else { Add-Result '07_e2e_closure' 'backend health' 1 0 '' 'backend não subiu' }
    & taskkill.exe /PID $srv.Id /T /F 2>$null | Out-Null
    Remove-Item Env:ONTABS_URL, Env:ONTABS_E2E_EVIDENCE_DIR, Env:ONTABS_DB_PATH, Env:ONTABS_UPLOADS_DIR -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1; Remove-Item -Recurse -Force $e2eSandbox -ErrorAction SilentlyContinue
  }

  # D011: daqui em diante o inicializador sobe o servidor com banco/uploads TEMPORÁRIOS (herdados pelo processo filho)
  $qaSandbox = Join-Path $env:TEMP "ontabs-qa-$stamp"
  New-Item -ItemType Directory -Force -Path $qaSandbox | Out-Null
  $env:ONTABS_DB_PATH = Join-Path $qaSandbox 'store.json'; $env:ONTABS_UPLOADS_DIR = Join-Path $qaSandbox 'uploads'

  # 08 — três ciclos completos do inicializador real
  $launchArgs = @('-TestOnly', '-NoBrowser', '-SkipBuild')
  if ($SkipTunnel) { $launchArgs += '-LocalOnly' }
  for ($c = 1; $c -le 3; $c++) {
    Write-Host "`n[+] 08_launcher_cycle$c ($($launchArgs -join ' '))" -ForegroundColor Cyan
    # D011: nos ciclos 1 e 2 a jornada do produto roda pela URL pública do túnel (URLs diferentes a cada ciclo)
    if (-not $SkipTunnel -and -not $SkipE2E -and $c -le 2) { $env:ONTABS_QA_E2E_OUT = Join-Path $out "08_tunnel_product_e2e_cycle$c" } else { Remove-Item Env:ONTABS_QA_E2E_OUT -ErrorAction SilentlyContinue }
    $r = Invoke-Launcher "08_launcher_cycle$c" $launchArgs
    Remove-Item Env:ONTABS_QA_E2E_OUT -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    $left = Get-OnTabsProcesses
    $portFree = -not (Test-PortListening 3001)
    $code = if ($r.code -eq 0 -and $portFree -and $left.Count -eq 0) { 0 } else { 1 }
    $url = (Select-String -Path $r.log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1).Matches.Value
    # Diretiva 009: registra a categoria do acesso remoto (OK, OK_VIA_PUBLIC_DNS, FAILED_DNS_PUBLIC, FAILED_CONNECT, FAILED_TIMEOUT…)
    $remoteHealth = (Select-String -Path $r.log -Pattern 'REMOTE_HEALTH=(\S+)' -ErrorAction SilentlyContinue | Select-Object -First 1).Matches.Groups[1].Value
    $tunnelE2E = (Select-String -Path $r.log -Pattern 'TUNNEL_PRODUCT_E2E=(\S+)' -ErrorAction SilentlyContinue | Select-Object -First 1).Matches.Groups[1].Value
    Add-Result "08_launcher_cycle$c" 'start_tunnel.ps1' $code $r.secs "08_launcher_cycle$c.log" "launcherExit=$($r.code) remoto=$remoteHealth produtoPeloTunel=$tunnelE2E portaLivreDepois=$portFree sobras=$($left.Count) url=$url"
  }

  # 09 — porta ocupada
  Write-Host "`n[+] 09_port_collision" -ForegroundColor Cyan
  $blocker = Start-Process -FilePath 'node' -ArgumentList '-e', "require('http').createServer((q,s)=>s.end('x')).listen(3001,'127.0.0.1')" -WindowStyle Hidden -PassThru
  Start-Sleep -Seconds 2
  $r = Invoke-Launcher '09_port_collision' @('-TestOnly', '-NoBrowser', '-SkipBuild', '-LocalOnly')
  $msg = [bool](Select-String -Path $r.log -Pattern 'já está em uso' -Quiet -ErrorAction SilentlyContinue)
  & taskkill.exe /PID $blocker.Id /T /F 2>$null | Out-Null
  $code = if ($r.code -ne 0 -and $msg) { 0 } else { 1 }
  Add-Result '09_port_collision' 'start_tunnel.ps1 com 3001 ocupada' $code $r.secs '09_port_collision.log' "launcherExit=$($r.code) mensagemClara=$msg (esperado: recusa)"

  # 10 — órfãos depois de tudo
  Start-Sleep -Seconds 2
  $left = Get-OnTabsProcesses
  $left | ConvertTo-Json -Depth 3 | Out-File -Encoding utf8 (Join-Path $out '10_orphans.json')
  Add-Result '10_orphans' 'Get-CimInstance Win32_Process' $(if ($left.Count -eq 0) { 0 } else { 1 }) 0 '10_orphans.json' "sobras=$($left.Count)"

  # 11 — matar o inicializador à força (equivale a fechar a janela) não deixa órfãos
  Write-Host "`n[+] 11_job_object_kill" -ForegroundColor Cyan
  $killArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $repo 'scripts\start_tunnel.ps1'), '-NoBrowser', '-SkipBuild')
  if ($SkipTunnel) { $killArgs += '-LocalOnly' }
  $lp = Start-Process -FilePath 'powershell.exe' -ArgumentList $killArgs -WorkingDirectory $repo -WindowStyle Hidden -PassThru `
          -RedirectStandardOutput (Join-Path $out '11_job_object_kill.log') -RedirectStandardError (Join-Path $out '11_job_object_kill.err.log')
  $up = $false
  for ($i = 0; $i -lt 90 -and -not $up; $i++) { Start-Sleep -Seconds 1; $up = [bool](Select-String -Path (Join-Path $out '11_job_object_kill.log') -Pattern 'ONTABS PRONTO' -Quiet -ErrorAction SilentlyContinue) }
  $before = (Get-OnTabsProcesses).Count
  Stop-Process -Id $lp.Id -Force   # sem finally: só o Job Object pode limpar
  Start-Sleep -Seconds 3
  $after = Get-OnTabsProcesses
  $code = if ($up -and $before -gt 0 -and $after.Count -eq 0 -and -not (Test-PortListening 3001)) { 0 } else { 1 }
  Add-Result '11_job_object_kill' 'Stop-Process -Force no inicializador' $code 0 '11_job_object_kill.log' "subiu=$up processosAntes=$before sobrasDepois=$($after.Count)"

  # 14 (D011) — a conta demo foi provisionada pelo próprio servidor no banco do teste e está íntegra
  [void](Invoke-Step '14_demo_account' "npx tsx scripts/ops/ontabs-ops.mts demo check --db `"$($env:ONTABS_DB_PATH)`"")
  Remove-Item Env:ONTABS_DB_PATH, Env:ONTABS_UPLOADS_DIR -ErrorAction SilentlyContinue
  Remove-Item -Recurse -Force $qaSandbox -ErrorAction SilentlyContinue

  # 12 — backup + restauração verificada (WF-06/WF-07), num destino temporário que é apagado ao fim
  Write-Host "`n[+] 12_backup_restore" -ForegroundColor Cyan
  $bdest = Join-Path $env:TEMP "ontabs-backup-check-$stamp"
  $r1 = Invoke-Step '12a_backup' "npx tsx scripts/ops/ontabs-ops.mts backup --dest `"$bdest`""
  $r2 = Invoke-Step '12b_restore_verify' "npx tsx scripts/ops/ontabs-ops.mts restore-verify --dest `"$bdest`""
  Remove-Item -Recurse -Force $bdest -ErrorAction SilentlyContinue
  Add-Result '12_backup_restore' 'ontabs-ops backup + restore-verify' $(if ($r1 -and $r2) { 0 } else { 1 }) 0 '12a_backup.log' 'destino temporário removido'

  # 13 — passada adversarial contra backend isolado (WF-05; banco e uploads temporários)
  [void](Invoke-Step '13_security' 'npx tsx scripts/ops/ontabs-ops.mts security')
}

# V-16: o resumo registra as opções usadas, o HEAD e a impressão digital do conteúdo validado
[ordered]@{
  flags = [ordered]@{ skipTunnel = [bool]$SkipTunnel; skipE2E = [bool]$SkipE2E; skipSecurityBaseline = [bool]$SkipSecurityBaseline }
  gitHead = "$((& git rev-parse HEAD) 2>$null)".Trim()
  manifestContentHash = (Get-ManifestContentHash -Repo $repo)
  steps = @($results)
} | ConvertTo-Json -Depth 5 | Out-File -Encoding utf8 (Join-Path $out 'summary.json')

if (-not $SkipSecurityBaseline) {
  Write-Host "`n[+] Baseline de segurança do Windows (somente leitura)..." -ForegroundColor Cyan
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $repo 'scripts\security\collect_windows_security_baseline.ps1')
}

Write-Host "`n================ RESUMO (Windows nativo) ================" -ForegroundColor White
$results | Format-Table step, exitCode, seconds, note -AutoSize -Wrap
Write-Host "Evidências: $out" -ForegroundColor Yellow
if ($results | Where-Object { -not $_.ok }) { exit 1 } else { exit 0 }
