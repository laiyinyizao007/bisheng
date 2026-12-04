import { Tooltip } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

interface Props {
  /** One entry per paragraph. Nothing renders when the list is empty. */
  lines: ReactNode[]
}

/**
 * The one way a settings page explains itself: an info icon right after the label or title it belongs to,
 * and a bubble that always opens above it, centred. Section descriptions, field help, ranges and zero-value
 * meanings all use it, so the bubble is never somewhere unexpected and the page itself stays free of small print.
 */
export function InfoHint({ lines }: Props) {
  const { t } = useTranslation()
  if (!lines.length) return null
  return (
    <Tooltip
      side="top"
      align="center"
      contentClassName="max-h-[260px] max-w-[320px] overflow-y-auto"
      content={<div className="space-y-1 text-left leading-5">{lines.map((l, i) => <p key={i}>{l}</p>)}</div>}
    >
      <button
        type="button"
        className="inline-flex shrink-0 items-center text-muted-foreground hover:text-foreground"
        aria-label={t("sysIa.common.about")}
      >
        <Outlined.Info className="size-3.5" aria-hidden />
      </button>
    </Tooltip>
  )
}
