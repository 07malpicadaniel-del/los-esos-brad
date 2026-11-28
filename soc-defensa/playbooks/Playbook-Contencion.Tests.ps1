<#
.SYNOPSIS
    Pruebas unitarias para Playbook-Contencion.ps1 (PowerShell 5.1 y 7+).
    Valida reset CSPRNG real de contrasenas AD sin fuga en logs, invalidacion de sesiones/Kerberos
    y rotacion de JWT_SECRET/TOKEN_VERSION.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptPath = Join-Path -Path $PSScriptRoot -ChildPath 'Playbook-Contencion.ps1'
. $scriptPath

$passedTests = 0
$failedTests = 0

function Assert-Equal {
    param(
        [Parameter(Mandatory)]$Actual,
        [Parameter(Mandatory)]$Expected,
        [Parameter(Mandatory)][string]$Message
    )
    if ($Actual -ne $Expected) {
        throw "ASSERT FAILED: $Message (esperado='$Expected', obtenido='$Actual')"
    }
}

function Assert-True {
    param(
        [Parameter(Mandatory)][bool]$Condition,
        [Parameter(Mandatory)][string]$Message
    )
    if (-not $Condition) {
        throw "ASSERT FAILED: $Message"
    }
}

function ConvertFrom-SecureStringPlain {
    param([Parameter(Mandatory)][System.Security.SecureString]$Secure)
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
    try {
        return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Invoke-TestCase {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][scriptblock]$Body
    )
    try {
        & $Body
        Write-Host "[PASS] $Name"
        $script:passedTests++
    } catch {
        Write-Host "[FAIL] $Name -> $($_.Exception.Message)"
        $script:failedTests++
    }
}

Invoke-TestCase 'Modo -DryRun registra todas las acciones, reset CSPRNG, invalidacion de sesiones/JWT y JSON_SUMMARY' {
    $tempDir = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('playbook-dry-' + [Guid]::NewGuid().ToString('N'))
    $logFile = Join-Path -Path $tempDir -ChildPath 'incidente.log'
    try {
        $summary = Invoke-ContainmentPlaybook `
            -AdapterName 'Ethernet0' `
            -AttackerIP '192.168.56.99' `
            -CompromisedUsers @('svc.api.clinica', 'usr.demo') `
            -AdminAccountsToRotate @('Administrator') `
            -LogPath $logFile `
            -DryRun

        Assert-Equal $summary.Mode 'DRY_RUN' 'Modo debe ser DRY_RUN'
        Assert-Equal $summary.OverallStatus 'SUCCESS' 'Estado global SUCCESS'
        Assert-Equal $summary.FailedSteps 0 'Cero pasos fallidos'
        Assert-True ($summary.DurationMs -ge 0) 'DurationMs registrado'
        Assert-True (Test-Path -LiteralPath $logFile) 'Archivo de log creado'

        $logContent = Get-Content -LiteralPath $logFile -Raw
        Assert-True ($logContent -match 'JSON_SUMMARY:\s*\{') 'Log contiene linea JSON_SUMMARY'
        Assert-True ($logContent -match 'krbtgt') 'Log documenta procedimiento krbtgt'
        Assert-True ($logContent -match 'PASSWORD_RESET_OK') 'Log registra estado PASSWORD_RESET_OK'

        $jsonLine = @((Get-Content -LiteralPath $logFile) | Where-Object { $_ -match 'JSON_SUMMARY:\s*(\{.+\})$' })[0]
        $null = $jsonLine -match 'JSON_SUMMARY:\s*(\{.+\})$'
        $parsed = $Matches[1] | ConvertFrom-Json
        Assert-Equal $parsed.AttackerIP '192.168.56.99' 'AttackerIP en JSON'
        Assert-Equal $parsed.Steps.Count 8 'NIC + FW + 2 AD users + 1 Admin Reset + krbtgt + HostSessions + JWT = 8 pasos'
    } finally {
        if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Recurse -Force }
    }
}

Invoke-TestCase 'Modo LIVE ejecuta reset CSPRNG real (24 chars), nunca filtra secretos al log e invalida sesiones/JWT' {
    $tempDir = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('playbook-live-' + [Guid]::NewGuid().ToString('N'))
    $logFile = Join-Path -Path $tempDir -ChildPath 'incidente.log'
    $envFile = Join-Path -Path $tempDir -ChildPath 'v2.env'
    [IO.Directory]::CreateDirectory($tempDir) | Out-Null
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [IO.File]::WriteAllText($envFile, "PORT=3002`nJWT_SECRET=old_secret_before_incident`nTOKEN_VERSION=1`n", $utf8NoBom)

    $calls = [System.Collections.Generic.List[string]]::new()
    $capturedSecret = [ref]''

    $mockActions = @{
        DisableNetAdapter        = { param($Name) $calls.Add("NIC:$Name") }
        BlockFirewallIp          = { param($Ip) $calls.Add("FW:$Ip") }
        HasActiveDirectoryModule = { return $true }
        DisableAdAccount         = { param($Identity) $calls.Add("DISABLE_AD:$Identity") }
        ResetAdAccountPassword   = {
            param($Identity, $NewPassword)
            $plain = ConvertFrom-SecureStringPlain -Secure $NewPassword
            $capturedSecret.Value = $plain
            $calls.Add("RESET_AD:$Identity`:len=$($plain.Length)")
        }
        LogoffHostSessions       = {
            param($Users)
            $calls.Add("LOGOFF:$($Users -join ',')")
            return [PSCustomObject]@{ Executed = $true; ClosedSessions = 1; Detail = 'Mock quser/logoff: 1 sesion cerrada' }
        }
        PurgeKerberosTickets     = {
            $calls.Add('KLIST_PURGE')
            return [PSCustomObject]@{ Executed = $true; Detail = 'Mock klist -lh 0 -li 0x3e7 purge OK' }
        }
    }

    try {
        $summary = Invoke-ContainmentPlaybook `
            -AdapterName 'Ethernet0' `
            -AttackerIP '192.168.56.77' `
            -CompromisedUsers @('usr.comprometido') `
            -AdminAccountsToRotate @('admin.clinica') `
            -ApiEnvPath $envFile `
            -LogPath $logFile `
            -Actions $mockActions

        Assert-Equal $summary.Mode 'LIVE' 'Modo LIVE'
        Assert-Equal $summary.OverallStatus 'SUCCESS' 'Estado global SUCCESS'
        Assert-Equal ($calls.ToArray() -join '|') 'NIC:Ethernet0|FW:192.168.56.77|DISABLE_AD:usr.comprometido|RESET_AD:admin.clinica:len=24|LOGOFF:usr.comprometido|KLIST_PURGE' 'Orden exacto de acciones de contencion'

        # Validar complejidad de la contrasena CSPRNG generada
        $pwd = $capturedSecret.Value
        Assert-Equal $pwd.Length 24 'Longitud exacta de contrasena CSPRNG = 24'
        Assert-True ($pwd -cmatch '[A-Z]') 'Incluye mayusculas'
        Assert-True ($pwd -cmatch '[a-z]') 'Incluye minusculas'
        Assert-True ($pwd -cmatch '[0-9]') 'Incluye digitos'
        Assert-True ($pwd -cmatch '[!@#$%^&*()\-_=+]') 'Incluye simbolos'

        # Validar que el .env roto JWT_SECRET e incremento TOKEN_VERSION
        $envAfter = Get-Content -LiteralPath $envFile -Raw
        Assert-True ($envAfter -notmatch 'old_secret_before_incident') 'JWT_SECRET anterior reemplazado'
        Assert-True ($envAfter -match 'TOKEN_VERSION=2') 'TOKEN_VERSION incrementado a 2'
        $null = $envAfter -match 'JWT_SECRET=([^\r\n]+)'
        $newJwtSecret = $Matches[1]
        Assert-Equal $newJwtSecret.Length 48 'Nuevo JWT_SECRET tiene 48 chars CSPRNG'

        # Seguridad critica: NINGUN secreto generado puede aparecer en el log ni en JSON_SUMMARY
        $logRaw = Get-Content -LiteralPath $logFile -Raw
        Assert-True (-not $logRaw.Contains($pwd)) 'La contrasena AD en texto plano NUNCA aparece en incidente.log'
        Assert-True (-not $logRaw.Contains($newJwtSecret)) 'El nuevo JWT_SECRET NUNCA aparece en incidente.log'
        Assert-True ($logRaw -match 'PASSWORD_RESET_OK') 'Log registra estado PASSWORD_RESET_OK'
        Assert-True ($logRaw -match 'JWT_SECRET_ROTATED') 'Log registra estado JWT_SECRET_ROTATED'
    } finally {
        if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Recurse -Force }
    }
}

Invoke-TestCase 'Sin modulo ActiveDirectory degrada limpiamente a SKIPPED_NO_AD sin fallar el playbook' {
    $tempDir = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('playbook-noad-' + [Guid]::NewGuid().ToString('N'))
    $logFile = Join-Path -Path $tempDir -ChildPath 'incidente.log'

    $mockActions = @{
        DisableNetAdapter        = { param($Name) }
        BlockFirewallIp          = { param($Ip) }
        HasActiveDirectoryModule = { return $false }
        LogoffHostSessions       = { param($Users) [PSCustomObject]@{ Executed = $false; ClosedSessions = 0; Detail = 'Mock no Windows' } }
        PurgeKerberosTickets     = { [PSCustomObject]@{ Executed = $false; Detail = 'Mock no Windows' } }
    }

    try {
        $summary = Invoke-ContainmentPlaybook `
            -AdapterName 'Ethernet0' `
            -AttackerIP '192.168.56.88' `
            -CompromisedUsers @('usr.test') `
            -AdminAccountsToRotate @('admin.test') `
            -LogPath $logFile `
            -Actions $mockActions

        Assert-Equal $summary.OverallStatus 'SUCCESS' 'Degradacion controlada no rompe playbook'
        $skippedAd = @($summary.Steps | Where-Object { $_.Status -eq 'SKIPPED_NO_AD' }).Count
        Assert-Equal $skippedAd 2 'Dos pasos AD degradados limpiamente'
    } finally {
        if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Recurse -Force }
    }
}

Invoke-TestCase 'Rechaza direcciones IP invalidas antes de ejecutar acciones' {
    foreach ($badIp in @('999.999.1.1', 'no-es-una-ip', '12345')) {
        $threw = $false
        try {
            $null = Invoke-ContainmentPlaybook -AdapterName 'Ethernet0' -AttackerIP $badIp -DryRun -LogPath ''
        } catch {
            $threw = $true
        }
        Assert-True $threw "Debe rechazar IP invalida: $badIp"
    }
}

Write-Host ''
Write-Host "Resultado Playbook-Contencion.Tests.ps1: $passedTests PASS, $failedTests FAIL"
if ($failedTests -gt 0) { exit 1 }
exit 0
