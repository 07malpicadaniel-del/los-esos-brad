<#
.SYNOPSIS
    Auditoria local de cumplimiento ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 para Windows Server 2019.
.DESCRIPTION
    Evalua de forma idempotente y de solo lectura los controles locales del laboratorio 100% aislado:
    SMBv1, Windows Defender Firewall + restriccion TCP/445 preservando SYSVOL para clientes autorizados,
    TLS 1.2+ en SCHANNEL, politicas de auditoria avanzada, directorio C:\Clinica\Expedientes_Test y
    politica de contrasenas de Active Directory (SKIPPED fuera de un Domain Controller).
#>
[CmdletBinding()]
param(
    [string]$OutputPath,

    [ValidateSet('Both', 'Json', 'Csv')]
    [string]$Format = 'Both',

    [string]$LogFile,

    [string]$TestDirectory = 'C:\Clinica\Expedientes_Test',

    [hashtable]$Probes,

    [switch]$PassThru
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-AuditLog {
    param(
        [Parameter(Mandatory)]
        [string]$Message,

        [string]$Path
    )

    $hostLabel = if ($env:COMPUTERNAME) { $env:COMPUTERNAME } elseif ($env:HOSTNAME) { $env:HOSTNAME } else { 'local-host' }
    $line = '{0:o} [{1}] {2}' -f [DateTimeOffset]::Now, $hostLabel, $Message
    Write-Host $line
    if (-not [string]::IsNullOrWhiteSpace($Path)) {
        $parent = Split-Path -Path $Path -Parent
        if (-not [string]::IsNullOrWhiteSpace($parent)) {
            [IO.Directory]::CreateDirectory($parent) | Out-Null
        }
        Add-Content -LiteralPath $Path -Value $line -Encoding UTF8
    }
}

function Test-IsWindowsHost {
    if ($PSVersionTable.PSVersion.Major -lt 6) {
        return $true
    }
    return ($PSVersionTable.Platform -eq 'Win32NT')
}

function New-ControlResult {
    param(
        [Parameter(Mandatory)][string]$Id,
        [Parameter(Mandatory)][string]$Control,
        [Parameter(Mandatory)][string]$ISO27001,
        [Parameter(Mandatory)][string]$NIST80053,
        [Parameter(Mandatory)][ValidateSet('PASS', 'FAIL', 'SKIPPED')][string]$Status,
        [Parameter(Mandatory)][string]$Detail
    )

    return [PSCustomObject]@{
        Id        = $Id
        Control   = $Control
        ISO27001  = $ISO27001
        NIST80053 = $NIST80053
        Status    = $Status
        Detail    = $Detail
    }
}

function Get-DefaultLocalProbes {
    param(
        [string]$ExpectedDirectory = 'C:\Clinica\Expedientes_Test'
    )

    return @{
        GetSmbv1State = {
            if (-not (Test-IsWindowsHost)) {
                return [PSCustomObject]@{ Available = $false; Enabled = $null; Source = 'Non-Windows' }
            }
            if (Get-Command -Name Get-SmbServerConfiguration -ErrorAction SilentlyContinue) {
                $cfg = Get-SmbServerConfiguration
                return [PSCustomObject]@{ Available = $true; Enabled = [bool]$cfg.EnableSMB1Protocol; Source = 'Get-SmbServerConfiguration' }
            }
            $regPath = 'HKLM:\SYSTEM\CurrentControlSet\Services\LanmanServer\Parameters'
            if (Test-Path -LiteralPath $regPath) {
                $val = (Get-Item -LiteralPath $regPath).GetValue('SMB1', $null)
                if ($null -ne $val) {
                    return [PSCustomObject]@{ Available = $true; Enabled = ([int]$val -ne 0); Source = 'Registry' }
                }
            }
            return [PSCustomObject]@{ Available = $false; Enabled = $null; Source = 'Unavailable' }
        }

        GetFirewallState = {
            if (-not (Test-IsWindowsHost) -or -not (Get-Command -Name Get-NetFirewallProfile -ErrorAction SilentlyContinue)) {
                return [PSCustomObject]@{ Available = $false; Profiles = @(); AllowRule = $null; DenyRule = $null }
            }
            $profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore | ForEach-Object {
                [PSCustomObject]@{
                    Name                 = [string]$_.Name
                    Enabled              = ($_.Enabled -eq 'True' -or $_.Enabled -eq $true)
                    DefaultInboundAction = [string]$_.DefaultInboundAction
                }
            })

            $allowRuleObj = $null
            $allowRule = Get-NetFirewallRule -PolicyStore ActiveStore -Name 'Clinica-Lab-SMB-Permitir' -ErrorAction SilentlyContinue
            if ($null -ne $allowRule) {
                $af = Get-NetFirewallAddressFilter -AssociatedNetFirewallRule $allowRule
                $pf = Get-NetFirewallPortFilter -AssociatedNetFirewallRule $allowRule
                $allowRuleObj = [PSCustomObject]@{
                    Name          = [string]$allowRule.Name
                    Enabled       = ($allowRule.Enabled -eq 'True' -or $allowRule.Enabled -eq $true)
                    Action        = [string]$allowRule.Action
                    LocalPort     = @($pf.LocalPort)
                    RemoteAddress = @($af.RemoteAddress)
                }
            }

            $denyRuleObj = $null
            $denyRule = Get-NetFirewallRule -PolicyStore ActiveStore -Name 'Clinica-Lab-SMB-Denegar' -ErrorAction SilentlyContinue
            if ($null -ne $denyRule) {
                $pfDeny = Get-NetFirewallPortFilter -AssociatedNetFirewallRule $denyRule
                $denyRuleObj = [PSCustomObject]@{
                    Name      = [string]$denyRule.Name
                    Enabled   = ($denyRule.Enabled -eq 'True' -or $denyRule.Enabled -eq $true)
                    Action    = [string]$denyRule.Action
                    LocalPort = @($pfDeny.LocalPort)
                }
            }

            return [PSCustomObject]@{
                Available = $true
                Profiles  = $profiles
                AllowRule = $allowRuleObj
                DenyRule  = $denyRuleObj
            }
        }

        GetSchannelTlsState = {
            if (-not (Test-IsWindowsHost)) {
                return [PSCustomObject]@{ Available = $false; Protocols = @{} }
            }
            $basePath = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders\SCHANNEL\Protocols'
            $result = @{}
            foreach ($proto in @('SSL 2.0', 'SSL 3.0', 'TLS 1.0', 'TLS 1.1', 'TLS 1.2', 'TLS 1.3')) {
                $serverKey = Join-Path $basePath "$proto\Server"
                if (Test-Path -LiteralPath $serverKey) {
                    $key = Get-Item -LiteralPath $serverKey
                    $result[$proto] = [PSCustomObject]@{
                        Enabled           = $key.GetValue('Enabled', $null)
                        DisabledByDefault = $key.GetValue('DisabledByDefault', $null)
                    }
                } else {
                    $result[$proto] = $null
                }
            }
            return [PSCustomObject]@{ Available = $true; Protocols = $result }
        }

        GetAuditPolicyState = {
            if (-not (Test-IsWindowsHost)) {
                return [PSCustomObject]@{ Available = $false; ForceSubcategoryOverride = $false; Logon = 0; CredentialValidation = 0 }
            }
            $lsaPath = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
            $overrideVal = 0
            if (Test-Path -LiteralPath $lsaPath) {
                $raw = (Get-Item -LiteralPath $lsaPath).GetValue('SCENoApplyLegacyAuditPolicy', 0)
                $overrideVal = [int]$raw
            }

            $readSubcategory = {
                param([string]$Guid)
                $report = & auditpol.exe /get "/subcategory:$Guid" /r 2>$null
                if ($LASTEXITCODE -ne 0) { return -1 }
                $row = @($report | Where-Object { $_ -match [regex]::Escape($Guid.Trim('{}')) })
                if ($row.Count -eq 1 -and $row[0] -match '[,;]"?([0-3])"?\s*$') {
                    return [int]$Matches[1]
                }
                return -1
            }

            return [PSCustomObject]@{
                Available                = $true
                ForceSubcategoryOverride = ($overrideVal -eq 1)
                Logon                    = (& $readSubcategory '{0cce9215-69ae-11d9-bed3-505054503030}')
                CredentialValidation     = (& $readSubcategory '{0cce923f-69ae-11d9-bed3-505054503030}')
            }
        }

        TestExpedientesDir = {
            param([string]$DirPath)
            $target = if ([string]::IsNullOrWhiteSpace($DirPath)) { $ExpectedDirectory } else { $DirPath }
            return (Test-Path -LiteralPath $target -PathType Container)
        }

        GetAdPasswordPolicy = {
            if (-not (Test-IsWindowsHost)) {
                return [PSCustomObject]@{ IsDomainController = $false; Reason = 'Sistema operativo no Windows (sin rol de Domain Controller).' }
            }
            $isDc = $false
            if (Get-Command -Name Get-CimInstance -ErrorAction SilentlyContinue) {
                $os = Get-CimInstance -ClassName Win32_OperatingSystem
                # ProductType 2 = Domain Controller
                $isDc = ($os.ProductType -eq 2)
            }
            if (-not $isDc) {
                return [PSCustomObject]@{ IsDomainController = $false; Reason = 'El equipo no ejecuta el rol de Domain Controller.' }
            }
            if (-not (Get-Module -ListAvailable -Name ActiveDirectory)) {
                return [PSCustomObject]@{ IsDomainController = $false; Reason = 'Modulo ActiveDirectory no disponible en este host.' }
            }
            Import-Module ActiveDirectory -ErrorAction Stop
            $pol = Get-ADDefaultDomainPasswordPolicy
            return [PSCustomObject]@{
                IsDomainController = $true
                MinPasswordLength  = [int]$pol.MinPasswordLength
                ComplexityEnabled  = [bool]$pol.ComplexityEnabled
                LockoutThreshold   = [int]$pol.LockoutThreshold
                MaxPasswordAgeDays = [int]$pol.MaxPasswordAge.Days
            }
        }
    }
}

function Invoke-LocalComplianceAudit {
    [CmdletBinding()]
    param(
        [string]$TestDirectory = 'C:\Clinica\Expedientes_Test',
        [hashtable]$Probes,
        [string]$LogFile
    )

    $defaultProbes = Get-DefaultLocalProbes -ExpectedDirectory $TestDirectory
    $activeProbes = @{}
    foreach ($key in $defaultProbes.Keys) {
        if ($null -ne $Probes -and $Probes.ContainsKey($key)) {
            $activeProbes[$key] = $Probes[$key]
        } else {
            $activeProbes[$key] = $defaultProbes[$key]
        }
    }

    $results = [System.Collections.Generic.List[object]]::new()

    # 1. SMBv1 deshabilitado
    try {
        $smb = & $activeProbes['GetSmbv1State']
        if (-not $smb.Available) {
            $results.Add((New-ControlResult -Id 'SMB-01' -Control 'SMBv1 deshabilitado' -ISO27001 'A.8.20, A.8.9' -NIST80053 'CM-7, SC-7' -Status 'FAIL' -Detail "No se pudo consultar el estado de SMBv1 ($($smb.Source))."))
        } elseif ($smb.Enabled -eq $false) {
            $results.Add((New-ControlResult -Id 'SMB-01' -Control 'SMBv1 deshabilitado' -ISO27001 'A.8.20, A.8.9' -NIST80053 'CM-7, SC-7' -Status 'PASS' -Detail "SMBv1 deshabilitado ($($smb.Source))."))
        } else {
            $results.Add((New-ControlResult -Id 'SMB-01' -Control 'SMBv1 deshabilitado' -ISO27001 'A.8.20, A.8.9' -NIST80053 'CM-7, SC-7' -Status 'FAIL' -Detail "SMBv1 esta habilitado ($($smb.Source))."))
        }
    } catch {
        $results.Add((New-ControlResult -Id 'SMB-01' -Control 'SMBv1 deshabilitado' -ISO27001 'A.8.20, A.8.9' -NIST80053 'CM-7, SC-7' -Status 'FAIL' -Detail "Error evaluando SMBv1: $($_.Exception.Message)"))
    }

    # 2. Windows Defender Firewall activo y restriccion TCP/445 preservando SYSVOL para clientes autorizados
    try {
        $fw = & $activeProbes['GetFirewallState']
        if (-not $fw.Available) {
            $results.Add((New-ControlResult -Id 'FW-01' -Control 'Firewall activo y TCP/445 restringido (SYSVOL preservado)' -ISO27001 'A.8.20, A.8.22' -NIST80053 'SC-7, CM-7' -Status 'FAIL' -Detail 'Windows Defender Firewall no disponible en este entorno.'))
        } else {
            $requiredProfiles = @('Domain', 'Private', 'Public')
            $profilesOk = $true
            foreach ($req in $requiredProfiles) {
                $p = @($fw.Profiles | Where-Object { $_.Name -eq $req })
                if ($p.Count -ne 1 -or -not $p[0].Enabled -or $p[0].DefaultInboundAction -ne 'Block') {
                    $profilesOk = $false
                }
            }

            $denyOk = ($null -ne $fw.DenyRule) -and $fw.DenyRule.Enabled -and ($fw.DenyRule.Action -eq 'Block') -and (@($fw.DenyRule.LocalPort) -contains '445' -or @($fw.DenyRule.LocalPort) -contains 445)
            $allowOk = $false
            $allowedIps = @()
            if (($null -ne $fw.AllowRule) -and $fw.AllowRule.Enabled -and ($fw.AllowRule.Action -eq 'Allow') -and (@($fw.AllowRule.LocalPort) -contains '445' -or @($fw.AllowRule.LocalPort) -contains 445)) {
                $allowedIps = @($fw.AllowRule.RemoteAddress | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
                $hasWildcard = @($allowedIps | Where-Object { $_ -in @('Any', '*', '0.0.0.0/0', '::/0') }).Count -gt 0
                if ($allowedIps.Count -gt 0 -and -not $hasWildcard) {
                    $allowOk = $true
                }
            }

            if ($profilesOk -and $denyOk -and $allowOk) {
                $results.Add((New-ControlResult -Id 'FW-01' -Control 'Firewall activo y TCP/445 restringido (SYSVOL preservado)' -ISO27001 'A.8.20, A.8.22' -NIST80053 'SC-7, CM-7' -Status 'PASS' -Detail "3 perfiles activos (Block); TCP/445 restringido a clientes autorizados: $($allowedIps -join ', ')."))
            } else {
                $issues = [System.Collections.Generic.List[string]]::new()
                if (-not $profilesOk) { $issues.Add('perfiles Domain/Private/Public incompletos o sin bloqueo entrante') }
                if (-not $denyOk) { $issues.Add('falta regla Clinica-Lab-SMB-Denegar activa en TCP/445') }
                if (-not $allowOk) { $issues.Add('falta regla Clinica-Lab-SMB-Permitir restringida a clientes autorizados para SYSVOL') }
                $results.Add((New-ControlResult -Id 'FW-01' -Control 'Firewall activo y TCP/445 restringido (SYSVOL preservado)' -ISO27001 'A.8.20, A.8.22' -NIST80053 'SC-7, CM-7' -Status 'FAIL' -Detail ($issues -join '; ')))
            }
        }
    } catch {
        $results.Add((New-ControlResult -Id 'FW-01' -Control 'Firewall activo y TCP/445 restringido (SYSVOL preservado)' -ISO27001 'A.8.20, A.8.22' -NIST80053 'SC-7, CM-7' -Status 'FAIL' -Detail "Error evaluando firewall: $($_.Exception.Message)"))
    }

    # 3. TLS 1.2+ habilitado en SCHANNEL y protocolos heredados deshabilitados
    try {
        $tls = & $activeProbes['GetSchannelTlsState']
        if (-not $tls.Available) {
            $results.Add((New-ControlResult -Id 'TLS-01' -Control 'TLS 1.2+ habilitado en SCHANNEL' -ISO27001 'A.8.24, A.8.21' -NIST80053 'SC-8, SC-13' -Status 'FAIL' -Detail 'Registro SCHANNEL no disponible en este entorno.'))
        } else {
            $tls12 = $tls.Protocols['TLS 1.2']
            $tls12Ok = ($null -ne $tls12) -and ([int]$tls12.Enabled -eq 1) -and ([int]$tls12.DisabledByDefault -eq 0)

            $legacyExposed = [System.Collections.Generic.List[string]]::new()
            foreach ($legacy in @('SSL 2.0', 'SSL 3.0', 'TLS 1.0', 'TLS 1.1')) {
                $entry = $tls.Protocols[$legacy]
                if ($null -eq $entry -or [int]$entry.Enabled -ne 0 -or [int]$entry.DisabledByDefault -ne 1) {
                    $legacyExposed.Add($legacy)
                }
            }

            if ($tls12Ok -and $legacyExposed.Count -eq 0) {
                $results.Add((New-ControlResult -Id 'TLS-01' -Control 'TLS 1.2+ habilitado en SCHANNEL' -ISO27001 'A.8.24, A.8.21' -NIST80053 'SC-8, SC-13' -Status 'PASS' -Detail 'TLS 1.2 habilitado y SSL 2.0/3.0, TLS 1.0/1.1 deshabilitados en SCHANNEL\Server.'))
            } else {
                $detailParts = [System.Collections.Generic.List[string]]::new()
                if (-not $tls12Ok) { $detailParts.Add('TLS 1.2 no habilitado explicitamente en SCHANNEL') }
                if ($legacyExposed.Count -gt 0) { $detailParts.Add("Protocolos heredados sin deshabilitar: $($legacyExposed -join ', ')") }
                $results.Add((New-ControlResult -Id 'TLS-01' -Control 'TLS 1.2+ habilitado en SCHANNEL' -ISO27001 'A.8.24, A.8.21' -NIST80053 'SC-8, SC-13' -Status 'FAIL' -Detail ($detailParts -join '; ')))
            }
        }
    } catch {
        $results.Add((New-ControlResult -Id 'TLS-01' -Control 'TLS 1.2+ habilitado en SCHANNEL' -ISO27001 'A.8.24, A.8.21' -NIST80053 'SC-8, SC-13' -Status 'FAIL' -Detail "Error evaluando SCHANNEL: $($_.Exception.Message)"))
    }

    # 4. Politicas de auditoria de eventos activas
    try {
        $aud = & $activeProbes['GetAuditPolicyState']
        if (-not $aud.Available) {
            $results.Add((New-ControlResult -Id 'AUD-01' -Control 'Politicas de auditoria de eventos activas' -ISO27001 'A.8.15' -NIST80053 'AU-2, AU-12' -Status 'FAIL' -Detail 'Subsistema auditpol no disponible en este entorno.'))
        } elseif ($aud.ForceSubcategoryOverride -and ($aud.Logon -eq 3) -and ($aud.CredentialValidation -eq 3)) {
            $results.Add((New-ControlResult -Id 'AUD-01' -Control 'Politicas de auditoria de eventos activas' -ISO27001 'A.8.15' -NIST80053 'AU-2, AU-12' -Status 'PASS' -Detail 'SCENoApplyLegacyAuditPolicy=1; Logon y CredentialValidation en Exito y Error (3).'))
        } else {
            $results.Add((New-ControlResult -Id 'AUD-01' -Control 'Politicas de auditoria de eventos activas' -ISO27001 'A.8.15' -NIST80053 'AU-2, AU-12' -Status 'FAIL' -Detail "Override=$($aud.ForceSubcategoryOverride), Logon=$($aud.Logon), CredentialValidation=$($aud.CredentialValidation) (esperado 3)."))
        }
    } catch {
        $results.Add((New-ControlResult -Id 'AUD-01' -Control 'Politicas de auditoria de eventos activas' -ISO27001 'A.8.15' -NIST80053 'AU-2, AU-12' -Status 'FAIL' -Detail "Error evaluando auditoria: $($_.Exception.Message)"))
    }

    # 5. Directorio C:\Clinica\Expedientes_Test existente
    try {
        $dirExists = & $activeProbes['TestExpedientesDir'] $TestDirectory
        if ($dirExists) {
            $results.Add((New-ControlResult -Id 'FS-01' -Control "Directorio $TestDirectory existente" -ISO27001 'A.8.9, A.8.13' -NIST80053 'CM-2, CM-6' -Status 'PASS' -Detail "Directorio de pruebas verificado: $TestDirectory"))
        } else {
            $results.Add((New-ControlResult -Id 'FS-01' -Control "Directorio $TestDirectory existente" -ISO27001 'A.8.9, A.8.13' -NIST80053 'CM-2, CM-6' -Status 'FAIL' -Detail "Directorio ausente: $TestDirectory"))
        }
    } catch {
        $results.Add((New-ControlResult -Id 'FS-01' -Control "Directorio $TestDirectory existente" -ISO27001 'A.8.9, A.8.13' -NIST80053 'CM-2, CM-6' -Status 'FAIL' -Detail "Error verificando directorio: $($_.Exception.Message)"))
    }

    # 6. Politica de contrasenas de Active Directory (SKIPPED fuera de DC)
    try {
        $ad = & $activeProbes['GetAdPasswordPolicy']
        if (-not $ad.IsDomainController) {
            $reason = if ($ad.PSObject.Properties.Name -contains 'Reason' -and $ad.Reason) { $ad.Reason } else { 'Host no es Domain Controller.' }
            $results.Add((New-ControlResult -Id 'AD-01' -Control 'Politica de contrasenas de Active Directory' -ISO27001 'A.5.17, A.8.5' -NIST80053 'IA-5, AC-7' -Status 'SKIPPED' -Detail $reason))
        } else {
            $lenOk = ($ad.MinPasswordLength -ge 12)
            $compOk = ([bool]$ad.ComplexityEnabled -eq $true)
            $lockOk = ($ad.LockoutThreshold -gt 0 -and $ad.LockoutThreshold -le 5)
            if ($lenOk -and $compOk -and $lockOk) {
                $results.Add((New-ControlResult -Id 'AD-01' -Control 'Politica de contrasenas de Active Directory' -ISO27001 'A.5.17, A.8.5' -NIST80053 'IA-5, AC-7' -Status 'PASS' -Detail "MinLength=$($ad.MinPasswordLength), Complexity=$($ad.ComplexityEnabled), LockoutThreshold=$($ad.LockoutThreshold)."))
            } else {
                $results.Add((New-ControlResult -Id 'AD-01' -Control 'Politica de contrasenas de Active Directory' -ISO27001 'A.5.17, A.8.5' -NIST80053 'IA-5, AC-7' -Status 'FAIL' -Detail "No cumple linea base (>=12 chars, complejidad=True, bloqueo 1..5): MinLength=$($ad.MinPasswordLength), Complexity=$($ad.ComplexityEnabled), LockoutThreshold=$($ad.LockoutThreshold)."))
            }
        }
    } catch {
        $results.Add((New-ControlResult -Id 'AD-01' -Control 'Politica de contrasenas de Active Directory' -ISO27001 'A.5.17, A.8.5' -NIST80053 'IA-5, AC-7' -Status 'FAIL' -Detail "Error consultando politica AD: $($_.Exception.Message)"))
    }

    $controlsArray = @($results.ToArray())
    $passedCount = @($controlsArray | Where-Object { $_.Status -eq 'PASS' }).Count
    $failedCount = @($controlsArray | Where-Object { $_.Status -eq 'FAIL' }).Count
    $skippedCount = @($controlsArray | Where-Object { $_.Status -eq 'SKIPPED' }).Count
    $evaluatedCount = $passedCount + $failedCount
    $percentage = if ($evaluatedCount -gt 0) { [math]::Round(($passedCount / $evaluatedCount) * 100, 2) } else { 0.0 }

    $hostName = if ($env:COMPUTERNAME) { $env:COMPUTERNAME } elseif ($env:HOSTNAME) { $env:HOSTNAME } else { 'local-host' }
    $report = [PSCustomObject]@{
        Timestamp            = [DateTimeOffset]::Now.ToString('o')
        HostName             = $hostName
        Scope                = 'Local Windows Server 2019 (air-gapped)'
        Standards            = @('ISO/IEC 27001:2022', 'NIST SP 800-53 Rev. 5')
        Summary              = [PSCustomObject]@{
            TotalControls        = $controlsArray.Count
            Evaluated            = $evaluatedCount
            Passed               = $passedCount
            Failed               = $failedCount
            Skipped              = $skippedCount
            CompliancePercentage = $percentage
        }
        Controls             = $controlsArray
    }

    if (-not [string]::IsNullOrWhiteSpace($LogFile)) {
        Write-AuditLog -Message "Auditoria completada: PASS=$passedCount, FAIL=$failedCount, SKIPPED=$skippedCount, Cumplimiento=$percentage%" -Path $LogFile
    }

    return $report
}

function Export-ComplianceReport {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)]
        [PSCustomObject]$Report,

        [Parameter(Mandatory)]
        [string]$OutputPath,

        [ValidateSet('Both', 'Json', 'Csv')]
        [string]$Format = 'Both'
    )

    $exported = [System.Collections.Generic.List[string]]::new()
    $lower = $OutputPath.ToLowerInvariant()

    if ($lower.EndsWith('.json')) {
        $parent = Split-Path -Path $OutputPath -Parent
        if (-not [string]::IsNullOrWhiteSpace($parent)) { [IO.Directory]::CreateDirectory($parent) | Out-Null }
        $Report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $OutputPath -Encoding UTF8
        $exported.Add($OutputPath)
        return @($exported.ToArray())
    }

    if ($lower.EndsWith('.csv')) {
        $parent = Split-Path -Path $OutputPath -Parent
        if (-not [string]::IsNullOrWhiteSpace($parent)) { [IO.Directory]::CreateDirectory($parent) | Out-Null }
        $Report.Controls | Export-Csv -LiteralPath $OutputPath -NoTypeInformation -Encoding UTF8
        $exported.Add($OutputPath)
        return @($exported.ToArray())
    }

    # Si no tiene extension .json/.csv, se trata como directorio de salida
    [IO.Directory]::CreateDirectory($OutputPath) | Out-Null
    if ($Format -in @('Both', 'Json')) {
        $jsonPath = Join-Path $OutputPath 'auditoria_cumplimiento.json'
        $Report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $jsonPath -Encoding UTF8
        $exported.Add($jsonPath)
    }
    if ($Format -in @('Both', 'Csv')) {
        $csvPath = Join-Path $OutputPath 'auditoria_cumplimiento.csv'
        $Report.Controls | Export-Csv -LiteralPath $csvPath -NoTypeInformation -Encoding UTF8
        $exported.Add($csvPath)
    }

    return @($exported.ToArray())
}

# Ejecutar automaticamente solo cuando el script se invoca directamente (no al hacer dot-source en pruebas unitarias)
if ($MyInvocation.InvocationName -ne '.') {
    try {
        Write-AuditLog -Message 'Inicio de auditoria local de cumplimiento (ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5).' -Path $LogFile
        $report = Invoke-LocalComplianceAudit -TestDirectory $TestDirectory -Probes $Probes -LogFile $LogFile

        $tableText = ($report.Controls | Format-Table -Property Id, Status, ISO27001, NIST80053, Control, Detail -AutoSize | Out-String)
        Write-Host $tableText
        Write-AuditLog -Message ("Resumen -> Evaluados: {0} | PASS: {1} | FAIL: {2} | SKIPPED: {3} | Cumplimiento: {4}%" -f `
            $report.Summary.Evaluated, `
            $report.Summary.Passed, `
            $report.Summary.Failed, `
            $report.Summary.Skipped, `
            $report.Summary.CompliancePercentage) -Path $LogFile

        if (-not [string]::IsNullOrWhiteSpace($OutputPath)) {
            $files = Export-ComplianceReport -Report $report -OutputPath $OutputPath -Format $Format
            foreach ($f in $files) {
                Write-AuditLog -Message "Reporte exportado: $f" -Path $LogFile
            }
        }

        if ($PassThru) {
            return $report
        }
    } catch {
        Write-AuditLog -Message "ERROR: $($_.Exception.Message)" -Path $LogFile
        throw
    }
}
