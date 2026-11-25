# Defensa integral, respuesta a incidentes y cumplimiento ante un escenario inspirado en APT29 en infraestructura clínica

**LSTI2318 · Proyecto final · Noviembre de 2026**

**Integrantes** Daniel García Malpica Benítez y [Nombre del compañero]

**Estado** Fase 1 preparada para revisión de arquitectura. Las pruebas de laboratorio corresponden a los dos arquitectos. [Repositorio del proyecto](https://github.com/07malpicadaniel-del/los-esos-brad)

## 1. Análisis

### 1.1 Operación y activos críticos

El caso representa una clínica que consulta expedientes desde una API en IIS. Perder la disponibilidad de AD puede impedir que el personal acceda al sistema aunque los datos permanezcan íntegros. Una autorización incorrecta en la API, en cambio, puede revelar el expediente de otro paciente aun si la conexión usa HTTPS. Todos los expedientes y usuarios del ejercicio serán ficticios.

| Activo | Función en el diseño | Riesgo |
| --- | --- | --- |
| DC-CLINIC-01 | Windows Server 2019 y AD DS para el dominio `clinica.local` | Crítico por identidad, privilegios, SYSVOL y GPO |
| API-HISTORIALES | API REST en IIS para consultar `/api/pacientes` | Crítico por confidencialidad y autorización de expedientes |
| DB-PACIENTES | SQL Server local como almacén de usuarios y expedientes | Crítico por integridad y disponibilidad |
| WS-LEGACY-01 | Equipo legado de recepción unido al dominio del ejercicio | Alto por exposición de protocolos heredados |
| RED-SOC-01 | Estación Linux de observación de red y revisión de pruebas | Alto por acceso a telemetría del laboratorio |

### 1.2 Modelo de amenaza

APT29 (G0016) sirve como referencia de actor. La selección de técnicas es una hipótesis didáctica del equipo. La atribución de un incidente real requeriría indicios independientes. [Ficha del grupo en MITRE ATT&CK](https://attack.mitre.org/groups/G0016/)

| Etapa considerada | Técnica ATT&CK | Pregunta defensiva del ejercicio |
| --- | --- | --- |
| Acceso inicial | T1190 | ¿La aplicación impide que entradas no válidas o usuarios sin permiso accedan a expedientes? |
| Movimiento lateral | T1210 | ¿Se puede distinguir un equipo legado expuesto de un Server 2019 protegido y comprobar el alcance de TCP/445? |
| Recopilación y exfiltración | T1005 y T1041 | ¿Se pueden correlacionar una consulta no autorizada y una posible salida de datos ficticios? |
| Impacto | T1486 | ¿Se detecta un cambio en archivos de prueba y se puede volver a una copia íntegra? |

### 1.3 Brechas iniciales por contrastar

El escenario parte de cuatro supuestos: autenticación y autorización insuficientes en la API inicial, construcción insegura de consultas, baja visibilidad de host/red y dependencia de contención manual. Para convertir un supuesto en hallazgo, registrar activo, condición observada y evidencia. **Línea base observada** `[PENDIENTE_EVIDENCIA_LAB]`.

## 2. Diseño

### 2.1 Topología y ventanas de conectividad

```text
Red virtual aislada 192.168.56.0/24
  ├── DC-CLINIC-01     AD DS · IIS · SQL local · Firewall · agente Veeam previsto
  ├── WS-LEGACY-01     estación legada del dominio de prueba
  └── RED-SOC-01       interfaz de monitoreo en puerto espejo/TAP y cliente de prueba
```

Los roles de dominio, API y base de datos comparten una VM por diseño del laboratorio. El aislamiento de esa VM afectaría a los tres servicios. Verificar con el hipervisor que el sensor recibe una copia del tráfico entre máquinas. La inspección de HTTPS requiere telemetría de aplicación o visibilidad autorizada después de la terminación TLS para observar la ruta y la consulta. Durante el ejercicio se conserva la red aislada. Azure Arc y Azure Policy se evalúan en otra ventana con conectividad de administración.

Windows Server 2019 admite TLS 1.2 en Schannel. La línea base desactiva los protocolos de servidor anteriores y conserva la configuración del cliente. La revisión de MS17-010 distingue el estado de parches y SMBv1 del DC del estado del nodo legado. Nadie debe habilitar SMBv1 en el DC para obtener una captura. **Topología y estado comprobados** `[PENDIENTE_EVIDENCIA_LAB]`. [Protocolos Schannel](https://learn.microsoft.com/en-us/windows/win32/secauthn/protocols-in-tls-ssl--schannel-ssp-)

### 2.2 Controles técnicos e IaC

| Familia de control | Diseño y criterio de aceptación | Entrega |
| --- | --- | --- |
| Autenticación y autorización | En v2, JWT con duración prevista de 15 min, validación de firma, expiración, rol y titular. Comprobar con dos identidades que sólo se accede al expediente permitido. | Fase 2 |
| Transporte y aplicación | TLS 1.2 en IIS, certificado válido, contraseñas con bcrypt y consultas SQL con parámetros enlazados. Verificar por separado negociación TLS, acceso, almacenamiento de credenciales y tratamiento literal de entradas. | Base Schannel en Fase 1. Aplicación en Fase 2 |
| Firewall de host | Permitir HTTPS desde la subred clínica y restringir SMB a los clientes aprobados. Contrastar un cliente admitido y otro bloqueado. | Fase 1 |
| Monitoreo y detección | Auditoría de inicios de sesión y validación de credenciales. Correlacionar después una alerta de Snort o ELK con el host y el reloj del ejercicio. | Auditoría en Fase 1. Sensor en Fase 3 |
| Infraestructura como código | Mantener el estado del servidor con PowerShell y asignar dos iniciativas integradas mediante Terraform. Comparar configuración efectiva, ámbito y recursos evaluados. | Fase 1 |

### 2.3 Respuesta y recuperación previstas

El sensor o el archivo señuelo dará origen a la investigación. Durante el simulacro autorizado se comprobarán el aislamiento de red, el bloqueo del origen y el estado de las cuentas de laboratorio. Antes de modificar cualquier expediente, conservar un punto de restauración limpio y un manifiesto SHA-256 fuera del directorio de prueba. La recuperación requiere contrastar el conjunto restaurado con el original y registrar diferencias, archivos faltantes y archivos adicionales.

## 3. Implementación de la Fase 1

| Componente | Entrega para revisión | Comprobación en la infraestructura |
| --- | --- | --- |
| Servidor | Script idempotente con reglas identificables, registro en consola y `hardening.log`, auditoría, Schannel y `C:\Clinica\Expedientes_Test`. Usa cmdlets locales y el registro. | Repetición con las mismas entradas, lectura de política efectiva y pruebas independientes de red y TLS. `[PENDIENTE_EVIDENCIA_LAB]` |
| Gobernanza | Terraform con identidades de sistema, ámbito explícito, ISO/IEC 27001 2022 y NIST SP 800-53 Rev. 5 en modo DoNotEnforce. | Comprobar las dos asignaciones y la evaluación de recursos aplicables. `[PENDIENTE_EVIDENCIA_LAB]` |
| Aplicación, SOC y respaldos | Directorios reservados para base de datos, API, colección Postman, sensor, respuesta y presentación. | Revisión en sus fases respectivas. `[PENDIENTE_EVIDENCIA_LAB]` |

La guía de revisión de Windows está en el [README del proyecto](../README.md) y los requisitos de permisos y alcance en el [README de Azure Policy](../iac/azure-policy/README.md).

## 4. Pruebas y simulacro

Los números remiten al checklist de 14 capturas. El resultado debe describir lo observado, incluso cuando difiera del criterio esperado.

| Prueba | Criterio de revisión | Evidencias | Resultado |
| --- | --- | --- | --- |
| Red y Windows | Confirmar aislamiento, filtros efectivos, eventos y configuración TLS. | 01, 02, 06 | [PENDIENTE_EVIDENCIA_LAB] |
| Acceso a la API | En v2 esperar 401 sin sesión, 200 para el expediente autorizado y 403 al intentar consultar el de otro usuario. Confirmar que las entradas se procesan como datos. | 03–05 | [PENDIENTE_EVIDENCIA_LAB] |
| Detección y contención | Vincular evento de red o señuelo, primera alerta, decisión del operador y final de las acciones sobre red y cuentas de prueba. | 07, 09–11 | [PENDIENTE_EVIDENCIA_LAB] |
| Recuperación | Vincular copia y manifiesto previos con el trabajo de restauración. Documentar hashes reales y estado de cada archivo. | 08, 12 | [PENDIENTE_EVIDENCIA_LAB] |
| Evolución de políticas | Comparar la evaluación inicial y posterior sobre el mismo alcance y registrar las dos o más remediaciones si se realizan. | 13, 14 | [PENDIENTE_EVIDENCIA_LAB] |

## 5. Cumplimiento

La matriz vincula cada medida con controles del anexo A de ISO/IEC 27001:2022, NIST SP 800-53 Rev. 5, salvaguardas HIPAA y artículos de la LFPDPPP. Son correspondencias propuestas por el equipo. Los arquitectos deben evaluar suficiencia y aplicabilidad según el tratamiento de datos, la jurisdicción y los controles organizativos. HIPAA se usa como referencia académica. La aplicabilidad jurídica depende, entre otros factores, de si la organización es una entidad cubierta o un asociado de negocios. [Matriz de controles](matriz_cumplimiento.csv) · [HHS](https://www.hhs.gov/hipaa/for-professionals/security/laws-regulations/index.html)

En México, el artículo 18 exige medidas de seguridad adecuadas al riesgo. El artículo 19 requiere informar inmediatamente a las personas titulares cuando una vulneración afecte significativamente sus derechos patrimoniales o morales. El artículo 20 trata la confidencialidad. Un registro de contención puede apoyar la evaluación del incidente. La notificación, si procede, exige una actuación adicional del responsable. [LFPDPPP vigente](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf)

| Medición en Azure | Inicial (13) | Posterior (14) |
| --- | --- | --- |
| Ámbito, versión de las iniciativas y hora de evaluación | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Recursos aplicables, conformes, no conformes y sin evaluar | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |
| Hallazgos, remediaciones y riesgos abiertos | [PENDIENTE_EVIDENCIA_LAB] | [PENDIENTE_EVIDENCIA_LAB] |

## 6. Innovación propuesta con MITRE D3FEND

El diseño reserva un archivo señuelo (D3-DF) en el directorio de expedientes ficticios. Un cambio, renombre o eliminación permitirá evaluar si anticipa la detección respecto al procedimiento manual. Una lectura simple requiere instrumentación específica. La evidencia debe identificar qué operación observó el sensor. [MITRE D3FEND · Decoy File](https://d3fend.mitre.org/technique/d3f:DecoyFile/)

Comparar ambas estrategias con el mismo conjunto de prueba y relojes sincronizados. Medir detección desde el evento inicial hasta la primera alerta y contención desde esa alerta hasta confirmar el aislamiento. Informar por separado el tiempo de recuperación del servicio. Calcular medias sólo cuando haya varias corridas comparables.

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
