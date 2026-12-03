import { Button, Select, Tag } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useSearchParams } from "react-router-dom"
import { useSelectLabels } from "@/components/bs-comp/formFields/useSelectLabels"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/bs-ui/table"
import { getTenantsApi } from "@/controllers/API/tenant"
import { showApiError } from "@/controllers/request"
import type { Tenant } from "@/types/api/tenant"
import { formatIsoDateTime } from "@/util/utils"
import { displayTenantName } from "@/utils/tenantDisplayName"
import { EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageToolbar } from "../shell"
import { CreateSubTenantDialog } from "./CreateSubTenantDialog"
import { TenantDetail } from "./TenantDetail"
import { isRootTenant, TENANT_STATUS_COLORS } from "./tenantShared"

const PAGE_SIZE = 20
const ADMIN_NAMES_SHOWN = 2
const COL_SPAN = 8

function AdminSummary({ tenant }: { tenant: Tenant }) {
  const { t } = useTranslation("bs")
  // The root tenant is administered by global super admins; Child Admin grants are rejected (19204).
  if (isRootTenant(tenant)) return <span className="text-muted-foreground">{t("tenant.adminRootManaged")}</span>
  const admins = tenant.admin_users
  if (admins == null) return <span className="text-muted-foreground">{t("tenant.adminLookupFailed")}</span>
  if (!admins.length) {
    return (
      <Tag size="small" color="warning" className="shrink-0 whitespace-nowrap">
        {t("tenant.adminNotSet")}
      </Tag>
    )
  }
  const names = admins
    .slice(0, ADMIN_NAMES_SHOWN)
    .map((a) => a.user_name)
    .join(t("tenant.adminNameSeparator"))
  const rest = admins.length - ADMIN_NAMES_SHOWN
  return (
    <span className="block max-w-56 truncate" title={admins.map((a) => a.user_name).join(", ")}>
      {names}
      {rest > 0 && <span className="text-muted-foreground"> {t("tenant.adminMore", { total: admins.length })}</span>}
    </span>
  )
}

function storageText(tenant: Tenant) {
  const used = tenant.storage_used_gb
  const quota = tenant.storage_quota_gb
  if (quota != null) return `${used ?? 0} / ${quota} GB`
  return used != null ? `${used} GB` : "-"
}

/**
 * Tenant management (root super admin only): a list page whose rows open a detail page,
 * the same shape as service accounts. `?tenant=<id>` opens a detail directly so the
 * sub-tenant badge on the department tree can link here.
 */
export function TenantManagement() {
  const { t } = useTranslation("bs")
  const selectLabels = useSelectLabels()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedId = Number(searchParams.get("tenant")) || null

  const [keyword, setKeyword] = useState("")
  const [searchKeyword, setSearchKeyword] = useState("")
  const [status, setStatus] = useState("")
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const load = useCallback(
    async (nextPage: number) => {
      setLoading(true)
      setPage(nextPage)
      try {
        const res = await getTenantsApi({
          keyword: searchKeyword || undefined,
          status: status || undefined,
          page: nextPage,
          page_size: PAGE_SIZE,
        })
        setTenants(res.data ?? [])
        setTotal(res.total ?? 0)
        setFailed(false)
      } catch (error) {
        showApiError(error)
        setFailed(true)
      } finally {
        setLoading(false)
      }
    },
    [searchKeyword, status],
  )

  useEffect(() => {
    void load(1)
  }, [load])

  const openDetail = (id: number) => {
    const next = new URLSearchParams(searchParams)
    next.set("tenant", String(id))
    setSearchParams(next)
  }
  const closeDetail = () => {
    const next = new URLSearchParams(searchParams)
    next.delete("tenant")
    setSearchParams(next)
  }

  if (selectedId) {
    return (
      <TenantDetail
        tenantId={selectedId}
        onBack={() => {
          closeDetail()
          void load(page)
        }}
        onChanged={() => void load(page)}
      />
    )
  }

  return (
    <div>
      <PageToolbar
        hint={t("tenant.listHint")}
        search={{
          value: keyword,
          placeholder: t("tenant.search"),
          onChange: setKeyword,
          onSearch: (value) => {
            if (value.trim() === searchKeyword) void load(1)
            else setSearchKeyword(value.trim())
          },
        }}
        filters={
          <Select
            {...selectLabels}
            aria-label={t("tenant.statusFilter")}
            className="w-40"
            value={status}
            options={[
              { value: "", label: t("tenant.statusAll") },
              { value: "active", label: t("tenant.status.active") },
              { value: "disabled", label: t("tenant.status.disabled") },
              { value: "archived", label: t("tenant.status.archived") },
            ]}
            onChange={(value) => setStatus(String(value ?? ""))}
          />
        }
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Outlined.Plus aria-hidden="true" className="mr-1 size-4" />
            {t("tenant.newSub")}
          </Button>
        }
      />
      {failed && <LoadFailedAlert onRetry={() => void load(page)} text={t("tenant.loadFailed")} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("tenant.name")}</TableHead>
            <TableHead>{t("tenant.code")}</TableHead>
            <TableHead>{t("tenant.colStatus")}</TableHead>
            <TableHead>{t("tenant.adminColumn")}</TableHead>
            <TableHead>{t("tenant.userCount")}</TableHead>
            <TableHead>{t("tenant.storageUsage")}</TableHead>
            <TableHead>{t("tenant.createdAt")}</TableHead>
            <TableHead className="text-right">{t("tenant.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading && tenants.length === 0 && <LoadingRow colSpan={COL_SPAN} />}
          {!loading && !failed && tenants.length === 0 && <EmptyRow colSpan={COL_SPAN} text={t("tenant.empty")} />}
          {tenants.map((tenant) => (
            <TableRow key={tenant.id}>
              <TableCell className="font-medium">
                <span className="block max-w-56 truncate" title={displayTenantName(tenant.tenant_name)}>
                  {displayTenantName(tenant.tenant_name)}
                </span>
              </TableCell>
              <TableCell className="text-muted-foreground">{tenant.tenant_code}</TableCell>
              <TableCell>
                <Tag
                  size="small"
                  dot
                  color={TENANT_STATUS_COLORS[tenant.status] ?? "default"}
                  className="shrink-0 whitespace-nowrap"
                >
                  {t(`tenant.status.${tenant.status}`)}
                </Tag>
              </TableCell>
              <TableCell>
                <AdminSummary tenant={tenant} />
              </TableCell>
              <TableCell>{tenant.user_count}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">{storageText(tenant)}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {tenant.create_time ? formatIsoDateTime(tenant.create_time) : "-"}
              </TableCell>
              <TableCell className="whitespace-nowrap text-right">
                <Button size="small" variant="link" onClick={() => openDetail(tenant.id)}>
                  {t("tenant.detail")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ListPager current={page} pageSize={PAGE_SIZE} total={total} disabled={loading} onChange={(next) => void load(next)} />
      <CreateSubTenantDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSettled={(createdId) => {
          void load(1)
          if (createdId) openDetail(createdId)
        }}
      />
    </div>
  )
}
