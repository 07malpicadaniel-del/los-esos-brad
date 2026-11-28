variable "scope_id" {
  description = "ID ARM completo de un grupo existente o de una suscripción de laboratorio."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^/subscriptions/[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}(/resourceGroups/[^/[:space:]]+)?$", var.scope_id))
    error_message = "Usa /subscriptions/<UUID> o /subscriptions/<UUID>/resourceGroups/<nombre>, sin barra final."
  }
}

variable "location" {
  description = "Región de Azure para los metadatos de las identidades de las asignaciones."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9]+$", var.location))
    error_message = "Usa el nombre corto de una región permitida en el laboratorio."
  }
}

variable "iso27001_initiative_id" {
  description = "UUID de la iniciativa integrada ISO/IEC 27001:2022 en Azure Policy. En entornos con suscripción activa, verificar con: az policy set-definition list --query \"[?contains(displayName,'ISO')].{name:name,displayName:displayName}\"."
  type        = string
  nullable    = false
  default     = "5e4ff661-23bf-42fa-8e3a-309a55091cc7"

  validation {
    condition     = can(regex("^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$", var.iso27001_initiative_id))
    error_message = "iso27001_initiative_id debe ser un UUID válido de Azure Policy Set Definition."
  }
}

variable "nist80053_initiative_id" {
  description = "UUID de la iniciativa integrada NIST SP 800-53 Rev. 5 en Azure Policy. En entornos con suscripción activa, verificar con: az policy set-definition list --query \"[?contains(displayName,'NIST SP 800-53')].{name:name,displayName:displayName}\"."
  type        = string
  nullable    = false
  default     = "179d1daa-458f-4e47-8086-2a68d0d6c38f"

  validation {
    condition     = can(regex("^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$", var.nist80053_initiative_id))
    error_message = "nist80053_initiative_id debe ser un UUID válido de Azure Policy Set Definition."
  }
}
