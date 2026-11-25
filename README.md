# Defensa de expedientes clínicos en Windows Server 2019

Laboratorio de LSTI2318. Los arquitectos revisan el código y ejecutan las pruebas en máquinas virtuales con datos ficticios. **Fase 1 en revisión.** La infraestructura como código está preparada para aplicar y contrastar una línea base local y dos asignaciones de Azure Policy.

| Ruta | Contenido |
| --- | --- |
| [Informe técnico](docs/reporte_tecnico.md) | Activos, amenazas, diseño y resultados por completar |
| [Matriz de cumplimiento](docs/matriz_cumplimiento.csv) | Controles, referencias de cuatro marcos y evidencia prevista |
| [Línea base Windows](iac/windows-dsc/Harden-Server2019.ps1) | Firewall de host, auditoría avanzada, Schannel y carpeta de pruebas |
| [Azure Policy](iac/azure-policy/README.md) | Alcance, permisos, validación y lectura del plan |
| `api-clinica/`, `soc-defensa/`, `presentacion/` | Directorios reservados para las fases siguientes |

## Revisión de Windows

Desde la consola de la VM **Windows Server 2019**, en Windows PowerShell 5.1 de 64 bits con privilegios de administrador, tomar un punto de recuperación del laboratorio. Identificar los clientes y pares de dominio que necesitan SMB para SYSVOL, NETLOGON o replicación. Incluir sus IPv4 de `192.168.56.0/24` en la lista aprobada. Una omisión puede interrumpir el inicio de sesión o la aplicación de GPO. Mantener acceso por consola del hipervisor.

```powershell
$clientes = (Read-Host 'IPv4 aprobadas para SMB, separadas por comas') -split ',' | ForEach-Object { $_.Trim() }
.\iac\windows-dsc\Harden-Server2019.ps1 -SmbAllowedIPv4 $clientes
Get-Content -LiteralPath 'C:\Clinica\Logs\hardening.log' -Tail 20
```

El script habilita los tres perfiles del firewall con bloqueo entrante predeterminado, permite TCP/443 desde la subred de pruebas y restringe TCP/445 a los clientes IPv4 indicados. Bloquea el resto de IPv4 y todo SMB entrante por IPv6. Conserva las reglas de otros servicios, incluidos los roles de dominio. El permiso para HTTPS por sí solo no crea un enlace ni instala un certificado IIS. HTTP/80 queda sin una regla nueva.

Para aceptar la configuración, aplicarla dos veces con los mismos parámetros. Comparar los filtros y las subcategorías de auditoría tras actualizar la directiva del dominio. En clientes distintos, comprobar que el autorizado conserva SMB y acceso a SYSVOL y que el no autorizado recibe un fallo TCP/445. En el DC comprobar que existe la carpeta de pruebas y que el log conserva ambas ejecuciones del script. Revisar también las excepciones IPsec de la GPO que puedan tener prioridad sobre bloqueos locales. La prueba de conexión TCP comprueba el firewall, mientras que el acceso al recurso también comprueba autenticación y permisos.

```powershell
Get-NetFirewallRule -PolicyStore ActiveStore -Name 'Clinica-Lab-*' | Get-NetFirewallAddressFilter
auditpol /get '/subcategory:{0cce9215-69ae-11d9-bed3-505054503030}' /r
auditpol /get '/subcategory:{0cce923f-69ae-11d9-bed3-505054503030}' /r
Test-Path 'C:\Clinica\Expedientes_Test'
# En cada cliente de prueba, con el DNS de laboratorio configurado
Test-NetConnection 'DC-CLINIC-01.clinica.local' -Port 445
```

Coordinar el reinicio de la VM tras cambios en Schannel. Cuando IIS tenga un enlace HTTPS y un certificado de confianza, comprobar desde el cliente que el nombre coincide con el certificado y que se negocia TLS 1.2. Repetir con un cliente de prueba capaz de ofrecer exclusivamente TLS 1.1 y revisar el rechazo del servidor. Conservar las salidas reales. [Compatibilidad de Schannel por sistema operativo](https://learn.microsoft.com/en-us/windows/win32/secauthn/protocols-in-tls-ssl--schannel-ssp-)

## Checklist de las 14 evidencias

Guardar en `evidencias/` las capturas obtenidas por los arquitectos. Cada registro debe indicar VM o ámbito, fecha, condición de prueba y resultado observado. Ocultar tokens, claves, credenciales e identificadores personales. Los nombres 03, 04 y 05 provienen del borrador. Los demás concretan el índice para revisión.

- [ ] `01_topologia_aislada.png` — red virtual, VMs, subred y aislamiento de rutas durante el ejercicio.
- [ ] `02_linea_base_windows.png` — reglas efectivas, SMB permitido y bloqueado, auditoría, Schannel y segunda ejecución.
- [ ] `03_burp_sqli_idor_v1.png` — observaciones autorizadas de la revisión de acceso y consultas de v1 con registros ficticios.
- [ ] `04_postman_jwt_v2.png` — estado HTTP sin token y con sesión válida sobre un expediente permitido.
- [ ] `05_burp_retest_v2.png` — denegación de acceso a un expediente ajeno y comprobación de la consulta parametrizada.
- [ ] `06_estado_smb.png` — inventario de versión, estado de SMBv1 y parches de ambos servidores.
- [ ] `07_alerta_soc.png` — alerta del sensor con regla, origen y hora correlacionables con el registro de host.
- [ ] `08_respaldo_baseline.png` — respaldo anterior a la prueba y manifiesto SHA-256 del mismo conjunto de archivos.
- [ ] `09_senuelo_deteccion.png` — cambio de prueba en el archivo señuelo, hora del evento y primera alerta.
- [ ] `10_contencion_red.png` — estado del adaptador y reglas de contención de entrada y salida.
- [ ] `11_contencion_ad.png` — estado de las cuentas de prueba y registro de respuesta con marcas de tiempo.
- [ ] `12_restauracion_integridad.png` — restauración Veeam, comparación SHA-256 y detalle de ausentes, extras o alterados.
- [ ] `13_azure_evaluacion_inicial.png` — iniciativas, ámbito, recursos aplicables, fecha y hallazgos iniciales.
- [ ] `14_azure_reevaluacion.png` — mismo ámbito después de remediar, medidas aplicadas y hallazgos pendientes.

Estado de las 14 evidencias: `[PENDIENTE_EVIDENCIA_LAB]`. Los números identifican capturas. El respaldo 08 debe preceder a cualquier prueba que modifique archivos. Las pruebas funcionales y de incidente corresponden a las fases posteriores.
