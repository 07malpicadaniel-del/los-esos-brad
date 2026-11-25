# Gobernanza del laboratorio

Los dos arquitectos del repositorio aprueban el diseño, ejecutan las pruebas en las máquinas virtuales y auditan cada entrega. Trabajar en una sola fase por vez. Revisar el estado del repositorio y preservar los cambios existentes.

1. Preparar estructura, documentación, matriz, auditoría local e IaC (Windows Server y definiciones *Policy-as-Code* validadas offline con `terraform test`). Presentar archivos y validaciones y esperar confirmación del arquitecto.
2. Tras aprobación, trabajar sobre base de datos local, API (`v1-baseline` vs. `v2-hardened`) y pruebas de acceso QA.
3. Tras aprobación, trabajar sobre monitoreo, respuesta, integridad y detección con señuelos.
4. Tras aprobación, preparar guía operativa y presentación ejecutiva.

Usar exclusivamente datos ficticios. El laboratorio opera **100% local y aislado (air-gapped)** en la red `192.168.56.0/24`, sin suscripción cloud activa ni Azure Arc. Las definiciones de `iac/azure-policy/` se conservan como *Policy-as-Code* declarativa validada offline con `terraform test` (mock provider), y la auditoría efectiva de cumplimiento se ejecuta localmente con `iac/compliance-local/Auditar-Politicas.ps1`.

Reservar todas las operaciones sobre expedientes de prueba a la ruta exacta `C:\Clinica\Expedientes_Test\`. Para validar el watcher de monitoreo y la verificación SHA-256 post-restauración se emplea exclusivamente un **harness inocuo de pruebas de integridad (`Test-CanaryTrigger.ps1`)** que únicamente escribe o renombra archivos dummy de texto dentro de `C:\Clinica\Expedientes_Test\`, verificando previamente la ruta real y abortando ante diferencias o redirecciones. Excluir datos reales, claves y credenciales de producción del repositorio.

En cada script PowerShell usar `Set-StrictMode -Version Latest`, parámetros explícitos, manejo de errores con `try/catch` y registro con hora en consola y archivo `.log`. Repetir una ejecución con las mismas entradas debe conservar el estado solicitado.

Reservar `[PENDIENTE_EVIDENCIA_LAB]` para resultados que requieren observación. Únicamente los arquitectos sustituyen el marcador con capturas, hashes, eventos, tiempos o resultados reales. Al cierre de cada fase distinguir comprobaciones estáticas, pruebas simuladas de código y resultados de infraestructura.
