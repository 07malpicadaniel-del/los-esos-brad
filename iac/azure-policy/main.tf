terraform {
  required_version = ">= 1.6, < 2.0"

  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
  }
}

locals {
  scope_parts     = split("/", var.scope_id)
  subscription_id = local.scope_parts[2]
  at_subscription = length(local.scope_parts) == 3
  initiatives = {
    clinica-iso27001 = {
      name = "ISO/IEC 27001 2022"
      guid = "5e4ff661-23bf-42fa-8e3a-309a55091cc7"
    }
    clinica-nist53r5 = {
      name = "NIST SP 800-53 Rev. 5"
      guid = "179d1daa-458f-4e47-8086-2a68d0d6c38f"
    }
  }
}

provider "azurerm" {
  features {}
  subscription_id                 = local.subscription_id
  resource_provider_registrations = "none"
}

resource "azurerm_resource_group_policy_assignment" "lab" {
  for_each = local.at_subscription ? {} : local.initiatives

  name                 = each.key
  display_name         = "Clinica | ${each.value.name}"
  resource_group_id    = var.scope_id
  policy_definition_id = "/providers/Microsoft.Authorization/policySetDefinitions/${each.value.guid}"
  enforce              = false
  location             = var.location
  identity {
    type = "SystemAssigned"
  }
}

resource "azurerm_subscription_policy_assignment" "lab" {
  for_each = local.at_subscription ? local.initiatives : {}

  name                 = each.key
  display_name         = "Clinica | ${each.value.name}"
  subscription_id      = var.scope_id
  policy_definition_id = "/providers/Microsoft.Authorization/policySetDefinitions/${each.value.guid}"
  enforce              = false
  location             = var.location
  identity {
    type = "SystemAssigned"
  }
}

output "assignment_ids" {
  description = "Identificadores de las dos asignaciones para su revisión en Azure Policy."
  value = merge(
    { for name, item in azurerm_resource_group_policy_assignment.lab : name => item.id },
    { for name, item in azurerm_subscription_policy_assignment.lab : name => item.id }
  )
}
