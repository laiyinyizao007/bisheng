import { Button, Tooltip } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

/**
 * Explanatory copy that is not needed to operate the page lives behind an info icon,
 * so the toolbar keeps only what the admin acts on.
 *
 * The bubble opens below the icon, right-aligned with it, and never grows past a
 * screenful: an explanation that used to open upwards landed on the page header,
 * and one that ran long covered the table underneath it. The icon itself never
 * shrinks, so a long title beside it cannot push the row around.
 */
export function HintTip({ content }: { content: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Tooltip
      side="bottom"
      align="end"
      contentClassName="max-h-[260px] max-w-[320px] overflow-y-auto"
      content={<div className="whitespace-pre-line text-left leading-6">{content}</div>}
    >
      <Button
        type="button"
        size="small"
        variant="text"
        color="default"
        iconOnly
        icon={<Outlined.Info aria-hidden />}
        className="shrink-0"
        aria-label={t("sysIa.common.about")}
      />
    </Tooltip>
  )
}
