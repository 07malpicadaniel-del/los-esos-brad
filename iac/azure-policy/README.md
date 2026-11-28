# Aegis Clinical SOC — Policy-as-Code Declarativo (ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5)

Este módulo Terraform conserva la definición declarativa *Policy-as-Code* de las dos iniciativas integradas de cumplimiento normativo. Dado que el laboratorio opera **100% local y aislado (air-gapped)** sin suscripción cloud activa ni Azure Arc, este módulo se valida **offline** con `terraform test` (`mock_provider "azurerm"`), mientras que la auditoría efectiva sobre Windows Server 2019 se ejecuta localmente mediante [`iac/compliance-local/Auditar-Politicas.ps1`](../compliance-local/Auditar-Politicas.ps1).

## Iniciativas parametrizables (`variables.tf`)

Los UUIDs de ambas iniciativas se declaran como variables parametrizables (`iso27001_initiative_id` y `nist80053_initiative_id`) con validación de formato UUID y valores predeterminados alineados al catálogo público de Azure Policy:

| Variable | Iniciativa oficial | UUID predeterminado |
| --- | --- | --- |
| `iso27001_initiative_id` | [ISO/IEC 27001:2022 (Ed. 3 + Amd 1:2024)](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/ISO_IEC_27001_2022.json) | `5e4ff661-23bf-42fa-8e3a-309a55091cc7` |
| `nist80053_initiative_id` | [NIST SP 800-53 Rev. 5](https://github.com/Azure/azure-policy/blob/master/built-in-policies/policySetDefinitions/Regulatory%20Compliance/NIST_SP_800-53_R5.json) | `179d1daa-458f-4e47-8086-2a68d0d6c38f` |

Las asignaciones usan `enforce = false` (`DoNotEnforce`) y una identidad administrada `SystemAssigned` sin otorgar roles de remediación automática.

## Validación offline en laboratorio 100% local (sin credenciales cloud)

Se requiere Terraform `>= 1.6, < 2.0`. Conservar el archivo `.terraform.lock.hcl` en Git.

```bash
cd iac/azure-policy
terraform fmt -check -recursive
terraform test
```

La suite [`tests/policy_offline.tftest.hcl`](tests/policy_offline.tftest.hcl) utiliza `mock_provider "azurerm" {}` para comprobar offline:
1. Asignación de ambas iniciativas (`ISO/IEC 27001 2022` y `NIST SP 800-53 Rev. 5`) sobre un grupo de recursos en modo `enforce = false`.
2. Asignación equivalente a nivel de suscripción con `SystemAssigned`.
3. Validación estricta de `scope_id` y de los UUIDs parametrizables.

Esta salida junto con la ejecución inicial de `Auditar-Politicas.ps1` conforma la evidencia `evidencias/13_auditoria_local_inicial.png`.

## Verificación de UUIDs en entornos con suscripción Azure activa (opcional)

Si el módulo se desplegara en una suscripción real con permisos sobre `Microsoft.Authorization`, verificar previamente los identificadores vigentes en el tenant mediante Azure CLI:

```bash
az login
az policy set-definition list \
  --query "[?contains(displayName,'ISO') || contains(displayName,'NIST SP 800-53')].{name:name,displayName:displayName}" \
  -o table
```

En caso de variación de catálogo, sobreescribir `TF_VAR_iso27001_initiative_id` o `TF_VAR_nist80053_initiative_id` antes de ejecutar `terraform plan -out=revision.tfplan`.
