<#
.SYNOPSIS
    OnTabs — Inicializador (duplo clique em INICIAR_ONTABS.bat): app + Quick Tunnel da Cloudflare.
.DESCRIPTION
    Fluxo padrão (Diretiva Mestre, §9):
      1. pré-requisitos (Node 20+, npm, node_modules, cloudflared);
      2. compila o frontend de produção (npm run build);
      3. sobe o backend na porta 3001 (só 127.0.0.1), que também serve o frontend compilado com os
         cabeçalhos de segurança (CSP, X-Frame-Options, nosniff);
      4. health check da API e do frontend;
      5. abre o Quick Tunnel apontando para o backend e confere a URL pública;
      6. ao sair (Q, Ctrl+C ou fechar a janela) encerra só os processos que este script iniciou.

    O servidor de desenvolvimento do Vite NUNCA é publicado (Diretiva 007, RT-01). O túnel aponta para o
    backend, e a confiança de proxy fica restrita a esta máquina para que cada visitante da internet tenha
    o próprio limite por IP (RT-05).

    Os processos iniciados ficam num Job Object do Windows com "encerrar ao fechar": se a janela for
    fechada pelo X ou o PowerShell morrer, o Windows encerra backend e túnel junto (sem órfãos).

.PARAMETER LocalOnly    Não abre o túnel; o OnTabs fica só em http://localhost:3001.
.PARAMETER SkipBuild    Reaproveita o dist\ existente (mais rápido; use só se o código não mudou).
.PARAMETER TestOnly     Sobe tudo, valida e encerra sozinho (para validação automatizada).
.PARAMETER NoBrowser    Não abre o navegador.
#>

[CmdletBinding()]
param(
    [switch]$LocalOnly,
    [switch]$SkipBuild,
    [switch]$TestOnly,
    [switch]$NoBrowser,
    [int]$Port = 3001,
    [int]$TimeoutSeconds = 40
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
# V-14: no Windows PowerShell 5.1/.NET Framework o TLS 1.2 pode estar desligado; sem ele o teste HTTPS do túnel sempre falha
try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }

$repoDir = Split-Path -Parent $PSScriptRoot
Set-Location $repoDir

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$logDir = Join-Path $env:TEMP "ontabs-startup\$stamp"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$backendOut = Join-Path $logDir 'backend.out.log'
$backendErr = Join-Path $logDir 'backend.err.log'
$tunnelLog  = Join-Path $logDir 'tunnel.log'
$buildLog   = Join-Path $logDir 'build.log'
$summaryPath = Join-Path $logDir 'summary.json'

$script:started = @()
$tunnel = $null
$remote = 0
$tunnelLostReported = $false
$script:summary = [ordered]@{ startedAt = (Get-Date).ToString('o'); mode = $(if ($LocalOnly) { 'LOCAL_ONLY' } else { 'QUICK_TUNNEL' }); port = $Port
    # Diretiva final §2: etapas separadas. EXTERNAL_E2E e SECURITY_RELEASE_GATE não são avaliados aqui.
    status = [ordered]@{ LOCAL_STARTUP = 'NOT_STARTED'; QUICK_TUNNEL_STARTUP = $(if ($LocalOnly) { 'SKIPPED_LOCAL_ONLY' } else { 'NOT_STARTED' }); TUNNEL_REMOTE_HEALTH = 'NOT_CHECKED' }
    steps = @() }

function Write-Step([string]$m)    { Write-Host "`n[+] $m" -ForegroundColor Cyan }
function Write-Ok([string]$m)      { Write-Host "    [OK] $m" -ForegroundColor Green }
function Write-WarnMsg([string]$m) { Write-Host "    [!] $m" -ForegroundColor Yellow }
function Write-Fail([string]$m)    { Write-Host "    [X] $m" -ForegroundColor Red }
function Add-StepResult([string]$name, [bool]$ok, [string]$detail) {
    $script:summary.steps += [ordered]@{ step = $name; ok = $ok; detail = $detail; at = (Get-Date).ToString('o') }
}

# --- Job Object: os filhos morrem junto com este PowerShell ------------------------------------
$jobReady = $false
try {
    Add-Type -ErrorAction Stop -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class OnTabsJob {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attrs, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [StructLayout(LayoutKind.Sequential)]
    struct BASIC { public long PerProcessUserTimeLimit; public long PerJobUserTimeLimit; public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize; public UIntPtr MaximumWorkingSetSize; public uint ActiveProcessLimit;
        public UIntPtr Affinity; public uint PriorityClass; public uint SchedulingClass; }
    [StructLayout(LayoutKind.Sequential)]
    struct IO { public ulong a, b, c, d, e, f; }
    [StructLayout(LayoutKind.Sequential)]
    struct EXT { public BASIC Basic; public IO Io; public UIntPtr ProcessMemoryLimit; public UIntPtr JobMemoryLimit;
        public UIntPtr PeakProcessMemoryUsed; public UIntPtr PeakJobMemoryUsed; }
    static IntPtr job = IntPtr.Zero;
    public static bool Init() {
        job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return false;
        EXT info = new EXT();
        info.Basic.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        int len = Marshal.SizeOf(typeof(EXT));
        IntPtr p = Marshal.AllocHGlobal(len);
        try { Marshal.StructureToPtr(info, p, false); return SetInformationJobObject(job, 9, p, (uint)len); }
        finally { Marshal.FreeHGlobal(p); }
    }
    public static bool Add(IntPtr process) { return job != IntPtr.Zero && AssignProcessToJobObject(job, process); }
}
"@
    $jobReady = [OnTabsJob]::Init()
} catch {
    $jobReady = $false
}

function Start-Owned {
    param([string]$File, [string[]]$Arguments, [string]$Out, [string]$Err)
    $p = Start-Process -FilePath $File -ArgumentList $Arguments -WorkingDirectory $repoDir -WindowStyle Hidden `
        -RedirectStandardOutput $Out -RedirectStandardError $Err -PassThru
    if ($jobReady) { [void][OnTabsJob]::Add($p.Handle) }
    $script:started += $p
    return $p
}

# Diretiva 009: a sondagem devolve também a CATEGORIA da falha (antes: qualquer falha virava "0", sem distinguir
# DNS, conexão, tempo esgotado, TLS ou resposta HTTP de erro).
function Get-HttpProbe {
    param([string]$Url, [int]$TimeoutSec = 3)
    try {
        $req = [System.Net.HttpWebRequest]::Create($Url)
        $req.Timeout = $TimeoutSec * 1000
        $req.AllowAutoRedirect = $false
        $resp = $req.GetResponse()
        $code = [int]$resp.StatusCode
        $resp.Close()
        return @{ Code = $code; Category = "HTTP_$code"; Detail = '' }
    } catch [System.Net.WebException] {
        $ex = $_.Exception
        if ($ex.Response) {
            $c = [int]$ex.Response.StatusCode
            return @{ Code = $c; Category = "HTTP_$c"; Detail = '' }
        }
        $st = [string]$ex.Status
        $cat = 'OTHER_' + $st
        if ($st -eq 'NameResolutionFailure') { $cat = 'DNS' }
        elseif ($st -eq 'ConnectFailure') { $cat = 'CONNECT' }
        elseif ($st -eq 'Timeout') { $cat = 'TIMEOUT' }
        elseif ($st -eq 'TrustFailure' -or $st -eq 'SecureChannelFailure') { $cat = 'TLS' }
        return @{ Code = 0; Category = $cat; Detail = [string]$ex.Message }
    } catch {
        return @{ Code = 0; Category = 'OTHER'; Detail = [string]$_.Exception.Message }
    }
}

function Get-HttpStatus {
    param([string]$Url, [int]$TimeoutSec = 3)
    return (Get-HttpProbe $Url $TimeoutSec).Code
}

function Get-PortOwner([int]$p) {
    # Retorna o dono da porta e se ele é um backend DESTE repositório (node com o caminho do repo e server.ts)
    try {
        $c = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop | Select-Object -First 1
        if ($c) {
            $pid0 = [int]$c.OwningProcess
            $wp = Get-CimInstance Win32_Process -Filter "ProcessId=$pid0" -ErrorAction SilentlyContinue
            $cl = "$($wp.CommandLine)".ToLower()
            return [pscustomobject]@{
                Pid = $pid0
                Label = "$($wp.Name) (PID $pid0)"
                IsOnTabs = ($wp.Name -eq 'node.exe' -and $cl.Contains($repoDir.ToLower()) -and $cl.Contains('server.ts'))
            }
        }
    } catch { }
    return $null
}

function Stop-Owned {
    foreach ($p in $script:started) {
        if ($p -and -not $p.HasExited) {
            try { & taskkill.exe /PID $p.Id /T /F 2>$null | Out-Null } catch { }
        }
    }
    $script:started = @()
}

$exitCode = 0
try {
    Write-Host "========================================================================" -ForegroundColor Cyan
    if ($LocalOnly) { Write-Host "   ONTABS — SÓ NESTA MÁQUINA (sem túnel)" -ForegroundColor White }
    else            { Write-Host "   ONTABS — APP + ACESSO REMOTO (Quick Tunnel)" -ForegroundColor White }
    Write-Host "========================================================================" -ForegroundColor Cyan
    Write-Host "    Logs desta sessão: $logDir" -ForegroundColor DarkGray

    # 1. Pré-requisitos ----------------------------------------------------------------------
    Write-Step "1/5 Pré-requisitos"
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Node.js não encontrado no PATH. Instale o Node.js 20 ou mais novo." }
    $nodeVer = (& node -v).Trim()
    $nodeMajor = 0; [void][int]::TryParse(($nodeVer -replace '^v', '').Split('.')[0], [ref]$nodeMajor)
    if ($nodeMajor -lt 20) { throw "Node.js $nodeVer é antigo demais; o OnTabs precisa do 20 ou mais novo." }
    Write-Ok "Node.js $nodeVer"
    if (-not (Test-Path (Join-Path $repoDir 'node_modules\tsx\dist\cli.mjs'))) { throw "Dependências ausentes. Rode 'npm ci' na pasta do projeto." }
    Write-Ok "Dependências instaladas"
    $cf = $null
    if (-not $LocalOnly) {
        $cf = Get-Command cloudflared -ErrorAction SilentlyContinue
        if ($cf) { Write-Ok "cloudflared: $((& cloudflared --version 2>&1 | Select-Object -First 1))" }
        else { Write-WarnMsg "cloudflared não encontrado: o OnTabs abre SÓ nesta máquina. Para o acesso remoto: winget install Cloudflare.cloudflared" }
    }
    Write-Ok $(if ($jobReady) { "Encerramento garantido dos processos (Job Object ativo)" } else { "Job Object indisponível: encerramento só pelo Q/Ctrl+C" })
    $owner = Get-PortOwner $Port
    if ($owner -and $owner.IsOnTabs) {
        # Uma janela antiga do próprio OnTabs ficou aberta: encerra só ela (nunca processos de outros programas)
        Write-WarnMsg "Encontrei um OnTabs anterior na porta $Port ($($owner.Label)); encerrando-o."
        & taskkill.exe /PID $owner.Pid /T /F 2>$null | Out-Null
        Start-Sleep -Seconds 1
        $owner = Get-PortOwner $Port
    }
    if ($owner) { throw "A porta $Port já está em uso por $($owner.Label), que não é o OnTabs. Feche esse programa e tente de novo." }
    Write-Ok "Porta $Port livre"
    Add-StepResult 'prerequisites' $true "node=$nodeVer job=$jobReady"

    # 2. Build de produção -------------------------------------------------------------------
    Write-Step "2/5 Frontend de produção"
    if ($SkipBuild -and (Test-Path (Join-Path $repoDir 'dist\index.html'))) {
        Write-WarnMsg "Reaproveitando dist\ existente (-SkipBuild)."
        Add-StepResult 'build' $true 'skipped'
    } else {
        $b = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', "npm run build > `"$buildLog`" 2>&1" -WorkingDirectory $repoDir -WindowStyle Hidden -PassThru -Wait
        if ($b.ExitCode -ne 0) { throw "A compilação falhou (código $($b.ExitCode)). Últimas linhas:`n$((Get-Content $buildLog -Tail 15) -join "`n")" }
        Write-Ok "Compilado em dist\"
        Add-StepResult 'build' $true 'npm run build exit 0'
    }

    # Configuração local opcional (fora do Git: *.local está no .gitignore). Só chaves ONTABS_*.
    # Ex.: ONTABS_REGISTRATION_MODE=invite e ONTABS_INVITE_CODE=<código> para só convidados criarem conta.
    $cfgFile = Join-Path $repoDir 'ontabs.config.local'
    if (Test-Path $cfgFile) {
        $loaded = @()
        foreach ($line in Get-Content $cfgFile -Encoding UTF8) {
            if ($line -match '^\s*(ONTABS_[A-Z0-9_]+)\s*=\s*(.*?)\s*$') {
                Set-Item -Path "Env:$($Matches[1])" -Value $Matches[2]
                $loaded += $Matches[1]
            }
        }
        Write-Ok "Configuração local carregada: $($loaded -join ', ')"
    }
    # HD-10 (Diretiva 008): pelo túnel o cadastro de contas novas é só por convite. O servidor aplica a mesma
    # regra (ONTABS_PUBLIC_TUNNEL=1); aqui só se informa o resultado. O código NUNCA é exibido nem registrado.
    if ($LocalOnly) { Remove-Item Env:ONTABS_PUBLIC_TUNNEL -ErrorAction SilentlyContinue } else { $env:ONTABS_PUBLIC_TUNNEL = '1' }
    $declaredMode = if ($env:ONTABS_REGISTRATION_MODE) { $env:ONTABS_REGISTRATION_MODE.Trim().ToLower() } else { '' }
    $inviteOk = ([string]$env:ONTABS_INVITE_CODE).Length -ge 8 -and [string]$env:ONTABS_INVITE_CODE -ne 'troque-por-um-codigo-longo'
    if ($LocalOnly) {
        $effMode = if ($declaredMode) { $declaredMode } else { 'open' }
        if ($effMode -eq 'invite' -and -not $inviteOk) { $effMode = 'closed' }
    } elseif ($declaredMode -eq 'closed' -or -not $inviteOk) { $effMode = 'closed' } else { $effMode = 'invite' }
    $script:summary.registrationMode = $effMode
    if ($effMode -eq 'invite') { Write-Ok "Contas novas: só com o código de convite (definido em ontabs.config.local)" }
    elseif ($effMode -eq 'closed' -and -not $LocalOnly -and $declaredMode -ne 'closed') {
        Write-WarnMsg "Contas novas pelo link: FECHADO até haver um código de convite (ONTABS_INVITE_CODE, 8+ caracteres) em ontabs.config.local. Quem já tem conta entra normalmente."
    }
    elseif ($effMode -eq 'closed') { Write-Ok "Contas novas: fechado (quem já tem conta entra normalmente)" }
    else { Write-Ok "Contas novas: aberto (só nesta máquina, sem túnel)" }

    # HD-09 (Diretiva 008): backup automático do banco e dos áudios ANTES de o servidor abrir o banco.
    # No máximo um por dia; mantém os 7 mais recentes (ONTABS_BACKUP_KEEP). Destino: ONTABS_BACKUP_DIR
    # (recomendado: fora do OneDrive) ou backups\ dentro do projeto. Falha no backup não impede o OnTabs de abrir.
    $backupLog = Join-Path $logDir 'backup.log'
    $backupDest = if ($env:ONTABS_BACKUP_DIR) { $env:ONTABS_BACKUP_DIR } else { Join-Path $repoDir 'backups' }
    $backupKeep = if ($env:ONTABS_BACKUP_KEEP -match '^[1-9][0-9]{0,2}$') { $env:ONTABS_BACKUP_KEEP } else { '7' }
    if ($TestOnly -or $env:ONTABS_BACKUP_DISABLED -eq '1') {
        $script:summary.backup = 'SKIPPED'
    } elseif ($backupDest -match '"') {
        Write-WarnMsg "ONTABS_BACKUP_DIR inválido (contém aspas); backup automático não executado."
        $script:summary.backup = 'INVALID_DESTINATION'
    } else {
        $bk = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', "node node_modules\tsx\dist\cli.mjs scripts\ops\ontabs-ops.mts backup --dest `"$backupDest`" --keep $backupKeep --skip-if-recent-hours 24 > `"$backupLog`" 2>&1" -WorkingDirectory $repoDir -WindowStyle Hidden -PassThru -Wait
        if ($bk.ExitCode -eq 0) {
            Write-Ok "Backup automático em dia: $backupDest (mantém $backupKeep)"
            $script:summary.backup = 'OK'
        } else {
            Write-WarnMsg "O backup automático falhou (código $($bk.ExitCode)); o OnTabs abre mesmo assim. Detalhes: $backupLog"
            $script:summary.backup = "FAILED_$($bk.ExitCode)"
        }
        if ($backupDest -match 'OneDrive') { Write-WarnMsg "O backup está dentro do OneDrive. Para guardá-lo fora, defina ONTABS_BACKUP_DIR em ontabs.config.local." }
    }

    # 3. Backend (serve API + frontend compilado) --------------------------------------------
    Write-Step "3/5 Backend em http://127.0.0.1:$Port"
    $env:PORT = "$Port"
    $env:HOST = '127.0.0.1'
    if ($LocalOnly) { Remove-Item Env:ONTABS_TRUSTED_PROXIES -ErrorAction SilentlyContinue }
    else { $env:ONTABS_TRUSTED_PROXIES = '127.0.0.1,::1' }  # RT-05: só o cloudflared local é proxy confiável
    $backend = Start-Owned -File 'node' -Arguments @('node_modules/tsx/dist/cli.mjs', 'src/server/server.ts') -Out $backendOut -Err $backendErr
    $healthy = $false
    $sw = [Diagnostics.Stopwatch]::StartNew()
    while ($sw.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
        Start-Sleep -Milliseconds 500
        if ((Get-HttpStatus "http://127.0.0.1:$Port/api/health" 2) -eq 200) { $healthy = $true; break }
        if ($backend.HasExited) {
            throw "O backend encerrou (código $($backend.ExitCode)). Erros:`n$((Get-Content $backendErr -Tail 10 -ErrorAction SilentlyContinue) -join "`n")"
        }
    }
    if (-not $healthy) { throw "O backend não respondeu em $TimeoutSeconds s. Veja $backendErr" }
    Write-Ok "API saudável (PID $($backend.Id))"

    # 4. Health check do frontend ------------------------------------------------------------
    Write-Step "4/5 Frontend"
    $front = Get-HttpStatus "http://127.0.0.1:$Port/" 3
    if ($front -ne 200) { throw "O frontend compilado não respondeu (HTTP $front)." }
    Write-Ok "Frontend respondendo em http://localhost:$Port"
    Add-StepResult 'runtime' $true "backendPid=$($backend.Id) health=200 front=200"
    $script:summary.status.LOCAL_STARTUP = 'OK'

    # 5. Túnel ------------------------------------------------------------------------------
    $publicUrl = $null
    if ($LocalOnly) {
        Write-Step "5/5 Sem túnel (-LocalOnly): nada exposto na internet"
        Add-StepResult 'tunnel' $true 'local-only'
    } elseif (-not $cf) {
        Write-Step "5/5 Quick Tunnel: NÃO iniciado (cloudflared ausente)"
        $script:summary.status.QUICK_TUNNEL_STARTUP = 'FAILED_CLOUDFLARED_MISSING'
        Add-StepResult 'tunnel' $false 'cloudflared ausente'
    } else {
        Write-Step "5/5 Quick Tunnel (aponta para o backend, não para o servidor de desenvolvimento)"
        $tunnel = Start-Owned -File $cf.Source -Arguments @('tunnel', '--no-autoupdate', '--url', "http://127.0.0.1:$Port") -Out (Join-Path $logDir 'tunnel.out.log') -Err $tunnelLog
        $sw = [Diagnostics.Stopwatch]::StartNew()
        $tunnelDied = $false
        while ($sw.Elapsed.TotalSeconds -lt $TimeoutSeconds -and -not $publicUrl) {
            Start-Sleep -Milliseconds 700
            $txt = (Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue) + (Get-Content (Join-Path $logDir 'tunnel.out.log') -Raw -ErrorAction SilentlyContinue)
            if ($txt -match '(https://[a-z0-9-]+\.trycloudflare\.com)') { $publicUrl = $Matches[1] }
            if ($tunnel.HasExited) { $tunnelDied = $true; break }
        }
        if (-not $publicUrl) {
            # Diretiva final §2: o túnel é uma etapa separada; a falha dele é informada, mas o app local continua
            $why = if ($tunnelDied) { "o cloudflared encerrou (código $($tunnel.ExitCode))" } else { "a Cloudflare não devolveu a URL em $TimeoutSeconds s" }
            Write-Fail "Acesso remoto indisponível: $why. O OnTabs segue funcionando nesta máquina. Veja $tunnelLog"
            $script:summary.status.QUICK_TUNNEL_STARTUP = 'FAILED'
            Add-StepResult 'tunnel' $false $why
        } else {
            Write-Ok "URL pública: $publicUrl"
            $script:summary.status.QUICK_TUNNEL_STARTUP = 'OK'
            # Diretiva 009: só testa o acesso remoto depois que a Cloudflare registrou a conexão do túnel. Antes
            # testava assim que a URL aparecia; no 1º ciclo da validação de 14/12 todas as tentativas por 45 s
            # voltaram sem resposta HTTP, sem que se soubesse se era DNS, conexão ou tempo esgotado.
            $registered = $false
            $swReg = [Diagnostics.Stopwatch]::StartNew()
            while ($swReg.Elapsed.TotalSeconds -lt 30 -and -not $tunnel.HasExited) {
                $txt = (Get-Content $tunnelLog -Raw -ErrorAction SilentlyContinue) + (Get-Content (Join-Path $logDir 'tunnel.out.log') -Raw -ErrorAction SilentlyContinue)
                if ($txt -match 'Registered tunnel connection') { $registered = $true; break }
                Start-Sleep -Milliseconds 500
            }
            $remote = 0
            $probe = @{ Code = 0; Category = 'NOT_RUN'; Detail = '' }
            $sw = [Diagnostics.Stopwatch]::StartNew()
            while ($sw.Elapsed.TotalSeconds -lt 45) {
                $probe = Get-HttpProbe "$publicUrl/api/health" 5
                $remote = $probe.Code
                if ($remote -eq 200) { break }
                Start-Sleep -Seconds 2
            }
            $remoteStatus = if ($remote -eq 200) { 'OK' } else { 'FAILED_' + $probe.Category }
            $remoteDetail = [string]$probe.Detail
            $publicIp = $null
            if ($remote -ne 200 -and $probe.Category -eq 'DNS') {
                # O nome não resolveu NESTE PC. O Windows guarda em cache a resposta "não existe" de uma consulta
                # feita cedo demais; por isso consulta o DNS público direto (sem cache, sem permissão de
                # administrador) e testa o caminho real pela internet até a Cloudflare com esse endereço.
                $hostName = ([Uri]$publicUrl).Host
                try {
                    $publicIp = (Resolve-DnsName -Name $hostName -Server 1.1.1.1 -DnsOnly -Type A -ErrorAction Stop | Where-Object { $_.IPAddress } | Select-Object -First 1).IPAddress
                } catch { $publicIp = $null }
                if (-not $publicIp) {
                    $remoteStatus = 'FAILED_DNS_PUBLIC'
                    $remoteDetail = "o nome $hostName também não resolve no DNS público (1.1.1.1)"
                } else {
                    $curl = Get-Command curl.exe -ErrorAction SilentlyContinue
                    if (-not $curl) {
                        $remoteStatus = 'FAILED_DNS_LOCAL_UNVERIFIED'
                        $remoteDetail = "DNS público resolve ($publicIp), mas não há curl.exe para testar o caminho"
                    } else {
                        $viaPublic = ''
                        try { $viaPublic = [string](& $curl.Source -s -o NUL -w '%{http_code}' --max-time 10 --resolve "$($hostName):443:$publicIp" "$publicUrl/api/health") } catch { $viaPublic = '' }
                        if ($viaPublic -eq '200') {
                            $remoteStatus = 'OK_VIA_PUBLIC_DNS'
                            $remoteDetail = "a internet chega ao OnTabs (DNS público $publicIp, /api/health = 200); só o cache de DNS deste PC está atrasado"
                        } else {
                            $remoteStatus = 'FAILED_DNS_LOCAL_AND_PATH'
                            $remoteDetail = "DNS público resolve ($publicIp), mas o caminho respondeu '$viaPublic'"
                        }
                    }
                }
            }
            $remoteOk = $remoteStatus -eq 'OK' -or $remoteStatus -eq 'OK_VIA_PUBLIC_DNS'
            if ($remoteStatus -eq 'OK') { Write-Ok "Acesso remoto confirmado ($publicUrl/api/health = 200)" }
            elseif ($remoteStatus -eq 'OK_VIA_PUBLIC_DNS') {
                # RT-06 (Red Team D008): isso prova que a Cloudflare entrega o OnTabs, não que o DNS de qualquer rede já conhece o nome
                Write-WarnMsg "O link responde pela internet (confirmado pelo DNS público 1.1.1.1), mas o DNS deste PC ainda não conhece o nome. Outras redes podem levar alguns minutos para conhecê-lo; nesta máquina, use http://localhost:$Port."
            }
            else { Write-WarnMsg "Acesso remoto NÃO confirmado: $remoteStatus. $remoteDetail O OnTabs segue funcionando nesta máquina." }
            Write-Host "    REMOTE_HEALTH=$remoteStatus registrado=$registered" -ForegroundColor DarkGray
            # Verificação básica de alcance; a homologação externa completa (EXTERNAL_E2E) é outro procedimento
            $script:summary.status.TUNNEL_REMOTE_HEALTH = $remoteStatus
            $script:summary.tunnelDiagnostics = @{ registered = $registered; lastCategory = $probe.Category; detail = $remoteDetail; publicDnsIp = $publicIp }
            Add-StepResult 'tunnel' $remoteOk "url=$publicUrl remoteHealth=$remoteStatus registrado=$registered tunnelPid=$($tunnel.Id)"
            $script:summary.publicUrl = $publicUrl
            try { Set-Clipboard -Value $publicUrl } catch { }
        }
    }

    Write-Host "`n========================================================================" -ForegroundColor Green
    Write-Host "   ONTABS PRONTO" -ForegroundColor Green
    Write-Host "   Nesta máquina: http://localhost:$Port" -ForegroundColor White
    if ($publicUrl) {
        Write-Host "   Acesso remoto: $publicUrl  (copiado para a área de transferência)" -ForegroundColor Cyan
        Write-Host "   Quem tiver o link acessa o OnTabs; login e permissões continuam valendo." -ForegroundColor DarkGray
        Write-Host "   O link muda a cada inicialização (Quick Tunnel)." -ForegroundColor DarkGray
    }
    Write-Host "========================================================================" -ForegroundColor Green

    if ($TestOnly) {
        # V-14: no teste, túnel sem acesso remoto confirmado é FALHA (antes: só aviso e saída 0).
        # Sem "return" aqui: dentro do try ele encerrava o script antes do "exit $exitCode".
        $remoteFinal = [string]$script:summary.status.TUNNEL_REMOTE_HEALTH
        if (-not $LocalOnly -and ($script:summary.status.QUICK_TUNNEL_STARTUP -ne 'OK' -or ($remoteFinal -ne 'OK' -and $remoteFinal -ne 'OK_VIA_PUBLIC_DNS'))) {
            Write-Fail "[TESTE] Acesso remoto NÃO confirmado ($publicUrl/api/health: $remoteFinal)."
            $exitCode = 4
        } else {
            Write-Host "`n[TESTE] Validação concluída; encerrando." -ForegroundColor Green
        }
        # Diretiva 011: QA do produto PELO TÚNEL (jornada real com a conta demo na URL pública desta execução).
        # Só roda quando o validador pede (ONTABS_QA_E2E_OUT) — e ele aponta ONTABS_DB_PATH/UPLOADS para uma pasta
        # temporária, então nada é escrito nos dados reais.
        if ($env:ONTABS_QA_E2E_OUT -and $publicUrl -and ($remoteFinal -eq 'OK' -or $remoteFinal -eq 'OK_VIA_PUBLIC_DNS')) {
            Write-Step "QA do produto pelo túnel ($publicUrl)"
            if ($remoteFinal -eq 'OK_VIA_PUBLIC_DNS' -and $script:summary.tunnelDiagnostics.publicDnsIp) {
                # o DNS deste PC ainda não conhece o nome: o Chrome do teste usa o IP do DNS público para esse host
                $env:ONTABS_E2E_HOST_RULES = "MAP $(([Uri]$publicUrl).Host) $($script:summary.tunnelDiagnostics.publicDnsIp)"
            }
            $qaLog = Join-Path $env:ONTABS_QA_E2E_OUT 'journey_console.log'
            New-Item -ItemType Directory -Force -Path $env:ONTABS_QA_E2E_OUT | Out-Null
            $qa = Start-Process -FilePath 'cmd.exe' -ArgumentList '/d', '/c', "node scripts\e2e\d011ProductJourney.mjs --base $publicUrl --out `"$($env:ONTABS_QA_E2E_OUT)`" > `"$qaLog`" 2>&1" -WorkingDirectory $repoDir -WindowStyle Hidden -PassThru -Wait
            Remove-Item Env:ONTABS_E2E_HOST_RULES -ErrorAction SilentlyContinue
            $script:summary.status.TUNNEL_PRODUCT_E2E = $(if ($qa.ExitCode -eq 0) { 'OK' } else { "FAILED_EXIT_$($qa.ExitCode)" })
            Write-Host "    TUNNEL_PRODUCT_E2E=$($script:summary.status.TUNNEL_PRODUCT_E2E) url=$publicUrl" -ForegroundColor DarkGray
            if ($qa.ExitCode -ne 0) { Write-Fail "[TESTE] Jornada do produto pelo túnel falhou (ver $qaLog)."; $exitCode = 5 }
            else { Write-Ok "Jornada do produto pelo túnel aprovada (login demo, conversão, edição, áudio, salvar, refresh, exportar, sair)." }
        }
    } else {
    if (-not $NoBrowser) { Start-Process "http://localhost:$Port" -ErrorAction SilentlyContinue }

    Write-Host "`nPressione Q nesta janela para encerrar o OnTabs.`n" -ForegroundColor DarkGray
    while ($true) {
        Start-Sleep -Milliseconds 500
        $keyReady = $false
        try { $keyReady = [Console]::KeyAvailable } catch { $keyReady = $false }  # sem console interativo
        if ($keyReady) {
            $k = [Console]::ReadKey($true)
            if ($k.Key -eq [ConsoleKey]::Q -or $k.Key -eq [ConsoleKey]::Escape) { break }
        }
        if ($backend.HasExited) {
            Write-Fail "O backend parou (código $($backend.ExitCode)). Veja $backendErr"
            $exitCode = 2; break
        }
        if ($tunnel -and $tunnel.HasExited -and -not $tunnelLostReported) {
            # O acesso remoto caiu; o OnTabs continua nesta máquina (Diretiva final §2)
            Write-Fail "O acesso remoto caiu (código $($tunnel.ExitCode)). O OnTabs continua em http://localhost:$Port. Reinicie para gerar um novo link. Log: $tunnelLog"
            $script:summary.status.QUICK_TUNNEL_STARTUP = 'LOST_DURING_SESSION'
            $tunnelLostReported = $true
        }
    }
    }
} catch {
    Write-Fail "FALHA: $($_.Exception.Message)"
    Write-Host "    Logs: $logDir" -ForegroundColor DarkGray
    Add-StepResult 'error' $false $_.Exception.Message
    $exitCode = 1
} finally {
    Write-Host "`nEncerrando os processos iniciados por este script..." -ForegroundColor Yellow
    Stop-Owned
    $script:summary.endedAt = (Get-Date).ToString('o')
    $script:summary.exitCode = $exitCode
    try { $script:summary | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 $summaryPath } catch { }
    Write-Host "Encerrado." -ForegroundColor Green
}
exit $exitCode
