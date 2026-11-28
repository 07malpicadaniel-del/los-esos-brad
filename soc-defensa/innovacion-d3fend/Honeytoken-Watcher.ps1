<#
.SYNOPSIS
    Sensor defensivo MITRE D3FEND (D3-DF Decoy File) con contencion automatizada.
.DESCRIPTION
    Crea (si no existe) el archivo senuelo 00_AAA_Pacientes_VIP.xlsx dentro de -WatchPath,
    monitorea eventos Changed, Renamed y Deleted mediante System.IO.FileSystemWatcher
    (cola de eventos sin perdida entre iteraciones), invoca automaticamente Playbook-Contencion.ps1
    y mide con Stopwatch dos metricas inequivocas y no negativas:
    EventDetectLatencyMs (MTTD) y ContainmentDurationMs (MTTR).
    Compatible con Windows PowerShell 5.1 y PowerShell 7+.
#>
[CmdletBinding()]
param(
    [string]$WatchPath = 'C:\Clinica\Expedientes_Test',

    [string]$DecoyFileName = '00_AAA_Pacientes_VIP.xlsx',

    [string]$PlaybookPath = '',

    [string]$AdapterName = 'Ethernet',

    [string]$AttackerIP = '192.168.56.99',

    [string[]]$CompromisedUsers = @('svc.api.clinica'),

    [string[]]$AdminAccountsToRotate = @('Administrator'),

    [string]$ApiEnvPath = '',

    [string]$LogPath = 'C:\Clinica\Logs\honeytoken_d3fend.log',

    [string]$PlaybookLogPath = '',

    [switch]$DryRun,

    [switch]$SingleShot,

    [int]$TimeoutSeconds = 0,

    [string]$ReadyFile = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-IsoTimestampMs {
    return [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
}

function Write-WatcherLog {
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

$watcher = $null
$sourceIds = @()

try {
    [IO.Directory]::CreateDirectory($WatchPath) | Out-Null

    if ([string]::IsNullOrWhiteSpace($PlaybookPath)) {
        $parentDir = Split-Path -Path $PSScriptRoot -Parent
        $playbooksDir = Join-Path -Path $parentDir -ChildPath 'playbooks'
        $PlaybookPath = Join-Path -Path $playbooksDir -ChildPath 'Playbook-Contencion.ps1'
    }
    if (-not (Test-Path -LiteralPath $PlaybookPath -PathType Leaf)) {
        throw "No se encontro Playbook-Contencion.ps1 en: $PlaybookPath"
    }

    if ([string]::IsNullOrWhiteSpace($PlaybookLogPath)) {
        $logParent = Split-Path -Path $LogPath -Parent
        if (-not [string]::IsNullOrWhiteSpace($logParent)) {
            $PlaybookLogPath = Join-Path -Path $logParent -ChildPath 'incidente.log'
        } else {
            $PlaybookLogPath = 'C:\Clinica\Logs\incidente.log'
        }
    }

    $decoyFullPath = Join-Path -Path $WatchPath -ChildPath $DecoyFileName
    if (-not (Test-Path -LiteralPath $decoyFullPath -PathType Leaf)) {
        $decoyContent = @(
            'ExpedienteID,TitularFicticio,Categoria,Estado,Nota'
            'VIP-0001,Registro Senuelo D3-DF,CONTROL_DEFENSIVO,ACTIVO,Archivo senuelo MITRE D3FEND - No modificar'
        ) -join "`n"
        [IO.File]::WriteAllText($decoyFullPath, $decoyContent + "`n", [System.Text.UTF8Encoding]::new($false))
        Write-WatcherLog -Message "Archivo senuelo D3-DF creado: $decoyFullPath" -Path $LogPath
    }

    $watcher = New-Object System.IO.FileSystemWatcher
    $watcher.Path = $WatchPath
    $watcher.Filter = '*'
    $watcher.IncludeSubdirectories = $false
    $watcher.NotifyFilter = [IO.NotifyFilters]::LastWrite -bor [IO.NotifyFilters]::FileName -bor [IO.NotifyFilters]::Size

    $runTag = [Guid]::NewGuid().ToString('N').Substring(0, 8)
    $idChanged = "D3DF_Changed_$runTag"
    $idRenamed = "D3DF_Renamed_$runTag"
    $idDeleted = "D3DF_Deleted_$runTag"
    $sourceIds = @($idChanged, $idRenamed, $idDeleted)

    Register-ObjectEvent -InputObject $watcher -EventName Changed -SourceIdentifier $idChanged | Out-Null
    Register-ObjectEvent -InputObject $watcher -EventName Renamed -SourceIdentifier $idRenamed | Out-Null
    Register-ObjectEvent -InputObject $watcher -EventName Deleted -SourceIdentifier $idDeleted | Out-Null

    $watcher.EnableRaisingEvents = $true

    Write-WatcherLog -Message "Honeytoken Watcher D3-DF activo sobre '$decoyFullPath' (Changed/Renamed/Deleted, SingleShot=$SingleShot, DryRun=$DryRun)." -Path $LogPath

    if (-not [string]::IsNullOrWhiteSpace($ReadyFile)) {
        $readyParent = Split-Path -Path $ReadyFile -Parent
        if (-not [string]::IsNullOrWhiteSpace($readyParent)) {
            [IO.Directory]::CreateDirectory($readyParent) | Out-Null
        }
        [IO.File]::WriteAllText($ReadyFile, (Get-IsoTimestampMs), [System.Text.UTF8Encoding]::new($false))
    }

    $deadline = $null
    if ($TimeoutSeconds -gt 0) {
        $deadline = [DateTimeOffset]::Now.AddSeconds($TimeoutSeconds)
    }

    while ($true) {
        if ($null -ne $deadline -and [DateTimeOffset]::Now -ge $deadline) {
            Write-WatcherLog -Message "Tiempo de espera agotado (${TimeoutSeconds}s) sin eventos sobre '$DecoyFileName'." -Path $LogPath
            if ($SingleShot) {
                exit 2
            }
            break
        }

        $evt = Wait-Event -Timeout 1
        if ($null -eq $evt) {
            continue
        }
        Remove-Event -EventIdentifier $evt.EventIdentifier -ErrorAction SilentlyContinue

        if ($evt.SourceIdentifier -notin $sourceIds) {
            continue
        }

        $eventArgs = $evt.SourceEventArgs
        $changeType = [string]$eventArgs.ChangeType
        $eventName = if ($null -ne $eventArgs.Name) { [string]$eventArgs.Name } else { '' }
        $eventOldName = ''
        if ($eventArgs -is [System.IO.RenamedEventArgs] -and $null -ne $eventArgs.OldName) {
            $eventOldName = [string]$eventArgs.OldName
        }

        # Filtrar unicamente eventos que afecten al archivo senuelo objetivo
        if ($eventName -ine $DecoyFileName -and $eventOldName -ine $DecoyFileName) {
            continue
        }

        # T0: Recepcion del evento en watcher y cronometro hasta disparo del playbook
        $swDetect = [System.Diagnostics.Stopwatch]::StartNew()
        $t0 = [DateTimeOffset]::Now
        $eventGenDeltaMs = [int64][math]::Round(($t0.UtcDateTime - $evt.TimeGenerated.ToUniversalTime()).TotalMilliseconds)
        if ($eventGenDeltaMs -lt 0 -or $eventGenDeltaMs -gt 5000) {
            $eventGenDeltaMs = 0
        }

        $oldFullPath = $decoyFullPath
        $currentFullPath = $decoyFullPath
        $eventDetail = $decoyFullPath

        if ($changeType -eq 'Renamed' -and $eventArgs -is [System.IO.RenamedEventArgs]) {
            $oldFullPath = [string]$eventArgs.OldFullPath
            $currentFullPath = [string]$eventArgs.FullPath
            $eventDetail = "$oldFullPath -> $currentFullPath"
        } elseif ($changeType -eq 'Deleted') {
            $currentFullPath = '(eliminado)'
            $eventDetail = "$decoyFullPath (eliminado)"
        } elseif ($null -ne $eventArgs.FullPath) {
            $currentFullPath = [string]$eventArgs.FullPath
            $eventDetail = $currentFullPath
        }

        # Verificar existencia con Test-Path antes de consultar metadatos
        $fileStillExists = $false
        if ($changeType -ne 'Deleted' -and -not [string]::IsNullOrWhiteSpace($currentFullPath)) {
            $fileStillExists = Test-Path -LiteralPath $currentFullPath -PathType Leaf
        }

        $swDetect.Stop()
        $eventDetectLatencyMs = $eventGenDeltaMs + [int64]$swDetect.ElapsedMilliseconds
        if ($eventDetectLatencyMs -lt 0) { $eventDetectLatencyMs = 0 }

        Write-WatcherLog -Message "ALERTA D3FEND [D3-DF] -> Evento '$changeType' en '$eventDetail' a T0=$($t0.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')) (EventDetectLatencyMs=${eventDetectLatencyMs} ms)" -Path $LogPath

        # Medir ContainmentDurationMs (MTTR) desde disparo de Playbook-Contencion.ps1 hasta finalizacion
        $swContainment = [System.Diagnostics.Stopwatch]::StartNew()
        $playbookSummary = & $PlaybookPath `
            -AdapterName $AdapterName `
            -AttackerIP $AttackerIP `
            -CompromisedUsers $CompromisedUsers `
            -AdminAccountsToRotate $AdminAccountsToRotate `
            -ApiEnvPath $ApiEnvPath `
            -LogPath $PlaybookLogPath `
            -DryRun:$DryRun `
            -PassThru
        $swContainment.Stop()

        $t1 = [DateTimeOffset]::Now
        $containmentDurationMs = [int64]$swContainment.ElapsedMilliseconds
        if ($containmentDurationMs -lt 0) { $containmentDurationMs = 0 }
        $totalMs = $eventDetectLatencyMs + $containmentDurationMs

        $reportObj = [PSCustomObject]@{
            Technique             = 'MITRE D3FEND D3-DF (Decoy File)'
            DecoyFile             = $decoyFullPath
            EventType             = $changeType
            OldPath               = $oldFullPath
            CurrentPath           = $currentFullPath
            FileStillExists       = $fileStillExists
            T0_Detection          = $t0.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
            T1_Containment        = $t1.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
            EventDetectLatencyMs  = $eventDetectLatencyMs
            ContainmentDurationMs = $containmentDurationMs
            MTTD_ms               = $eventDetectLatencyMs
            MTTR_ms               = $containmentDurationMs
            TotalMs               = $totalMs
            PlaybookMode          = $playbookSummary.Mode
            PlaybookStatus        = $playbookSummary.OverallStatus
        }

        Write-Host ''
        Write-Host '======================================================================'
        Write-Host '  REPORTE DE RESPUESTA AUTOMATIZADA - MITRE D3FEND (D3-DF Decoy File)'
        Write-Host '======================================================================'
        Write-Host ($reportObj | Format-List | Out-String).TrimEnd()
        Write-Host '======================================================================'
        Write-Host ''

        Write-WatcherLog -Message ("D3FEND_JSON: " + ($reportObj | ConvertTo-Json -Compress -Depth 5)) -Path $LogPath

        if ($SingleShot) {
            break
        }
    }

    exit 0
} catch {
    Write-WatcherLog -Message "ERROR en Honeytoken-Watcher: $($_.Exception.Message)" -Path $LogPath
    exit 1
} finally {
    foreach ($sid in $sourceIds) {
        Unregister-Event -SourceIdentifier $sid -ErrorAction SilentlyContinue
    }
    if ($null -ne $watcher) {
        $watcher.EnableRaisingEvents = $false
        $watcher.Dispose()
    }
}
