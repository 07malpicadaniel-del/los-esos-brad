---
marp: true
theme: default
paginate: true
backgroundColor: #0f172a
color: #f8fafc
style: |
  section {
    font-family: 'Segoe UI', 'Inter', system-ui, sans-serif;
    padding: 44px 56px;
  }
  h1, h2 {
    color: #38bdf8;
    letter-spacing: -0.02em;
  }
  strong {
    color: #7dd3fc;
  }
  table {
    font-size: 0.76em;
    border-collapse: collapse;
    width: 100%;
  }
  th {
    background-color: #1e293b;
    color: #38bdf8;
  }
  td, th {
    border: 1px solid #334155;
    padding: 7px 10px;
  }
  code {
    background-color: #1e293b;
    color: #e2e8f0;
    padding: 2px 6px;
    border-radius: 4px;
  }
  .evidencia {
    font-size: 0.72em;
    color: #94a3b8;
    margin-top: 12px;
  }
---

# Aegis Clinical SOC
### Arquitectura Defensiva, Respuesta a Incidentes y Cumplimiento Clínico — LSTI2318

- **Contexto:** Clínica ficticia con AD DS, IIS + API REST y SQL Server 2019 Express en red aislada `192.168.56.0/24`
- **Activos críticos:** `DC-CLINIC-01` (identidad y datos), `API-HISTORIALES` (acceso clínico), `DB-PACIENTES` (expedientes)
- **Superficie de riesgo:** API heredada sin JWT/RBAC, exposición SMB/TLS y dependencia de contención manual
- **Integrantes:** Daniel García Malpica Benítez y Erick Yahir Meza Hernández · Entorno 100% local

<p class="evidencia">Evidencia de topología aislada: <a href="../evidencias/01_topologia_aislada.png">../evidencias/01_topologia_aislada.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 1:00)
- Presentador A (Negocio, Riesgo y Cumplimiento): Presenta Aegis Clinical SOC, por qué la disponibilidad de AD y la confidencialidad de expedientes son críticas para la continuidad del servicio y el alcance 100% local sin nube.
- Presentador B (Arquitectura, Controles y Demo Técnica): Señala la topología aislada 192.168.56.0/24 y los tres nodos principales (DC-CLINIC-01, WS-LEGACY-01, RED-SOC-01).
-->

---

## Perfil de Amenaza (APT29) e Impacto

| Etapa | Técnica MITRE ATT&CK | Riesgo en la clínica | Impacto regulatorio / operativo |
| --- | --- | --- | --- |
| Acceso inicial | **T1190** (Exploit Public-Facing App) | SQLi e IDOR en API heredada | Fuga de expedientes (LFPDPPP Arts. 18–20) |
| Movimiento lateral | **T1210** (Exploitation of Remote Services) | SMBv1 / TCP 445 sin segmentar | Compromiso del Domain Controller |
| Exfiltración | **T1005 / T1041** | Acceso masivo a registros clínicos | Pérdida de confidencialidad (HIPAA) |
| Impacto | **T1486** (Data Encrypted for Impact) | Alteración masiva de archivos | Paro operativo clínico |

<p class="evidencia">Evidencia de inventario SMBv1 y parches: <a href="../evidencias/06_estado_smb.png">../evidencias/06_estado_smb.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 2:00)
- Presentador A: Explica el impacto legal y de continuidad clínica (Arts. 18–20 LFPDPPP y referencia académica HIPAA) frente a un actor sofisticado tipo APT29.
- Presentador B: Conecta cada técnica ATT&CK con las brechas técnicas medidas en el laboratorio (API heredada y SMBv1).
-->

---

## Arquitectura Endurecida e Infraestructura como Código

- **Hardening Windows Server 2019 (`Harden-Server2019.ps1`):** Firewall activo en 3 perfiles, TCP/445 restringido preservando `SYSVOL`, SCHANNEL TLS 1.2+ y auditoría avanzada
- **Auditoría local (`Auditar-Politicas.ps1`):** Evaluación automatizada ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 con reportes JSON/CSV
- **Policy-as-Code offline (`iac/azure-policy/`):** Iniciativas parametrizables (`az policy set-definition list` en cloud) validadas sin nube con `terraform test` (`4 passed, 0 failed`)
- **Principio clave:** Idempotencia verificada en doble ejecución y compatibilidad dual PowerShell 5.1 / 7+

<p class="evidencia">Evidencia de línea base Windows: <a href="../evidencias/02_linea_base_windows.png">../evidencias/02_linea_base_windows.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 3:00)
- Presentador B: Explica cómo la línea base endurece host, red y cifrado de forma repetible sin romper SYSVOL ni replicación de dominio, y cómo Terraform se valida offline con mock provider y UUIDs parametrizables.
- Presentador A: Destaca la trazabilidad auditable de controles reproducibles para gobierno de TI.
-->

---

## Blindaje de la API REST (`v1-baseline` vs. `v2-hardened`)

| Control de Seguridad | `v1-baseline` (Heredada) | `v2-hardened` (Producción) |
| --- | --- | --- |
| Autenticación | Anónima (sin token) | `bcryptjs` + JWT `HS256` (`15m`, `sub`/`role`) → `401` |
| Autorización (IDOR) | Acceso libre por `:id` | Control RBAC / `owner_user_id` → `403 Forbidden` |
| Consultas SQL | Concatenación en `?q=` | Estrictamente parametrizadas (`mssql` / `sqlite`) |
| Visibilidad y transporte | HTTP sin `helmet` | IIS ARR HTTPS (`301`), `helmet`, rate limit + **Sensor L7 Post-TLS** |

<p class="evidencia">Evidencias QA: <a href="../evidencias/03_burp_sqli_idor_v1.png">03_burp_sqli_idor_v1.png</a> · <a href="../evidencias/04_postman_jwt_v2.png">04_postman_jwt_v2.png</a> · <a href="../evidencias/05_burp_retest_v2.png">05_burp_retest_v2.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 4:00)
- Presentador B: Muestra la comparativa antes/después verificada por la suite automatizada (8/8 pruebas en verde) y la colección Postman v2.1 sobre datos ficticios, incluyendo telemetría post-TLS.
- Presentador A: Resalta cómo cerrar IDOR y SQLi protege directamente los expedientes de terceros.
-->

---

## Simulacro — Fase 1: Detección Dual (Red + Post-TLS)

- **Sensor de Red Snort (`soc-defensa/snort-elk/`):** 5 firmas (`SID 1000001`–`1000005`) cubriendo HTTP legado (`v1`), enumeración IDOR, sonda SMBv1/MS17-010 (TCP 445) y **ráfagas anómalas TCP/443**
- **Sensor L7 Post-TLS (`v2-hardened/src/middleware/securityTelemetry.js`):** Inspecciona peticiones ya descifradas tras IIS/TLS y emite `logs/v2_security_events.jsonl` ante SQLi e intentos `401`/`403`
- **Correlación unificada (Filebeat → ELK opcional):** Ingesta simultánea de `alert_fast.log` (Snort), `v2_security_events.jsonl` (L7) y logs de respuesta del host

<p class="evidencia">Evidencia de alerta SOC: <a href="../evidencias/07_alerta_soc.png">../evidencias/07_alerta_soc.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 5:00)
- Presentador B: Explica cómo se resuelve la visibilidad sobre tráfico HTTPS cifrado combinando Snort en red (SMBv1/HTTP/anomalías 443) con un sensor L7 post-TLS dentro de v2-hardened hacia Filebeat/ELK.
- Presentador A: Enfatiza que la defensa en profundidad elimina puntos ciegos sin degradar el cifrado TLS 1.2+.
-->

---

## Innovación — Fase 2: Defensa Activa MITRE D3FEND (`D3-DF`)

- **Archivo señuelo (`Honeytoken-Watcher.ps1`):** `00_AAA_Pacientes_VIP.xlsx` vigilado en tiempo real ante **`Changed`**, **`Renamed`** (`OldFullPath -> FullPath`) y **`Deleted`** sin pérdida de eventos
- **Contención integral (`Playbook-Contencion.ps1`):**
  1. Aislamiento NIC (`Disable-NetAdapter`) + Firewall `Inbound`/`Outbound`
  2. Revocación AD (`Disable-ADAccount`) + **reset CSPRNG de 24 caracteres** (`Set-ADAccountPassword -Reset`, nunca en texto plano) + guía `krbtgt`
  3. Invalidación activa de sesiones (`quser`/`logoff`, `klist purge`) y rotación `JWT_SECRET`/`TOKEN_VERSION`
- **Benchmark de Pruebas Automatizadas (Sandbox):** `< 300 ms` en los 3 eventos (`Changed`/`Renamed`/`Deleted`) · **VM:** `[PENDIENTE_EVIDENCIA_LAB]`

<p class="evidencia">Evidencias: <a href="../evidencias/09_senuelo_deteccion.png">09_senuelo_deteccion.png</a> · <a href="../evidencias/10_contencion_red.png">10_contencion_red.png</a> · <a href="../evidencias/11_contencion_ad.png">11_contencion_ad.png</a></p>

<!--
Duración sugerida: 1:15 min (Acumulado: 6:15)
- Presentador B: Demuestra el flujo D3-DF validado en Changed, Renamed y Deleted, el reseteo real CSPRNG sin exposición de secretos y la invalidación de sesiones/JWT; aclara que < 300 ms es benchmark de sandbox y los valores de VM se registran en el laboratorio.
- Presentador A: Subraya el valor estratégico de neutralizar sesiones activas y credenciales en milisegundos.
-->

---

## Simulacro — Fase 3: Recuperación Validada (Veeam + SHA-256)

- **Respaldo previo limpio:** Copia local aislada mediante **Veeam Agent FREE** + manifiesto criptográfico (`Validar-Integridad.ps1 -CreateBaseline`)
- **Detección forense post-incidente:** `-Verify` clasifica cada archivo (`INTEGRO`, `MODIFICADO`, `FALTANTE`, `NO_REGISTRADO`) con código de salida `1` ante alteraciones
- **Restauración verificable:** Tras restaurar desde Veeam, `-Verify` confirma **100% `INTEGRO`** (exit code `0`) sobre expedientes y respaldo `.bak`
- **Resultado en VM:** `[PENDIENTE_EVIDENCIA_LAB]`

<p class="evidencia">Evidencias: <a href="../evidencias/08_respaldo_baseline.png">08_respaldo_baseline.png</a> · <a href="../evidencias/12_restauracion_integridad.png">12_restauracion_integridad.png</a></p>

<!--
Duración sugerida: 0:45 min (Acumulado: 7:00)
- Presentador B: Explica la validación criptográfica SHA-256 antes y después de la restauración con Veeam.
- Presentador A: Destaca que la prueba matemática de integridad da certeza para reanudar la operación clínica.
-->

---

## Cumplimiento Multi-Marco (Antes vs. Después)

| Marco Normativo | Controles Mapeados (`C01`–`C13`) | Evidencia Principal |
| --- | --- | --- |
| **ISO/IEC 27001:2022 (Ed. 3) + Amd 1:2024** | A.5.15/17/25–26/36, A.8.3/5/9/13/15–16/20–24/26–28 | `Auditar-Politicas.ps1` + `terraform test` |
| **NIST SP 800-53 Rev. 5** | AC-2/3/6, AU-2/6/12, CA-7, CM-2/6/7, CP-9/10, IA-2/5, IR-4, SC-7/8/13, SI-4/7/10 | Reportes JSON/CSV y logs forenses |
| **HIPAA Security Rule** *(ref.)* | §164.308 (admin), §164.312 (acceso, auditoría, integridad, transmisión) | Controles técnicos `v2` + Veeam |
| **LFPDPPP vigente (MX)** | Arts. 18 (medidas de seguridad), 19 (evaluación/notificación), 20 (confidencialidad) | Bitácora de contención y cifrado |

- **Nota ISO 27001:** La edición vigente oficial es **ISO/IEC 27001:2022 (Ed. 3, oct 2022) + Enmienda 1:2024 (feb 2024)**; la referencia `"ISO 27001:2025"` del escenario se mapea a dicha versión (a confirmar con el docente).
- **Cumplimiento local `DC-CLINIC-01`:** Inicial `[PENDIENTE_EVIDENCIA_LAB]` → Post-hardening `[PENDIENTE_EVIDENCIA_LAB]`

<p class="evidencia">Evidencias: <a href="../evidencias/13_auditoria_local_inicial.png">13_auditoria_local_inicial.png</a> · <a href="../evidencias/14_auditoria_local_post_hardening.png">14_auditoria_local_post_hardening.png</a></p>

<!--
Duración sugerida: 1:00 min (Acumulado: 8:00)
- Presentador A: Presenta la trazabilidad en matriz_cumplimiento.csv y aclara la vigencia oficial de ISO/IEC 27001:2022 (Ed. 3) + Amd 1:2024 frente a la referencia "ISO 27001:2025" del enunciado, además de HIPAA y LFPDPPP.
- Presentador B: Complementa indicando la validación offline de Policy-as-Code con Terraform y UUIDs parametrizables.
-->

---

## Comparativa: Respuesta Convencional vs. MITRE D3FEND

| Dimensión | Respuesta Convencional (Manual) | Defensa Activa (D3-DF + SOAR Ligero) |
| --- | --- | --- |
| **MTTD** (Detección) | Minutos / horas (revisión manual) | **13–14 ms** *(Benchmark Sandbox)* · VM: `[PENDIENTE_EVIDENCIA_LAB]` |
| **MTTR** (Contención) | Intervención manual secuencial | **64–86 ms** / **`< 300 ms`** total *(Benchmark Sandbox)* · VM: `[PENDIENTE_EVIDENCIA_LAB]` |
| **Radio de impacto** | Múltiples directorios y sesiones activas | Limitado al señuelo + cierre de sesiones/JWT |
| **Costo de licenciamiento** | Alto (SIEM/SOAR comercial cloud) | **\$0** (100% local: PowerShell, Snort, Veeam FREE, Node.js) |

**Conclusión ejecutiva:** **Aegis Clinical SOC** demuestra una arquitectura defensiva reproducible, 100% local y alineada a estándares (ATT&CK + D3FEND + ISO/IEC 27001:2022 + NIST SP 800-53 Rev. 5) con costo \$0 de licenciamiento.

<!--
Duración sugerida: 1:00 min (Acumulado: 9:00)
- Presentador A: Resume el retorno en reducción de riesgo, transparencia entre métricas de sandbox y VM, costo cero y alineación normativa para la clínica.
- Presentador B: Cierra destacando que toda la solución está automatizada, probada en regresión completa y lista para auditoría.
-->
