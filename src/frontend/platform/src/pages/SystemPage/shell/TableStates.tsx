import { LoadingState } from "@/components/bs-icons/loading/LoadingState"
import { TableCell, TableRow } from "@/components/bs-ui/table"
import { Alert } from "@bisheng/ui"
import { useTranslation } from "react-i18next"

/** Loading rendered as a table row so the header and toolbar stay put (组件-State状态页.md §6). */
export function LoadingRow({ colSpan }: { colSpan: number }) {
  const { t } = useTranslation()
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="text-center text-muted-foreground">
        <LoadingState label={t("sysIa.common.loading")} />
      </TableCell>
    </TableRow>
  )
}

/** Empty state rendered as a table row; the copy can be overridden per list. */
export function EmptyRow({ colSpan, text }: { colSpan: number; text?: string }) {
  const { t } = useTranslation()
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="text-center text-muted-foreground">
        {text ?? t("sysIa.common.empty")}
      </TableCell>
    </TableRow>
  )
}

/** Load failure: in-page alert with a retry action, never a toast that disappears. */
export function LoadFailedAlert({ onRetry, text }: { onRetry: () => void; text?: string }) {
  const { t } = useTranslation()
  return (
    <Alert
      type="error"
      className="mb-4"
      live
      description={text ?? t("sysIa.dataLoadFailed")}
      actions={[{ label: t("sysIa.retry"), onClick: onRetry }]}
    />
  )
}
