# Aegis Clinical SOC

**Arquitectura Defensiva, Respuesta a Incidentes y Cumplimiento Clínico — LSTI2318**

Laboratorio académico ejecutado en un entorno **100% local y aislado (air-gapped)** sobre la red `192.168.56.0/24` (sin Azure Arc ni suscripción cloud activa). Los arquitectos revisan el código y ejecutan las pruebas en máquinas virtuales con datos ficticios.

| Ruta | Contenido |
| --- | --- |
| [Informe técnico](docs/reporte_tecnico.md) | Activos, amenazas, diseño 100% local y resultados por completar |
| [Matriz de cumplimiento](docs/matriz_cumplimiento.csv) | Controles, referencias de cuatro marcos y evidencias 01–14 |
| [Línea base Windows](iac/windows-dsc/Harden-Server2019.ps1) | Firewall de host, auditoría avanzada, Schannel y carpeta de pruebas |
| [Auditoría local de políticas](iac/compliance-local/Auditar-Politicas.ps1) | Evaluación local ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 con reporte JSON/CSV |
| [Policy-as-Code offline](iac/azure-policy/README.md) | Definición declarativa ISO 27001 / NIST SP 800-53 validada offline con `terraform test` |
| `api-clinica/` | Base de datos local SQL Server 2019 Express, `v1-baseline`, `v2-hardened` y QA Postman (Fase 2) |
| `soc-defensa/`, `presentacion/`, `scripts/` | Sensor Snort/ELK, playbooks, MITRE D3FEND, slides Marp y verificador de entregables (Fases 3–4) |
| `web-ui/` | Interfaz web estática de exhibición y presentación ejecutiva sincronizada con el repositorio (Fase 5) |

## Revisión de Windows (100% local)

Desde la consola de la VM **Windows Server 2019**, en Windows PowerShell 5.1 de 64 bits con privilegios de administrador, tomar un punto de recuperación del laboratorio. Identificar los clientes y pares de dominio que necesitan SMB para `SYSVOL`, `NETLOGON` o replicación. Incluir sus IPv4 de `192.168.56.0/24` en la lista aprobada. Una omisión puede interrumpir el inicio de sesión o la aplicación de GPO. Mantener acceso por consola del hipervisor.

```powershell
# 1. Auditoría inicial de cumplimiento local (evidencia 13)
.\iac\compliance-local\Auditar-Politicas.ps1 -OutputPath 'C:\Clinica\Logs\auditoria_inicial'

# 2. Aplicación de línea base idempotente
$clientes = (Read-Host 'IPv4 aprobadas para SMB, separadas por comas') -split ',' | ForEach-Object { $_.Trim() }
.\iac\windows-dsc\Harden-Server2019.ps1 -SmbAllowedIPv4 $clientes
Get-Content -LiteralPath 'C:\Clinica\Logs\hardening.log' -Tail 20

# 3. Reevaluación de cumplimiento local post-hardening (evidencia 14)
.\iac\compliance-local\Auditar-Politicas.ps1 -OutputPath 'C:\Clinica\Logs\auditoria_post_hardening'
```

El script `Harden-Server2019.ps1` habilita los tres perfiles del firewall con bloqueo entrante predeterminado, permite TCP/443 desde la subred de pruebas y restringe TCP/445 a los clientes IPv4 indicados. Bloquea el resto de IPv4 y todo SMB entrante por IPv6. Conserva las reglas de otros servicios, incluidos los roles de dominio. El permiso para HTTPS por sí solo no crea un enlace ni instala un certificado IIS. HTTP/80 queda sin una regla nueva.

Para aceptar la configuración, aplicarla dos veces con los mismos parámetros. Comparar los filtros y las subcategorías de auditoría tras actualizar la directiva del dominio. En clientes distintos, comprobar que el autorizado conserva SMB y acceso a `SYSVOL` y que el no autorizado recibe un fallo TCP/445. En el DC comprobar que existe `C:\Clinica\Expedientes_Test` y que el log conserva ambas ejecuciones del script.

```powershell
Get-NetFirewallRule -PolicyStore ActiveStore -Name 'Clinica-Lab-*' | Get-NetFirewallAddressFilter
auditpol /get '/subcategory:{0cce9215-69ae-11d9-bed3-505054503030}' /r
auditpol /get '/subcategory:{0cce923f-69ae-11d9-bed3-505054503030}' /r
Test-Path 'C:\Clinica\Expedientes_Test'
# En cada cliente de prueba, con el DNS de laboratorio configurado
Test-NetConnection 'DC-CLINIC-01.clinica.local' -Port 445
```

Coordinar el reinicio de la VM tras cambios en Schannel. Cuando IIS tenga un enlace HTTPS y un certificado de confianza, comprobar desde el cliente que el nombre coincide con el certificado y que se negocia TLS 1.2. Repetir con un cliente de prueba capaz de ofrecer exclusivamente TLS 1.1 y revisar el rechazo del servidor. Conservar las salidas reales. [Compatibilidad de Schannel por sistema operativo](https://learn.microsoft.com/en-us/windows/win32/secauthn/protocols-in-tls-ssl--schannel-ssp-)

## Validación Policy-as-Code offline (`iac/azure-policy/`)

Sin requerir cuentas ni créditos cloud, el módulo declarativo de iniciativas ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 se valida offline mediante `terraform test` con `mock_provider "azurerm"`:

```bash
cd iac/azure-policy
terraform fmt -check
terraform test
```

## Checklist de las 14 evidencias

Guardar en `evidencias/` las capturas obtenidas por los arquitectos. Cada registro debe indicar VM o ámbito, fecha, condición de prueba y resultado observado. Ocultar tokens, claves, credenciales e identificadores personales. Esta lista coincide 1:1 con [docs/reporte_tecnico.md](docs/reporte_tecnico.md) y [docs/matriz_cumplimiento.csv](docs/matriz_cumplimiento.csv).

- [ ] `evidencias/01_topologia_aislada.png` — red virtual `192.168.56.0/24`, VMs, subred y aislamiento 100% local durante el ejercicio.
- [ ] `evidencias/02_linea_base_windows.png` — reglas efectivas de firewall, SMB permitido y bloqueado, auditoría, Schannel TLS 1.2 y segunda ejecución idempotente.
- [ ] `evidencias/03_burp_sqli_idor_v1.png` — observaciones autorizadas de la revisión de acceso y consultas de `v1-baseline` con registros ficticios.
- [ ] `evidencias/04_postman_jwt_v2.png` — estado HTTP `401` sin token, login con emisión de JWT y `200 OK` sobre un expediente permitido en `v2-hardened`.
- [ ] `evidencias/05_burp_retest_v2.png` — denegación `403 Forbidden` a un expediente ajeno y comprobación de consulta parametrizada en `v2-hardened`.
- [ ] `evidencias/06_estado_smb.png` — inventario de versión, estado de SMBv1 y parches de ambos servidores.
- [ ] `evidencias/07_alerta_soc.png` — alerta del sensor con regla, origen y hora correlacionables con el registro de host.
- [ ] `evidencias/08_respaldo_baseline.png` — respaldo local anterior a la prueba y manifiesto SHA-256 del mismo conjunto de archivos.
- [ ] `evidencias/09_senuelo_deteccion.png` — ejecución del harness inocuo `Test-CanaryTrigger.ps1` sobre el archivo señuelo, hora del evento y primera alerta.
- [ ] `evidencias/10_contencion_red.png` — estado del adaptador y reglas locales de contención de entrada y salida.
- [ ] `evidencias/11_contencion_ad.png` — estado de las cuentas de prueba de AD y registro de respuesta con marcas de tiempo.
- [ ] `evidencias/12_restauracion_integridad.png` — restauración Veeam local, comparación SHA-256 y detalle de ausentes, extras o alterados.
- [ ] `evidencias/13_auditoria_local_inicial.png` — ejecución inicial de `Auditar-Politicas.ps1` (porcentaje local ISO 27001 / NIST SP 800-53) y validación offline `terraform test` (mock provider).
- [ ] `evidencias/14_auditoria_local_post_hardening.png` — reevaluación local con `Auditar-Politicas.ps1` tras aplicar `Harden-Server2019.ps1` y remediaciones en el mismo host.

Estado de las 14 evidencias: `[PENDIENTE_EVIDENCIA_LAB]`. El respaldo `08_respaldo_baseline.png` debe preceder a cualquier prueba que modifique archivos en `C:\Clinica\Expedientes_Test`.

## Interfaz Web de Exhibición (`web-ui/`)

Aplicación estática 100% local (React + TypeScript + Vite + Tailwind CSS v4) que sincroniza automáticamente `docs/matriz_cumplimiento.csv`, `evidencias/`, `snort/local.rules`, `Auditar-Politicas.ps1` y `presentacion/slides_ejecutivas.md`:

```bash
cd web-ui
npm install
npm run dev    # Servidor local en http://127.0.0.1:5173 (ejecuta predev sync)
npm run build  # Compilación TypeScript + bundle estático en web-ui/dist/
```
