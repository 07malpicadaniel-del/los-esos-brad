<#
.SYNOPSIS
    Verifica el estado integral de los entregables del repositorio antes de la entrega final.
.DESCRIPTION
    Compatible con Windows PowerShell 5.1 y PowerShell 7+.
    Audita:
      1) Presencia de archivos clave del proyecto
      2) Inventario de las 14 evidencias oficiales en evidencias/
      3) Conteo y ubicacion exacta de marcadores [PENDIENTE_EVIDENCIA_LAB] en reporte_tecnico.md y slides_ejecutivas.md
      4) Mapeo rapido contra los 5 criterios de la rubrica (30 + 25 + 20 + 15 + 10 = 100 pts)
    Con -Strict retorna codigo de salida 1 si falta cualquier archivo/evidencia o quedan marcadores pendientes.
#>
[CmdletBinding()]
param(
    [string]$RepoRoot = '',

    [switch]$Strict,

    [string]$LogPath = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-CheckLog {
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

function Join-RepoPath {
    param(
        [Parameter(Mandatory)][string]$Root,
        [Parameter(Mandatory)][string]$RelativePath
    )
    $current = $Root
    foreach ($segment in ($RelativePath -split '[/\\]')) {
        if (-not [string]::IsNullOrWhiteSpace($segment)) {
            $current = Join-Path -Path $current -ChildPath $segment
        }
    }
    return $current
}

try {
    if ([string]::IsNullOrWhiteSpace($RepoRoot)) {
        $RepoRoot = Split-Path -Path $PSScriptRoot -Parent
    }
    if (-not (Test-Path -LiteralPath $RepoRoot -PathType Container)) {
        throw "La ruta del repositorio no existe: $RepoRoot"
    }

    Write-CheckLog -Message "Inicio de verificacion de entregables en '$RepoRoot' (Strict=$Strict)" -Path $LogPath

    # 1. Archivos clave del proyecto
    $keyFiles = @(
        'README.md'
        'docs/reporte_tecnico.md'
        'docs/matriz_cumplimiento.csv'
        'docs/guia_laboratorio.md'
        'presentacion/slides_ejecutivas.md'
    )

    $keyResults = [System.Collections.Generic.List[object]]::new()
    $missingKeyFiles = 0
    foreach ($rel in $keyFiles) {
        $full = Join-RepoPath -Root $RepoRoot -RelativePath $rel
        $exists = Test-Path -LiteralPath $full -PathType Leaf
        if (-not $exists) { $missingKeyFiles++ }
        $keyResults.Add([PSCustomObject]@{
            Archivo = $rel
            Estado  = if ($exists) { 'OK' } else { 'FALTANTE' }
        })
    }

    Write-Host ''
    Write-Host '=== 1. ARCHIVOS CLAVE DEL PROYECTO ==='
    Write-Host (($keyResults.ToArray() | Format-Table -AutoSize | Out-String).TrimEnd())

    # 2. Inventario de las 14 evidencias obligatorias (nombres exactos sincronizados)
    $expectedEvidences = @(
        'evidencias/01_topologia_aislada.png'
        'evidencias/02_linea_base_windows.png'
        'evidencias/03_burp_sqli_idor_v1.png'
        'evidencias/04_postman_jwt_v2.png'
        'evidencias/05_burp_retest_v2.png'
        'evidencias/06_estado_smb.png'
        'evidencias/07_alerta_soc.png'
        'evidencias/08_respaldo_baseline.png'
        'evidencias/09_senuelo_deteccion.png'
        'evidencias/10_contencion_red.png'
        'evidencias/11_contencion_ad.png'
        'evidencias/12_restauracion_integridad.png'
        'evidencias/13_auditoria_local_inicial.png'
        'evidencias/14_auditoria_local_post_hardening.png'
    )

    $evResults = [System.Collections.Generic.List[object]]::new()
    $presentEvidences = 0
    $missingEvidences = 0
    foreach ($ev in $expectedEvidences) {
        $full = Join-RepoPath -Root $RepoRoot -RelativePath $ev
        $exists = Test-Path -LiteralPath $full -PathType Leaf
        if ($exists) { $presentEvidences++ } else { $missingEvidences++ }
        $evResults.Add([PSCustomObject]@{
            Evidencia = $ev
            Estado    = if ($exists) { 'PRESENTE' } else { 'FALTA' }
        })
    }

    Write-Host ''
    Write-Host "=== 2. INVENTARIO DE LAS 14 EVIDENCIAS ($presentEvidences/14 PRESENTES, $missingEvidences FALTANTES) ==="
    Write-Host (($evResults.ToArray() | Format-Table -AutoSize | Out-String).TrimEnd())

    # 3. Conteo y ubicacion exacta de [PENDIENTE_EVIDENCIA_LAB]
    $markerToken = '[PENDIENTE_EVIDENCIA_LAB]'
    $markerTargets = @(
        'docs/reporte_tecnico.md'
        'presentacion/slides_ejecutivas.md'
    )

    $markerMatches = [System.Collections.Generic.List[object]]::new()
    foreach ($rel in $markerTargets) {
        $full = Join-RepoPath -Root $RepoRoot -RelativePath $rel
        if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { continue }
        $lines = @(Get-Content -LiteralPath $full)
        for ($i = 0; $i -lt $lines.Count; $i++) {
            $lineText = $lines[$i]
            $occurrences = ([regex]::Matches($lineText, [regex]::Escape($markerToken))).Count
            if ($occurrences -gt 0) {
                $preview = $lineText.Trim()
                if ($preview.Length -gt 85) { $preview = $preview.Substring(0, 82) + '...' }
                $markerMatches.Add([PSCustomObject]@{
                    Archivo      = $rel
                    Linea        = ($i + 1)
                    Ocurrencias  = $occurrences
                    Extracto     = $preview
                })
            }
        }
    }

    $totalPendingMarkers = 0
    foreach ($m in $markerMatches) {
        $totalPendingMarkers += [int]$m.Ocurrencias
    }

    Write-Host ''
    Write-Host "=== 3. MARCADORES $markerToken PENDIENTES (Total=$totalPendingMarkers) ==="
    if ($markerMatches.Count -eq 0) {
        Write-Host 'Ningun marcador pendiente encontrado.'
    } else {
        Write-Host (($markerMatches.ToArray() | Format-Table -AutoSize | Out-String).TrimEnd())
    }

    # 4. Mapeo contra los 5 criterios de la rubrica (30 + 25 + 20 + 15 + 10 = 100 pts)
    $checkPaths = {
        param([string[]]$Paths)
        foreach ($p in $Paths) {
            if (-not (Test-Path -LiteralPath (Join-RepoPath -Root $RepoRoot -RelativePath $p))) {
                return $false
            }
        }
        return $true
    }

    $c1Code = & $checkPaths @('iac/windows-dsc/Harden-Server2019.ps1', 'api-clinica/db/schema_seed.sql', 'api-clinica/v1-baseline/src/app.js', 'api-clinica/v2-hardened/src/app.js', 'api-clinica/postman/clinica_api_tests.json')
    $c2Code = & $checkPaths @('soc-defensa/snort-elk/snort/local.rules', 'soc-defensa/snort-elk/docker-compose.yml', 'soc-defensa/playbooks/Playbook-Contencion.ps1', 'soc-defensa/playbooks/Validar-Integridad.ps1')
    $c3Code = & $checkPaths @('iac/compliance-local/Auditar-Politicas.ps1', 'iac/azure-policy/main.tf', 'iac/azure-policy/tests/policy_offline.tftest.hcl', 'docs/matriz_cumplimiento.csv')
    $c4Code = & $checkPaths @('soc-defensa/innovacion-d3fend/Honeytoken-Watcher.ps1', 'soc-defensa/innovacion-d3fend/Test-CanaryTrigger.ps1', 'soc-defensa/innovacion-d3fend/Honeytoken-D3FEND.Tests.ps1')
    $c5Code = & $checkPaths @('docs/reporte_tecnico.md', 'docs/guia_laboratorio.md', 'presentacion/slides_ejecutivas.md', 'presentacion/README.md')

    $rubric = @(
        [PSCustomObject]@{ Criterio = '1. Arquitectura segura, Hardening e API v1/v2'; Puntaje = 30; Artefactos = if ($c1Code) { 'LISTO' } else { 'INCOMPLETO' }; Evidencias = '01-06' }
        [PSCustomObject]@{ Criterio = '2. Monitoreo SOC, Contencion y Recuperacion SHA-256'; Puntaje = 25; Artefactos = if ($c2Code) { 'LISTO' } else { 'INCOMPLETO' }; Evidencias = '07, 08, 10-12' }
        [PSCustomObject]@{ Criterio = '3. Cumplimiento multi-marco e IaC/Auditoria local'; Puntaje = 20; Artefactos = if ($c3Code) { 'LISTO' } else { 'INCOMPLETO' }; Evidencias = '13, 14' }
        [PSCustomObject]@{ Criterio = '4. Innovacion defensiva MITRE D3FEND (D3-DF)'; Puntaje = 15; Artefactos = if ($c4Code) { 'LISTO' } else { 'INCOMPLETO' }; Evidencias = '09-11' }
        [PSCustomObject]@{ Criterio = '5. Documentacion, Guia Operativa y Presentacion'; Puntaje = 10; Artefactos = if ($c5Code) { 'LISTO' } else { 'INCOMPLETO' }; Evidencias = 'Todas (14)' }
    )

    Write-Host ''
    Write-Host '=== 4. MAPEO DE RUBRICA (30 + 25 + 20 + 15 + 10 = 100 PTS) ==='
    Write-Host (($rubric | Format-Table -AutoSize | Out-String).TrimEnd())

    $summaryMsg = "Resumen -> ArchivosClaveFaltantes=$missingKeyFiles | EvidenciasPresentes=$presentEvidences/14 | MarcadoresPendientes=$totalPendingMarkers"
    Write-CheckLog -Message $summaryMsg -Path $LogPath

    if ($Strict) {
        if ($missingKeyFiles -gt 0 -or $missingEvidences -gt 0 -or $totalPendingMarkers -gt 0) {
            Write-CheckLog -Message 'MODO STRICT: Existen pendientes de laboratorio (evidencias o marcadores). Codigo de salida = 1.' -Path $LogPath
            exit 1
        }
    }

    exit 0
} catch {
    Write-CheckLog -Message "ERROR en Verificar-Entregables: $($_.Exception.Message)" -Path $LogPath
    exit 1
}
