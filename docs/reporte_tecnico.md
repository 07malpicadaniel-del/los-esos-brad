# Aegis Clinical SOC

**Arquitectura Defensiva, Respuesta a Incidentes y Cumplimiento Clínico — LSTI2318**

**Proyecto final · Noviembre de 2026**

**Integrantes** Daniel García Malpica Benítez y Erick Yahir Meza Hernández

**Estado** Entorno ajustado a operación **100% local y aislada (air-gapped)** sin suscripción cloud activa ni Azure Arc. Las pruebas en máquinas virtuales corresponden a los dos arquitectos. [Repositorio técnico del proyecto](https://github.com/07malpicadaniel-del/los-esos-brad)

## 1. Análisis

### 1.1 Operación y activos críticos

El caso representa una clínica que consulta expedientes desde una API en IIS. Perder la disponibilidad de AD puede impedir que el personal acceda al sistema aunque los datos permanezcan íntegros. Una autorización incorrecta en la API, en cambio, puede revelar el expediente de otro paciente aun si la conexión usa HTTPS. Todos los expedientes y usuarios del ejercicio son ficticios.

| Activo | Función en el diseño | Riesgo |
| --- | --- | --- |
| DC-CLINIC-01 | Windows Server 2019 y AD DS para el dominio `clinica.local` | Crítico por identidad, privilegios, SYSVOL y GPO |
| API-HISTORIALES | API REST en IIS (Reverse Proxy / ARR) para consultar `/api/pacientes` | Crítico por confidencialidad y autorización de expedientes |
| DB-PACIENTES | SQL Server 2019 Express local como almacén de usuarios y expedientes | Crítico por integridad y disponibilidad |
| WS-LEGACY-01 | Equipo legado de recepción unido al dominio del ejercicio | Alto por exposición de protocolos heredados |
| RED-SOC-01 | Estación Linux de observación de red y revisión de pruebas | Alto por acceso a telemetría del laboratorio |

### 1.2 Modelo de amenaza

APT29 (G0016) sirve como referencia de actor. La selección de técnicas es una hipótesis didáctica del equipo. La atribución de un incidente real requeriría indicios independientes. [Ficha del grupo en MITRE ATT&CK](https://attack.mitre.org/groups/G0016/)

| Etapa considerada | Técnica ATT&CK | Pregunta defensiva del ejercicio |
| --- | --- | --- |
| Acceso inicial | T1190 | ¿La aplicación impide que entradas no válidas o usuarios sin permiso accedan a expedientes? |
| Movimiento lateral | T1210 | ¿Se puede distinguir un equipo legado expuesto de un Server 2019 protegido y comprobar el alcance de TCP/445? |
| Recopilación y exfiltración | T1005 y T1041 | ¿Se pueden correlacionar una consulta no autorizada y una posible salida de datos ficticios? |
| Impacto | T1486 | ¿Se detecta un cambio en archivos de prueba mediante `Test-CanaryTrigger.ps1` y se puede volver a una copia íntegra? |

### 1.3 Brechas iniciales por contrastar

El escenario parte de cuatro supuestos: autenticación y autorización insuficientes en la API heredada (`v1-baseline`), construcción insegura de consultas, baja visibilidad de host/red y dependencia de contención manual. Para convertir un supuesto en hallazgo, registrar activo, condición observada y evidencia. **Línea base observada** `[PENDIENTE_EVIDENCIA_LAB]`.

## 2. Diseño

### 2.1 Topología 100% local y aislada (air-gapped)

```text
Red virtual aislada 192.168.56.0/24 (100% local, sin conectividad cloud ni Azure Arc)
  ├── DC-CLINIC-01     AD DS · IIS · SQL Server 2019 Express · Firewall · Auditar-Politicas.ps1 · agente Veeam local
  ├── WS-LEGACY-01     estación legada del dominio de prueba
  └── RED-SOC-01       interfaz de monitoreo en puerto espejo/TAP y cliente de pruebas QA
```

Los roles de dominio, API y base de datos comparten una VM por diseño del laboratorio. El aislamiento de esa VM afectaría a los tres servicios. Verificar con el hipervisor que el sensor recibe una copia del tráfico entre máquinas. La inspección de HTTPS requiere telemetría de aplicación o visibilidad autorizada después de la terminación TLS para observar la ruta y la consulta. Durante todo el ejercicio se mantiene la red 100% aislada sin dependencia de cuentas ni créditos cloud.

Windows Server 2019 admite TLS 1.2 en Schannel. La línea base desactiva los protocolos de servidor anteriores y conserva la configuración del cliente. La revisión de MS17-010 distingue el estado de parches y SMBv1 del DC del estado del nodo legado. Nadie debe habilitar SMBv1 en el DC para obtener una captura. **Topología y estado comprobados** `[PENDIENTE_EVIDENCIA_LAB]`. [Protocolos Schannel](https://learn.microsoft.com/en-us/windows/win32/secauthn/protocols-in-tls-ssl--schannel-ssp-)

### 2.2 Controles técnicos e IaC

| Familia de control | Diseño y criterio de aceptación | Entrega |
| --- | --- | --- |
| Autenticación y autorización | En `v2-hardened`, JWT con duración de 15 min, validación de firma, expiración, rol y titular (`owner_user_id`). Comprobar con dos identidades que sólo se accede al expediente permitido. | Fase 2 |
| Transporte y aplicación | TLS 1.2 en IIS, certificado válido, contraseñas con `bcryptjs` y consultas SQL con parámetros enlazados. Verificar por separado negociación TLS, acceso, almacenamiento de credenciales y tratamiento literal de entradas. | Base Schannel en Fase 1 · Aplicación en Fase 2 |
| Firewall de host | Permitir HTTPS desde la subred clínica y restringir SMB TCP/445 a los clientes aprobados preservando acceso a `SYSVOL`. Contrastar un cliente admitido y otro bloqueado. | Fase 1 |
| Monitoreo y detección | Arquitectura dual de defensa en profundidad: **Snort IDS** en capa de red (`SID 1000001`–`1000005`: SMBv1/MS17-010, HTTP legado y ráfagas anómalas TCP/443) + **Sensor L7 Post-TLS** en `v2-hardened` (`logs/v2_security_events.jsonl` para SQLi e IDOR tras terminación TLS) → ingesta unificada vía **Filebeat/ELK** y correlación con auditoría de host. | Auditoría en Fase 1 · Sensor dual en Fases 3 y 5.1 |
| Infraestructura y cumplimiento local | Mantener el estado del servidor con `Harden-Server2019.ps1`, auditar localmente ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 con `iac/compliance-local/Auditar-Politicas.ps1`, y validar offline el diseño declarativo *Policy-as-Code* de `iac/azure-policy/` mediante `terraform test` (mock provider). | Fase 1 (ajustada a 100% local) |

### 2.3 Respuesta y recuperación previstas

El sensor o el archivo señuelo activado por el harness inocuo `Test-CanaryTrigger.ps1` (que únicamente escribe o renombra archivos dummy de texto dentro de `C:\Clinica\Expedientes_Test`) dará origen a la investigación. Durante el simulacro autorizado, `Playbook-Contencion.ps1` ejecuta aislamiento NIC (`Disable-NetAdapter`), bloqueo Firewall Inbound/Outbound, revocación de cuentas AD (`Disable-ADAccount`), **restablecimiento criptográfico CSPRNG de 24 caracteres** para cuentas privilegiadas (`Set-ADAccountPassword -Reset` + `ChangePasswordAtLogon` sin registrar contraseñas en texto plano), invalidación activa de sesiones (`quser`/`logoff`, `klist purge`) y rotación de `JWT_SECRET`/`TOKEN_VERSION` en `v2-hardened`, además de documentar la doble rotación de `krbtgt`. Antes de modificar cualquier expediente de prueba, conservar un punto de restauración limpio y un manifiesto SHA-256 fuera del directorio de prueba. La recuperación requiere contrastar el conjunto restaurado con el original y registrar diferencias, archivos faltantes y archivos adicionales.

## 3. Implementación (Fase 1 local y preparación de fases siguientes)

| Componente | Entrega para revisión | Comprobación en la infraestructura |
| --- | --- | --- |
| Línea base de servidor | `iac/windows-dsc/Harden-Server2019.ps1`: script idempotente con reglas identificables, registro en consola y `hardening.log`, auditoría, Schannel y `C:\Clinica\Expedientes_Test`. | Repetición con las mismas entradas, lectura de política efectiva y pruebas independientes de red y TLS. `[PENDIENTE_EVIDENCIA_LAB]` |
| Auditoría local de cumplimiento | `iac/compliance-local/Auditar-Politicas.ps1`: evalúa SMBv1, Firewall/TCP 445 (`SYSVOL`), Schannel TLS 1.2+, auditoría avanzada, directorio de prueba y política de contraseñas AD (`SKIPPED` fuera de DC), exportando JSON/CSV. | Pruebas unitarias locales en PowerShell 7 + ejecución inicial y post-hardening en VM Windows Server 2019. `[PENDIENTE_EVIDENCIA_LAB]` |
| Policy-as-Code offline | `iac/azure-policy/`: definición declarativa de iniciativas ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 en modo `DoNotEnforce`, validada offline con `terraform test` (`mock_provider "azurerm"`). | `terraform fmt -check` y `terraform test` ejecutados localmente sin credenciales cloud. |
| Aplicación y BD local | `api-clinica/`: esquema SQL Server 2019 Express (`schema_seed.sql`), comparativa `v1-baseline` vs. `v2-hardened`, `docker-compose.dev.yml` y colección Postman QA (`clinica_api_tests.json`). | Pruebas automatizadas locales y validación en IIS/VM (Fase 2). `[PENDIENTE_EVIDENCIA_LAB]` |
| SOC, respuesta y respaldos | `soc-defensa/` y `presentacion/`: reservados para Fase 3 y Fase 4. | Revisión en sus fases respectivas. `[PENDIENTE_EVIDENCIA_LAB]` |

La guía de revisión de Windows está en el [README del proyecto](../README.md) y la guía de validación offline *Policy-as-Code* en el [README de Policy-as-Code](../iac/azure-policy/README.md).

## 4. Pruebas, simulacro y catálogo exacto de 14 evidencias

La siguiente tabla coincide **1:1** con el checklist de [README.md](../README.md) y las referencias de [matriz_cumplimiento.csv](matriz_cumplimiento.csv). El resultado debe describir lo observado, incluso cuando difiera del criterio esperado.

| # | Archivo de evidencia | Prueba y criterio de revisión | Resultado |
| --- | --- | --- | --- |
| 01 | `evidencias/01_topologia_aislada.png` | Red virtual `192.168.56.0/24`, VMs, subred y aislamiento 100% local durante el ejercicio. | [PENDIENTE_EVIDENCIA_LAB] |
| 02 | `evidencias/02_linea_base_windows.png` | Reglas efectivas de firewall, SMB permitido y bloqueado, auditoría, Schannel TLS 1.2 y segunda ejecución idempotente. | [PENDIENTE_EVIDENCIA_LAB] |
| 03 | `evidencias/03_burp_sqli_idor_v1.png` | Observaciones autorizadas de la revisión de acceso y consultas de `v1-baseline` con registros ficticios. | [PENDIENTE_EVIDENCIA_LAB] |
| 04 | `evidencias/04_postman_jwt_v2.png` | Estado HTTP `401` sin token, login con emisión de JWT y `200 OK` sobre un expediente permitido en `v2-hardened`. | [PENDIENTE_EVIDENCIA_LAB] |
| 05 | `evidencias/05_burp_retest_v2.png` | Denegación `403 Forbidden` a un expediente ajeno y comprobación de consulta parametrizada en `v2-hardened`. | [PENDIENTE_EVIDENCIA_LAB] |
| 06 | `evidencias/06_estado_smb.png` | Inventario de versión, estado de SMBv1 y parches de ambos servidores. | [PENDIENTE_EVIDENCIA_LAB] |
| 07 | `evidencias/07_alerta_soc.png` | Alerta del sensor con regla, origen y hora correlacionables con el registro de host. | [PENDIENTE_EVIDENCIA_LAB] |
| 08 | `evidencias/08_respaldo_baseline.png` | Respaldo local anterior a la prueba y manifiesto SHA-256 del mismo conjunto de archivos. | [PENDIENTE_EVIDENCIA_LAB] |
| 09 | `evidencias/09_senuelo_deteccion.png` | Ejecución del harness inocuo `Test-CanaryTrigger.ps1` sobre el archivo señuelo, hora del evento y primera alerta. | [PENDIENTE_EVIDENCIA_LAB] |
| 10 | `evidencias/10_contencion_red.png` | Estado del adaptador y reglas locales de contención de entrada y salida. | [PENDIENTE_EVIDENCIA_LAB] |
| 11 | `evidencias/11_contencion_ad.png` | Estado de las cuentas de prueba de AD y registro de respuesta con marcas de tiempo. | [PENDIENTE_EVIDENCIA_LAB] |
| 12 | `evidencias/12_restauracion_integridad.png` | Restauración Veeam local, comparación SHA-256 y detalle de ausentes, extras o alterados. | [PENDIENTE_EVIDENCIA_LAB] |
| 13 | `evidencias/13_auditoria_local_inicial.png` | Ejecución inicial de `Auditar-Politicas.ps1` (porcentaje local ISO 27001 / NIST SP 800-53) y validación offline `terraform test` (mock provider). | [PENDIENTE_EVIDENCIA_LAB] |
| 14 | `evidencias/14_auditoria_local_post_hardening.png` | Reevaluación local con `Auditar-Politicas.ps1` tras aplicar `Harden-Server2019.ps1` y remediaciones en el mismo host. | [PENDIENTE_EVIDENCIA_LAB] |

## 5. Cumplimiento

La matriz vincula cada medida con controles del anexo A de ISO/IEC 27001:2022, NIST SP 800-53 Rev. 5, salvaguardas HIPAA y artículos de la LFPDPPP. Son correspondencias propuestas por el equipo. Los arquitectos deben evaluar suficiencia y aplicabilidad según el tratamiento de datos, la jurisdicción y los controles organizativos. HIPAA se usa como referencia académica. La aplicabilidad jurídica depende, entre otros factores, de si la organización es una entidad cubierta o un asociado de negocios. [Matriz de controles](matriz_cumplimiento.csv) · [HHS](https://www.hhs.gov/hipaa/for-professionals/security/laws-regulations/index.html)

> **Nota normativa ISO/IEC 27001:** La edición vigente oficial publicada por ISO es **ISO/IEC 27001:2022 (Edición 3, octubre 2022) con Enmienda 1:2024 (febrero 2024)**. La referencia `"ISO 27001:2025"` del enunciado del escenario se mapea técnicamente contra dicha edición oficial vigente (a confirmar con el docente).

En México, el artículo 18 exige medidas de seguridad adecuadas al riesgo. El artículo 19 requiere informar inmediatamente a las personas titulares cuando una vulneración afecte significativamente sus derechos patrimoniales o morales. El artículo 20 trata la confidencialidad. Un registro de contención puede apoyar la evaluación del incidente. La notificación, si procede, exige una actuación adicional del responsable. [LFPDPPP vigente](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)

| Medición de cumplimiento local y Policy-as-Code | Inicial (13) | Post-hardening (14) |
| --- | --- | --- |
| Host evaluado, fecha/hora y salida de `terraform test` (offline) | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Controles `PASS`, `FAIL`, `SKIPPED` y porcentaje de cumplimiento (`Auditar-Politicas.ps1`) | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Hallazgos, remediaciones aplicadas y riesgos abiertos | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |

## 6. Innovación propuesta con MITRE D3FEND

El diseño reserva un archivo señuelo (D3-DF) en `C:\Clinica\Expedientes_Test\`. El harness inocuo `Test-CanaryTrigger.ps1` (que únicamente escribe o renombra archivos dummy de texto dentro de esa carpeta) permitirá evaluar si el watcher y el señuelo anticipan la detección respecto al procedimiento manual. La evidencia debe identificar qué operación observó el sensor. [MITRE D3FEND · Decoy File](https://d3fend.mitre.org/technique/d3f:DecoyFile/)

Comparar ambas estrategias con el mismo conjunto de prueba y relojes sincronizados. Medir detección desde el evento inicial hasta la primera alerta (`EventDetectLatencyMs` / MTTD) y contención desde esa alerta hasta confirmar el aislamiento (`ContainmentDurationMs` / MTTR). Informar por separado el tiempo de recuperación del servicio. Calcular medias sólo cuando haya varias corridas comparables.

> **Transparencia de métricas:** En las pruebas automatizadas locales (`Honeytoken-D3FEND.Tests.ps1`, **Benchmark de Pruebas Automatizadas en Sandbox**), los tres eventos (`Changed`, `Renamed` y `Deleted`) completaron detección y contención en **`< 300 ms`** (`EventDetectLatencyMs` ≈ `13–14 ms`, `ContainmentDurationMs` ≈ `64–86 ms`). Los valores oficiales de infraestructura en la VM Windows Server 2019 se mantienen explícitamente como `[PENDIENTE_EVIDENCIA_LAB]`.

| Medida | Respuesta manual | Respuesta al señuelo |
| --- | --- | --- |
| Latencia de detección y de contención (ms) | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Archivos de prueba afectados / total | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Tiempo de recuperación y disponibilidad del servicio | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |

## 7. Fuentes normativas y técnicas

- [ISO/IEC 27001:2022](https://www.iso.org/standard/27001)
- [NIST SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final)
- [HIPAA Security Rule, 45 CFR parte 164, subparte C](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-C)
- [LFPDPPP, texto vigente de la Cámara de Diputados](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)
- [Microsoft · Catálogo de iniciativas integradas](https://learn.microsoft.com/en-us/azure/governance/policy/samples/built-in-initiatives)
