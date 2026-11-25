<#
.SYNOPSIS
    Genera manifiesto SHA-256 (-CreateBaseline) y verifica integridad (-Verify) de expedientes y respaldos.
.DESCRIPTION
    Compatible con Windows PowerShell 5.1 y PowerShell 7+.
    Evalua los archivos en -TargetPath (y archivos adicionales en -ExtraFiles, ej. respaldos .bak de SQL Server)
    reportando estados INTEGRO, MODIFICADO, FALTANTE y NO_REGISTRADO.
    En modo -Verify retorna codigo de salida 0 si es 100% integro o 1 ante cualquier alteracion.
#>
[CmdletBinding(DefaultParameterSetName = 'Verify')]
param(
    [Parameter(Mandatory, ParameterSetName = 'CreateBaseline')]
    [switch]$CreateBaseline,

    [Parameter(Mandatory, ParameterSetName = 'Verify')]
    [switch]$Verify,

    [string]$TargetPath = 'C:\Clinica\Expedientes_Test',

    [string]$BaselineFile = 'C:\Clinica\Logs\baseline_hashes.csv',

    [string[]]$ExtraFiles = @(),

    [string]$LogPath = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-IntegrityLog {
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

    $line = '{0} [{1}] {2}' -f ([DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')), $hostName, $Message
    Write-Host $line
    if (-not [string]::IsNullOrWhiteSpace($Path)) {
        $parent = Split-Path -Path $Path -Parent
        if (-not [string]::IsNullOrWhiteSpace($parent)) {
            [IO.Directory]::CreateDirectory($parent) | Out-Null
        }
        Add-Content -LiteralPath $Path -Value $line -Encoding UTF8
    }
}

function Get-NormalizedKey {
    param([Parameter(Mandatory)][string]$FullPath)
    $resolved = [IO.Path]::GetFullPath($FullPath)
    return $resolved
}

function Get-TargetFileInventory {
    param(
        [Parameter(Mandatory)][string]$DirectoryPath,
        [string[]]$AdditionalFiles = @()
    )

    if (-not (Test-Path -LiteralPath $DirectoryPath -PathType Container)) {
        throw "El directorio objetivo no existe: $DirectoryPath"
    }

    $map = @{}
    $ordered = [System.Collections.Generic.List[string]]::new()

    $dirFiles = @(Get-ChildItem -LiteralPath $DirectoryPath -File -Recurse | Sort-Object -Property FullName)
    foreach ($f in $dirFiles) {
        $key = Get-NormalizedKey -FullPath $f.FullName
        if (-not $map.ContainsKey($key)) {
            $map[$key] = $true
            $ordered.Add($key)
        }
    }

    foreach ($extra in @($AdditionalFiles)) {
        if ([string]::IsNullOrWhiteSpace($extra)) { continue }
        if (-not (Test-Path -LiteralPath $extra -PathType Leaf)) {
            throw "El archivo adicional especificado en -ExtraFiles no existe: $extra"
        }
        $key = Get-NormalizedKey -FullPath $extra
        if (-not $map.ContainsKey($key)) {
            $map[$key] = $true
            $ordered.Add($key)
        }
    }

    return @($ordered.ToArray())
}

try {
    if ($PSCmdlet.ParameterSetName -eq 'CreateBaseline') {
        Write-IntegrityLog -Message "Creando manifiesto SHA-256 para '$TargetPath'..." -Path $LogPath
        $files = @(Get-TargetFileInventory -DirectoryPath $TargetPath -AdditionalFiles $ExtraFiles)

        $rows = [System.Collections.Generic.List[object]]::new()
        $nowIso = [DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz')
        foreach ($filePath in $files) {
            $hashObj = Get-FileHash -LiteralPath $filePath -Algorithm SHA256
            $item = Get-Item -LiteralPath $filePath
            $rows.Add([PSCustomObject]@{
                FullPath     = $filePath
                FileName     = $item.Name
                SizeBytes    = $item.Length
                SHA256       = $hashObj.Hash.ToUpperInvariant()
                RecordedAt   = $nowIso
            })
        }

        $baselineParent = Split-Path -Path $BaselineFile -Parent
        if (-not [string]::IsNullOrWhiteSpace($baselineParent)) {
            [IO.Directory]::CreateDirectory($baselineParent) | Out-Null
        }

        @($rows.ToArray()) | Export-Csv -LiteralPath $BaselineFile -NoTypeInformation -Encoding UTF8
        Write-IntegrityLog -Message "Manifiesto SHA-256 guardado en '$BaselineFile' ($($rows.Count) archivos)." -Path $LogPath
        exit 0
    }

    # Modo -Verify
    if (-not (Test-Path -LiteralPath $BaselineFile -PathType Leaf)) {
        throw "El archivo de linea base no existe: $BaselineFile"
    }
    if (-not (Test-Path -LiteralPath $TargetPath -PathType Container)) {
        throw "El directorio objetivo no existe: $TargetPath"
    }

    Write-IntegrityLog -Message "Verificando integridad SHA-256 de '$TargetPath' contra '$BaselineFile'..." -Path $LogPath
    $baselineRows = @(Import-Csv -LiteralPath $BaselineFile)
    $baselineMap = @{}
    foreach ($row in $baselineRows) {
        $key = Get-NormalizedKey -FullPath $row.FullPath
        $baselineMap[$key] = $row
    }

    # Inventario actual en TargetPath + ExtraFiles existentes
    $currentMap = @{}
    $dirFiles = @(Get-ChildItem -LiteralPath $TargetPath -File -Recurse | Sort-Object -Property FullName)
    foreach ($f in $dirFiles) {
        $key = Get-NormalizedKey -FullPath $f.FullName
        $currentMap[$key] = $true
    }
    foreach ($extra in @($ExtraFiles)) {
        if ([string]::IsNullOrWhiteSpace($extra)) { continue }
        if (Test-Path -LiteralPath $extra -PathType Leaf) {
            $key = Get-NormalizedKey -FullPath $extra
            $currentMap[$key] = $true
        }
    }

    $results = [System.Collections.Generic.List[object]]::new()

    # Evaluar cada archivo esperado en el baseline
    foreach ($expectedKey in ($baselineMap.Keys | Sort-Object)) {
        $expectedRow = $baselineMap[$expectedKey]
        if (-not (Test-Path -LiteralPath $expectedKey -PathType Leaf)) {
            $results.Add([PSCustomObject]@{
                Archivo        = $expectedRow.FileName
                Estado         = 'FALTANTE'
                HashEsperado   = $expectedRow.SHA256
                HashActual     = '-'
                Ruta           = $expectedKey
            })
        } else {
            $actualHash = (Get-FileHash -LiteralPath $expectedKey -Algorithm SHA256).Hash.ToUpperInvariant()
            if ($actualHash -eq $expectedRow.SHA256.ToUpperInvariant()) {
                $results.Add([PSCustomObject]@{
                    Archivo        = $expectedRow.FileName
                    Estado         = 'INTEGRO'
                    HashEsperado   = $expectedRow.SHA256
                    HashActual     = $actualHash
                    Ruta           = $expectedKey
                })
            } else {
                $results.Add([PSCustomObject]@{
                    Archivo        = $expectedRow.FileName
                    Estado         = 'MODIFICADO'
                    HashEsperado   = $expectedRow.SHA256
                    HashActual     = $actualHash
                    Ruta           = $expectedKey
                })
            }
        }
    }

    # Evaluar archivos presentes no registrados en el baseline
    foreach ($currKey in ($currentMap.Keys | Sort-Object)) {
        if (-not $baselineMap.ContainsKey($currKey)) {
            $actualHash = (Get-FileHash -LiteralPath $currKey -Algorithm SHA256).Hash.ToUpperInvariant()
            $item = Get-Item -LiteralPath $currKey
            $results.Add([PSCustomObject]@{
                Archivo        = $item.Name
                Estado         = 'NO_REGISTRADO'
                HashEsperado   = '-'
                HashActual     = $actualHash
                Ruta           = $currKey
            })
        }
    }

    $resultsArray = @($results.ToArray())
    $integroCount = @($resultsArray | Where-Object { $_.Estado -eq 'INTEGRO' }).Count
    $modificadoCount = @($resultsArray | Where-Object { $_.Estado -eq 'MODIFICADO' }).Count
    $faltanteCount = @($resultsArray | Where-Object { $_.Estado -eq 'FALTANTE' }).Count
    $noRegCount = @($resultsArray | Where-Object { $_.Estado -eq 'NO_REGISTRADO' }).Count

    $totalBaseline = $baselineMap.Count
    $integrityPct = 0.0
    if ($totalBaseline -gt 0) {
        $integrityPct = [math]::Round(($integroCount / $totalBaseline) * 100, 2)
    } elseif ($noRegCount -eq 0) {
        $integrityPct = 100.0
    }

    $tableText = ($resultsArray | Format-Table -Property Archivo, Estado, HashActual -AutoSize | Out-String)
    Write-Host $tableText

    $summaryMsg = "Integridad: $integrityPct% | INTEGRO=$integroCount | MODIFICADO=$modificadoCount | FALTANTE=$faltanteCount | NO_REGISTRADO=$noRegCount"
    Write-IntegrityLog -Message $summaryMsg -Path $LogPath

    if ($modificadoCount -eq 0 -and $faltanteCount -eq 0 -and $noRegCount -eq 0 -and $integrityPct -eq 100.0) {
        exit 0
    }
    exit 1
} catch {
    Write-IntegrityLog -Message "ERROR: $($_.Exception.Message)" -Path $LogPath
    exit 1
}
