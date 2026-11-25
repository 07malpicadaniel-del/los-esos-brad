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
