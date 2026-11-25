<#
.SYNOPSIS
    Pruebas unitarias para Playbook-Contencion.ps1 (PowerShell 5.1 y 7+).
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

Invoke-TestCase 'Modo -DryRun registra todas las acciones, procedimiento krbtgt y JSON_SUMMARY en log' {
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

        $jsonLine = @((Get-Content -LiteralPath $logFile) | Where-Object { $_ -match 'JSON_SUMMARY:\s*(\{.+\})$' })[0]
        Assert-True (-not [string]::IsNullOrWhiteSpace($jsonLine)) 'Linea JSON_SUMMARY localizada'
        $null = $jsonLine -match 'JSON_SUMMARY:\s*(\{.+\})$'
        $parsed = $Matches[1] | ConvertFrom-Json
        Assert-Equal $parsed.AttackerIP '192.168.56.99' 'AttackerIP en JSON'
        Assert-Equal $parsed.Steps.Count 6 'NIC + Firewall + 2 AD users + 1 Admin + krbtgt = 6 pasos'
    } finally {
        if (Test-Path -LiteralPath $tempDir) { Remove-Item -LiteralPath $tempDir -Recurse -Force }
    }
}

Invoke-TestCase 'Modo LIVE con mocks ejecuta aislamiento NIC, Firewall y revocacion/rotacion AD' {
    $tempDir = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('playbook-live-' + [Guid]::NewGuid().ToString('N'))
    $logFile = Join-Path -Path $tempDir -ChildPath 'incidente.log'
    $calls = [System.Collections.Generic.List[string]]::new()

    $mockActions = @{
        DisableNetAdapter        = { param($Name) $calls.Add("NIC:$Name") }
        BlockFirewallIp          = { param($Ip) $calls.Add("FW:$Ip") }
        HasActiveDirectoryModule = { return $true }
        DisableAdAccount         = { param($Identity) $calls.Add("DISABLE_AD:$Identity") }
        ForceAdPasswordRotation  = { param($Identity) $calls.Add("ROTATE_AD:$Identity") }
    }

    try {
        $summary = Invoke-ContainmentPlaybook `
            -AdapterName 'Ethernet0' `
            -AttackerIP '192.168.56.77' `
            -CompromisedUsers @('usr.comprometido') `
            -AdminAccountsToRotate @('admin.clinica') `
            -LogPath $logFile `
            -Actions $mockActions

        Assert-Equal $summary.Mode 'LIVE' 'Modo LIVE'
        Assert-Equal $summary.OverallStatus 'SUCCESS' 'Estado global SUCCESS'
        Assert-Equal ($calls.ToArray() -join '|') 'NIC:Ethernet0|FW:192.168.56.77|DISABLE_AD:usr.comprometido|ROTATE_AD:admin.clinica' 'Orden y parametros exactos de llamadas'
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
