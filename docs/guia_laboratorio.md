# Aegis Clinical SOC — Guía Operativa del Laboratorio (100% Local y Aislado)

**Arquitectura Defensiva, Respuesta a Incidentes y Cumplimiento Clínico — LSTI2318**

Runbook paso a paso para que los dos arquitectos ejecuten el ejercicio completo en la red aislada `192.168.56.0/24` y capturen las **14 evidencias oficiales** en orden cronológico sin depender de servicios en la nube.

---

## Prerrequisitos de Red y Máquinas Virtuales

| VM | Sistema Operativo | IP sugerida | Roles y herramientas |
| --- | --- | --- | --- |
| **DC-CLINIC-01** | Windows Server 2019 (build `17763`) | `192.168.56.10` | AD DS (`clinica.local`), IIS + URL Rewrite + ARR, SQL Server 2019 Express, Node.js LTS, Veeam Agent FREE |
| **WS-LEGACY-01** *(opcional)* | Windows cliente / nodo legado | `192.168.56.20` | Equipo unido al dominio para contrastar acceso SMB/SYSVOL permitido y estado de SMBv1 |
| **RED-SOC-01** | Linux (Ubuntu / Debian / Arch) | `192.168.56.30` | Docker + Compose (Snort/ELK en interfaz puente/TAP), Postman, Burp Suite Community, Terraform `>= 1.6`, PowerShell 7 |

**Reglas previas:**
- Configurar la red virtual del hipervisor en modo **Host-Only / Red Interna aislada** (`192.168.56.0/24`), sin salida a Internet durante el ejercicio.
- Tomar un **snapshot limpio** de cada VM antes de iniciar el Bloque 1.
- **Capturar `evidencias/01_topologia_aislada.png`**: vista del hipervisor/red virtual mostrando las VMs en `192.168.56.0/24` y `ipconfig` / `ip a` confirmando aislamiento.

---

## Bloque 1 — Preparación del Host, SQL Server Express y Despliegue de `v1-baseline`

En **DC-CLINIC-01** (Windows PowerShell 5.1 como Administrador):

```powershell
# 1. Crear carpeta de expedientes y cargar esquema ficticio en SQL Server 2019 Express
New-Item -Path 'C:\Clinica\Expedientes_Test' -ItemType Directory -Force | Out-Null
sqlcmd -S .\SQLEXPRESS -E -i .\api-clinica\db\schema_seed.sql

# 2. Instalar dependencias y arrancar v1-baseline en puerto local 3001
cd .\api-clinica\v1-baseline
Copy-Item .env.example .env
# Ajustar DB_SERVER=127.0.0.1, DB_PORT=1433, DB_USER y DB_PASSWORD en .env
npm install
$env:DB_MODE = 'mssql'
node src\server.js
```

- En **IIS Manager**, crear el sitio apuntando a `api-clinica\v1-baseline` (con [web.config](../api-clinica/v1-baseline/web.config) de Reverse Proxy / ARR hacia `http://127.0.0.1:3001`).
- Verificar desde `RED-SOC-01`: `curl http://192.168.56.10/health`.

---

## Bloque 2 — Auditoría Inicial de Brechas (`Non-Compliant`) y Revisión de `v1-baseline`

1. **Auditoría local inicial (DC-CLINIC-01):**
   ```powershell
   .\iac\compliance-local\Auditar-Politicas.ps1 -OutputPath 'C:\Clinica\Logs\auditoria_inicial'
   ```
2. **Validación offline Policy-as-Code (RED-SOC-01 o DC-CLINIC-01):**
   ```bash
   cd iac/azure-policy
   terraform fmt -check -recursive
   terraform test
   ```
   - **Capturar `evidencias/13_auditoria_local_inicial.png`**: tabla inicial de `Auditar-Politicas.ps1` (estado *Non-Compliant* y porcentaje inicial) + salida `3 passed, 0 failed` de `terraform test`.

3. **Auditoría de brechas en `v1-baseline` (RED-SOC-01):**
   - Importar [api-clinica/postman/clinica_api_tests.json](../api-clinica/postman/clinica_api_tests.json) en Postman y ejecutar la carpeta `01 - v1-baseline`.
   - En Burp Suite (interceptando contra `http://192.168.56.10`), validar con registros ficticios el acceso anónimo por ID (`/api/pacientes/2`) y el comportamiento de `/api/pacientes?q=' OR '1'='1`.
   - **Capturar `evidencias/03_burp_sqli_idor_v1.png`**: evidencia de las brechas heredadas en `v1-baseline` (sin JWT, IDOR y búsqueda sin parametrización).

4. **Inventario de SMBv1 y parches (DC-CLINIC-01 y WS-LEGACY-01):**
   ```powershell
   Get-SmbServerConfiguration | Select-Object EnableSMB1Protocol, EnableSMB2Protocol
   Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 10
   ```
   - **Capturar `evidencias/06_estado_smb.png`**: inventario de versión de SO, estado de SMBv1 y nivel de parches en los hosts del laboratorio.

---

## Bloque 3 — Hardening de Windows, Despliegue de `v2-hardened` y Re-test

1. **Aplicar línea base idempotente dos veces (DC-CLINIC-01):**
   ```powershell
   $clientes = @('192.168.56.20') # Ajustar a las IPv4 autorizadas para SYSVOL/SMB
   .\iac\windows-dsc\Harden-Server2019.ps1 -SmbAllowedIPv4 $clientes
   .\iac\windows-dsc\Harden-Server2019.ps1 -SmbAllowedIPv4 $clientes

   Get-NetFirewallRule -PolicyStore ActiveStore -Name 'Clinica-Lab-*' | Get-NetFirewallAddressFilter
   auditpol /get '/subcategory:{0cce9215-69ae-11d9-bed3-505054503030}' /r
   auditpol /get '/subcategory:{0cce923f-69ae-11d9-bed3-505054503030}' /r
   Get-Content -LiteralPath 'C:\Clinica\Logs\hardening.log' -Tail 20
   ```
   - Coordinar reinicio de `DC-CLINIC-01` tras cambios en SCHANNEL.
   - Probar `Test-NetConnection 192.168.56.10 -Port 445` desde cliente autorizado (`WS-LEGACY-01` → `TcpTestSucceeded: True`) y no autorizado (`RED-SOC-01` → bloqueado).
   - **Capturar `evidencias/02_linea_base_windows.png`**: reglas efectivas, SMB permitido vs. bloqueado, auditoría, SCHANNEL TLS 1.2 y segunda ejecución idempotente.

2. **Desplegar `v2-hardened` con HTTPS en IIS (DC-CLINIC-01):**
   ```powershell
   cd .\api-clinica\v2-hardened
   Copy-Item .env.example .env
   # Definir JWT_SECRET seguro y credenciales locales de SQL Server Express en .env
   npm install
   $env:DB_MODE = 'mssql'
   node src\server.js
   ```
   - Configurar enlace HTTPS (TCP/443) con certificado de laboratorio en IIS y apuntar el sitio a `api-clinica\v2-hardened` ([web.config](../api-clinica/v2-hardened/web.config)).

3. **Re-test en Postman y Burp Suite (RED-SOC-01):**
   - Ejecutar carpeta `02 - v2-hardened` en Postman (`401` sin JWT → login `200` con `jwtToken` → `200` en expediente propio).
   - **Capturar `evidencias/04_postman_jwt_v2.png`**: resultados `pm.test` en verde para `401`, login JWT y `200 OK` propio.
   - En Burp Suite, reintentar consulta de expediente ajeno (`/api/pacientes/2` con token de `pac.garcia` → `403 Forbidden`) y payload `' OR '1'='1 --` (`200 OK`, `count: 0`, cero fuga).
   - **Capturar `evidencias/05_burp_retest_v2.png`**: denegación `403 Forbidden` y tratamiento literal de la consulta parametrizada.

---

## Bloque 4 — Arranque de Monitoreo SOC, Respaldo Veeam y Baseline SHA-256

1. **Levantar sensor Snort (y perfil ELK opcional) en RED-SOC-01:**
   ```bash
   cd soc-defensa/snort-elk
   cp .env.example .env
   mkdir -p logs clinica-logs
   docker compose run --rm snort snort -T -c /etc/snort/snort.conf
   docker compose up -d snort
   # Opcional con Kibana: docker compose --profile elk up -d
   tail -f ./logs/alert_fast.log
   ```

2. **Respaldo limpio en Veeam y manifiesto SHA-256 (DC-CLINIC-01):**
   - Crear un respaldo local limpio de `C:\Clinica\Expedientes_Test` (y del archivo `.bak` de `ClinicaDB` si aplica) mediante **Veeam Agent for Microsoft Windows FREE** en un volumen/carpeta externa al directorio monitoreado.
   - Generar manifiesto criptográfico inicial:
     ```powershell
     .\soc-defensa\playbooks\Validar-Integridad.ps1 -CreateBaseline `
       -TargetPath 'C:\Clinica\Expedientes_Test' `
       -BaselineFile 'C:\Clinica\Logs\baseline_hashes.csv'
     ```
   - **Capturar `evidencias/08_respaldo_baseline.png`**: job exitoso de Veeam previo a la prueba + tabla/CSV del manifiesto SHA-256 generado.

---

## Bloque 5 — Simulacro de Respuesta a Incidentes (3 Fases)

### Fase 5.1 — Detección y Visibilidad SOC (Arquitectura Dual)
- Desde `RED-SOC-01`, generar tráfico de prueba controlado contra `DC-CLINIC-01` para verificar las 5 reglas IDS de Snort (`SID 1000001`–`1000005`: HTTP legado, SMBv1 y ráfagas anómalas sobre TCP/443) y confirmar la telemetría L7 post-TLS en `api-clinica/v2-hardened/logs/v2_security_events.jsonl` (ingestable en ELK vía Filebeat).
- **Notas operativas para los arquitectos:** documentar aquí la fecha/hora sincronizada, el origen de la sonda controlada de API/red/SMB en el laboratorio aislado y la correlación con el Visor de Eventos de Seguridad (`4624`/`4625`) en `DC-CLINIC-01`.
- **Capturar `evidencias/07_alerta_soc.png`**: alerta de Snort (`logs/alert_fast.log` o Kibana) y/o evento post-TLS `v2_security_events.jsonl` correlacionable con el host.

### Fase 5.2 — Contención e Innovación Defensiva (MITRE D3FEND `D3-DF`)
1. En **DC-CLINIC-01** (Consola 1 — Administrador), iniciar el watcher sobre el archivo señuelo `00_AAA_Pacientes_VIP.xlsx` (probar primero con `-DryRun`, luego en modo real durante el simulacro):
   ```powershell
   .\soc-defensa\innovacion-d3fend\Honeytoken-Watcher.ps1 `
     -WatchPath 'C:\Clinica\Expedientes_Test' `
     -AdapterName 'Ethernet' `
     -AttackerIP '192.168.56.30' `
     -CompromisedUsers @('usr.prueba.clinica') `
     -AdminAccountsToRotate @('admin.prueba.clinica') `
     -SingleShot
   ```
2. En **DC-CLINIC-01** (Consola 2), disparar el harness QA inocuo:
   ```powershell
   .\soc-defensa\innovacion-d3fend\Test-CanaryTrigger.ps1 -TargetPath 'C:\Clinica\Expedientes_Test'
   ```
3. Verificar y capturar evidencias de detección y contención:
   - **Capturar `evidencias/09_senuelo_deteccion.png`**: salida de `Test-CanaryTrigger.ps1` + reporte visual de `Honeytoken-Watcher.ps1` con `T0`, `T1`, **MTTD** y **MTTR** (< 2 segundos).
   - **Capturar `evidencias/10_contencion_red.png`**: `Get-NetAdapter` mostrando adaptador deshabilitado y `Get-NetFirewallRule -Name 'Clinica-Contencion-*'` confirmando reglas `Inbound` y `Outbound`.
   - **Capturar `evidencias/11_contencion_ad.png`**: `Get-ADUser usr.prueba.clinica | Select Name, Enabled` (`Enabled: False`), `admin.prueba.clinica` con rotación forzada y log `C:\Clinica\Logs\incidente.log`.

### Fase 5.3 — Recuperación y Verificación de Integridad SHA-256
1. Confirmar alteración antes de restaurar (exit code `1`, estado `MODIFICADO`):
   ```powershell
   .\soc-defensa\playbooks\Validar-Integridad.ps1 -Verify `
     -TargetPath 'C:\Clinica\Expedientes_Test' `
     -BaselineFile 'C:\Clinica\Logs\baseline_hashes.csv'
   ```
2. Restaurar `C:\Clinica\Expedientes_Test` desde el punto de respaldo limpio en **Veeam Agent** (y rehabilitar red controlada al cerrar el incidente).
3. Re-ejecutar verificación SHA-256 (debe retornar exit code `0` y `Integridad: 100%` con todos los archivos `INTEGRO`):
   ```powershell
   .\soc-defensa\playbooks\Validar-Integridad.ps1 -Verify `
     -TargetPath 'C:\Clinica\Expedientes_Test' `
     -BaselineFile 'C:\Clinica\Logs\baseline_hashes.csv'
   ```
   - **Capturar `evidencias/12_restauracion_integridad.png`**: restauración completada en Veeam + tabla `Validar-Integridad.ps1 -Verify` al 100% `INTEGRO`.

---

## Bloque 6 — Auditoría Post-Hardening (`Compliant`) y Verificación de Entrega

1. En **DC-CLINIC-01**, ejecutar nuevamente la auditoría local:
   ```powershell
   .\iac\compliance-local\Auditar-Politicas.ps1 -OutputPath 'C:\Clinica\Logs\auditoria_post_hardening'
   ```
   - **Capturar `evidencias/14_auditoria_local_post_hardening.png`**: tabla final de `Auditar-Politicas.ps1` mostrando el incremento del porcentaje de cumplimiento en el mismo host.

2. Antes de la entrega final, ejecutar el verificador del repositorio:
   ```powershell
   .\scripts\Verificar-Entregables.ps1 -Strict
   ```

---

## Mapa Explícito de las 14 Evidencias (1:1 con `README.md`, `reporte_tecnico.md` y `matriz_cumplimiento.csv`)

| # | Archivo exacto | Bloque / Paso donde capturar |
| --- | --- | --- |
| 01 | `evidencias/01_topologia_aislada.png` | Prerrequisitos — Red virtual `192.168.56.0/24` y VMs aisladas |
| 02 | `evidencias/02_linea_base_windows.png` | Bloque 3.1 — Segunda ejecución de `Harden-Server2019.ps1`, firewall, SMB y SCHANNEL |
| 03 | `evidencias/03_burp_sqli_idor_v1.png` | Bloque 2.3 — Brechas en `v1-baseline` (sin JWT, IDOR, búsqueda sin parametrizar) |
| 04 | `evidencias/04_postman_jwt_v2.png` | Bloque 3.3 — Colección Postman en `v2-hardened` (`401`, login JWT, `200` propio) |
| 05 | `evidencias/05_burp_retest_v2.png` | Bloque 3.3 — Re-test Burp en `v2-hardened` (`403` ajeno y consulta parametrizada) |
| 06 | `evidencias/06_estado_smb.png` | Bloque 2.4 — Inventario de SO, SMBv1 y parches en servidores |
| 07 | `evidencias/07_alerta_soc.png` | Bloque 5.1 — Alerta en Snort (`alert_fast.log` / Kibana) correlacionada con host |
| 08 | `evidencias/08_respaldo_baseline.png` | Bloque 4.2 — Respaldo limpio en Veeam + `Validar-Integridad.ps1 -CreateBaseline` |
| 09 | `evidencias/09_senuelo_deteccion.png` | Bloque 5.2 — Disparo `Test-CanaryTrigger.ps1` + reporte MTTD/MTTR de `Honeytoken-Watcher.ps1` |
| 10 | `evidencias/10_contencion_red.png` | Bloque 5.2 — Adaptador deshabilitado y reglas Firewall `Clinica-Contencion-*` |
| 11 | `evidencias/11_contencion_ad.png` | Bloque 5.2 — Cuentas AD revocadas/rotadas y log `incidente.log` |
| 12 | `evidencias/12_restauracion_integridad.png` | Bloque 5.3 — Restauración Veeam + `Validar-Integridad.ps1 -Verify` (100% `INTEGRO`) |
| 13 | `evidencias/13_auditoria_local_inicial.png` | Bloque 2.1–2.2 — `Auditar-Politicas.ps1` inicial + `terraform test` offline |
| 14 | `evidencias/14_auditoria_local_post_hardening.png` | Bloque 6.1 — `Auditar-Politicas.ps1` post-hardening en el mismo host |

---

## Solución de Problemas Comunes

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `cannot be loaded because running scripts is disabled` en Windows PowerShell 5.1 | `ExecutionPolicy` restrictiva por defecto | Ejecutar solo para la sesión actual: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` |
| Error de conexión a SQL Server Express en puerto `1433` | TCP/IP deshabilitado o puerto dinámico en `SQLEXPRESS` | Abrir **SQL Server Configuration Manager** → *Protocols for SQLEXPRESS* → habilitar **TCP/IP**, fijar `TCP Port = 1433` en *IPAll* y reiniciar el servicio `MSSQL$SQLEXPRESS` |
| IIS devuelve `502.3 Bad Gateway` o `404` con `web.config` | Falta módulo **URL Rewrite 2.1** o **ARR 3.0** con proxy deshabilitado | Instalar URL Rewrite + ARR; en IIS Manager a nivel servidor → **Application Request Routing Cache** → *Server Proxy Settings* → marcar **Enable proxy** y confirmar que Node.js escucha en `127.0.0.1:3001` / `3002` |
| Snort falla al abrir la interfaz o no captura tráfico | Nombre de interfaz incorrecto o falta modo promiscuo en el hipervisor | Confirmar interfaz con `ip -br link`, actualizar `MONITOR_INTERFACE` en `.env`, activar *Promiscuous Mode: Allow All* en el adaptador de red de `RED-SOC-01` y verificar capacidades `NET_ADMIN`/`NET_RAW` en `docker-compose.yml` |
