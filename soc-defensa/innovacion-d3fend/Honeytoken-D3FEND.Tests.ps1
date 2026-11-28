<#
.SYNOPSIS
    Pruebas de integracion local para Honeytoken-Watcher.ps1 + Test-CanaryTrigger.ps1 + Playbook-Contencion.ps1.
    Verifica los 3 eventos reales del archivo senuelo (Changed, Renamed y Deleted) en sandbox temporal,
    confirmando EventDetectLatencyMs >= 0, ContainmentDurationMs >= 0, TotalMs < 2000 ms y logs forenses.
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

function Invoke-WatcherScenario {
    param(
        [Parameter(Mandatory)][string]$ScenarioTag,
        [Parameter(Mandatory)][string]$ExpectedEventType,
        [Parameter(Mandatory)][scriptblock]$TriggerAction
    )

    $tempRoot = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ("d3fend-$ScenarioTag-" + [Guid]::NewGuid().ToString('N'))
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

        $readyWait = [System.Diagnostics.Stopwatch]::StartNew()
        while (-not (Test-Path -LiteralPath $readyFile) -and $readyWait.ElapsedMilliseconds -lt 10000) {
            if ($proc.HasExited) {
                $errOut = if (Test-Path -LiteralPath $stderrFile) { Get-Content -LiteralPath $stderrFile -Raw } else { '' }
                throw "Honeytoken-Watcher salio prematuramente ($($proc.ExitCode)). Stderr: $errOut"
            }
            Start-Sleep -Milliseconds 40
        }
        Assert-True (Test-Path -LiteralPath $readyFile) 'El watcher escribio el marcador ReadyFile'
        Start-Sleep -Milliseconds 150

        $decoyFile = Join-Path -Path $watchDir -ChildPath '00_AAA_Pacientes_VIP.xlsx'
        Assert-True (Test-Path -LiteralPath $decoyFile -PathType Leaf) 'Archivo senuelo creado por watcher'

        $reactionSw = [System.Diagnostics.Stopwatch]::StartNew()
        & $TriggerAction $watchDir $decoyFile
        $exited = $proc.WaitForExit(10000)
        $reactionSw.Stop()

        Assert-True $exited "Honeytoken-Watcher ($ExpectedEventType) debe terminar en modo SingleShot"
        Assert-Equal $proc.ExitCode 0 "Honeytoken-Watcher ($ExpectedEventType) debe salir con codigo 0"

        $endToEndMs = [int64]$reactionSw.ElapsedMilliseconds
        Assert-True ($endToEndMs -lt 2000) "Reaccion end-to-end ($ExpectedEventType) debe ser < 2000 ms (obtenido: ${endToEndMs} ms)"

        Assert-True (Test-Path -LiteralPath $watcherLog) 'Log honeytoken_d3fend.log creado'
        Assert-True (Test-Path -LiteralPath $playbookLog) 'Log incidente.log creado'

        $watcherLines = Get-Content -LiteralPath $watcherLog
        $jsonLine = @($watcherLines | Where-Object { $_ -match 'D3FEND_JSON:\s*(\{.+\})$' })[0]
        Assert-True (-not [string]::IsNullOrWhiteSpace($jsonLine)) 'Log forense contiene D3FEND_JSON'

        $null = $jsonLine -match 'D3FEND_JSON:\s*(\{.+\})$'
        $parsed = $Matches[1] | ConvertFrom-Json

        Assert-Equal $parsed.EventType $ExpectedEventType "EventType debe ser $ExpectedEventType"
        Assert-Equal $parsed.PlaybookStatus 'SUCCESS' 'PlaybookStatus debe ser SUCCESS'
        Assert-True ([int64]$parsed.EventDetectLatencyMs -ge 0) 'EventDetectLatencyMs >= 0'
        Assert-True ([int64]$parsed.ContainmentDurationMs -ge 0) 'ContainmentDurationMs >= 0'
        Assert-True ([int64]$parsed.TotalMs -lt 2000) "TotalMs < 2000 ms (obtenido: $($parsed.TotalMs))"

        Write-Host "  -> [$ExpectedEventType] EndToEnd=${endToEndMs} ms | MTTD=$($parsed.EventDetectLatencyMs) ms | MTTR=$($parsed.ContainmentDurationMs) ms | Old=$($parsed.OldPath) | Cur=$($parsed.CurrentPath)"
        return $parsed
    } finally {
        if ($null -ne $proc -and -not $proc.HasExited) {
            Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
    }
}

Invoke-TestCase 'Evento Changed (Test-CanaryTrigger.ps1) dispara contencion en < 2000 ms sin excepciones' {
    $res = Invoke-WatcherScenario -ScenarioTag 'changed' -ExpectedEventType 'Changed' -TriggerAction {
        param($WatchDir, $DecoyFile)
        $out = & $pwshExe -NoProfile -File $canaryScript -TargetPath $WatchDir -AllowTempSandbox 2>&1
        Assert-Equal $LASTEXITCODE 0 "Test-CanaryTrigger retorno $LASTEXITCODE ($($out -join '; '))"
    }
    Assert-Equal $res.FileStillExists $true 'Archivo sigue existiendo en evento Changed'
}

Invoke-TestCase 'Evento Renamed registra OldPath -> CurrentPath y contiene en < 2000 ms sin excepciones' {
    $res = Invoke-WatcherScenario -ScenarioTag 'renamed' -ExpectedEventType 'Renamed' -TriggerAction {
        param($WatchDir, $DecoyFile)
        $renamedTarget = Join-Path -Path $WatchDir -ChildPath '00_AAA_Pacientes_VIP_renombrado.xlsx'
        Move-Item -LiteralPath $DecoyFile -Destination $renamedTarget -Force
    }
    Assert-True ($res.CurrentPath -match '00_AAA_Pacientes_VIP_renombrado\.xlsx$') 'CurrentPath refleja nuevo nombre'
    Assert-True ($res.OldPath -match '00_AAA_Pacientes_VIP\.xlsx$') 'OldPath conserva ruta original'
}

Invoke-TestCase 'Evento Deleted maneja archivo inexistente limpiamente y contiene en < 2000 ms' {
    $res = Invoke-WatcherScenario -ScenarioTag 'deleted' -ExpectedEventType 'Deleted' -TriggerAction {
        param($WatchDir, $DecoyFile)
        Remove-Item -LiteralPath $DecoyFile -Force
    }
    Assert-Equal $res.FileStillExists $false 'FileStillExists es false tras Deleted'
    Assert-Equal $res.CurrentPath '(eliminado)' 'CurrentPath marcado como (eliminado)'
}

Write-Host ''
Write-Host "Resultado Honeytoken-D3FEND.Tests.ps1: $passedTests PASS, $failedTests FAIL"
if ($failedTests -gt 0) { exit 1 }
exit 0
