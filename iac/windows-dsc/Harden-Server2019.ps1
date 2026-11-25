#Requires -Version 5.1
#Requires -RunAsAdministrator
[CmdletBinding()]
param(
    # Individual domain clients or peers that need SMB, as approved by the lab owners.
    [Parameter(Mandatory)]
    [ValidateNotNullOrEmpty()]
    [string[]]$SmbAllowedIPv4,

    [ValidateNotNullOrEmpty()]
    [string]$LogDirectory = 'C:\Clinica\Logs'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$logFile = $null

function Write-LabLog([string]$Message) {
    $line = '{0:o} [{1}] {2}' -f [DateTimeOffset]::Now, $env:COMPUTERNAME, $Message
    Write-Host $line
    if ($logFile) { Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8 }
}

function Get-SmbDeniedAddresses([string[]]$Allowed) {
    # Explicit disjoint blocks also cover pre-existing, broadly scoped SMB allow rules.
    $octets = foreach ($address in $Allowed) {
        if ($address -notmatch '^192\.168\.56\.([1-9][0-9]{0,2})$' -or [int]$Matches[1] -gt 254) {
            throw "Cliente SMB fuera de la subred del laboratorio o IPv4 invalida: $address"
        }
        [int]$Matches[1]
    }
    '0.0.0.0-192.168.55.255'
    '192.168.57.0-255.255.255.255'
    '::/1'
    '8000::/1'
    $start = 0
    foreach ($stop in (@($octets | Sort-Object -Unique) + @(256))) {
        $end = $stop - 1
        if ($start -eq $end) {
            "192.168.56.$start"
        } elseif ($start -lt $end) {
            "192.168.56.$start-192.168.56.$end"
        }
        $start = $stop + 1
    }
}

function Set-LabFirewallRule([string]$Name, [string]$Action, [int]$Port, [string[]]$Addresses) {
    $settings = @{
        Name = $Name
        PolicyStore = 'PersistentStore'
        Enabled = 'True'
        Profile = 'Any'
        Direction = 'Inbound'
        Action = $Action
        Protocol = 'TCP'
        LocalPort = $Port
        RemoteAddress = $Addresses
    }
    $existing = Get-NetFirewallRule -PolicyStore PersistentStore -Name $Name -ErrorAction SilentlyContinue
    if ($null -eq $existing) {
        New-NetFirewallRule @settings -DisplayName $Name | Out-Null
    } else {
        Set-NetFirewallRule @settings
    }
    $active = Get-NetFirewallRule -PolicyStore ActiveStore -TracePolicyStore -Name $Name
    if ($active.Enabled -ne 'True' -or $active.Action -ne $Action -or $active.PolicyStoreSourceType -ne 'Local') {
        throw "Regla local ausente o sustituida en la politica efectiva: $Name"
    }
    Write-LabLog "$Name TCP/$Port $Action RemoteAddress=$($Addresses -join ',')"
}

function Set-LabDword([string]$Path, [string]$Name, [int]$Value) {
    if (-not (Test-Path -LiteralPath $Path)) {
        New-Item -Path $Path -Force | Out-Null
    }
    $key = Get-Item -LiteralPath $Path
    if ($key.GetValue($Name) -ne $Value -or $key.GetValueKind($Name) -ne 'DWord') {
        New-ItemProperty -LiteralPath $Path -Name $Name -Value $Value -PropertyType DWord -Force | Out-Null
        Write-LabLog "Registro configurado: $Path\$Name=$Value"
    }
    if ((Get-ItemPropertyValue -LiteralPath $Path -Name $Name) -ne $Value) {
        throw "La lectura del registro difiere del valor solicitado: $Path\$Name"
    }
}

function Get-AuditSetting([string]$Guid) {
    $report = & auditpol.exe /get "/subcategory:$Guid" /r
    if ($LASTEXITCODE -ne 0) { throw "auditpol /get fallo para $Guid (codigo $LASTEXITCODE)" }
    # Match the GUID and the numeric setting in the CSV, independent of the display language.
    $row = @($report | Where-Object { $_ -match [regex]::Escape($Guid.Trim('{}')) })
    if ($row.Count -ne 1 -or $row[0] -notmatch '[,;]"?([0-3])"?\s*$') {
        throw "Formato inesperado del informe de auditpol para $Guid"
    }
    return [int]$Matches[1]
}

try {
    $os = Get-CimInstance -ClassName Win32_OperatingSystem
    if ($os.BuildNumber -ne '17763' -or $os.ProductType -notin @(2, 3)) {
        throw 'Se requiere Windows Server 2019 (build 17763).'
    }
    [IO.Directory]::CreateDirectory($LogDirectory) | Out-Null
    $logFile = Join-Path $LogDirectory 'hardening.log'
    Write-LabLog 'Inicio de la linea base de Fase 1.'
    $denied = @(Get-SmbDeniedAddresses $SmbAllowedIPv4)
    $profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore)
    if (@($profiles | Where-Object { $_.AllowLocalFirewallRules -eq 'False' }).Count -gt 0) {
        throw 'Una GPO impide combinar reglas locales. Revisar la politica del dominio.'
    }

    Set-LabFirewallRule 'Clinica-Lab-SMB-Denegar' Block 445 $denied
    Set-LabFirewallRule 'Clinica-Lab-SMB-Permitir' Allow 445 $SmbAllowedIPv4
    Set-LabFirewallRule 'Clinica-Lab-HTTPS' Allow 443 @('192.168.56.0/24')
    Set-NetFirewallProfile -PolicyStore PersistentStore -Name Domain,Private,Public -Enabled True -DefaultInboundAction Block
    foreach ($profile in (Get-NetFirewallProfile -PolicyStore ActiveStore)) {
        if ($profile.Enabled -ne 'True' -or $profile.DefaultInboundAction -ne 'Block') {
            throw "Perfil efectivo distinto de la linea base: $($profile.Name)"
        }
    }

    $lsa = 'HKLM:\SYSTEM\CurrentControlSet\Control\Lsa'
    Set-LabDword $lsa 'SCENoApplyLegacyAuditPolicy' 1
    $audit = [ordered]@{
        Logon                = '{0cce9215-69ae-11d9-bed3-505054503030}'
        CredentialValidation = '{0cce923f-69ae-11d9-bed3-505054503030}'
    }
    foreach ($entry in $audit.GetEnumerator()) {
        if ((Get-AuditSetting $entry.Value) -ne 3) {
            & auditpol.exe /set "/subcategory:$($entry.Value)" /success:enable /failure:enable | Out-Null
            if ($LASTEXITCODE -ne 0) { throw "auditpol /set fallo para $($entry.Key): $LASTEXITCODE" }
        }
        if ((Get-AuditSetting $entry.Value) -ne 3) { throw "Auditoria efectiva incompleta para $($entry.Key)" }
        Write-LabLog "Auditoria de exito y error verificada: $($entry.Key)"
    }

    $protocols = 'HKLM:\SYSTEM\CurrentControlSet\Control\SecurityProviders\SCHANNEL\Protocols'
    foreach ($protocol in @('SSL 2.0', 'SSL 3.0', 'TLS 1.0', 'TLS 1.1', 'TLS 1.2')) {
        $key = Join-Path $protocols "$protocol\Server"
        $enabled = [int]($protocol -eq 'TLS 1.2')
        Set-LabDword $key 'Enabled' $enabled
        Set-LabDword $key 'DisabledByDefault' (1 - $enabled)
    }
    Write-LabLog 'Configuracion Schannel de servidor verificada. Validar negociacion IIS despues del reinicio coordinado.'
    $sandbox = 'C:\Clinica\Expedientes_Test'
    [IO.Directory]::CreateDirectory($sandbox) | Out-Null
    Write-LabLog "Directorio de pruebas preparado: $sandbox"
    Write-LabLog 'Fin de la configuracion local. Conservar el registro y probar desde clientes independientes.'
} catch {
    Write-LabLog "ERROR: $($_.Exception.Message)"
    throw
}
