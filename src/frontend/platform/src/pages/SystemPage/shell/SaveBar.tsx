import { cname } from "@/components/bs-ui/utils"
import { Button } from "@bisheng/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

interface Props {
  dirty: boolean
  saving?: boolean
  /** Disables the save button for reasons other than "nothing changed" (validation, load failure). */
  disabled?: boolean
  onSave: () => void
  onCancel?: () => void
  /** Inline error shown after the buttons. */
  error?: ReactNode
  /** Primary button label; defaults to the shared "save". */
  saveLabel?: ReactNode
  /** Extra buttons rendered after cancel (restore default, delete). */
  children?: ReactNode
  className?: string
}

/**
 * Page-level action row for every non-dialog form: bottom left, primary button first
 * (design spec 组件-Button按钮.md §5), cancel only when there is something to discard.
 */
export function SaveBar({ dirty, saving = false, disabled = false, onSave, onCancel, error, saveLabel, children, className }: Props) {
  const { t } = useTranslation()
  return (
    <div className={cname("mt-4 flex flex-wrap items-center gap-2", className)}>
      <Button loading={saving} aria-busy={saving} disabled={!dirty || saving || disabled} onClick={onSave}>
        {saveLabel ?? t("save")}
      </Button>
      {dirty && onCancel && (
        <Button variant="outlined" color="default" disabled={saving} onClick={onCancel}>
          {t("cancel")}
        </Button>
      )}
      {children}
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </div>
  )
}
