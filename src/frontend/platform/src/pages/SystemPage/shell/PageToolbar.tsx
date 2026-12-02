import { SearchInput } from "@bisheng/ui"
import type { ReactNode } from "react"

interface Props {
  /** One-line hint above the toolbar (status, scope, consequences). */
  hint?: ReactNode
  /** Search box on the left; omit for lists that are not searchable. */
  search?: {
    value?: string
    placeholder: string
    onChange: (value: string) => void
    /** Lists that search on Enter pass this; the others search as the user types. */
    onSearch?: (value: string) => void
  }
  /** Filters rendered right after the search box. */
  filters?: ReactNode
  /** Buttons on the right; the primary one goes last so it sits at the far right. */
  actions?: ReactNode
}

/**
 * Toolbar of list pages: hint line, then search on the left and actions on the right.
 * Tables keep their queries above the data (组件-Table表格.md §5.1).
 */
export function PageToolbar({ hint, search, filters, actions }: Props) {
  const hasRow = search || filters || actions
  return (
    <>
      {hint && <p className="mb-4 text-sm text-muted-foreground">{hint}</p>}
      {hasRow && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          {search && (
            <SearchInput
              className="w-64"
              value={search.value}
              placeholder={search.placeholder}
              onChange={(event) => search.onChange(event.target.value)}
              onSearch={search.onSearch}
            />
          )}
          {filters}
          {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
        </div>
      )}
    </>
  )
}
