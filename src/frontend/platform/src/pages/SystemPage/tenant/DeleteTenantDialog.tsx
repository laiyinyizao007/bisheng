import { Button, Input, toast } from "@bisheng/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/bs-ui/dialog"
import { deleteTenantApi } from "@/controllers/API/tenant"
import { showApiError } from "@/controllers/request"

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  tenantId: number
  tenantCode: string
  onDeleted: () => void
}

/** Deleting erases every record in the tenant, so the admin has to type its code. */
export function DeleteTenantDialog({ open, onOpenChange, tenantId, tenantCode, onDeleted }: Props) {
  const { t } = useTranslation("bs")
  const [typed, setTyped] = useState("")
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (!open) {
      setTyped("")
      setDeleting(false)
    }
  }, [open])

  const handleDelete = async () => {
    if (typed !== tenantCode) return
    setDeleting(true)
    try {
      await deleteTenantApi(tenantId)
      toast.show({ type: "success", message: String(t("updateSuccess")) })
      onOpenChange(false)
      onDeleted()
    } catch (error) {
      showApiError(error)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !deleting && onOpenChange(next)}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("tenant.delete")}</DialogTitle>
          <DialogDescription>{t("tenant.confirmDelete", { code: tenantCode })}</DialogDescription>
        </DialogHeader>
        <Input
          aria-label={t("tenant.enterCodeToConfirm")}
          placeholder={t("tenant.enterCodeToConfirm")}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        <DialogFooter>
          <Button color="danger" disabled={typed !== tenantCode} loading={deleting} onClick={handleDelete}>
            {t("delete")}
          </Button>
          <Button variant="outlined" color="default" disabled={deleting} onClick={() => onOpenChange(false)}>
            {t("cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
