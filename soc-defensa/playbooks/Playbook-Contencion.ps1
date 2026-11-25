<#
.SYNOPSIS
    Playbook defensivo de contencion de incidentes para Windows Server 2019 (100% local).
.DESCRIPTION
    Ejecuta de forma ordenada y auditada (compatible con Windows PowerShell 5.1 y PowerShell 7+):
    1) Aislamiento de red (Disable-NetAdapter)
    2) Bloqueo perimetral Inbound y Outbound en Windows Defender Firewall para AttackerIP
    3) Contencion en Active Directory (Disable-ADAccount, Set-ADUser -ChangePasswordAtLogon $true
       y registro del procedimiento de doble rotacion de krbtgt)
    4) Resumen estructurado en consola y linea JSON en archivo de log con duracion total en ms.
#>
[CmdletBinding()]
param(
    [string]$AdapterName = '',

    [string]$AttackerIP = '',

    [string[]]$CompromisedUsers = @(),

    [string[]]$AdminAccountsToRotate = @(),

    [string]$LogPath = 'C:\Clinica\Logs\incidente.log',

    [switch]$DryRun,

    [hashtable]$Actions,

    [switch]$PassThru
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-IsoTimestampMs {
    return [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
}

function Write-PlaybookLog {
    param(
        [Parameter(Mandatory)][string]$Message,
        [string]$Path
    )

    $hostName = 'local-host'
    if (-not [string]::IsNullOrWhiteSpace($env:COMPUTERNAME)) {
        $hostName = $env:COMPUTERNAME
    } elseif (-not [string]::IsNullOrWhiteSpace($env:HOSTNAME)) {
        $hostName = $env:HOSTNAME
    }

    $line = '{0} [{1}] {2}' -f (Get-IsoTimestampMs), $hostName, $Message
    Write-Host $line
    if (-not [string]::IsNullOrWhiteSpace($Path)) {
        $parent = Split-Path -Path $Path -Parent
        if (-not [string]::IsNullOrWhiteSpace($parent)) {
            [IO.Directory]::CreateDirectory($parent) | Out-Null
        }
        Add-Content -LiteralPath $Path -Value $line -Encoding UTF8
    }
}

function Test-ValidIpAddress {
    param([Parameter(Mandatory)][string]$IpString)

    $parsed = $null
    if (-not [System.Net.IPAddress]::TryParse($IpString.Trim(), [ref]$parsed)) {
        return $false
    }
    # Evitar cadenas numericas ambiguas como "12345" que TryParse acepta en .NET
    if ($IpString.Trim() -notmatch '[:.]') {
        return $false
    }
    return $true
}

function Get-DefaultPlaybookActions {
    return @{
        DisableNetAdapter = {
            param([string]$Name)
            if (-not (Get-Command -Name Disable-NetAdapter -ErrorAction SilentlyContinue)) {
                throw 'Cmdlet Disable-NetAdapter no disponible en este host.'
            }
            Disable-NetAdapter -Name $Name -Confirm:$false
        }

        BlockFirewallIp = {
            param([string]$Ip)
            if (-not (Get-Command -Name New-NetFirewallRule -ErrorAction SilentlyContinue)) {
                throw 'Cmdlets de Windows Defender Firewall no disponibles en este host.'
            }
            $rules = @(
                @{ Name = 'Clinica-Contencion-Block-In'; Direction = 'Inbound' }
                @{ Name = 'Clinica-Contencion-Block-Out'; Direction = 'Outbound' }
            )
            foreach ($r in $rules) {
                $existing = Get-NetFirewallRule -Name $r.Name -ErrorAction SilentlyContinue
                if ($null -eq $existing) {
                    New-NetFirewallRule -Name $r.Name -DisplayName $r.Name -Direction $r.Direction -Action Block -RemoteAddress $Ip -Enabled True -Profile Any | Out-Null
                } else {
                    Set-NetFirewallRule -Name $r.Name -Direction $r.Direction -Action Block -RemoteAddress $Ip -Enabled True -Profile Any | Out-Null
                }
            }
        }

        HasActiveDirectoryModule = {
            if ($null -ne (Get-Module -ListAvailable -Name ActiveDirectory -ErrorAction SilentlyContinue)) {
                return $true
            }
            return $false
        }

        DisableAdAccount = {
            param([string]$Identity)
            Import-Module ActiveDirectory -ErrorAction Stop
            Disable-ADAccount -Identity $Identity -Confirm:$false
        }

        ForceAdPasswordRotation = {
            param([string]$Identity)
            Import-Module ActiveDirectory -ErrorAction Stop
            Set-ADUser -Identity $Identity -ChangePasswordAtLogon $true -Confirm:$false
        }
    }
}

function Invoke-ContainmentPlaybook {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][string]$AdapterName,
        [Parameter(Mandatory)][string]$AttackerIP,
        [string[]]$CompromisedUsers = @(),
        [string[]]$AdminAccountsToRotate = @(),
        [string]$LogPath = 'C:\Clinica\Logs\incidente.log',
        [switch]$DryRun,
        [hashtable]$Actions
    )

    if (-not (Test-ValidIpAddress -IpString $AttackerIP)) {
        throw "Direccion IP de atacante invalida: '$AttackerIP'. Proporcione una IPv4 o IPv6 valida."
    }

    $defaults = Get-DefaultPlaybookActions
    $exec = @{}
    foreach ($k in $defaults.Keys) {
        if ($null -ne $Actions -and $Actions.ContainsKey($k)) {
            $exec[$k] = $Actions[$k]
        } else {
            $exec[$k] = $defaults[$k]
        }
    }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $startedAt = Get-IsoTimestampMs
    $modeLabel = if ($DryRun) { 'DRY_RUN' } else { 'LIVE' }
    Write-PlaybookLog -Message "=== INICIO PLAYBOOK DE CONTENCION (Modo=$modeLabel, Adapter=$AdapterName, AttackerIP=$AttackerIP) ===" -Path $LogPath

    $steps = [System.Collections.Generic.List[object]]::new()

    # 1. Aislamiento de red
    $stepStart = Get-IsoTimestampMs
    try {
        if ($DryRun) {
            Write-PlaybookLog -Message "[DRY-RUN] Disable-NetAdapter -Name '$AdapterName' -Confirm:`$false" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '1-AislamientoRed'; Target = $AdapterName; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = "Simulado: deshabilitar adaptador $AdapterName" })
        } else {
            & $exec['DisableNetAdapter'] $AdapterName
            Write-PlaybookLog -Message "Adaptador de red deshabilitado: $AdapterName" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '1-AislamientoRed'; Target = $AdapterName; Status = 'APPLIED'; Timestamp = $stepStart; Detail = "Adaptador $AdapterName deshabilitado correctamente" })
        }
    } catch {
        Write-PlaybookLog -Message "ERROR en aislamiento de red ($AdapterName): $($_.Exception.Message)" -Path $LogPath
        $steps.Add([PSCustomObject]@{ Step = '1-AislamientoRed'; Target = $AdapterName; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
    }

    # 2. Bloqueo perimetral en Windows Defender Firewall (Inbound + Outbound)
    $stepStart = Get-IsoTimestampMs
    try {
        if ($DryRun) {
            Write-PlaybookLog -Message "[DRY-RUN] Bloqueo Firewall Inbound/Outbound para $AttackerIP (Clinica-Contencion-Block-In / Out)" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '2-FirewallBloqueo'; Target = $AttackerIP; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = "Simulado: reglas Inbound y Outbound Block para $AttackerIP" })
        } else {
            & $exec['BlockFirewallIp'] $AttackerIP
            Write-PlaybookLog -Message "Reglas Firewall Inbound y Outbound aplicadas bloqueando $AttackerIP" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '2-FirewallBloqueo'; Target = $AttackerIP; Status = 'APPLIED'; Timestamp = $stepStart; Detail = "Reglas Inbound y Outbound Block aplicadas para $AttackerIP" })
        }
    } catch {
        Write-PlaybookLog -Message "ERROR aplicando bloqueo Firewall para ${AttackerIP}: $($_.Exception.Message)" -Path $LogPath
        $steps.Add([PSCustomObject]@{ Step = '2-FirewallBloqueo'; Target = $AttackerIP; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
    }

    # 3. Contencion en Active Directory
    $hasAd = $false
    try {
        $hasAd = [bool](& $exec['HasActiveDirectoryModule'])
    } catch {
        $hasAd = $false
    }

    foreach ($user in @($CompromisedUsers)) {
        if ([string]::IsNullOrWhiteSpace($user)) { continue }
        $stepStart = Get-IsoTimestampMs
        try {
            if ($DryRun) {
                Write-PlaybookLog -Message "[DRY-RUN] Disable-ADAccount -Identity '$user'" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3a-RevocarCuentaAD'; Target = $user; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = "Simulado: revocar cuenta $user" })
            } elseif (-not $hasAd) {
                Write-PlaybookLog -Message "[DEGRADADO] Modulo ActiveDirectory ausente; revocacion de '$user' registrada en modo simulacion/reporte." -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3a-RevocarCuentaAD'; Target = $user; Status = 'SKIPPED_NO_AD'; Timestamp = $stepStart; Detail = 'Modulo ActiveDirectory no disponible en este host (ejecutar en DC).' })
            } else {
                & $exec['DisableAdAccount'] $user
                Write-PlaybookLog -Message "Cuenta AD deshabilitada: $user" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3a-RevocarCuentaAD'; Target = $user; Status = 'APPLIED'; Timestamp = $stepStart; Detail = "Disable-ADAccount ejecutado para $user" })
            }
        } catch {
            Write-PlaybookLog -Message "ERROR revocando cuenta AD '$user': $($_.Exception.Message)" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '3a-RevocarCuentaAD'; Target = $user; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
        }
    }

    foreach ($admin in @($AdminAccountsToRotate)) {
        if ([string]::IsNullOrWhiteSpace($admin)) { continue }
        $stepStart = Get-IsoTimestampMs
        try {
            if ($DryRun) {
                Write-PlaybookLog -Message "[DRY-RUN] Set-ADUser -Identity '$admin' -ChangePasswordAtLogon `$true" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-RotarAdminAD'; Target = $admin; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = "Simulado: forzar cambio de contrasena para $admin" })
            } elseif (-not $hasAd) {
                Write-PlaybookLog -Message "[DEGRADADO] Modulo ActiveDirectory ausente; rotacion de '$admin' registrada en modo simulacion/reporte." -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-RotarAdminAD'; Target = $admin; Status = 'SKIPPED_NO_AD'; Timestamp = $stepStart; Detail = 'Modulo ActiveDirectory no disponible en este host (ejecutar en DC).' })
            } else {
                & $exec['ForceAdPasswordRotation'] $admin
                Write-PlaybookLog -Message "Rotacion de contrasena forzada en proximo logon para: $admin" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-RotarAdminAD'; Target = $admin; Status = 'APPLIED'; Timestamp = $stepStart; Detail = "ChangePasswordAtLogon habilitado para $admin" })
            }
        } catch {
            Write-PlaybookLog -Message "ERROR forzando rotacion de '$admin': $($_.Exception.Message)" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '3b-RotarAdminAD'; Target = $admin; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
        }
    }

    # Registro obligatorio del procedimiento de rotacion de krbtgt
    $krbtgtTimestamp = Get-IsoTimestampMs
    $krbtgtNote = 'Procedimiento operativo krbtgt: ejecutar doble rotacion de contrasena de la cuenta krbtgt separada por >= 10 horas (tiempo de vida maximo del TGT) tras erradicar persistencia en AD.'
    Write-PlaybookLog -Message $krbtgtNote -Path $LogPath
    $steps.Add([PSCustomObject]@{
        Step      = '3c-ProcedimientoKRBTGT'
        Target    = 'krbtgt'
        Status    = 'DOCUMENTED'
        Timestamp = $krbtgtTimestamp
        Detail    = $krbtgtNote
    })

    $sw.Stop()
    $completedAt = Get-IsoTimestampMs
    $durationMs = [int64]$sw.ElapsedMilliseconds
    $stepsArray = @($steps.ToArray())
    $failedCount = @($stepsArray | Where-Object { $_.Status -eq 'FAILED' }).Count

    $summary = [PSCustomObject]@{
        EventType          = 'ContainmentPlaybookSummary'
        Mode               = $modeLabel
        StartedAt          = $startedAt
        CompletedAt        = $completedAt
        DurationMs         = $durationMs
        AdapterName        = $AdapterName
        AttackerIP         = $AttackerIP
        CompromisedUsers   = @($CompromisedUsers)
        AdminAccounts      = @($AdminAccountsToRotate)
        FailedSteps        = $failedCount
        OverallStatus      = if ($failedCount -eq 0) { 'SUCCESS' } else { 'PARTIAL_FAILURE' }
        Steps              = $stepsArray
    }

    $tableOutput = ($stepsArray | Format-Table -Property Step, Target, Status, Detail -AutoSize | Out-String)
    Write-Host $tableOutput

    $jsonLine = $summary | ConvertTo-Json -Compress -Depth 6
    Write-PlaybookLog -Message ("JSON_SUMMARY: " + $jsonLine) -Path $LogPath
    Write-PlaybookLog -Message ("=== FIN PLAYBOOK DE CONTENCION (Estado=$($summary.OverallStatus), Duracion=${durationMs} ms) ===") -Path $LogPath

    return $summary
}

if ($MyInvocation.InvocationName -ne '.') {
    try {
        if ([string]::IsNullOrWhiteSpace($AdapterName)) {
            throw 'El parametro -AdapterName es obligatorio.'
        }
        if ([string]::IsNullOrWhiteSpace($AttackerIP)) {
            throw 'El parametro -AttackerIP es obligatorio.'
        }
        $result = Invoke-ContainmentPlaybook `
            -AdapterName $AdapterName `
            -AttackerIP $AttackerIP `
            -CompromisedUsers $CompromisedUsers `
            -AdminAccountsToRotate $AdminAccountsToRotate `
            -LogPath $LogPath `
            -DryRun:$DryRun `
            -Actions $Actions

        if ($PassThru) {
            return $result
        }
    } catch {
        Write-PlaybookLog -Message "ERROR FATAL: $($_.Exception.Message)" -Path $LogPath
        throw
    }
}
