import { Button, Input, toast } from "@bisheng/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { TreeDepartmentSelect } from "@/components/bs-comp/department"
import DepartmentUsersSelect, { type DepartmentUserOption } from "@/components/bs-comp/selectComponent/DepartmentUsersSelect"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/bs-ui/dialog"
import { Label } from "@/components/bs-ui/label"
import { mountTenantApi } from "@/controllers/API/department"
import { grantTenantAdminApi } from "@/controllers/API/tenant"
import { showApiError } from "@/controllers/request"
import type { DepartmentTreeNode } from "@/types/api/department"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Upgrading from a department: the department is fixed and the picker is hidden. */
  presetDept?: DepartmentTreeNode | null
  /** Called once the attempt is over; `createdId` is set when the tenant was created. */
  onSettled: (createdId?: number) => void
}

/**
 * Upgrade a department to a sub-tenant: name the tenant, pick the initial admins, read what will
 * happen, confirm. Opened from a department node (department fixed) or from the sub-tenant overview
 * list (the department is chosen first).
 */
export function UpgradeToTenantDialog({ open, onOpenChange, presetDept, onSettled }: Props) {
  const { t } = useTranslation("bs")
  const [deptId, setDeptId] = useState<number | null>(null)
  const [dept, setDept] = useState<DepartmentTreeNode | null>(null)
  const [tenantName, setTenantName] = useState("")
  const [admins, setAdmins] = useState<DepartmentUserOption[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open && presetDept) {
      setDeptId(presetDept.id)
      setDept(presetDept)
      setTenantName(presetDept.name)
      return
    }
    if (open) return
    setDeptId(null)
    setDept(null)
    setTenantName("")
    setAdmins([])
    setSubmitting(false)
  }, [open, presetDept])

  // The root department and departments that already are a tenant mount point cannot be chosen.
  const deptInvalid = !!dept && (dept.parent_id == null || dept.is_tenant_root)
  const canSubmit = !!deptId && !deptInvalid && tenantName.trim().length > 0 && admins.length > 0 && !submitting

  const handleSubmit = async () => {
    if (!canSubmit || !deptId) return
    setSubmitting(true)
    let createdId: number | undefined
    try {
      const mounted = await mountTenantApi(deptId, { tenant_name: tenantName.trim() })
      if (!mounted) {
        onSettled()
        return
      }
      createdId = mounted.id
      // A grant that fails leaves the tenant in place; the admin can be added from its detail page.
      const failed: string[] = []
      for (const admin of admins) {
        try {
          await grantTenantAdminApi(mounted.id, Number(admin.value))
        } catch {
          failed.push(admin.label || `#${admin.value}`)
        }
      }
      if (failed.length) {
        toast.show({ type: "warning", message: String(t("tenant.adminGrantPartial", { names: failed.join(", ") })) })
      } else {
        toast.show({ type: "success", message: String(t("tenant.mountSuccess")) })
      }
      onOpenChange(false)
      onSettled(createdId)
    } catch (error) {
      // The mount call can fail after the tenant row was written (the backend does not roll back),
      // so refresh the list and say so instead of leaving the admin guessing.
      showApiError(error)
      toast.show({ type: "warning", message: String(t("tenant.createFailedRefresh")) })
      onOpenChange(false)
      onSettled(createdId)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("tenant.upgrade")}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {presetDept ? (
            <div>
              <Label className="text-sm">{t("tenant.mountDeptLabel")}</Label>
              <p className="mt-1 text-sm font-medium">{presetDept.name}</p>
            </div>
          ) : (
          <div>
            <Label className="text-sm">
              {t("tenant.mountDeptLabel")} <span className="text-red-500">*</span>
            </Label>
            <TreeDepartmentSelect
              modal={false}
              className="mt-1"
              value={deptId}
              placeholder={t("tenant.wizardDeptPlaceholder")}
              onChange={(id, node) => {
                setDeptId(id)
                setDept(node)
                setAdmins([])
                if (node && !tenantName.trim()) setTenantName(node.name)
              }}
            />
            <p className={deptInvalid ? "mt-1 text-xs text-destructive" : "mt-1 text-xs text-muted-foreground"}>
              {t("tenant.wizardDeptHint")}
            </p>
          </div>
          )}

          <div>
            <Label htmlFor="sub-tenant-name" className="text-sm">
              {t("tenant.name")} <span className="text-red-500">*</span>
            </Label>
            <Input
              id="sub-tenant-name"
              className="mt-1"
              value={tenantName}
              maxLength={128}
              showCount
              onChange={(e) => setTenantName(e.target.value)}
            />
          </div>

          <div>
            <Label className="text-sm">
              {t("tenant.initialAdmin")} <span className="text-red-500">*</span>
            </Label>
            <div className="mt-1">
              <DepartmentUsersSelect
                multiple
                value={admins}
                onChange={setAdmins}
                rootDeptId={deptId ?? undefined}
                disabled={!deptId || deptInvalid}
                placeholder={t("tenant.initialAdminPlaceholder")}
                searchPlaceholder={t("tenant.searchUser")}
                emptyMessage={t("tenant.initialAdminEmptySubtree")}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t("tenant.initialAdminSubtreeHint")}</p>
          </div>

          <div role="note" className="rounded-md border bg-muted/40 p-3 text-sm">
            <div className="font-medium">{t("tenant.wizardImpactTitle")}</div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
              <li>{t("tenant.wizardImpact1")}</li>
              <li>{t("tenant.wizardImpact2")}</li>
              <li>{t("tenant.wizardImpact3")}</li>
            </ul>
          </div>
        </div>

        <DialogFooter>
          <Button disabled={!canSubmit} loading={submitting} onClick={handleSubmit}>
            {submitting ? t("tenant.mounting") : t("tenant.mountConfirm")}
          </Button>
          <Button variant="outlined" color="default" disabled={submitting} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
