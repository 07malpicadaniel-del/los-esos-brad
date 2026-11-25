<#
.SYNOPSIS
    Prueba de integracion local para Honeytoken-Watcher.ps1 + Test-CanaryTrigger.ps1 + Playbook-Contencion.ps1.
    Verifica disparo de contencion automatica en < 2000 ms y escritura de logs forenses (PowerShell 5.1 y 7+).
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$pwshExe = (Get-Process -Id $PID).Path
$watcherScript = Join-Path -Path $PSScriptRoot -ChildPath 'Honeytoken-Watcher.ps1'
$canaryScript = Join-Path -Path $PSScriptRoot -ChildPath 'Test-CanaryTrigger.ps1'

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

Invoke-TestCase 'Honeytoken-Watcher (-SingleShot -DryRun) detecta Test-CanaryTrigger y contiene en < 2000 ms' {
    $tempRoot = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('d3fend-int-' + [Guid]::NewGuid().ToString('N'))
    $watchDir = Join-Path -Path $tempRoot -ChildPath 'Expedientes_Test'
    $logDir = Join-Path -Path $tempRoot -ChildPath 'Logs'
    $watcherLog = Join-Path -Path $logDir -ChildPath 'honeytoken_d3fend.log'
    $playbookLog = Join-Path -Path $logDir -ChildPath 'incidente.log'
    $readyFile = Join-Path -Path $tempRoot -ChildPath 'watcher.ready'
    $stdoutFile = Join-Path -Path $tempRoot -ChildPath 'watcher.stdout.txt'
    $stderrFile = Join-Path -Path $tempRoot -ChildPath 'watcher.stderr.txt'

    $proc = $null
    try {
        [IO.Directory]::CreateDirectory($watchDir) | Out-Null
        [IO.Directory]::CreateDirectory($logDir) | Out-Null

        $argList = @(
            '-NoProfile',
            '-File', $watcherScript,
            '-WatchPath', $watchDir,
            '-LogPath', $watcherLog,
            '-PlaybookLogPath', $playbookLog,
            '-AdapterName', 'Ethernet0',
            '-AttackerIP', '192.168.56.99',
            '-DryRun',
            '-SingleShot',
            '-TimeoutSeconds', '15',
            '-ReadyFile', $readyFile
        )

        $proc = Start-Process -FilePath $pwshExe -ArgumentList $argList -PassThru -RedirectStandardOutput $stdoutFile -RedirectStandardError $stderrFile

        # Esperar de forma determinista a que FileSystemWatcher este listo
        $readyWait = [System.Diagnostics.Stopwatch]::StartNew()
        while (-not (Test-Path -LiteralPath $readyFile) -and $readyWait.ElapsedMilliseconds -lt 10000) {
            if ($proc.HasExited) {
                $errOut = if (Test-Path -LiteralPath $stderrFile) { Get-Content -LiteralPath $stderrFile -Raw } else { '' }
                throw "Honeytoken-Watcher salio prematuramente con codigo $($proc.ExitCode). Stderr: $errOut"
            }
            Start-Sleep -Milliseconds 50
        }
        Assert-True (Test-Path -LiteralPath $readyFile) 'El watcher escribio el marcador ReadyFile'
        # Pequena holgura para que entre en WaitForChanged
        Start-Sleep -Milliseconds 150

        # Disparar modificacion inocua y medir reaccion end-to-end
        $reactionSw = [System.Diagnostics.Stopwatch]::StartNew()
        $canaryOut = & $pwshExe -NoProfile -File $canaryScript -TargetPath $watchDir -AllowTempSandbox 2>&1
        Assert-Equal $LASTEXITCODE 0 "Test-CanaryTrigger debe retornar 0 (salida: $($canaryOut -join '; '))"

        $exited = $proc.WaitForExit(10000)
        $reactionSw.Stop()
        Assert-True $exited 'Honeytoken-Watcher debe terminar en modo SingleShot'
        Assert-Equal $proc.ExitCode 0 'Honeytoken-Watcher debe salir con codigo 0'

        $endToEndMs = [int64]$reactionSw.ElapsedMilliseconds
        Write-Host "  -> Tiempo end-to-end (trigger -> contencion completa): ${endToEndMs} ms"
        Assert-True ($endToEndMs -lt 2000) "La contencion automatica debe completarse en < 2000 ms (obtenido: ${endToEndMs} ms)"

        # Verificar log forense del watcher y del playbook
        Assert-True (Test-Path -LiteralPath $watcherLog) 'Log honeytoken_d3fend.log creado'
        Assert-True (Test-Path -LiteralPath $playbookLog) 'Log incidente.log creado'

        $watcherLines = Get-Content -LiteralPath $watcherLog
        $jsonLine = @($watcherLines | Where-Object { $_ -match 'D3FEND_JSON:\s*(\{.+\})$' })[0]
        Assert-True (-not [string]::IsNullOrWhiteSpace($jsonLine)) 'Log forense contiene linea D3FEND_JSON'

        $null = $jsonLine -match 'D3FEND_JSON:\s*(\{.+\})$'
        $parsed = $Matches[1] | ConvertFrom-Json
        Write-Host "  -> Reporte D3FEND: Event=$($parsed.EventType), MTTD=$($parsed.MTTD_ms) ms, MTTR=$($parsed.MTTR_ms) ms, Status=$($parsed.PlaybookStatus)"
        Assert-Equal $parsed.PlaybookStatus 'SUCCESS' 'Playbook reporta SUCCESS'
        Assert-True ([int64]$parsed.MTTR_ms -lt 2000) "MTTR_ms debe ser < 2000 ms (obtenido: $($parsed.MTTR_ms))"
    } finally {
        if ($null -ne $proc -and -not $proc.HasExited) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
    }
}

Write-Host ''
Write-Host "Resultado Honeytoken-D3FEND.Tests.ps1: $passedTests PASS, $failedTests FAIL"
if ($failedTests -gt 0) { exit 1 }
exit 0
