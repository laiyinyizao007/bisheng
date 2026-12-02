import { Button, Tooltip } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

/**
 * Explanatory copy that is not needed to operate the page lives behind an info icon,
 * so the toolbar keeps only what the admin acts on.
 */
export function HintTip({ content }: { content: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Tooltip content={<div className="max-w-sm whitespace-pre-line text-left">{content}</div>}>
      <Button
        type="button"
        size="small"
        variant="text"
        color="default"
        iconOnly
        icon={<Outlined.Info aria-hidden />}
        aria-label={t("sysIa.common.about")}
      />
    </Tooltip>
  )
}
