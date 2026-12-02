// @ts-strict-ignore
import { Button, Checkbox, SearchInput, toast } from "@bisheng/ui";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/bs-ui/dialog";
import { Label } from "@/components/bs-ui/label";
import { SubjectBusinessId, SubjectSearchStatus } from "@/components/bs-comp/selectComponent/SubjectSearchStatus";
import { useSubjectSearch } from "@/components/bs-comp/selectComponent/useSubjectSearch";
import { addUserGroupMembersV2 } from "@/controllers/API/userGroups";
import { getUsersApi } from "@/controllers/API/user";
import { showApiError } from "@/controllers/request";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

interface Props {
  groupId: number
  onAdded: () => void
  onClose: () => void
}

interface UserItem {
  user_id: number
  user_name: string
  external_id?: string | null
}

/**
 * 给用户组加成员：与组织架构的"添加成员"同一交互（搜索用户、勾选、确认），
 * 只是落到用户组的成员接口。
 */
export function AddUserGroupMemberDialog({ groupId, onAdded, onClose }: Props) {
  const { t } = useTranslation()
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(false)

  const search = useSubjectSearch<UserItem>({
    emptyByDefault: true,
    fetchPage: (keyword, page, signal) =>
      getUsersApi({ page, pageSize: 20, name: keyword }, { signal }),
  })
  const users = search.rows
  const keyword = search.keyword

  const toggleUser = useCallback((userId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }, [])

  const handleSubmit = useCallback(() => {
    if (selectedIds.size === 0) return
    setLoading(true)
    addUserGroupMembersV2(groupId, Array.from(selectedIds))
      .then(() => {
        toast.show({ type: "success", message: String(t("system.groupMembersAdded") ?? "") })
        onAdded()
      })
      .catch(showApiError)
      .finally(() => setLoading(false))
  }, [groupId, selectedIds, onAdded, t])

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("system.addGroupMember")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>{t("bs:department.searchMember")}</Label>
            <SearchInput placeholder={t("bs:subjectSearch.userPlaceholder")} {...search.inputProps} />
          </div>

          <div
            className="max-h-[240px] overflow-y-auto rounded-md border p-2"
            onScroll={(event) => {
              const el = event.currentTarget
              if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) search.loadMore()
            }}
          >
            {search.tooLong || search.failed || search.loading ? (
              <SubjectSearchStatus
                tooLong={search.tooLong}
                failed={search.failed}
                loading={search.loading}
                onRetry={search.retry}
              />
            ) : users.length === 0 ? (
              <div className="py-4 text-center text-sm text-muted-foreground">
                {keyword ? t("bs:subjectSearch.emptyUsers") : t("bs:department.searchMember")}
              </div>
            ) : (
              users.map((u) => (
                <div
                  key={u.user_id}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-accent"
                  onClick={() => toggleUser(u.user_id)}
                >
                  <Checkbox checked={selectedIds.has(u.user_id)} />
                  <span className="text-sm">{u.user_name}</span>
                  <SubjectBusinessId value={u.external_id} />
                </div>
              ))
            )}
          </div>

          {!search.loading && !search.failed && !search.tooLong && users.length < search.total && !!search.normalized && (
            <Button type="button" variant="link" onClick={search.loadMore}>
              {t("bs:subjectSearch.loadMore")}
            </Button>
          )}

          {selectedIds.size > 0 && (
            <p className="text-sm text-muted-foreground">
              {t("bs:department.selectMembers")}: {selectedIds.size}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outlined" onClick={onClose} color="default">
            {t("cancel")}
          </Button>
          <Button onClick={handleSubmit} disabled={loading || selectedIds.size === 0}>
            {t("confirmButton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
