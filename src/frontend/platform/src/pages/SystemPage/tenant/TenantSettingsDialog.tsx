import { Button } from "@bisheng/ui"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/bs-ui/dialog"
import { TenantPanel, type TenantPanelHandle } from "./TenantPanel"

interface Props {
  tenantId: number
  /** Name of the tenant's root department, for the screen-reader description. */
  deptName: string
  onClose: () => void
  /** Name, status, admins or quota changed: the tree markers and the overview list should refresh. */
  onChanged: () => void
  /** The department stopped being a tenant (unmounted or deleted). */
  onGone: () => void
}

/**
 * Tenant-only settings: tenant info, admins, quota and the danger zone. The department's own fields (name,
 * default roles, traffic control) live in the department settings of the same node; the tenant name is that
 * department's name, shown read-only here.
 */
export function TenantSettingsDialog({ tenantId, deptName, onClose, onChanged, onGone }: Props) {
  const { t } = useTranslation("bs")
  const panelRef = useRef<TenantPanelHandle>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleLeave = () => {
    if (saving) return
    if (!dirty) {
      onClose()
      return
    }
    bsConfirm({
      variant: "destructive",
      title: t("organization.discardChangesTitle"),
      desc: t("organization.discardChanges"),
      canelTxt: t("organization.keepEditing"),
      okTxt: t("organization.discardChangesAction"),
      onOk(next) {
        onClose()
        next()
      },
    })
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      if (panelRef.current && !(await panelRef.current.save())) return
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && handleLeave()}>
      <DialogContent
        className="flex max-h-[85vh] max-w-3xl flex-col gap-0"
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="shrink-0 pb-4">
          <DialogTitle>{t("tenant.settings")}</DialogTitle>
          <DialogDescription className="sr-only">{deptName}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <TenantPanel
            ref={panelRef}
            embedded
            tenantId={tenantId}
            nameReadonlyHint={t("tenant.nameFromDept")}
            onDirtyChange={setDirty}
            onChanged={onChanged}
            onGone={onGone}
          />
        </div>
        <DialogFooter className="mt-4 gap-2 border-t pt-4">
          <Button variant="outlined" color="default" disabled={saving} onClick={handleLeave}>
            {t("cancel")}
          </Button>
          <Button loading={saving} disabled={saving} onClick={() => void handleSave()}>
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
