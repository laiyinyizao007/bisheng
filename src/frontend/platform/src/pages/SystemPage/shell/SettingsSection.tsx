import { cname } from "@/components/bs-ui/utils"
import type { ReactNode } from "react"
import { InfoHint } from "./InfoHint"

interface Props {
  /** Heading id, so the section can be labelled by it. */
  headingId?: string
  title: ReactNode
  /** What the section is for. It lives in the info icon after the title, not as text on the page. */
  description?: ReactNode | ReactNode[]
  /** Small marker after the title (unsaved changes). */
  badge?: ReactNode
  groupKey?: string
  children: ReactNode
  className?: string
}

/**
 * One section of a settings page: what it is in a narrow left column, the controls in a
 * right column of fixed width. Every section on a page shares the same vertical alignment line,
 * so pages with one section and pages with six look alike, and the description no longer sits
 * between the title and the first field. Below `lg` the two columns stack.
 */
export function SettingsSection({ headingId, title, description, badge, groupKey, children, className }: Props) {
  return (
    <section
      data-group={groupKey}
      aria-labelledby={headingId}
      className={cname("grid gap-x-10 gap-y-4 lg:grid-cols-[240px_minmax(0,640px)]", className)}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <h2 id={headingId} className="font-semibold">{title}</h2>
          <InfoHint lines={description == null || description === false ? [] : Array.isArray(description) ? description : [description]} />
          {badge}
        </div>
      </div>
      <div className="min-w-0 space-y-4">{children}</div>
    </section>
  )
}
