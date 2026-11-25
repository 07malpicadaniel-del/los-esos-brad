<#
.SYNOPSIS
    Pruebas unitarias para Auditar-Politicas.ps1 ejecutables en PowerShell 7 sin privilegios de DC.
#>
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$scriptPath = Join-Path $PSScriptRoot 'Auditar-Politicas.ps1'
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

function New-CompliantProbes {
    param([bool]$IsDc = $true)
    return @{
        GetSmbv1State = {
            [PSCustomObject]@{ Available = $true; Enabled = $false; Source = 'Mock' }
        }
        GetFirewallState = {
            [PSCustomObject]@{
                Available = $true
                Profiles  = @(
                    [PSCustomObject]@{ Name = 'Domain'; Enabled = $true; DefaultInboundAction = 'Block' }
                    [PSCustomObject]@{ Name = 'Private'; Enabled = $true; DefaultInboundAction = 'Block' }
                    [PSCustomObject]@{ Name = 'Public'; Enabled = $true; DefaultInboundAction = 'Block' }
                )
                DenyRule  = [PSCustomObject]@{ Name = 'Clinica-Lab-SMB-Denegar'; Enabled = $true; Action = 'Block'; LocalPort = @('445') }
                AllowRule = [PSCustomObject]@{ Name = 'Clinica-Lab-SMB-Permitir'; Enabled = $true; Action = 'Allow'; LocalPort = @('445'); RemoteAddress = @('192.168.56.20') }
            }
        }
        GetSchannelTlsState = {
            [PSCustomObject]@{
                Available = $true
                Protocols = @{
                    'SSL 2.0' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                    'SSL 3.0' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                    'TLS 1.0' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                    'TLS 1.1' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                    'TLS 1.2' = [PSCustomObject]@{ Enabled = 1; DisabledByDefault = 0 }
                }
            }
        }
        GetAuditPolicyState = {
            [PSCustomObject]@{
                Available                = $true
                ForceSubcategoryOverride = $true
                Logon                    = 3
                CredentialValidation     = 3
            }
        }
        TestExpedientesDir = { param($DirPath) $true }
        GetAdPasswordPolicy = if ($IsDc) {
            {
                [PSCustomObject]@{
                    IsDomainController = $true
                    MinPasswordLength  = 14
                    ComplexityEnabled  = $true
                    LockoutThreshold   = 5
                    MaxPasswordAgeDays = 90
                }
            }
        } else {
            {
                [PSCustomObject]@{
                    IsDomainController = $false
                    Reason             = 'Host miembro sin rol de Domain Controller.'
                }
            }
        }
    }
}

Invoke-TestCase 'DC totalmente conforme retorna 100% (6/6 PASS)' {
    $report = Invoke-LocalComplianceAudit -Probes (New-CompliantProbes -IsDc $true)
    Assert-Equal $report.Summary.TotalControls 6 'Total de controles'
    Assert-Equal $report.Summary.Evaluated 6 'Controles evaluados'
    Assert-Equal $report.Summary.Passed 6 'Controles PASS'
    Assert-Equal $report.Summary.Failed 0 'Controles FAIL'
    Assert-Equal $report.Summary.Skipped 0 'Controles SKIPPED'
    Assert-Equal $report.Summary.CompliancePercentage 100 'Porcentaje de cumplimiento'
}

Invoke-TestCase 'Host no-DC marca AD-01 como SKIPPED sin penalizar porcentaje (5/5 = 100%)' {
    $report = Invoke-LocalComplianceAudit -Probes (New-CompliantProbes -IsDc $false)
    $adControl = @($report.Controls | Where-Object { $_.Id -eq 'AD-01' })[0]
    Assert-Equal $adControl.Status 'SKIPPED' 'Estado de AD-01 fuera de DC'
    Assert-Equal $report.Summary.Evaluated 5 'Controles evaluados fuera de DC'
    Assert-Equal $report.Summary.Passed 5 'Controles PASS fuera de DC'
    Assert-Equal $report.Summary.Skipped 1 'Controles SKIPPED fuera de DC'
    Assert-Equal $report.Summary.CompliancePercentage 100 'Porcentaje excluyendo SKIPPED'
}

Invoke-TestCase 'Detecta brechas (SMBv1 activo, TCP/445 abierto a Any, TLS 1.0 activo) y calcula 40%' {
    $probes = New-CompliantProbes -IsDc $false
    $probes['GetSmbv1State'] = { [PSCustomObject]@{ Available = $true; Enabled = $true; Source = 'Mock' } }
    $probes['GetFirewallState'] = {
        [PSCustomObject]@{
            Available = $true
            Profiles  = @(
                [PSCustomObject]@{ Name = 'Domain'; Enabled = $true; DefaultInboundAction = 'Block' }
                [PSCustomObject]@{ Name = 'Private'; Enabled = $true; DefaultInboundAction = 'Block' }
                [PSCustomObject]@{ Name = 'Public'; Enabled = $true; DefaultInboundAction = 'Block' }
            )
            DenyRule  = [PSCustomObject]@{ Name = 'Clinica-Lab-SMB-Denegar'; Enabled = $true; Action = 'Block'; LocalPort = @('445') }
            AllowRule = [PSCustomObject]@{ Name = 'Clinica-Lab-SMB-Permitir'; Enabled = $true; Action = 'Allow'; LocalPort = @('445'); RemoteAddress = @('Any') }
        }
    }
    $probes['GetSchannelTlsState'] = {
        [PSCustomObject]@{
            Available = $true
            Protocols = @{
                'SSL 2.0' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                'SSL 3.0' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                'TLS 1.0' = [PSCustomObject]@{ Enabled = 1; DisabledByDefault = 0 }
                'TLS 1.1' = [PSCustomObject]@{ Enabled = 0; DisabledByDefault = 1 }
                'TLS 1.2' = [PSCustomObject]@{ Enabled = 1; DisabledByDefault = 0 }
            }
        }
    }

    $report = Invoke-LocalComplianceAudit -Probes $probes
    Assert-Equal $report.Summary.Passed 2 'Solo AUD-01 y FS-01 pasan'
    Assert-Equal $report.Summary.Failed 3 'SMB-01, FW-01 y TLS-01 fallan'
    Assert-Equal $report.Summary.Skipped 1 'AD-01 en SKIPPED'
    Assert-Equal $report.Summary.CompliancePercentage 40 '2/5 = 40%'
}

Invoke-TestCase 'Exporta resultados validos en JSON y CSV via -OutputPath y genera archivo .log' {
    $tempDir = Join-Path ([IO.Path]::GetTempPath()) ("audit-test-" + [Guid]::NewGuid().ToString('N'))
    $logPath = Join-Path $tempDir 'audit.log'
    try {
        $report = & $scriptPath -OutputPath $tempDir -LogFile $logPath -Probes (New-CompliantProbes -IsDc $false) -PassThru
        $jsonPath = Join-Path $tempDir 'auditoria_cumplimiento.json'
        $csvPath = Join-Path $tempDir 'auditoria_cumplimiento.csv'

        Assert-Equal (Test-Path -LiteralPath $jsonPath) $true 'Archivo JSON creado'
        Assert-Equal (Test-Path -LiteralPath $csvPath) $true 'Archivo CSV creado'
        Assert-Equal (Test-Path -LiteralPath $logPath) $true 'Archivo .log creado'

        $parsedJson = Get-Content -LiteralPath $jsonPath -Raw | ConvertFrom-Json
        Assert-Equal $parsedJson.Summary.CompliancePercentage 100 'Porcentaje en JSON'
        Assert-Equal $parsedJson.Controls.Count 6 'Cantidad de controles en JSON'

        $parsedCsv = @(Import-Csv -LiteralPath $csvPath)
        Assert-Equal $parsedCsv.Count 6 'Cantidad de filas en CSV'
        Assert-Equal $report.Summary.CompliancePercentage 100 'PassThru retorna reporte completo'
    } finally {
        if (Test-Path -LiteralPath $tempDir) {
            Remove-Item -LiteralPath $tempDir -Recurse -Force
        }
    }
}

Invoke-TestCase 'Ejecucion idempotente con mismas entradas produce resultados equivalentes' {
    $probes = New-CompliantProbes -IsDc $true
    $run1 = Invoke-LocalComplianceAudit -Probes $probes
    $run2 = Invoke-LocalComplianceAudit -Probes $probes
    Assert-Equal $run1.Summary.CompliancePercentage $run2.Summary.CompliancePercentage 'Porcentaje identico'
    Assert-Equal (($run1.Controls | ForEach-Object { "$($_.Id):$($_.Status)" }) -join ',') (($run2.Controls | ForEach-Object { "$($_.Id):$($_.Status)" }) -join ',') 'Estados por control identicos'
}

Write-Host ""
Write-Host "Resultado pruebas unitarias Auditar-Politicas.ps1: $passedTests PASS, $failedTests FAIL"
if ($failedTests -gt 0) {
    exit 1
}
exit 0
