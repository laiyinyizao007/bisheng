import { isNumberDraftWithinBounds } from '@/utils/fieldValidation';
import { Button, Input, toast } from '@bisheng/ui';
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";
import { RadioGroup,Radio as RadioGroupItem,Switch,Tag } from "@bisheng/ui";





import {
Table,
TableBody,
TableCell,
TableHead,
TableHeader,
TableRow,
} from "@/components/bs-ui/table";

import {
getPersonalTokenSettingApi,
listPersonalTokensApi,
revokePersonalTokenApi,
updatePersonalTokenSettingApi,
} from "@/controllers/API/personalToken";
import { showApiError } from "@/controllers/request";
import type { PersonalTokenDataScope,PersonalTokenLedgerItem,PersonalTokenSetting } from "@/types/api/openApi";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";

const PAGE_SIZE = 20
import { locationContext } from "@/contexts/locationContext";
import { useTranslation } from "react-i18next";
import { ColumnResizeHandle, useResizableColumns, type ResizableColumnDef } from "@/components/bs-ui/table/useResizableColumns";
import { cname } from "@/components/bs-ui/utils";
import { EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageSaveBar, SettingsSection } from "../../shell";

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "-"
}

export function PersonalToken() {
  const { t } = useTranslation()
  const { appConfig } = useContext(locationContext)
  // The policy row is per tenant; on a single-tenant deployment "tenant policy"
  // names a concept the rest of the console never shows, so it reads as
  // "token policy" there. Same setting, same endpoint — copy only.
  const multiTenantEnabled = !!appConfig?.multiTenantEnabled
  const settingsTitleKey = multiTenantEnabled
    ? "openApiManagement.personalToken.settings"
    : "openApiManagement.personalToken.settingsSingle"
  const settingsSavedKey = multiTenantEnabled
    ? "openApiManagement.personalToken.settingsSaved"
    : "openApiManagement.personalToken.settingsSavedSingle"
  const [setting, setSetting] = useState<PersonalTokenSetting | null>(null)
  const [enabled, setEnabled] = useState(false)
  const [ttlDays, setTtlDays] = useState(365)
  const [dataScope, setDataScope] = useState<PersonalTokenDataScope>("all_visible")
  const [saving, setSaving] = useState(false)
  const [items, setItems] = useState<PersonalTokenLedgerItem[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [listLoading, setListLoading] = useState(true)
  const [listFailed, setListFailed] = useState(false)
  const loadList = useCallback(async (nextPage: number) => {
    setListLoading(true)
    setPage(nextPage)
    try {
      const res = await listPersonalTokensApi({ page: nextPage, page_size: PAGE_SIZE })
      setItems(res.data ?? [])
      setTotal(res.total ?? 0)
      setListFailed(false)
    } catch (error) {
      showApiError(error)
      setListFailed(true)
    } finally {
      setListLoading(false)
    }
  }, [])
  useEffect(() => {
    void loadList(1)
  }, [loadList])
  // Eight columns: wide tables are resizable, the same as the member and role tables.
  const ledgerCols = useMemo((): ResizableColumnDef[] => [
    { defaultWidth: 160, minWidth: 120 },
    { defaultWidth: 180, minWidth: 140 },
    { defaultWidth: 180, minWidth: 120 },
    { defaultWidth: 170, minWidth: 130 },
    { defaultWidth: 170, minWidth: 130 },
    { defaultWidth: 170, minWidth: 130 },
    { defaultWidth: 110, minWidth: 90 },
    { defaultWidth: 100, minWidth: 80 },
  ], [])
  const rc = useResizableColumns(ledgerCols)
  const lastCol = ledgerCols.length - 1

  const load = useCallback(async () => {
    const nextSetting = await getPersonalTokenSettingApi()
    if (!nextSetting) return
    setSetting(nextSetting)
    setEnabled(nextSetting.pat_enabled)
    setTtlDays(nextSetting.pat_ttl_days)
    setDataScope(nextSetting.data_scope)
  }, [])

  useEffect(() => {
    void load().catch(showApiError)
  }, [load])

  const applySetting = (next: PersonalTokenSetting) => {
    setSetting(next)
    setEnabled(next.pat_enabled)
    setTtlDays(next.pat_ttl_days)
    setDataScope(next.data_scope)
  }

  const doSave = async () => {
    setSaving(true)
    try {
      const next = await updatePersonalTokenSettingApi({ pat_enabled: enabled, pat_ttl_days: ttlDays, data_scope: dataScope })
      if (!next) return

      applySetting(next)
      toast.show({ type: "success", message: String(t(settingsSavedKey) ?? '') })
    } finally {
      setSaving(false)
    }
  }

  // 同配置卡：有改动才能保存，改动时出现"取消"
  const dirty = !!setting && (enabled !== setting.pat_enabled || ttlDays !== setting.pat_ttl_days || dataScope !== setting.data_scope)
  const handleCancel = () => {
    if (setting) applySetting(setting)
  }

  const handleSave = () => {
        if ((String((ttlDays) ?? '') !== '' && (!Number.isFinite(Number(ttlDays)) || Number(ttlDays) < 1 || Number(ttlDays) > 365))) return;

    if (saving) return
    // Narrowing hits every issued key immediately — confirm before tightening;
    // widening back needs no ceremony.
    if (dataScope === "personal_only" && setting?.data_scope !== "personal_only") {
      bsConfirm({
        title: t("openApiManagement.personalToken.tightenConfirmTitle"),
        desc: t("openApiManagement.personalToken.tightenConfirmBody"),
        okTxt: t("openApiManagement.personalToken.tightenConfirmOk"),
        onOk: async (close) => {
          await doSave()
          close()
        },
      })
      return
    }
    void doSave().catch(showApiError)
  }

  const handleRevoke = (item: PersonalTokenLedgerItem) => {
    bsConfirm({
      title: t("openApiManagement.personalToken.revokeConfirmTitle"),
      desc: t("openApiManagement.personalToken.revokeConfirmBody"),
      okTxt: t("openApiManagement.actions.revoke"),
      onOk: async (close) => {
        await revokePersonalTokenApi(item.id)
        await loadList(page)
        close()
      },
    })
  }

  return (
    <div className="space-y-5">
      <SettingsSection
        headingId="grp-personal-token"
        title={t(settingsTitleKey)}
        badge={dirty && <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>}
        description={!setting?.deployment_enabled ? t("openApiManagement.personalToken.deploymentDisabled") : undefined}
      >
        <div className="-mx-2 flex items-center justify-between gap-6 rounded-md px-2 py-3 hover:bg-muted/40">
          <label htmlFor="personal-token-enabled" className="text-sm">{t("openApiManagement.personalToken.tenantEnabled")}</label>
          <Switch id="personal-token-enabled" className="shrink-0" checked={enabled} disabled={!setting?.deployment_enabled || saving} onCheckedChange={setEnabled} />
        </div>
        <div>
          <label className="block w-48 space-y-1 text-sm">
            <span>{t("openApiManagement.personalToken.ttlDays")}</span>
            <Input type="number" min={1} max={365} value={ttlDays} disabled={saving} onChange={(event) => { if (!isNumberDraftWithinBounds(event.currentTarget.value, { min: 1, max: 365 })) return; return setTtlDays(Number(event.target.value)); }} />
          </label>
        </div>
        <div className="space-y-2 text-sm">
          <p>{t("openApiManagement.personalToken.scopeModeLabel")}</p>
          <RadioGroup
            value={dataScope}
            disabled={saving}
            onValueChange={(value) => setDataScope(value as PersonalTokenDataScope)}
            className="items-start"
          >
            <label className="flex items-start gap-2">
              <RadioGroupItem value="all_visible" className="mt-0.5" />
              <span>{t("openApiManagement.personalToken.scopeModeAll")}</span>
            </label>
            <label className="flex items-start gap-2">
              <RadioGroupItem value="personal_only" className="mt-0.5" />
              <span>
                {t("openApiManagement.personalToken.scopeModeOwnOnly")}
                <span className="block text-xs text-muted-foreground">{t("openApiManagement.personalToken.scopeModeOwnOnlyHint")}</span>
              </span>
            </label>
          </RadioGroup>
        </div>
      </SettingsSection>
      <section className="space-y-4 border-t pt-6">
      <h2 className="font-semibold">{t("openApiManagement.personalToken.tokenList")}</h2>
      {listFailed && <LoadFailedAlert onRetry={() => void loadList(page)} />}
      <Table noScroll className="!w-auto min-w-full" style={{ tableLayout: "fixed", width: rc.totalWidth }}>
        <TableHeader><TableRow>
          {([
            "openApiManagement.personalToken.holder",
            "openApiManagement.keys.mask",
            "openApiManagement.keys.permissions",
            "openApiManagement.fields.createdAt",
            "openApiManagement.fields.lastUsed",
            "openApiManagement.fields.expiresAt",
            "openApiManagement.fields.status",
          ] as const).map((key, i) => (
            <TableHead key={key} {...rc.getThProps(i)}>
              {t(key)}
              <ColumnResizeHandle columnIndex={i} lastColumn={i === lastCol} startResize={rc.startResize} />
            </TableHead>
          ))}
          <TableHead style={rc.getThProps(lastCol).style} className={cname(rc.getThProps(lastCol).className, "text-right")}>{t("operations")}</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {listLoading && items.length === 0 && <LoadingRow colSpan={8} />}
          {!listLoading && items.length === 0 && <EmptyRow colSpan={8} text={t("openApiManagement.empty")} />}
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell {...rc.getTdProps(0)}>
                {item.holder_name || item.holder_user_id}
                {item.holder_is_admin ? (
                  <span title={t("openApiManagement.personalToken.adminHolderTip")}>
                    <Tag size="small" className="ml-2">{t("openApiManagement.personalToken.adminHolder")}</Tag>
                  </span>
                ) : null}
              </TableCell>
              <TableCell {...rc.getTdProps(1)}><code>{item.key_mask}</code></TableCell>
              <TableCell {...rc.getTdProps(2)}>
                <div className="flex flex-wrap gap-1">
                  {item.scopes.map((scope) => (
                    <Tag key={scope} size="small">
                      {t(`openApiManagement.scopes.${scope.replace(":", "_")}.label`, { defaultValue: scope })}
                    </Tag>
                  ))}
                </div>
              </TableCell>
              <TableCell {...rc.getTdProps(3)}>{formatDate(item.create_time)}</TableCell>
              <TableCell {...rc.getTdProps(4)}>{formatDate(item.last_used_at)}</TableCell>
              <TableCell {...rc.getTdProps(5)}>{formatDate(item.expires_at)}</TableCell>
              <TableCell {...rc.getTdProps(6)}>
                <Tag size="small" dot color={item.is_valid ? "success" : "danger"}>
                  {t(item.is_valid ? "openApiManagement.status.active" : "openApiManagement.status.revoked")}
                </Tag>
              </TableCell>
              <TableCell {...rc.getTdProps(7)} className="whitespace-nowrap text-right">
                <Button size="small" variant="link" color="danger" disabled={!item.is_valid} onClick={() => handleRevoke(item)}>{t("openApiManagement.actions.revoke")}</Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ListPager current={page} pageSize={PAGE_SIZE} total={total} disabled={listLoading} onChange={(nextPage) => void loadList(nextPage)} />
      </section>
      <PageSaveBar
        dirty={dirty}
        saving={saving}
        saveDisabled={(String((ttlDays) ?? '') !== '' && (!Number.isFinite(Number(ttlDays)) || Number(ttlDays) < 1 || Number(ttlDays) > 365)) || !setting?.deployment_enabled || ttlDays < 1 || ttlDays > 365}
        onSave={handleSave}
        onCancel={handleCancel}
      />
    </div>
  )
}
