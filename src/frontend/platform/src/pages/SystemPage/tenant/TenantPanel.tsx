import { Alert, Button, Input, Tag, toast } from "@bisheng/ui"
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { LoadingState } from "@/components/bs-icons/loading/LoadingState"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { unmountTenantApi } from "@/controllers/API/department"
import { getTenantApi, updateTenantApi, updateTenantStatusApi } from "@/controllers/API/tenant"
import { showApiError } from "@/controllers/request"
import type { TenantDetail as TenantDetailData } from "@/types/api/tenant"
import { formatIsoDateTime } from "@/util/utils"
import { InfoHint, LoadFailedAlert, SaveBar } from "../shell"
import { DeleteTenantDialog } from "./DeleteTenantDialog"
import { AdminsTab, QuotaTab, type QuotaHandle } from "./TenantTabs"
import { isRootTenant, TENANT_STATUS_COLORS } from "./tenantShared"

interface Props {
  tenantId: number
  /** Name, status, admins or quota changed: the tree markers and the overview list should refresh. */
  onChanged: () => void
  /** The department stopped being a sub-tenant (unmounted or deleted): leave the tenant panel. */
  onGone: () => void
  /**
   * Hosted in the tenant settings dialog, which has one save button for everything: the name and quota
   * save rows go away, and the dialog asks this panel to save through the handle.
   */
  embedded?: boolean
  onDirtyChange?: (dirty: boolean) => void
  /**
   * The tenant name is the name of its root department and is edited only there. When set, the name is shown
   * read-only with this text under it.
   */
  nameReadonlyHint?: ReactNode
  /** Called as the name is edited. */
  onNameChange?: (name: string) => void
  /** Extra sections shown right after the tenant info. */
  children?: ReactNode
}

export interface TenantPanelHandle {
  dirty: boolean
  save: () => Promise<boolean>
}

function DangerRow({ title, desc, action }: { title: ReactNode; desc: ReactNode; action: ReactNode }) {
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
 * The tenant tab of the "tenant settings" dialog of a department upgraded to a sub-tenant: overview,
 * admins, quota and the danger zone, stacked flat. Members are not repeated here: they are exactly
 * the department's own member table on the page behind the dialog.
 */
export const TenantPanel = forwardRef<TenantPanelHandle, Props>(function TenantPanel(
  { tenantId, onChanged, onGone, embedded = false, onDirtyChange, nameReadonlyHint, onNameChange, children },
  ref,
) {
  const { t } = useTranslation("bs")
  const [detail, setDetail] = useState<TenantDetailData | null>(null)
  const [failed, setFailed] = useState(false)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const quotaRef = useRef<QuotaHandle>(null)
  const [quotaDirty, setQuotaDirty] = useState(false)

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

  const nameDirty = detail != null && name !== detail.tenant_name
  const dirty = nameDirty || quotaDirty
  const saveAllRef = useRef<() => Promise<boolean>>(async () => true)
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  useImperativeHandle(ref, () => ({ dirty, save: () => saveAllRef.current() }))

  if (failed) return <LoadFailedAlert onRetry={() => void reload()} text={t("tenant.notFound")} />
  if (!detail) return <LoadingState label={t("sysIa.common.loading")} />

  const root = isRootTenant(detail)
  const archived = detail.status === "archived"
  const active = detail.status === "active"

  const saveName = async (): Promise<boolean> => {
    if (!name.trim()) return false
    setSaving(true)
    try {
      // Only the name is editable here; logo and contact fields have no place in this screen.
      await updateTenantApi(detail.id, { tenant_name: name.trim() })
      toast.show({ type: "success", message: String(t("updateSuccess")) })
      refreshAll()
      return true
    } catch (error) {
      showApiError(error)
      return false
    } finally {
      setSaving(false)
    }
  }
  saveAllRef.current = async () => {
    if (nameDirty && !(await saveName())) return false
    if (quotaDirty) return quotaRef.current ? quotaRef.current.save() : true
    return true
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
        onChanged()
        onGone()
      },
    })
  }

  return (
    <div className="space-y-6 [&>section+section]:border-t [&>section+section]:pt-6" data-tenant-panel>
      <section>
        <div className="mb-4 flex items-center gap-2">
          <h2 className="font-semibold">{t("tenant.info")}</h2>
          <Tag size="small" dot color={TENANT_STATUS_COLORS[detail.status] ?? "default"}>
            {t(`tenant.status.${detail.status}`)}
          </Tag>
        </div>
        <div className="max-w-xl space-y-4">
          <div>
            <label htmlFor="tenant-name" className="text-sm font-medium">
              {t("tenant.name")} {!nameReadonlyHint && <span className="text-red-500">*</span>}
            </label>
            <Input
              id="tenant-name"
              className="mt-1"
              value={name}
              maxLength={embedded ? 50 : 128}
              showCount
              disabled={archived || !!nameReadonlyHint}
              onChange={(e) => {
                setName(e.target.value)
                onNameChange?.(e.target.value)
              }}
            />
            {nameReadonlyHint && <p className="mt-1 text-xs text-muted-foreground">{nameReadonlyHint}</p>}
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <label htmlFor="tenant-code" className="text-sm font-medium">
                {t("tenant.code")}
              </label>
              <InfoHint lines={[t("tenant.overviewHint")]} />
            </div>
            <Input id="tenant-code" className="mt-1" value={detail.tenant_code} disabled />
          </div>
          <div className="text-sm text-muted-foreground">
            {t("tenant.createdAt")}：{detail.create_time ? formatIsoDateTime(detail.create_time) : "-"}
          </div>
        </div>
        {!archived && !embedded && (
          <SaveBar
            dirty={name !== detail.tenant_name}
            saving={saving}
            disabled={!name.trim()}
            onSave={saveName}
            onCancel={() => setName(detail.tenant_name)}
          />
        )}
      </section>

      {children}

      <section>
        <h2 className="mb-2 font-semibold">{t("tenant.tab.admins")}</h2>
        <AdminsTab tenantId={detail.id} root={root} readonly={archived} onChanged={onChanged} />
      </section>

      <section>
        <h2 className="mb-4 font-semibold">{t("tenant.tab.quota")}</h2>
        <div className="max-w-xl">
          <QuotaTab ref={quotaRef} tenantId={detail.id} onChanged={onChanged} embedded={embedded} onDirtyChange={setQuotaDirty} />
        </div>
      </section>

      {/* The only boxed section on the page: it needs to stand apart from ordinary settings. */}
      <section className="rounded-lg border border-destructive/30 p-4">
        <h2 className="font-semibold text-destructive">{t("tenant.dangerZone")}</h2>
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
          onGone()
        }}
      />
    </div>
  )
})
