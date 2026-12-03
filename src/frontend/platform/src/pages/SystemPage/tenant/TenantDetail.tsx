import { Alert, Button, Input, Tabs, Tag, toast } from "@bisheng/ui"
import { useCallback, useEffect, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { LoadingState } from "@/components/bs-icons/loading/LoadingState"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { unmountTenantApi } from "@/controllers/API/department"
import { getTenantApi, updateTenantApi, updateTenantStatusApi } from "@/controllers/API/tenant"
import { showApiError } from "@/controllers/request"
import type { TenantDetail as TenantDetailData } from "@/types/api/tenant"
import { formatIsoDateTime } from "@/util/utils"
import { displayTenantName } from "@/utils/tenantDisplayName"
import { DetailFrame, LoadFailedAlert, SaveBar } from "../shell"
import { DeleteTenantDialog } from "./DeleteTenantDialog"
import { AdminsTab, MembersTab, QuotaTab } from "./TenantTabs"
import { isRootTenant, TENANT_STATUS_COLORS } from "./tenantShared"

interface Props {
  tenantId: number
  onBack: () => void
  /** The list behind this page should refresh (name, status, admins or quota changed). */
  onChanged: () => void
}

function DangerRow({
  title,
  desc,
  action,
}: {
  title: ReactNode
  desc: ReactNode
  action: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-t py-3 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-medium">{title}</div>
        <p className="mt-0.5 text-xs text-muted-foreground">{desc}</p>
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  )
}

/**
 * Tenant detail: overview (rename + danger zone), members, admins and quota.
 * Every destructive action says what will happen before it runs; the root tenant has none of them.
 */
export function TenantDetail({ tenantId, onBack, onChanged }: Props) {
  const { t } = useTranslation("bs")
  const [detail, setDetail] = useState<TenantDetailData | null>(null)
  const [failed, setFailed] = useState(false)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const reload = useCallback(async () => {
    try {
      const res = await getTenantApi(tenantId)
      setDetail(res)
      setName(res.tenant_name)
      setFailed(false)
    } catch (error) {
      showApiError(error)
      setFailed(true)
    }
  }, [tenantId])

  useEffect(() => {
    setDetail(null)
    void reload()
  }, [reload])

  const refreshAll = () => {
    void reload()
    onChanged()
  }

  if (failed) {
    return (
      <DetailFrame title={t("tenant.management")} onBack={onBack}>
        <LoadFailedAlert onRetry={() => void reload()} text={t("tenant.notFound")} />
      </DetailFrame>
    )
  }
  if (!detail) {
    return (
      <DetailFrame title={t("tenant.management")} onBack={onBack}>
        <LoadingState label={t("sysIa.common.loading")} />
      </DetailFrame>
    )
  }

  const root = isRootTenant(detail)
  const archived = detail.status === "archived"
  const active = detail.status === "active"

  const saveName = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      // Only the name is editable here; logo and contact fields have no place in this screen.
      await updateTenantApi(detail.id, { tenant_name: name.trim() })
      toast.show({ type: "success", message: String(t("updateSuccess")) })
      refreshAll()
    } catch (error) {
      showApiError(error)
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = () => {
    if (!active) {
      updateTenantStatusApi(detail.id, "active")
        .then(() => {
          toast.show({ type: "success", message: String(t("updateSuccess")) })
          refreshAll()
        })
        .catch(showApiError)
      return
    }
    bsConfirm({
      title: t("tenant.disable"),
      desc: t("tenant.confirmDisable"),
      okTxt: t("tenant.disable"),
      variant: "destructive",
      onOk: async (next) => {
        await updateTenantStatusApi(detail.id, "disabled")
        toast.show({ type: "success", message: String(t("updateSuccess")) })
        next()
        refreshAll()
      },
    })
  }

  const unmount = () => {
    if (detail.root_dept_id == null) return
    const deptId = detail.root_dept_id
    bsConfirm({
      title: t("tenant.unmountTitle"),
      desc: t("tenant.unmountConfirm"),
      okTxt: t("tenant.unmountOk"),
      variant: "destructive",
      onOk: async (next) => {
        const res = await unmountTenantApi(deptId)
        const moved = Object.values(res?.migrated_counts ?? {}).reduce((sum, n) => sum + Number(n || 0), 0)
        toast.show({ type: "success", message: String(t("tenant.unmountResult", { count: moved })) })
        next()
        refreshAll()
      },
    })
  }

  const overview = (
    <div className="space-y-6">
      <section className="max-w-xl rounded-md border p-4">
        <h2 className="font-semibold">{t("tenant.tab.overview")}</h2>
        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="tenant-name" className="text-sm font-medium">
              {t("tenant.name")} <span className="text-red-500">*</span>
            </label>
            <Input
              id="tenant-name"
              className="mt-1"
              value={name}
              maxLength={128}
              showCount
              disabled={archived}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="tenant-code" className="text-sm font-medium">
              {t("tenant.code")}
            </label>
            <Input id="tenant-code" className="mt-1" value={detail.tenant_code} disabled />
            <p className="mt-1 text-xs text-muted-foreground">{t("tenant.overviewHint")}</p>
          </div>
          <div className="text-sm text-muted-foreground">
            {t("tenant.createdAt")}：{detail.create_time ? formatIsoDateTime(detail.create_time) : "-"}
          </div>
        </div>
        {!archived && (
          <SaveBar
            dirty={name !== detail.tenant_name}
            saving={saving}
            disabled={!name.trim()}
            onSave={saveName}
            onCancel={() => setName(detail.tenant_name)}
          />
        )}
      </section>

      <section className="max-w-xl rounded-md border p-4">
        <h2 className="font-semibold">{t("tenant.dangerZone")}</h2>
        <div className="mt-4">
          {root && <Alert type="info" description={t("tenant.rootProtected")} />}
          {!root && archived && <Alert type="warning" className="mb-4" description={t("tenant.archivedReadonly")} />}
          {!root && !archived && (
            <DangerRow
              title={active ? t("tenant.disable") : t("tenant.enable")}
              desc={t("tenant.dangerDisableDesc")}
              action={
                <Button variant="outlined" color={active ? "danger" : "default"} onClick={toggleStatus}>
                  {active ? t("tenant.disable") : t("tenant.enable")}
                </Button>
              }
            />
          )}
          {!root && !archived && detail.root_dept_id != null && (
            <DangerRow
              title={t("tenant.unmount")}
              desc={t("tenant.dangerUnmountDesc")}
              action={
                <Button variant="outlined" color="danger" onClick={unmount}>
                  {t("tenant.unmount")}
                </Button>
              }
            />
          )}
          {!root && (
            <DangerRow
              title={t("tenant.delete")}
              desc={t("tenant.dangerDeleteDesc")}
              action={
                <Button variant="outlined" color="danger" disabled={active} onClick={() => setDeleteOpen(true)}>
                  {t("delete")}
                </Button>
              }
            />
          )}
        </div>
      </section>
      <DeleteTenantDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        tenantId={detail.id}
        tenantCode={detail.tenant_code}
        onDeleted={() => {
          onChanged()
          onBack()
        }}
      />
    </div>
  )

  return (
    <DetailFrame
      title={displayTenantName(detail.tenant_name)}
      marker={
        <Tag size="small" dot color={TENANT_STATUS_COLORS[detail.status] ?? "default"}>
          {t(`tenant.status.${detail.status}`)}
        </Tag>
      }
      onBack={onBack}
    >
      <Tabs
        defaultActiveKey="overview"
        className="[&>div:first-child]:shrink-0 [&>[role=tabpanel]>div]:mt-2"
        items={[
          { key: "overview", label: t("tenant.tab.overview"), children: overview },
          { key: "members", label: t("tenant.tab.members"), children: <MembersTab tenantId={detail.id} root={root} /> },
          {
            key: "admins",
            label: t("tenant.tab.admins"),
            children: <AdminsTab tenantId={detail.id} root={root} readonly={archived} onChanged={onChanged} />,
          },
          { key: "quota", label: t("tenant.tab.quota"), children: <QuotaTab tenantId={detail.id} onChanged={onChanged} /> },
        ]}
      />
    </DetailFrame>
  )
}
