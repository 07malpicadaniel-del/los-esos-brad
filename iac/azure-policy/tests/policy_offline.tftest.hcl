mock_provider "azurerm" {}

variables {
  location = "eastus"
  scope_id = "/subscriptions/00000000-0000-4000-8000-000000000000/resourceGroups/rg-clinica-lab"
}

run "resource_group_scope" {
  command = plan

  assert {
    condition     = length(azurerm_resource_group_policy_assignment.lab) == 2 && length(azurerm_subscription_policy_assignment.lab) == 0
    error_message = "Deben planificarse exactamente dos asignaciones en el grupo de recursos y ninguna a nivel de suscripción."
  }

  assert {
    condition     = alltrue([for p in azurerm_resource_group_policy_assignment.lab : !p.enforce && p.resource_group_id == var.scope_id])
    error_message = "Las asignaciones deben usar enforce = false y apuntar al resource_group_id indicado."
  }

  assert {
    condition     = azurerm_resource_group_policy_assignment.lab["clinica-iso27001"].policy_definition_id == "/providers/Microsoft.Authorization/policySetDefinitions/5e4ff661-23bf-42fa-8e3a-309a55091cc7" && azurerm_resource_group_policy_assignment.lab["clinica-nist53r5"].policy_definition_id == "/providers/Microsoft.Authorization/policySetDefinitions/179d1daa-458f-4e47-8086-2a68d0d6c38f"
    error_message = "Los GUIDs de las iniciativas ISO/IEC 27001:2022 y NIST SP 800-53 Rev. 5 deben coincidir con el catálogo oficial."
  }
}

run "subscription_scope" {
  command = plan

  variables {
    scope_id = "/subscriptions/00000000-0000-4000-8000-000000000000"
  }

  assert {
    condition     = length(azurerm_subscription_policy_assignment.lab) == 2 && length(azurerm_resource_group_policy_assignment.lab) == 0
    error_message = "Deben planificarse exactamente dos asignaciones a nivel de suscripción y ninguna en grupo de recursos."
  }

  assert {
    condition     = alltrue([for p in azurerm_subscription_policy_assignment.lab : !p.enforce && p.subscription_id == var.scope_id])
    error_message = "Las asignaciones de suscripción deben usar enforce = false y el subscription_id indicado."
  }
}

run "reject_invalid_subresource_scope" {
  command = plan

  variables {
    scope_id = "/subscriptions/00000000-0000-4000-8000-000000000000/resourceGroups/rg-clinica-lab/providers/Extra"
  }

  expect_failures = [var.scope_id]
}

run "reject_invalid_initiative_uuid" {
  command = plan

  variables {
    iso27001_initiative_id = "not-a-valid-uuid"
  }

  expect_failures = [var.iso27001_initiative_id]
}
