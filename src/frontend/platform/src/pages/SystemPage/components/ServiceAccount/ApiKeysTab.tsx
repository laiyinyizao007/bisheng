import { useServiceAccountRequestScope } from "./useServiceAccountManagementScope";
import { Tooltip as SharedTooltip, TooltipProvider as SharedTooltipProvider } from '@bisheng/ui';
import { Button, toast } from '@bisheng/ui';
import { Tag } from "@bisheng/ui";

import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";

import {
Table,
TableBody,
TableCell,
TableHead,
TableHeader,
TableRow,
} from "@/components/bs-ui/table";


import {
listOpenApiScopesApi,
listServiceAccountKeysPageApi,
revokeAllServiceAccountKeysApi,
revokeServiceAccountKeyApi,
} from "@/controllers/API/serviceAccount";
import { showApiError } from "@/controllers/request";
import type {
  ApiKeyIssued,
  ApiKeyItem,
  OpenApiScopeItem,
} from "@/types/api/openApi"
import { formatIsoDateTime } from "@/util/utils"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Outlined } from "bisheng-icons"
import { AccessInfoPanel } from "./AccessInfoPanel"
import { EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageToolbar } from "../../shell"
import { KeyIssueDialog } from "./KeyIssueDialog"
import { KeyRevealDialog } from "./KeyRevealDialog"

const PAGE_SIZE = 20

export interface ApiKeysTabProps {
  serviceAccountId: number
  accountEnabled: boolean
  initialIssueOpen?: boolean
  onKeysChanged?: () => void
}

export function ApiKeysTab({
  serviceAccountId,
  accountEnabled,
  initialIssueOpen = false,
  onKeysChanged,
}: ApiKeysTabProps) {
  const requestScope = useServiceAccountRequestScope();
  const { t } = useTranslation()
  const [scopes, setScopes] = useState<OpenApiScopeItem[]>([])
  const [dialogOpen, setDialogOpen] = useState(initialIssueOpen)
  const [editingKey, setEditingKey] = useState<ApiKeyItem | null>(null)
  const [issuedKey, setIssuedKey] = useState<ApiKeyIssued | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingScopes, setLoadingScopes] = useState(true)

  const [keys, setKeys] = useState<ApiKeyItem[]>([])
  const [total, setTotal] = useState(0)
  const [activeCount, setActiveCount] = useState(0)
  const [page, setPage] = useState(1)
  const [listLoading, setListLoading] = useState(false)
  const [listFailed, setListFailed] = useState(false)
  const loadList = useCallback(async (nextPage: number) => {
    setListLoading(true)
    setPage(nextPage)
    try {
      const res = await listServiceAccountKeysPageApi(serviceAccountId, { page: nextPage, page_size: PAGE_SIZE }, requestScope)
      setKeys(res.data ?? [])
      setTotal(res.total ?? 0)
      setActiveCount(res.active_count ?? 0)
      setListFailed(false)
    } catch (error) {
      showApiError(error)
      setListFailed(true)
    } finally {
      setListLoading(false)
    }
  }, [serviceAccountId, requestScope])
  useEffect(() => {
    void loadList(1)
  }, [loadList])
  const loadKeys = () => loadList(page)
  const loadingData = listLoading && keys.length === 0

  useEffect(() => {
    setLoadingScopes(true)
    void listOpenApiScopesApi()
      .then((catalog) => {
        if (catalog) setScopes(catalog.scopes)
      })
      .catch(showApiError).finally(() => setLoadingScopes(false))
  }, [])

  const handleRevoke = (keyId: number) => {
    bsConfirm({
      signal: requestScope.signal,
      title: t("openApiManagement.keys.revokeConfirmTitle"),
      desc: t("openApiManagement.keys.revokeConfirm"),
      okTxt: t("openApiManagement.actions.revoke"),
      onOk: (close) => {
        setLoading(true)
        return revokeServiceAccountKeyApi(serviceAccountId, keyId, requestScope)
          .then(async (result) => {
            if (!result) return
            toast.show({ type: "success", message: String(t("openApiManagement.feedback.keyRevoked") ?? "") })
            await loadKeys()
            onKeysChanged?.()
            close()
          })
          .finally(() => setLoading(false))
      },
    })
  }

  const handleRevokeAll = () => {
    bsConfirm({
      signal: requestScope.signal,
      title: t("openApiManagement.keys.revokeAllConfirmTitle"),
      desc: t("openApiManagement.keys.revokeAllConfirm"),
      okTxt: t("openApiManagement.actions.revokeAll"),
      onOk: (close) => {
        setLoading(true)
        return revokeAllServiceAccountKeysApi(serviceAccountId, requestScope)
          .then(async (result) => {
            if (!result) return
            const { revoked } = result
            toast.show({ type: "success", message: String(t("openApiManagement.feedback.keysRevoked", { count: revoked }) ?? "") })
            await loadKeys()
            onKeysChanged?.()
            close()
          })
          .finally(() => setLoading(false))
      },
    })
  }

  const scopeLabelKeys = new Map(
    scopes.map((scope) => [scope.code, scope.label_key]),
  )

  const renderScopes = (key: ApiKeyItem) => {
    if (!key.scopes.length) {
      return (
        <span className="text-muted-foreground">
          {t("openApiManagement.keys.noPermissions")}
        </span>
      )
    }
    return (
      <div className="flex flex-wrap gap-1">
        {key.scopes.map((code) => (
          <Tag key={code} size="small">
            {t(scopeLabelKeys.get(code) || `openApiManagement.scopes.${code.replace(":", "_")}.label`)}
          </Tag>
        ))}
      </div>
    )
  }

  const renderDelegateScopes = (key: ApiKeyItem) => {
    const names = key.delegate_scopes.map((scope) => {
      const name = scope.subject_name || `${scope.subject_type}:${scope.subject_id}`
      return scope.subject_type === "department"
        ? t("openApiManagement.serviceAccount.departmentScope", { name })
        : name
    })
    if (!names.length) return "-"

    return (
      <SharedTooltipProvider delayDuration={100}><SharedTooltip  content={<><div className="max-h-64 overflow-y-auto whitespace-pre-line break-words text-left">
                {names.join("\n")}
              </div></>} side="top"  align="start"><button type="button" className="block w-full truncate text-left">{names.join(", ")}</button></SharedTooltip></SharedTooltipProvider>
    )
  }

  return (
    <div className="space-y-4">
      {/* AC-44: the access information sits above the key table — it is what an
          administrator forwards before any key exists. Absent where the
          open-capability layer is not deployed (the panel decides). */}
      <AccessInfoPanel />
      <PageToolbar
        actions={(
          <>
            <Button variant="outlined" disabled={loading || loadingData || !activeCount} onClick={handleRevokeAll} color="default">
              {t("openApiManagement.actions.revokeAll")}
            </Button>
            <Button disabled={loading || loadingData || loadingScopes || !scopes.length || !accountEnabled} onClick={() => {
                setEditingKey(null)
                setDialogOpen(true)
              }}>
              <Outlined.Plus aria-hidden="true" className="mr-1 size-4" />
              {t("openApiManagement.keys.issue")}
            </Button>
          </>
        )}
      />
      {listFailed && <LoadFailedAlert onRetry={() => void loadList(page)} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("openApiManagement.fields.name")}</TableHead>
            <TableHead>{t("openApiManagement.keys.mask")}</TableHead>
            <TableHead>{t("openApiManagement.keys.permissions")}</TableHead>
            <TableHead>{t("openApiManagement.keys.delegateScopes")}</TableHead>
            <TableHead>{t("openApiManagement.fields.lastUsed")}</TableHead>
            <TableHead>{t("openApiManagement.fields.expiresAt")}</TableHead>
            <TableHead>{t("openApiManagement.fields.status")}</TableHead>
            <TableHead className="text-right">{t("operations")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loadingData && <LoadingRow colSpan={8} />}
          {!listLoading && keys.length === 0 && <EmptyRow colSpan={8} text={t("openApiManagement.empty")} />}
          {keys.map((key) => {
            const statusKey = key.is_valid
              ? "active"
              : key.revoked_at
                ? "revoked"
                : "expired"
            return (
              <TableRow key={key.id}>
                <TableCell className="truncate" title={key.name}>{key.name}</TableCell>
                <TableCell className="truncate">
                  <code>{key.key_mask}</code>
                </TableCell>
                <TableCell>{renderScopes(key)}</TableCell>
                <TableCell>{renderDelegateScopes(key)}</TableCell>
                <TableCell>
                  {key.last_used_at
                    ? formatIsoDateTime(key.last_used_at)
                    : t("openApiManagement.serviceAccount.neverUsed")}
                </TableCell>
                <TableCell>
                  {key.expires_at
                    ? formatIsoDateTime(key.expires_at)
                    : t("openApiManagement.keys.neverExpires")}
                </TableCell>
                <TableCell>
                  <Tag size="small" dot color={key.is_valid ? "success" : "danger"}>
                    {t(`openApiManagement.status.${statusKey}`)}
                  </Tag>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <div className="flex justify-end gap-2">
                    <Button size="small" variant="link" disabled={
                        loading ||
                        loadingScopes ||
                        !scopes.length ||
                        !key.is_valid
                      } onClick={() => {
                        setEditingKey(key)
                        setDialogOpen(true)
                      }}>
                      {t("edit")}
                    </Button>
                    <Button size="small" variant="link" color="danger" disabled={loading || !key.is_valid} onClick={() => handleRevoke(key.id)}>
                      {t("openApiManagement.actions.revoke")}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <ListPager current={page} pageSize={PAGE_SIZE} total={total} disabled={listLoading} onChange={(nextPage) => void loadList(nextPage)} />
      <KeyIssueDialog
        serviceAccountId={serviceAccountId}
        scopes={scopes}
        editingKey={editingKey}
        open={dialogOpen}
        onOpenChange={(nextOpen) => {
          setDialogOpen(nextOpen)
          if (!nextOpen) setEditingKey(null)
        }}
        onIssued={(issued) => {
          setDialogOpen(false)
          setEditingKey(null)
          setIssuedKey(issued)
          void loadKeys()
          onKeysChanged?.()
        }}
        onUpdated={() => {
          setDialogOpen(false)
          setEditingKey(null)
          void loadKeys()
          onKeysChanged?.()
        }}
      />
      <KeyRevealDialog
        issuedKey={issuedKey}
        onClose={() => setIssuedKey(null)}
      />
    </div>
  )
}
