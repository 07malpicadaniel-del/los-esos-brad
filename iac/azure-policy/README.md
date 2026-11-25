# Asignaciones de Azure Policy

El módulo asigna dos iniciativas integradas al mismo ámbito de Azure público. El identificador ARM completo que facilita el arquitecto selecciona un grupo existente o toda una suscripción de pruebas. La suscripción del proveedor se deduce del mismo identificador.

| Iniciativa oficial | Identificador de definición |
| --- | --- |
| [ISO/IEC 27001 2022](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/ISO_IEC_27001_2022.json) | `5e4ff661-23bf-42fa-8e3a-309a55091cc7` |
| [NIST SP 800-53 Rev. 5](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/NIST_SP_800-53_R5.json) | `179d1daa-458f-4e47-8086-2a68d0d6c38f` |

Las asignaciones usan `enforce = false` (DoNotEnforce) para observar la evaluación inicial. Cada asignación recibe una identidad administrada de sistema en la región elegida. El módulo no otorga roles de remediación. Las políticas aplicables dependen del tipo de recurso, de la conectividad y, cuando corresponda, del agente o extensión de configuración de máquina.

## Revisar en una suscripción de prueba

Se necesita Terraform 1.6 o posterior de la rama 1.x, autenticación de Azure CLI en el tenant del laboratorio y permisos para leer definiciones y administrar las asignaciones en el ámbito elegido. La suscripción debe tener disponible Microsoft.Authorization. Ejecutar desde este directorio en PowerShell. Conservar el archivo de bloqueo del proveedor en Git.

```powershell
az login
$env:TF_VAR_scope_id = Read-Host 'ID ARM del grupo de recursos de pruebas o de la suscripción de pruebas'
$env:TF_VAR_location = Read-Host 'Región corta de Azure permitida para la identidad'
terraform init
terraform fmt -check
terraform validate
terraform plan -out=revision.tfplan
terraform show revision.tfplan
```

En un ámbito nuevo, revisar que el plan proponga dos altas, los dos IDs anteriores, el grupo o suscripción elegidos y el modo de evaluación. Revisar previamente si ya hay asignaciones con esos nombres en el ámbito. Una vez aprobado el plan del laboratorio, el arquitecto puede ejecutar `terraform apply revision.tfplan` y consultar `terraform output assignment_ids`.

Para obtener la evidencia 13, comprobar en **Azure Policy → Cumplimiento** la hora de evaluación, el ámbito, los recursos aplicables y los controles pendientes o no aplicables. Para incluir la VM local debe existir en el ámbito un recurso de Azure Arc conectado durante la ventana de evaluación. Con un grupo vacío o una evaluación pendiente, registrar esa condición. Para la evidencia 14, documentar las remediaciones reales, repetir la evaluación y comparar el mismo conjunto de recursos. El porcentaje de Policy mide las políticas evaluadas en ese ámbito.

Las definiciones integradas pueden evolucionar aunque AzureRM permanezca fijado. Registrar la versión evaluada de cada iniciativa con ambas capturas. Proteger el estado y el plan local, que pueden incluir identificadores del tenant.
