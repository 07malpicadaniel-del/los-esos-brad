<#
.SYNOPSIS
    Playbook defensivo de contencion de incidentes para Windows Server 2019 (100% local).
.DESCRIPTION
    Ejecuta de forma ordenada y auditada (compatible con Windows PowerShell 5.1 y PowerShell 7+):
    1) Aislamiento de red (Disable-NetAdapter)
    2) Bloqueo perimetral Inbound y Outbound en Windows Defender Firewall para AttackerIP
    3) Contencion en Active Directory:
       - Revocacion de cuentas comprometidas (Disable-ADAccount)
       - Restablecimiento real de contrasenas privilegiadas mediante CSPRNG de 24 caracteres
         (Set-ADAccountPassword -Reset + Set-ADUser -ChangePasswordAtLogon $true) sin registrar
         nunca la contrasena en texto plano
       - Documentacion del procedimiento de doble rotacion de krbtgt
    4) Invalidacion activa de sesiones y tokens:
       - Cierre de sesiones activas en host (quser / logoff) y purga de tickets Kerberos (klist)
       - Rotacion de JWT_SECRET e incremento de TOKEN_VERSION en v2-hardened (-ApiEnvPath)
    5) Resumen estructurado en consola y linea JSON en log con duracion total en ms.
#>
[CmdletBinding()]
param(
    [string]$AdapterName = '',

    [string]$AttackerIP = '',

    [string[]]$CompromisedUsers = @(),

    [string[]]$AdminAccountsToRotate = @(),

    [string]$ApiEnvPath = '',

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
    if ($IpString.Trim() -notmatch '[:.]') {
        return $false
    }
    return $true
}

function Get-CryptoRandomInt {
    param(
        [Parameter(Mandatory)][System.Security.Cryptography.RandomNumberGenerator]$Rng,
        [Parameter(Mandatory)][int]$MaxExclusive
    )

    if ($MaxExclusive -le 1) { return 0 }
    $buf = New-Object byte[] 4
    $max64 = [uint64]$MaxExclusive
    $range64 = ([uint64][uint32]::MaxValue) + [uint64]1
    $limit = $range64 - ($range64 % $max64)
    while ($true) {
        $Rng.GetBytes($buf)
        $val = [uint64]([System.BitConverter]::ToUInt32($buf, 0))
        if ($val -lt $limit) {
            return [int]($val % $max64)
        }
    }
}

function New-CsprngSecret {
    param(
        [int]$Length = 24,
        [switch]$AlphaNumericOnly
    )

    if ($Length -lt 12) {
        throw 'La longitud minima para secretos CSPRNG es 12 caracteres.'
    }

    $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
    $lower = 'abcdefghijkmnopqrstuvwxyz'
    $digits = '23456789'
    $symbols = '!@#$%^&*()-_=+'

    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $chars = New-Object char[] $Length
        $idx = 0
        $chars[$idx++] = $upper[(Get-CryptoRandomInt -Rng $rng -MaxExclusive $upper.Length)]
        $chars[$idx++] = $lower[(Get-CryptoRandomInt -Rng $rng -MaxExclusive $lower.Length)]
        $chars[$idx++] = $digits[(Get-CryptoRandomInt -Rng $rng -MaxExclusive $digits.Length)]

        $pool = $upper + $lower + $digits
        if (-not $AlphaNumericOnly) {
            $chars[$idx++] = $symbols[(Get-CryptoRandomInt -Rng $rng -MaxExclusive $symbols.Length)]
            $pool = $pool + $symbols
        }

        while ($idx -lt $Length) {
            $chars[$idx++] = $pool[(Get-CryptoRandomInt -Rng $rng -MaxExclusive $pool.Length)]
        }

        # Mezcla Fisher-Yates con CSPRNG
        for ($i = $Length - 1; $i -gt 0; $i--) {
            $j = Get-CryptoRandomInt -Rng $rng -MaxExclusive ($i + 1)
            $tmp = $chars[$i]
            $chars[$i] = $chars[$j]
            $chars[$j] = $tmp
        }

        return -join $chars
    } finally {
        $rng.Dispose()
    }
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

        ResetAdAccountPassword = {
            param(
                [string]$Identity,
                [System.Security.SecureString]$NewPassword
            )
            Import-Module ActiveDirectory -ErrorAction Stop
            Set-ADAccountPassword -Identity $Identity -Reset -NewPassword $NewPassword -Confirm:$false
            Set-ADUser -Identity $Identity -ChangePasswordAtLogon $true -Confirm:$false
        }

        LogoffHostSessions = {
            param([string[]]$Users)
            if (-not (Get-Command -Name quser.exe -ErrorAction SilentlyContinue) -or -not (Get-Command -Name logoff.exe -ErrorAction SilentlyContinue)) {
                return [PSCustomObject]@{ Executed = $false; ClosedSessions = 0; Detail = 'quser/logoff no disponibles en este host.' }
            }
            $closed = 0
            $rawSessions = @(& quser.exe 2>$null)
            foreach ($u in @($Users)) {
                if ([string]::IsNullOrWhiteSpace($u)) { continue }
                foreach ($line in $rawSessions) {
                    if ($line -match ("^\s*>?" + [regex]::Escape($u) + "\s+\S*\s+(\d+)\s+")) {
                        $sessionId = $Matches[1]
                        & logoff.exe $sessionId 2>$null | Out-Null
                        $closed++
                    }
                }
            }
            return [PSCustomObject]@{ Executed = $true; ClosedSessions = $closed; Detail = "Sesiones cerradas via quser/logoff: $closed" }
        }

        PurgeKerberosTickets = {
            if (-not (Get-Command -Name klist.exe -ErrorAction SilentlyContinue)) {
                return [PSCustomObject]@{ Executed = $false; Detail = 'klist.exe no disponible en este host.' }
            }
            & klist.exe -lh 0 -li 0x3e7 purge 2>$null | Out-Null
            & klist.exe purge 2>$null | Out-Null
            return [PSCustomObject]@{ Executed = $true; Detail = 'Tickets Kerberos purgados (SYSTEM 0x3e7 y sesion actual).' }
        }

        RotateApiJwtSecret = {
            param([string]$EnvPath)
            if ([string]::IsNullOrWhiteSpace($EnvPath)) {
                return [PSCustomObject]@{ Executed = $false; TokenVersion = $null; Detail = 'ApiEnvPath no especificado; rotar JWT_SECRET manualmente y reiniciar v2-hardened.' }
            }
            if (-not (Test-Path -LiteralPath $EnvPath -PathType Leaf)) {
                throw "Archivo .env de API no encontrado: $EnvPath"
            }
            $newSecret = New-CsprngSecret -Length 48 -AlphaNumericOnly
            $lines = @(Get-Content -LiteralPath $EnvPath)
            $updated = [System.Collections.Generic.List[string]]::new()
            $foundSecret = $false
            $foundVersion = $false
            $nextVersion = 2

            foreach ($ln in $lines) {
                if ($ln -match '^\s*JWT_SECRET\s*=') {
                    $updated.Add("JWT_SECRET=$newSecret")
                    $foundSecret = $true
                } elseif ($ln -match '^\s*TOKEN_VERSION\s*=\s*(\d+)') {
                    $nextVersion = ([int]$Matches[1]) + 1
                    $updated.Add("TOKEN_VERSION=$nextVersion")
                    $foundVersion = $true
                } else {
                    $updated.Add($ln)
                }
            }
            if (-not $foundSecret) { $updated.Add("JWT_SECRET=$newSecret") }
            if (-not $foundVersion) { $updated.Add("TOKEN_VERSION=$nextVersion") }

            $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
            [IO.File]::WriteAllText($EnvPath, ($updated.ToArray() -join "`n") + "`n", $utf8NoBom)
            # Limpiar referencia en memoria inmediatamente
            $newSecret = $null

            return [PSCustomObject]@{
                Executed     = $true
                TokenVersion = $nextVersion
                Detail       = "JWT_SECRET_ROTATED (48 chars CSPRNG) y TOKEN_VERSION=$nextVersion actualizados en $EnvPath; reiniciar servicio Node v2-hardened."
            }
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
        [string]$ApiEnvPath = '',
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
                Write-PlaybookLog -Message "[DRY-RUN] Set-ADAccountPassword -Identity '$admin' -Reset (CSPRNG 24 chars, oculto) + Set-ADUser -ChangePasswordAtLogon `$true" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-ResetAdminAD'; Target = $admin; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = "Simulado: PASSWORD_RESET_OK (Length=24, CSPRNG) + ChangePasswordAtLogon para $admin" })
            } elseif (-not $hasAd) {
                Write-PlaybookLog -Message "[DEGRADADO] Modulo ActiveDirectory ausente; reset CSPRNG de '$admin' registrado en modo simulacion/reporte." -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-ResetAdminAD'; Target = $admin; Status = 'SKIPPED_NO_AD'; Timestamp = $stepStart; Detail = 'Modulo ActiveDirectory no disponible en este host (ejecutar en DC).' })
            } else {
                $tempPlain = New-CsprngSecret -Length 24
                $securePwd = ConvertTo-SecureString -String $tempPlain -AsPlainText -Force
                $pwdLength = $tempPlain.Length
                $tempPlain = $null
                try {
                    & $exec['ResetAdAccountPassword'] $admin $securePwd
                } finally {
                    $securePwd.Dispose()
                }
                $resetTs = Get-IsoTimestampMs
                $safeDetail = "PASSWORD_RESET_OK (Length=$pwdLength, CSPRNG, ChangePasswordAtLogon=True, Timestamp=$resetTs)"
                Write-PlaybookLog -Message "Contrasena privilegiada restablecida para '$admin': $safeDetail" -Path $LogPath
                $steps.Add([PSCustomObject]@{ Step = '3b-ResetAdminAD'; Target = $admin; Status = 'APPLIED'; Timestamp = $resetTs; Detail = $safeDetail })
            }
        } catch {
            Write-PlaybookLog -Message "ERROR restableciendo contrasena de '$admin': $($_.Exception.Message)" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '3b-ResetAdminAD'; Target = $admin; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
        }
    }

    # 3c. Procedimiento operativo de doble rotacion krbtgt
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

    # 4a. Invalidacion activa de sesiones en host (quser/logoff + klist purge)
    $stepStart = Get-IsoTimestampMs
    try {
        if ($DryRun) {
            Write-PlaybookLog -Message "[DRY-RUN] Cierre de sesiones activas (quser/logoff) para [$($CompromisedUsers -join ', ')] + klist -lh 0 -li 0x3e7 purge" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '4a-InvalidarSesionesHost'; Target = 'HostSessions+Kerberos'; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = 'Simulado: quser/logoff de usuarios comprometidos y purga de tickets Kerberos (klist).' })
        } else {
            $logoffRes = & $exec['LogoffHostSessions'] @($CompromisedUsers)
            $klistRes = & $exec['PurgeKerberosTickets']
            $sessionDetail = "$($logoffRes.Detail) | $($klistRes.Detail)"
            $sessionStatus = if ($logoffRes.Executed -or $klistRes.Executed) { 'APPLIED' } else { 'SKIPPED_HOST_TOOLS' }
            Write-PlaybookLog -Message "Invalidacion de sesiones/Kerberos ($sessionStatus): $sessionDetail" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '4a-InvalidarSesionesHost'; Target = 'HostSessions+Kerberos'; Status = $sessionStatus; Timestamp = $stepStart; Detail = $sessionDetail })
        }
    } catch {
        Write-PlaybookLog -Message "ERROR invalidando sesiones/Kerberos: $($_.Exception.Message)" -Path $LogPath
        $steps.Add([PSCustomObject]@{ Step = '4a-InvalidarSesionesHost'; Target = 'HostSessions+Kerberos'; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
    }

    # 4b. Rotacion de JWT_SECRET / TOKEN_VERSION en API v2-hardened
    $stepStart = Get-IsoTimestampMs
    try {
        if ($DryRun) {
            $envLabel = if ([string]::IsNullOrWhiteSpace($ApiEnvPath)) { 'v2-hardened/.env (pendiente especificar -ApiEnvPath)' } else { $ApiEnvPath }
            Write-PlaybookLog -Message "[DRY-RUN] Rotacion de JWT_SECRET e incremento de TOKEN_VERSION en $envLabel" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '4b-RotarJwtApi'; Target = $envLabel; Status = 'DRY_RUN'; Timestamp = $stepStart; Detail = 'Simulado: rotacion CSPRNG de JWT_SECRET e incremento de TOKEN_VERSION para invalidar JWT emitidos.' })
        } else {
            $jwtRes = & $exec['RotateApiJwtSecret'] $ApiEnvPath
            $jwtStatus = if ($jwtRes.Executed) { 'APPLIED' } else { 'DOCUMENTED' }
            $jwtTarget = if ([string]::IsNullOrWhiteSpace($ApiEnvPath)) { 'v2-hardened' } else { $ApiEnvPath }
            Write-PlaybookLog -Message "Invalidacion de tokens JWT ($jwtStatus): $($jwtRes.Detail)" -Path $LogPath
            $steps.Add([PSCustomObject]@{ Step = '4b-RotarJwtApi'; Target = $jwtTarget; Status = $jwtStatus; Timestamp = $stepStart; Detail = $jwtRes.Detail })
        }
    } catch {
        Write-PlaybookLog -Message "ERROR rotando JWT_SECRET de API: $($_.Exception.Message)" -Path $LogPath
        $steps.Add([PSCustomObject]@{ Step = '4b-RotarJwtApi'; Target = $ApiEnvPath; Status = 'FAILED'; Timestamp = $stepStart; Detail = $_.Exception.Message })
    }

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
            -ApiEnvPath $ApiEnvPath `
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
