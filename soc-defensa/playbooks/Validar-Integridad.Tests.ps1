<#
.SYNOPSIS
    Pruebas unitarias para Validar-Integridad.ps1 y Test-CanaryTrigger.ps1 (PowerShell 5.1 y 7+).
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$pwshExe = (Get-Process -Id $PID).Path
$validateScript = Join-Path -Path $PSScriptRoot -ChildPath 'Validar-Integridad.ps1'
$parentDir = Split-Path -Path $PSScriptRoot -Parent
$d3fendDir = Join-Path -Path $parentDir -ChildPath 'innovacion-d3fend'
$canaryScript = Join-Path -Path $d3fendDir -ChildPath 'Test-CanaryTrigger.ps1'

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

Invoke-TestCase 'Ciclo completo: CreateBaseline -> 100% INTEGRO (0) -> CanaryTrigger -> MODIFICADO (1) -> RestoreDummy -> 100% INTEGRO (0)' {
    $tempRoot = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('integrity-test-' + [Guid]::NewGuid().ToString('N'))
    $sandboxDir = Join-Path -Path $tempRoot -ChildPath 'Expedientes_Test'
    $backupDir = Join-Path -Path $tempRoot -ChildPath 'Backups'
    $baselineFile = Join-Path -Path $tempRoot -ChildPath 'baseline_hashes.csv'
    $sqlBakFile = Join-Path -Path $backupDir -ChildPath 'ClinicaDB_full.bak'

    try {
        [IO.Directory]::CreateDirectory($sandboxDir) | Out-Null
        [IO.Directory]::CreateDirectory($backupDir) | Out-Null

        $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
        [IO.File]::WriteAllText((Join-Path -Path $sandboxDir -ChildPath '00_AAA_Pacientes_VIP.xlsx'), "ExpedienteID,TitularFicticio`nVIP-0001,Senuelo D3-DF`n", $utf8NoBom)
        [IO.File]::WriteAllText((Join-Path -Path $sandboxDir -ChildPath 'EXP_001_Demo.txt'), "Expediente: EXP-2026-0001`nPaciente: Carlos Garcia Demo`n", $utf8NoBom)
        [IO.File]::WriteAllText($sqlBakFile, "SIMULATED_SQL_BACKUP_HEADER_2026`n", $utf8NoBom)

        # 1. Crear baseline incluyendo -ExtraFiles (.bak)
        $out1 = & $pwshExe -NoProfile -File $validateScript -CreateBaseline -TargetPath $sandboxDir -BaselineFile $baselineFile -ExtraFiles $sqlBakFile 2>&1
        Assert-Equal $LASTEXITCODE 0 "CreateBaseline debe retornar 0 (salida: $($out1 -join '; '))"
        Assert-True (Test-Path -LiteralPath $baselineFile) 'CSV de baseline creado'

        # 2. Verificar 100% INTEGRO
        $out2 = & $pwshExe -NoProfile -File $validateScript -Verify -TargetPath $sandboxDir -BaselineFile $baselineFile -ExtraFiles $sqlBakFile 2>&1
        Assert-Equal $LASTEXITCODE 0 "Verify inicial debe retornar 0"
        Assert-True (($out2 -join "`n") -match 'Integridad: 100%') 'Salida reporta Integridad: 100%'

        # 3. Alterar archivos dummy con Test-CanaryTrigger.ps1
        $outCanary = & $pwshExe -NoProfile -File $canaryScript -TargetPath $sandboxDir -AllowTempSandbox 2>&1
        Assert-Equal $LASTEXITCODE 0 "Test-CanaryTrigger debe retornar 0 (salida: $($outCanary -join '; '))"

        # 4. Verificar deteccion MODIFICADO (exit code 1)
        $out3 = & $pwshExe -NoProfile -File $validateScript -Verify -TargetPath $sandboxDir -BaselineFile $baselineFile -ExtraFiles $sqlBakFile 2>&1
        Assert-Equal $LASTEXITCODE 1 'Verify tras modificacion debe retornar exit code 1'
        Assert-True (($out3 -join "`n") -match 'MODIFICADO') 'Salida reporta estado MODIFICADO'

        # 5. Restaurar archivos dummy y confirmar regreso a 100% INTEGRO (exit code 0)
        $outRestore = & $pwshExe -NoProfile -File $canaryScript -TargetPath $sandboxDir -RestoreDummy -AllowTempSandbox 2>&1
        Assert-Equal $LASTEXITCODE 0 "RestoreDummy debe retornar 0 (salida: $($outRestore -join '; '))"

        $out4 = & $pwshExe -NoProfile -File $validateScript -Verify -TargetPath $sandboxDir -BaselineFile $baselineFile -ExtraFiles $sqlBakFile 2>&1
        Assert-Equal $LASTEXITCODE 0 'Verify post-restauracion debe retornar exit code 0'
        Assert-True (($out4 -join "`n") -match 'Integridad: 100%') 'Salida post-restauracion regresa a 100%'
    } finally {
        if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
    }
}

Invoke-TestCase 'Detecta archivo NO_REGISTRADO y FALTANTE retornando exit code 1' {
    $tempRoot = Join-Path -Path ([IO.Path]::GetTempPath()) -ChildPath ('integrity-extra-' + [Guid]::NewGuid().ToString('N'))
    $sandboxDir = Join-Path -Path $tempRoot -ChildPath 'Expedientes_Test'
    $baselineFile = Join-Path -Path $tempRoot -ChildPath 'baseline_hashes.csv'

    try {
        [IO.Directory]::CreateDirectory($sandboxDir) | Out-Null
        $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
        $origFile = Join-Path -Path $sandboxDir -ChildPath 'EXP_002_Demo.txt'
        [IO.File]::WriteAllText($origFile, "Contenido original`n", $utf8NoBom)

        $null = & $pwshExe -NoProfile -File $validateScript -CreateBaseline -TargetPath $sandboxDir -BaselineFile $baselineFile 2>&1
        Assert-Equal $LASTEXITCODE 0 'CreateBaseline OK'

        # Eliminar archivo original y agregar uno no registrado
        Remove-Item -LiteralPath $origFile -Force
        [IO.File]::WriteAllText((Join-Path -Path $sandboxDir -ChildPath 'INTRUSO.txt'), "Archivo extra`n", $utf8NoBom)

        $out = & $pwshExe -NoProfile -File $validateScript -Verify -TargetPath $sandboxDir -BaselineFile $baselineFile 2>&1
        Assert-Equal $LASTEXITCODE 1 'Verify debe retornar 1 ante FALTANTE y NO_REGISTRADO'
        $text = $out -join "`n"
        Assert-True ($text -match 'FALTANTE') 'Detecta FALTANTE'
        Assert-True ($text -match 'NO_REGISTRADO') 'Detecta NO_REGISTRADO'
    } finally {
        if (Test-Path -LiteralPath $tempRoot) { Remove-Item -LiteralPath $tempRoot -Recurse -Force }
    }
}

Invoke-TestCase 'Test-CanaryTrigger.ps1 aborta ante rutas fuera de C:\Clinica\Expedientes_Test sin -AllowTempSandbox' {
    $out = & $pwshExe -NoProfile -File $canaryScript -TargetPath '/etc' 2>&1
    Assert-True ($LASTEXITCODE -ne 0) 'Debe abortar con error fuera de sandbox'
    Assert-True (($out -join "`n") -match 'GUARDA DE SEGURIDAD') 'Debe reportar guarda de seguridad'
}

Write-Host ''
Write-Host "Resultado Validar-Integridad.Tests.ps1: $passedTests PASS, $failedTests FAIL"
if ($failedTests -gt 0) { exit 1 }
exit 0
