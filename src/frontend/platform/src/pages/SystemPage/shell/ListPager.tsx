import { usePaginationLocale } from "@/hooks/usePaginationLocale"
import { Pagination } from "@bisheng/ui"

interface Props {
  current: number
  pageSize: number
  total: number
  disabled?: boolean
  onChange: (page: number, pageSize: number) => void
  showSizeChanger?: boolean
}

/** Pagination of list pages: right-aligned under the table, shown even with one page (组件-Pagination分页.md §2, §6.2). */
export function ListPager({ current, pageSize, total, disabled, onChange, showSizeChanger }: Props) {
  const locale = usePaginationLocale()
  return (
    <Pagination
      className="mt-4 justify-end"
      locale={locale}
      current={current}
      pageSize={pageSize}
      total={total}
      showTotal
      disabled={disabled}
      showSizeChanger={showSizeChanger}
      onChange={onChange}
    />
  )
}
