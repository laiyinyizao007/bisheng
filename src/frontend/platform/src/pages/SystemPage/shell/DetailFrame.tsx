import { cname } from "@/components/bs-ui/utils"
import { Button } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

interface Props {
  title: ReactNode
  /** Status tag or other small marker after the title. */
  marker?: ReactNode
  onBack: () => void
  children: ReactNode
  /** Bottom action row (a SaveBar); omitted on read-only detail views. */
  footer?: ReactNode
  className?: string
}

/** Detail page that replaces a list: back + title + marker header, body, then the action row at the bottom left. */
export function DetailFrame({ title, marker, onBack, children, footer, className }: Props) {
  const { t } = useTranslation()
  return (
    <div className={cname("flex min-h-0 flex-1 flex-col", className)}>
      <div className="mb-4 flex shrink-0 items-center gap-2">
        <Button variant="text" size="small" color="default" className="px-1" onClick={onBack}>
          <Outlined.Left aria-hidden="true" className="mr-1 size-4" />
          {t("sysIa.common.back")}
        </Button>
        <h2 className="truncate font-semibold">{title}</h2>
        {marker}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
      {footer && <div className="shrink-0">{footer}</div>}
    </div>
  )
}
