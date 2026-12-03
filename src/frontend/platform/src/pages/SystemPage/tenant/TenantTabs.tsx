import { Button, Input, Pagination, SearchInput, Tag, toast } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { SubjectSearchStatus } from "@/components/bs-comp/selectComponent/SubjectSearchStatus"
import { useSubjectTable } from "@/components/bs-comp/selectComponent/useSubjectTable"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/bs-ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/bs-ui/table"
import {
  getTenantQuotaApi,
  getTenantUsersApi,
  grantTenantAdminApi,
  listTenantAdminsApi,
  revokeTenantAdminApi,
  setTenantQuotaApi,
} from "@/controllers/API/tenant"
import { usePaginationLocale } from "@/hooks/usePaginationLocale"
import { showApiError } from "@/controllers/request"
import type { TenantAdminUser, TenantQuota, TenantUser } from "@/types/api/tenant"
import { formatIsoDateTime } from "@/util/utils"
import { EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageToolbar, SaveBar } from "../shell"
import { validateGbFloat } from "./tenantShared"

function Initial({ name }: { name: string }) {
  return (
    <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs">
      {name?.charAt(0)}
    </div>
  )
}

const MEMBER_PAGE_SIZE = 20

type Member = TenantUser & { external_id?: string | null }

/** Members: read-only. Membership follows the primary department (F024), so edits happen in the organization chart. */
export function MembersTab({ tenantId, root }: { tenantId: number; root: boolean }) {
  const { t } = useTranslation("bs")
  const [keyword, setKeyword] = useState("")
  const [searchKeyword, setSearchKeyword] = useState("")
  const [members, setMembers] = useState<Member[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [adminIds, setAdminIds] = useState<Set<number>>(new Set())

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true)
      setPage(nextPage)
      try {
        const res = await getTenantUsersApi(tenantId, {
          page: nextPage,
          page_size: MEMBER_PAGE_SIZE,
          keyword: searchKeyword || undefined,
        })
        setMembers(res.data ?? [])
        setTotal(res.total ?? 0)
        setFailed(false)
      } catch (error) {
        showApiError(error)
        setFailed(true)
      } finally {
        setLoading(false)
      }
    },
    [tenantId, searchKeyword],
  )

  useEffect(() => {
    void load(1)
  }, [load])

  useEffect(() => {
    if (root) return
    listTenantAdminsApi(tenantId)
      .then((res) => setAdminIds(new Set(res?.user_ids ?? [])))
      .catch(showApiError)
  }, [tenantId, root])

  return (
    <div>
      <PageToolbar
        hint={t("tenant.membersHint")}
        search={{
          value: keyword,
          placeholder: t("tenant.searchUser"),
          onChange: setKeyword,
          onSearch: (value) => {
            if (value.trim() === searchKeyword) void load(1)
            else setSearchKeyword(value.trim())
          },
        }}
      />
      {failed && <LoadFailedAlert onRetry={() => void load(page)} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("system.username")}</TableHead>
            <TableHead>{t("tenant.colEmail")}</TableHead>
            <TableHead>{t("tenant.colJoinTime")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading && members.length === 0 && <LoadingRow colSpan={3} />}
          {!loading && !failed && members.length === 0 && <EmptyRow colSpan={3} text={t("tenant.noData")} />}
          {members.map((member) => (
            <TableRow key={member.user_id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Initial name={member.user_name} />
                  <span>{member.user_name}</span>
                  {adminIds.has(member.user_id) && (
                    <Tag size="small" className="shrink-0 whitespace-nowrap">
                      {t("tenant.adminBadge")}
                    </Tag>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">{member.external_id || "-"}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {member.join_time ? formatIsoDateTime(member.join_time) : "-"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ListPager
        current={page}
        pageSize={MEMBER_PAGE_SIZE}
        total={total}
        disabled={loading}
        onChange={(next) => void load(next)}
      />
    </div>
  )
}

/** Pick one of the tenant's own members and make them an admin; every grant takes effect at once. */
function AddAdminDialog({
  open,
  onOpenChange,
  tenantId,
  adminIds,
  onGranted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  tenantId: number
  adminIds: Set<number>
  onGranted: () => void
}) {
  const { t } = useTranslation("bs")
  const paginationLocale = usePaginationLocale()
  const [pendingId, setPendingId] = useState<number | null>(null)
  const {
    page,
    pageSize,
    data: members,
    total,
    setPage,
    subjectSearch,
  } = useSubjectTable<Member>({ pageSize: 5 }, (param, signal) =>
    getTenantUsersApi(tenantId, { page: param.page, page_size: param.pageSize, keyword: param.keyword }, { signal }),
  )

  const grant = (userId: number) => {
    setPendingId(userId)
    grantTenantAdminApi(tenantId, userId)
      .then(() => {
        toast.show({ type: "success", message: String(t("updateSuccess")) })
        onGranted()
      })
      .catch(showApiError)
      .finally(() => setPendingId(null))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("tenant.addAdmin")}</DialogTitle>
        </DialogHeader>
        <SearchInput placeholder={t("tenant.adminSearchPlaceholder")} {...subjectSearch.inputProps} />
        <SubjectSearchStatus
          tooLong={subjectSearch.tooLong}
          failed={subjectSearch.failed}
          loading={subjectSearch.loading}
          empty={!members.length}
          onRetry={subjectSearch.retry}
        />
        <ul>
          {members.map((user) => (
            <li key={user.user_id} className="flex items-center justify-between rounded-md px-3 py-2 hover:bg-muted/50">
              <div className="flex min-w-0 items-center gap-2">
                <Initial name={user.user_name} />
                <span className="truncate">{user.user_name}</span>
                {user.external_id && <span className="truncate text-xs text-muted-foreground">{user.external_id}</span>}
              </div>
              {adminIds.has(user.user_id) ? (
                <Tag size="small" className="shrink-0 whitespace-nowrap">
                  {t("tenant.alreadyAdmin")}
                </Tag>
              ) : (
                <Button
                  type="button"
                  size="small"
                  variant="link"
                  loading={pendingId === user.user_id}
                  disabled={pendingId !== null}
                  onClick={() => grant(user.user_id)}
                >
                  {t("tenant.promoteAdmin")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {total > pageSize && (
          <div className="flex justify-end">
            <Pagination
              locale={paginationLocale}
              size="small"
              simple
              current={page}
              pageSize={pageSize}
              total={total}
              onChange={(next: number) => setPage(next)}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outlined" color="default" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Admins of this tenant. The root tenant is run by global super admins, so there is nothing to edit there. */
export function AdminsTab({
  tenantId,
  root,
  readonly,
  onChanged,
}: {
  tenantId: number
  root: boolean
  readonly: boolean
  onChanged: () => void
}) {
  const { t } = useTranslation("bs")
  const [admins, setAdmins] = useState<TenantAdminUser[]>([])
  const [loading, setLoading] = useState(!root)
  const [failed, setFailed] = useState(false)
  const [addOpen, setAddOpen] = useState(false)

  const load = useCallback(async () => {
    if (root) return
    setLoading(true)
    try {
      const res = await listTenantAdminsApi(tenantId)
      setAdmins(res?.users ?? [])
      setFailed(false)
    } catch (error) {
      showApiError(error)
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [tenantId, root])

  useEffect(() => {
    void load()
  }, [load])

  if (root) return <p className="text-sm text-muted-foreground">{t("tenant.adminRootManaged")}</p>

  const revoke = (admin: TenantAdminUser) => {
    bsConfirm({
      title: t("tenant.revokeAdmin"),
      desc: t("tenant.confirmRevokeAdmin"),
      variant: "destructive",
      onOk: async (next) => {
        await revokeTenantAdminApi(tenantId, admin.user_id)
        toast.show({ type: "success", message: String(t("updateSuccess")) })
        next()
        void load()
        onChanged()
      },
    })
  }

  return (
    <div>
      <PageToolbar
        hint={t("tenant.adminDialogDesc")}
        actions={
          !readonly && (
            <Button onClick={() => setAddOpen(true)}>
              <Outlined.Plus aria-hidden="true" className="mr-1 size-4" />
              {t("tenant.addAdmin")}
            </Button>
          )
        }
      />
      {failed && <LoadFailedAlert onRetry={() => void load()} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("system.username")}</TableHead>
            <TableHead className="text-right">{t("tenant.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading && admins.length === 0 && <LoadingRow colSpan={2} />}
          {!loading && !failed && admins.length === 0 && <EmptyRow colSpan={2} text={t("tenant.noAdminYet")} />}
          {admins.map((admin) => (
            <TableRow key={admin.user_id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Initial name={admin.user_name} />
                  <span>{admin.user_name}</span>
                </div>
              </TableCell>
              <TableCell className="text-right">
                {!readonly && (
                  <Button size="small" variant="link" color="danger" onClick={() => revoke(admin)}>
                    {t("tenant.revokeAdmin")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <AddAdminDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        tenantId={tenantId}
        adminIds={new Set(admins.map((a) => a.user_id))}
        onGranted={() => {
          void load()
          onChanged()
        }}
      />
    </div>
  )
}

/** Quota: one dimension today, knowledge-base storage in GB; empty means unlimited. */
export function QuotaTab({ tenantId, onChanged }: { tenantId: number; onChanged: () => void }) {
  const { t } = useTranslation("bs")
  const [quota, setQuota] = useState<TenantQuota | null>(null)
  const [saved, setSaved] = useState("")
  const [value, setValue] = useState("")
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await getTenantQuotaApi(tenantId)
      const raw = (res?.quota_config ?? {}).storage_gb
      // -1 means unlimited; show it as an empty box so the admin can keep it open or type a cap.
      const text = raw === -1 || raw == null ? "" : String(raw)
      setQuota(res)
      setSaved(text)
      setValue(text)
      setFailed(false)
    } catch (error) {
      showApiError(error)
      setFailed(true)
    }
  }, [tenantId])

  useEffect(() => {
    void load()
  }, [load])

  const error = validateGbFloat(value, t)
  const dirty = value !== saved

  const save = async () => {
    if (error) return
    setSaving(true)
    try {
      // Round to one decimal so trailing zeros never surface a validation error after reload.
      await setTenantQuotaApi(tenantId, value === "" ? {} : { storage_gb: Math.round(Number(value) * 10) / 10 })
      toast.show({ type: "success", message: String(t("updateSuccess")) })
      await load()
      onChanged()
    } catch (err) {
      showApiError(err)
    } finally {
      setSaving(false)
    }
  }

  if (failed) return <LoadFailedAlert onRetry={() => void load()} />

  const used = quota?.usage?.storage_gb
  return (
    <section className="max-w-xl rounded-md border p-4">
      <h2 className="font-semibold">{t("tenant.quota")}</h2>
      <div className="mt-4">
        <label htmlFor="tenant-quota-storage" className="text-sm font-medium">
          {t("tenant.knowledgeStorageUsage")} (GB)
          {used != null && <span className="ml-2 text-xs font-normal text-muted-foreground">({used})</span>}
        </label>
        <Input
          id="tenant-quota-storage"
          type="number"
          className="mt-1 w-40"
          status={error ? "error" : "default"}
          value={value}
          min={0.1}
          max={99999}
          step={0.1}
          placeholder={t("tenant.quotaPlaceholder")}
          onChange={(e) => setValue(e.target.value)}
        />
        {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
      </div>
      <SaveBar dirty={dirty} saving={saving} disabled={!!error || !quota} onSave={save} onCancel={() => setValue(saved)} />
    </section>
  )
}
