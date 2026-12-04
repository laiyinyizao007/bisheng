import { cname } from "@/components/bs-ui/utils"
import { Button } from "@bisheng/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

interface Props {
  dirty: boolean
  saving?: boolean
  /** Save is unavailable for a reason other than "nothing changed" (invalid input). */
  saveDisabled?: boolean
  onSave: () => void
  onCancel: () => void
  /** Extra buttons after save (restore defaults). */
  children?: ReactNode
  /** Save failed: the bar stays up with the reason so the admin can retry. */
  error?: ReactNode
  className?: string
}

/**
 * The only save control of a settings page. It floats at the bottom of the scroll area and exists
 * only while there is something unsaved, so a page at rest has no greyed-out buttons.
 */
export function PageSaveBar({ dirty, saving = false, saveDisabled = false, onSave, onCancel, error, className, children }: Props) {
  const { t } = useTranslation()
  if (!dirty && !error) return null
  return (
    <div
      role="region"
      aria-label={t("sysIa.pageSave.label")}
      className={cname(
        "sticky bottom-0 z-10 mt-6 flex flex-wrap items-center gap-3 rounded-lg border bg-background px-4 py-3 shadow-md",
        className,
      )}
    >
      <span className="text-sm text-muted-foreground">{t("sysIa.pageSave.unsaved")}</span>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
      <div className="ml-auto flex items-center gap-2">
        <Button variant="outlined" color="default" disabled={saving} onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button loading={saving} aria-busy={saving} disabled={saving || !dirty || saveDisabled} onClick={onSave}>
          {t("save")}
        </Button>
        {children}
      </div>
    </div>
  )
}
