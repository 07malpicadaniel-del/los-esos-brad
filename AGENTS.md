# Gobernanza del laboratorio

Los dos arquitectos del repositorio aprueban el diseño, ejecutan las pruebas en las máquinas virtuales y auditan cada entrega. Trabajar en una sola fase por vez. Revisar el estado del repositorio y preservar los cambios existentes.

1. Preparar estructura, documentación, matriz e IaC de Windows y Azure. Presentar archivos y validaciones y esperar confirmación del arquitecto.
2. Tras aprobación, trabajar sobre base de datos, API y pruebas de acceso.
3. Tras aprobación, trabajar sobre monitoreo, respuesta, integridad y detección con señuelos.
4. Tras aprobación, preparar guía operativa y presentación ejecutiva.

Usar exclusivamente datos ficticios. La red del ejercicio es `192.168.56.0/24`. Separar en el tiempo la evaluación en Azure y el ejercicio aislado. Reservar las operaciones sobre expedientes de prueba a la ruta exacta `C:\Clinica\Expedientes_Test\`. Para cualquier simulación que procese archivos, verificar el destino real y abortar ante diferencias o redirecciones. El requisito de diseño para una prueba criptográfica es AES-256 reversible con clave custodiada localmente fuera del conjunto de expedientes. Excluir datos reales, claves y credenciales del repositorio.

En cada script PowerShell usar `Set-StrictMode -Version Latest`, parámetros explícitos, manejo de errores con `try/catch` y registro con hora en consola y archivo `.log`. Repetir una ejecución con las mismas entradas debe conservar el estado solicitado.

Reservar `[PENDIENTE_EVIDENCIA_LAB]` para resultados que requieren observación. Únicamente los arquitectos sustituyen el marcador con capturas, hashes, eventos, tiempos o resultados reales. Al cierre de cada fase distinguir comprobaciones estáticas, pruebas simuladas de código y resultados de infraestructura.
