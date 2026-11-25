<#
.SYNOPSIS
    Sensor defensivo MITRE D3FEND (D3-DF Decoy File) con contencion automatizada.
.DESCRIPTION
    Crea (si no existe) el archivo senuelo 00_AAA_Pacientes_VIP.xlsx dentro de -WatchPath,
    monitorea eventos Changed, Renamed y Deleted mediante System.IO.FileSystemWatcher,
    invoca automaticamente Playbook-Contencion.ps1 y calcula MTTD y MTTR en milisegundos.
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
    $watcher.Filter = $DecoyFileName
    $watcher.IncludeSubdirectories = $false
    $watcher.NotifyFilter = [IO.NotifyFilters]::LastWrite -bor [IO.NotifyFilters]::FileName -bor [IO.NotifyFilters]::Size
    $watcher.EnableRaisingEvents = $true

    Write-WatcherLog -Message "Honeytoken Watcher D3-DF activo sobre '$decoyFullPath' (SingleShot=$SingleShot, DryRun=$DryRun)." -Path $LogPath

    if (-not [string]::IsNullOrWhiteSpace($ReadyFile)) {
        $readyParent = Split-Path -Path $ReadyFile -Parent
        if (-not [string]::IsNullOrWhiteSpace($readyParent)) {
            [IO.Directory]::CreateDirectory($readyParent) | Out-Null
        }
        [IO.File]::WriteAllText($ReadyFile, (Get-IsoTimestampMs), [System.Text.UTF8Encoding]::new($false))
    }

    $watchTypes = [IO.WatcherChangeTypes]::Changed -bor [IO.WatcherChangeTypes]::Renamed -bor [IO.WatcherChangeTypes]::Deleted
    $deadline = $null
    if ($TimeoutSeconds -gt 0) {
        $deadline = [DateTimeOffset]::Now.AddSeconds($TimeoutSeconds)
    }

    while ($true) {
        $waitMs = 500
        if ($null -ne $deadline) {
            $remainingMs = [int]($deadline - [DateTimeOffset]::Now).TotalMilliseconds
            if ($remainingMs -le 0) {
                Write-WatcherLog -Message "Tiempo de espera agotado (${TimeoutSeconds}s) sin eventos sobre '$DecoyFileName'." -Path $LogPath
                if ($SingleShot) {
                    exit 2
                }
                break
            }
            if ($remainingMs -lt $waitMs) {
                $waitMs = $remainingMs
            }
        }

        $change = $watcher.WaitForChanged($watchTypes, $waitMs)
        if ($change.TimedOut) {
            continue
        }

        # T0: Deteccion del evento no autorizado
        $t0 = [DateTimeOffset]::Now
        $swContainment = [System.Diagnostics.Stopwatch]::StartNew()
        $changeType = [string]$change.ChangeType
        $affectedName = if (-not [string]::IsNullOrWhiteSpace($change.Name)) { $change.Name } else { $DecoyFileName }

        # Estimar MTTD respecto a la marca de escritura del archivo si aun existe
        $mttdMs = 0
        if (Test-Path -LiteralPath $decoyFullPath -PathType Leaf) {
            $fileWriteUtc = (Get-Item -LiteralPath $decoyFullPath).LastWriteTimeUtc
            $deltaMs = [int64][math]::Round(($t0.UtcDateTime - $fileWriteUtc).TotalMilliseconds)
            if ($deltaMs -ge 0 -and $deltaMs -lt 60000) {
                $mttdMs = $deltaMs
            }
        }

        Write-WatcherLog -Message "ALERTA D3FEND [D3-DF] -> Evento '$changeType' detectado en '$affectedName' a T0=$($t0.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')) (MTTD=${mttdMs} ms)" -Path $LogPath

        # Invocar Playbook-Contencion.ps1
        $playbookSummary = & $PlaybookPath `
            -AdapterName $AdapterName `
            -AttackerIP $AttackerIP `
            -CompromisedUsers $CompromisedUsers `
            -AdminAccountsToRotate $AdminAccountsToRotate `
            -LogPath $PlaybookLogPath `
            -DryRun:$DryRun `
            -PassThru

        # T1: Contencion completada
        $swContainment.Stop()
        $t1 = [DateTimeOffset]::Now
        $mttrMs = [int64]$swContainment.ElapsedMilliseconds

        $reportObj = [PSCustomObject]@{
            Technique       = 'MITRE D3FEND D3-DF (Decoy File)'
            DecoyFile       = $decoyFullPath
            EventType       = $changeType
            T0_Detection    = $t0.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
            T1_Containment  = $t1.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
            MTTD_ms         = $mttdMs
            MTTR_ms         = $mttrMs
            PlaybookMode    = $playbookSummary.Mode
            PlaybookStatus  = $playbookSummary.OverallStatus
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
    if ($null -ne $watcher) {
        $watcher.EnableRaisingEvents = $false
        $watcher.Dispose()
    }
}
