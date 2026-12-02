// @ts-strict-ignore
import { Button, toast } from "@bisheng/ui";
import { copyText } from "@/utils";
import { Outlined } from "bisheng-icons";
import { useTranslation } from "react-i18next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/bs-ui/table";
import { EmptyRow, LoadingRow } from "../shell";
import type { UserGroupMemberRow } from "@/controllers/API/userGroups";

interface Props {
  members: UserGroupMemberRow[]
  loading: boolean
  /** Renders the row action (remove). Omit for a read-only table. */
  onRemove?: (member: UserGroupMemberRow) => void
}

/**
 * 组内成员表：与组织架构的成员表同一套列（昵称、账号、所属部门路径），
 * 账号可复制；末尾是"移出"链接。
 */
export function UserGroupMemberTable({ members, loading, onRemove }: Props) {
  const { t } = useTranslation()
  return (
    <Table noScroll className="!w-auto min-w-full">
      <TableHeader>
        <TableRow>
          <TableHead>{t("accountIdentity.nickname")}</TableHead>
          <TableHead>{t("accountIdentity.account")}</TableHead>
          <TableHead>{t("system.departmentPath")}</TableHead>
          <TableHead>{t("system.memberAddedTime")}</TableHead>
          <TableHead className="w-[1%] whitespace-nowrap text-right">{t("operations")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading && members.length === 0 && <LoadingRow colSpan={5} />}
        {!loading && members.length === 0 && <EmptyRow colSpan={5} text={t("bs:department.noMembers")} />}
        {members.map((member) => (
          <TableRow key={member.user_id}>
            <TableCell>{member.user_name}</TableCell>
            <TableCell>
              <div className="flex min-w-0 items-center gap-1">
                <span className="min-w-0 flex-1 truncate" title={member.external_id ?? ""}>
                  {member.external_id || t("accountIdentity.noAccount")}
                </span>
                {member.external_id && (
                  <Button
                    type="button"
                    size="small"
                    variant="text"
                    color="default"
                    iconOnly
                    aria-label={t("accountIdentity.copyAccount")}
                    onClick={(event) => {
                      event.stopPropagation()
                      void copyText(member.external_id)
                        .then(() => toast.show({ type: "success", message: t("accountIdentity.accountCopied") }))
                        .catch(() => toast.show({ type: "error", message: t("accountIdentity.copyFailed") }))
                    }}
                  >
                    <Outlined.Copy aria-hidden />
                  </Button>
                )}
              </div>
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">{member.department_path || "—"}</TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {member.create_time ? new Date(member.create_time).toLocaleString() : "—"}
            </TableCell>
            <TableCell className="whitespace-nowrap text-right">
              {onRemove && (
                <Button size="small" variant="link" color="danger" onClick={() => onRemove(member)}>
                  {t("system.removeFromGroup")}
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
