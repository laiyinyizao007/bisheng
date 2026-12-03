import type { TagColor } from "@bisheng/ui"
import type { Tenant } from "@/types/api/tenant"

/** The root tenant is system-protected: the server rejects disable / archive / delete with 22008. */
export const ROOT_TENANT_ID = 1

export const isRootTenant = (tenant: Pick<Tenant, "id">) => tenant.id === ROOT_TENANT_ID

export const TENANT_STATUS_COLORS: Record<string, TagColor> = {
  active: "success",
  disabled: "default",
  archived: "warning",
}

/**
 * GB quota: empty (unlimited) or 0.1 ~ 99999 with at most one decimal.
 * Mirrors the backend rule so bad input is caught before the round trip.
 */
export function validateGbFloat(raw: string, t: (key: string) => string): string {
  if (raw === "") return ""
  const num = Number(raw)
  if (!Number.isFinite(num)) return t("tenant.quotaInvalidNumber")
  if (num < 0.1) return t("tenant.quotaTooSmall")
  if (num > 99999) return t("tenant.quotaTooLarge")
  if (Math.abs(Math.round(num * 10) - num * 10) > 1e-6) return t("tenant.quotaPrecision")
  return ""
}
