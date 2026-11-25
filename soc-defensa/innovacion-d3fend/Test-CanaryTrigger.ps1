<#
.SYNOPSIS
    Harness QA inocuo de pruebas de integridad y disparo de senuelo D3-DF.
.DESCRIPTION
    NO realiza cifrado ni elimina archivos del sistema. Unicamente agrega una linea de texto benigna
    ([QA_CANARY_MODIFICATION_TEST]) al archivo senuelo 00_AAA_Pacientes_VIP.xlsx y a un expediente
    ficticio de prueba dentro de C:\Clinica\Expedientes_Test (o una subcarpeta temporal autorizada
    explicitamente con -AllowTempSandbox para pruebas unitarias).
    Compatible con Windows PowerShell 5.1 y PowerShell 7+.
#>
[CmdletBinding()]
param(
    [string]$TargetPath = 'C:\Clinica\Expedientes_Test',

    [string]$DecoyFileName = '00_AAA_Pacientes_VIP.xlsx',

    [string]$DummyRecordName = 'EXP_001_Demo.txt',

    [switch]$RestoreDummy,

    [switch]$AllowTempSandbox,

    [string]$LogPath = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$MARKER_PREFIX = '[QA_CANARY_MODIFICATION_TEST]'

function Write-CanaryLog {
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

function Assert-SafeSandboxPath {
    param(
        [Parameter(Mandatory)][string]$PathToCheck,
        [bool]$TempAllowed
    )

    if ([string]::IsNullOrWhiteSpace($PathToCheck)) {
        throw 'GUARDA DE SEGURIDAD: TargetPath no puede estar vacio.'
    }

    $trimmedInput = $PathToCheck.Trim().TrimEnd('\', '/')
    # Validar coincidencia exacta con el directorio oficial del laboratorio Windows
    if ($trimmedInput -ieq 'C:\Clinica\Expedientes_Test') {
        return
    }

    if ($TempAllowed) {
        $fullTarget = [IO.Path]::GetFullPath($PathToCheck).TrimEnd('\', '/')
        $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/')
        $sep = [IO.Path]::DirectorySeparatorChar
        $expectedPrefix = $tempRoot + $sep

        $comparison = [System.StringComparison]::OrdinalIgnoreCase
        if ($PSVersionTable.PSVersion.Major -ge 6 -and $PSVersionTable.Platform -ne 'Win32NT') {
            $comparison = [System.StringComparison]::Ordinal
        }

        if ($fullTarget.StartsWith($expectedPrefix, $comparison) -and $fullTarget.Length -gt $expectedPrefix.Length) {
            return
        }
    }

    throw "GUARDA DE SEGURIDAD ABORTADA: TargetPath '$PathToCheck' no es 'C:\Clinica\Expedientes_Test' ni un sandbox temporal autorizado (-AllowTempSandbox)."
}

try {
    Assert-SafeSandboxPath -PathToCheck $TargetPath -TempAllowed ([bool]$AllowTempSandbox)

    if (-not (Test-Path -LiteralPath $TargetPath -PathType Container)) {
        throw "El directorio sandbox no existe: $TargetPath"
    }

    $decoyPath = Join-Path -Path $TargetPath -ChildPath $DecoyFileName
    $dummyPath = Join-Path -Path $TargetPath -ChildPath $DummyRecordName
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)

    if ($RestoreDummy) {
        foreach ($filePath in @($decoyPath, $dummyPath)) {
            if (Test-Path -LiteralPath $filePath -PathType Leaf) {
                $raw = [IO.File]::ReadAllText($filePath, $utf8NoBom)
                $lines = $raw -split "`r?`n"
                $kept = [System.Collections.Generic.List[string]]::new()
                foreach ($ln in $lines) {
                    if (-not $ln.StartsWith($MARKER_PREFIX)) {
                        $kept.Add($ln)
                    }
                }
                # Preservar el salto de linea final exacto si el archivo original terminaba con el
                $restored = ($kept.ToArray() -join "`n")
                [IO.File]::WriteAllText($filePath, $restored, $utf8NoBom)
                Write-CanaryLog -Message "Lineas QA inocuas removidas de: $filePath" -Path $LogPath
            }
        }
        exit 0
    }

    # Asegurar que existan ambos archivos de prueba dentro del sandbox
    if (-not (Test-Path -LiteralPath $decoyPath -PathType Leaf)) {
        $initDecoy = "ExpedienteID,TitularFicticio,Categoria,Estado,Nota`nVIP-0001,Registro Senuelo D3-DF,CONTROL_DEFENSIVO,ACTIVO,Archivo senuelo MITRE D3FEND - No modificar`n"
        [IO.File]::WriteAllText($decoyPath, $initDecoy, $utf8NoBom)
    }
    if (-not (Test-Path -LiteralPath $dummyPath -PathType Leaf)) {
        $initDummy = "Expediente: EXP-2026-0001`nPaciente: Carlos Garcia Demo (Ficticio)`nDiagnostico: Control preventivo de prueba`n"
        [IO.File]::WriteAllText($dummyPath, $initDummy, $utf8NoBom)
    }

    $markerLine = "{0} {1}`n" -f $MARKER_PREFIX, ([DateTimeOffset]::Now.ToString('yyyy-MM-ddTHH:mm:ss.fffzzz'))
    [IO.File]::AppendAllText($decoyPath, $markerLine, $utf8NoBom)
    Write-CanaryLog -Message "Linea QA inocua escrita en senuelo: $decoyPath" -Path $LogPath

    [IO.File]::AppendAllText($dummyPath, $markerLine, $utf8NoBom)
    Write-CanaryLog -Message "Linea QA inocua escrita en expediente dummy: $dummyPath" -Path $LogPath

    exit 0
} catch {
    Write-CanaryLog -Message "ERROR en Test-CanaryTrigger: $($_.Exception.Message)" -Path $LogPath
    throw
}
