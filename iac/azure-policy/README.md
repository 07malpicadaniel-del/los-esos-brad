# Policy-as-Code declarativo (ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5)

Este módulo Terraform conserva la definición declarativa *Policy-as-Code* de las dos iniciativas integradas de cumplimiento normativo. Dado que el laboratorio opera **100% local y aislado (air-gapped)** sin suscripción cloud activa ni Azure Arc, este módulo se valida **offline** con `terraform test` (`mock_provider "azurerm"`), mientras que la auditoría efectiva sobre Windows Server 2019 se ejecuta localmente mediante [`iac/compliance-local/Auditar-Politicas.ps1`](../compliance-local/Auditar-Politicas.ps1).

| Iniciativa oficial | Identificador de definición |
| --- | --- |
| [ISO/IEC 27001 2022](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/ISO_IEC_27001_2022.json) | `5e4ff661-23bf-42fa-8e3a-309a55091cc7` |
| [NIST SP 800-53 Rev. 5](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/NIST_SP_800-53_R5.json) | `179d1daa-458f-4e47-8086-2a68d0d6c38f` |

Las asignaciones usan `enforce = false` (`DoNotEnforce`) y una identidad administrada `SystemAssigned` sin otorgar roles de remediación automática.

## Validación offline en laboratorio 100% local (sin credenciales cloud)

Se requiere Terraform `>= 1.6, < 2.0`. Conservar el archivo `.terraform.lock.hcl` en Git.

```bash
cd iac/azure-policy
terraform fmt -check
terraform test
```

La suite [`tests/policy_offline.tftest.hcl`](tests/policy_offline.tftest.hcl) utiliza `mock_provider "azurerm" {}` para comprobar offline:
1. Asignación de ambas iniciativas (`ISO/IEC 27001 2022` y `NIST SP 800-53 Rev. 5`) sobre un grupo de recursos en modo `enforce = false`.
2. Asignación equivalente a nivel de suscripción con `SystemAssigned`.
3. Validación estricta de `scope_id`, rechazando rutas de subrecursos o formatos inválidos.

Esta salida junto con la ejecución inicial de `Auditar-Politicas.ps1` conforma la evidencia `evidencias/13_auditoria_local_inicial.png`.

## Referencia opcional (despliegue en suscripción cloud)

Si en el futuro se dispusiera de una suscripción de pruebas con permisos sobre `Microsoft.Authorization`, el mismo módulo admite `az login`, definición de `TF_VAR_scope_id` y `TF_VAR_location`, y flujo estándar `terraform init && terraform validate && terraform plan -out=revision.tfplan`.
