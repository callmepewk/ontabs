<#
  Diretiva 007 — Adendo de segurança: coleta do baseline do Windows, SOMENTE LEITURA.

  O que faz: lê o estado de proteção do sistema (Defender, firewall, UAC, Secure Boot, TPM, BitLocker,
  contas, serviços e tarefas de inicialização, portas em escuta, atualizações, AEGIS) e grava JSON em
  .\docs\engineering\evidence\<data>_windows_security_baseline\ .

  O que NÃO faz: não altera configuração, não para processos, não desativa nada, não lê senhas,
  tokens, chaves nem conteúdo de arquivos de credencial, e não envia nada para a internet.

  Como rodar (PowerShell 5.1 ou 7, na pasta do ontabs-app):
      powershell -ExecutionPolicy Bypass -File .\scripts\security\collect_windows_security_baseline.ps1
  Algumas seções (Secure Boot, TPM, BitLocker) exigem PowerShell "Executar como administrador";
  sem isso, ficam registradas como "requer administrador" — nada falha.
#>
[CmdletBinding()]
param(
  [string]$AegisPath = (Join-Path $env:USERPROFILE 'OneDrive\Desktop\AEGIS')
)
$ErrorActionPreference = 'Continue'
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$out = Join-Path (Get-Location) "docs\engineering\evidence\${stamp}_windows_security_baseline"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

function Save-Section([string]$name, [scriptblock]$block) {
  try {
    $data = & $block
    $data | ConvertTo-Json -Depth 5 | Out-File -Encoding utf8 (Join-Path $out "$name.json")
    Write-Host "[ok] $name"
  } catch {
    @{ section = $name; error = $_.Exception.Message; requiresAdmin = (-not $isAdmin) } |
      ConvertTo-Json | Out-File -Encoding utf8 (Join-Path $out "$name.json")
    Write-Host "[--] $name : $($_.Exception.Message)"
  }
}

Save-Section '00_context' { @{
  collectedAt = (Get-Date).ToString('o'); psVersion = $PSVersionTable.PSVersion.ToString(); isAdmin = $isAdmin
  os = (Get-CimInstance Win32_OperatingSystem | Select-Object Caption, Version, BuildNumber, LastBootUpTime)
} }
Save-Section '01_defender' { Get-MpComputerStatus | Select-Object AMServiceEnabled, AntivirusEnabled, RealTimeProtectionEnabled,
  BehaviorMonitorEnabled, IoavProtectionEnabled, NISEnabled, IsTamperProtected, AntivirusSignatureLastUpdated, QuickScanEndTime, FullScanEndTime }
Save-Section '02_defender_preferences' { Get-MpPreference | Select-Object EnableControlledFolderAccess, PUAProtection,
  @{n='ExclusionPathCount';e={@($_.ExclusionPath).Count}}, @{n='ExclusionProcessCount';e={@($_.ExclusionProcess).Count}},
  @{n='AttackSurfaceReductionRuleCount';e={@($_.AttackSurfaceReductionRules_Ids).Count}} }
Save-Section '03_firewall' { Get-NetFirewallProfile | Select-Object Name, Enabled, DefaultInboundAction, DefaultOutboundAction, LogBlocked }
Save-Section '04_uac' { Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' |
  Select-Object EnableLUA, ConsentPromptBehaviorAdmin, PromptOnSecureDesktop }
Save-Section '05_secure_boot' { @{ secureBoot = (Confirm-SecureBootUEFI) } }
Save-Section '06_tpm' { Get-Tpm | Select-Object TpmPresent, TpmReady, TpmEnabled, TpmActivated }
Save-Section '07_bitlocker' { Get-BitLockerVolume | Select-Object MountPoint, VolumeStatus, ProtectionStatus, EncryptionPercentage }
Save-Section '08_local_accounts' { @{
  users = (Get-LocalUser | Select-Object Name, Enabled, PasswordRequired, LastLogon)
  administrators = (Get-LocalGroupMember -Group 'Administrators' -ErrorAction SilentlyContinue | Select-Object Name, ObjectClass, PrincipalSource)
} }
Save-Section '09_listening_ports' { Get-NetTCPConnection -State Listen | ForEach-Object {
  $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
  [pscustomobject]@{ LocalAddress = $_.LocalAddress; LocalPort = $_.LocalPort; Process = $p.ProcessName; Path = $p.Path }
} | Sort-Object LocalPort }
Save-Section '10_startup' { Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location, User }
Save-Section '11_scheduled_tasks_nonmicrosoft' { Get-ScheduledTask | Where-Object { $_.TaskPath -notlike '\Microsoft\*' } |
  Select-Object TaskName, TaskPath, State, @{n='Actions';e={($_.Actions | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' | '}} }
Save-Section '12_services_auto_running' { Get-CimInstance Win32_Service | Where-Object { $_.StartMode -eq 'Auto' } |
  Select-Object Name, State, StartName, PathName }
Save-Section '13_hotfixes_recent' { Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 15 HotFixID, Description, InstalledOn }
Save-Section '14_aegis_inventory' {
  if (-not (Test-Path $AegisPath)) { return @{ found = $false; path = $AegisPath } }
  $files = Get-ChildItem -Path $AegisPath -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -notmatch '\\(\.git|node_modules|__pycache__|\.venv|venv)\\' }
  @{
    found = $true; path = $AegisPath; fileCount = @($files).Count
    # Só nome, tamanho, data e hash — sem ler conteúdo; arquivos com cara de segredo nem recebem hash
    files = $files | Select-Object -First 2000 | ForEach-Object {
      $secretLike = $_.Name -match '(?i)(secret|token|credential|\.key$|\.pem$|\.pfx$|password|\.env$)'
      [pscustomobject]@{
        path = $_.FullName.Substring($AegisPath.Length).TrimStart('\'); bytes = $_.Length; modified = $_.LastWriteTime.ToString('o')
        sha256 = $(if ($secretLike) { 'SKIPPED_SECRET_LIKE' } else { (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash })
      }
    }
    aegisProcesses = (Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '(?i)aegis' } | Select-Object ProcessId, Name, ExecutablePath)
    aegisTasks = (Get-ScheduledTask | Where-Object { $_.TaskName -match '(?i)aegis' -or (($_.Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments }) -join ' ') -match '(?i)aegis' } | Select-Object TaskName, State)
  }
}
Write-Host ""
Write-Host "Coleta concluída em: $out"
Write-Host "Nada foi alterado no sistema. Revise os arquivos antes de compartilhar (contêm nomes de contas, caminhos e portas)."
