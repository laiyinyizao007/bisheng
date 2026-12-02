import { LoadingState } from "@/components/bs-icons/loading/LoadingState";
import { useCallback, useContext, useEffect, useState } from "react";
import { userContext } from "@/contexts/userContext";
import { locationContext } from "@/contexts/locationContext";
import type { User } from "@/types/api/user";
import { ServiceAccountRequestScopeContext, useServiceAccountManagementScope } from "./useServiceAccountManagementScope";
import { useServiceAccountRequestScope } from "./useServiceAccountManagementScope";
import { Button, Tabs, Tag, Tooltip as SharedTooltip } from '@bisheng/ui';
import { Outlined } from "bisheng-icons";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/bs-ui/table";
import { getServiceAccountApi, listServiceAccountsApi } from "@/controllers/API/serviceAccount";
import { handleUiRequest, showApiError } from "@/controllers/request";
import type { ServiceAccountItem } from "@/types/api/openApi";
import { displayTenantName } from "@/utils/tenantDisplayName";
import { formatIsoDateTime } from "@/util/utils";
import { useTranslation } from "react-i18next";
import { DetailFrame, EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageToolbar } from "../../shell";
import { ApiKeysTab } from "./ApiKeysTab";
import { CreateServiceAccountDialog } from "./CreateServiceAccountDialog";
import { OverviewTab } from "./OverviewTab";
import { ResourceGrantsTab } from "./ResourceGrantsTab";

const PAGE_SIZE = 20

function ServiceAccountView() {
  const requestScope = useServiceAccountRequestScope();
  const { appConfig } = useContext(locationContext);
  const showTenant = !!appConfig?.multiTenantEnabled;
  const { t } = useTranslation();
  const [selected, setSelected] = useState<ServiceAccountItem | null>(null);
  const [keyword, setKeyword] = useState("");
  const [searchKeyword, setSearchKeyword] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [initialTab, setInitialTab] = useState<"overview" | "keys">("overview");
  const [autoOpenIssue, setAutoOpenIssue] = useState(false);

  const [accounts, setAccounts] = useState<ServiceAccountItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [idleDays, setIdleDays] = useState(0);
  const [listLoading, setListLoading] = useState(false);
  const [listFailed, setListFailed] = useState(false);

  const loadList = useCallback(async (nextPage: number) => {
    setListLoading(true);
    setPage(nextPage);
    try {
      const res = await listServiceAccountsApi({ keyword: searchKeyword || undefined, page: nextPage, page_size: PAGE_SIZE }, requestScope);
      setAccounts(res.data ?? []);
      setTotal(res.total ?? 0);
      setIdleDays(res.idle_days ?? 0);
      setListFailed(false);
    } catch (error) {
      showApiError(error);
      setListFailed(true);
    } finally {
      setListLoading(false);
    }
  }, [searchKeyword, requestScope]);

  useEffect(() => {
    void loadList(1);
  }, [loadList]);

  const openDetail = async (id: number, tab: "overview" | "keys" = "overview") => {
    const account = await getServiceAccountApi(id, requestScope);
    if (account) {
      setInitialTab(tab);
      setAutoOpenIssue(tab === "keys");
      setSelected(account);
    }
  };

  if (selected) {
    const isEnabled = selected.status === "enabled";
    return (
      <DetailFrame
        title={selected.name}
        marker={(
          <Tag size="small" dot color={isEnabled ? "success" : "danger"}>
            {t(`openApiManagement.status.${selected.status}`)}
          </Tag>
        )}
        onBack={() => {
          setSelected(null);
          setAutoOpenIssue(false);
        }}
      >
        <Tabs
          defaultActiveKey={initialTab}
          className="[&>div:first-child]:shrink-0 [&>[role=tabpanel][data-state=active]]:flex [&>[role=tabpanel]]:min-h-0 [&>[role=tabpanel]]:flex-1 [&>[role=tabpanel]]:flex-col [&>[role=tabpanel]]:overflow-hidden [&>[role=tabpanel]>div]:mt-2"
          items={[
            {
              key: "overview",
              label: <> {t("openApiManagement.serviceAccount.overview")} </>,
              children: (
                <div>
                  <OverviewTab
                    detail={selected}
                    onChanged={(updated) => {
                      setSelected(updated);
                      void loadList(page);
                    }}
                    onDeleted={() => {
                      setSelected(null);
                      void loadList(page);
                    }}
                  />
                </div>
              ),
            },
            {
              key: "keys",
              label: <> {t("openApiManagement.serviceAccount.keys")} </>,
              children: (
                <div>
                  <ApiKeysTab
                    serviceAccountId={selected.id}
                    accountEnabled={isEnabled}
                    initialIssueOpen={autoOpenIssue}
                    onKeysChanged={() => {
                      void getServiceAccountApi(selected.id, requestScope).then((updated) => {
                        if (updated) setSelected(updated);
                      }).catch(showApiError);
                      void loadList(page);
                    }}
                  />
                </div>
              ),
            },
            {
              key: "grants",
              label: <> {t("openApiManagement.serviceAccount.grants")} </>,
              children: (
                <div>
                  <ResourceGrantsTab serviceAccountId={selected.id} serviceAccountName={selected.name} />
                </div>
              ),
            },
          ]}
        />
      </DetailFrame>
    );
  }

  const colSpan = showTenant ? 8 : 7;
  return (
    <div>
      <PageToolbar
        search={{
          value: keyword,
          placeholder: t("openApiManagement.serviceAccount.search"),
          onChange: setKeyword,
          onSearch: (value) => {
            if (value.trim() === searchKeyword) void loadList(1);
            else setSearchKeyword(value.trim());
          },
        }}
        actions={(
          <Button onClick={() => setCreateOpen(true)}>
            <Outlined.Plus aria-hidden="true" className="mr-1 size-4" />
            {t("openApiManagement.serviceAccount.create")}
          </Button>
        )}
      />
      {listFailed && <LoadFailedAlert onRetry={() => void loadList(page)} />}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("openApiManagement.fields.name")}</TableHead>
            {showTenant && <TableHead>{t("openApiManagement.fields.tenant")}</TableHead>}
            <TableHead>{t("openApiManagement.fields.status")}</TableHead>
            <TableHead>{t("openApiManagement.fields.activeKeys")}</TableHead>
            <TableHead>{t("openApiManagement.fields.owner")}</TableHead>
            <TableHead>{t("openApiManagement.fields.lastUsed")}</TableHead>
            <TableHead>{t("openApiManagement.fields.creator")}</TableHead>
            <TableHead className="text-right">{t("operations")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {listLoading && accounts.length === 0 && <LoadingRow colSpan={colSpan} />}
          {!listLoading && accounts.length === 0 && <EmptyRow colSpan={colSpan} text={t("openApiManagement.empty")} />}
          {accounts.map((account) => {
            const isEnabled = account.status === "enabled";
            return (
              <TableRow key={account.id}>
                <TableCell className="font-medium">
                  <span className="block max-w-56 truncate" title={account.name}>{account.name}</span>
                </TableCell>
                {showTenant && <TableCell>{displayTenantName(account.tenant_name) || "-"}</TableCell>}
                <TableCell>
                  <Tag size="small" dot color={isEnabled ? "success" : "danger"}>
                    {t(isEnabled ? "openApiManagement.status.enabled" : "openApiManagement.status.disabled")}
                  </Tag>
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1">
                    <span className={account.active_key_count === 0 ? "text-red-500" : ""}>
                      {account.active_key_count}
                    </span>
                    {account.active_key_count === 0 ? (
                      <SharedTooltip content={t("openApiManagement.serviceAccount.noKeyWarning")}>
                        <span tabIndex={0} className="flex">
                          <Outlined.Question className="size-3.5 shrink-0" />
                        </span>
                      </SharedTooltip>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1">
                    <span className={account.resource_owner.disabled ? "text-red-500" : ""}>
                      {account.resource_owner.user_name || account.resource_owner.user_id}
                    </span>
                    {account.resource_owner.disabled ? (
                      <SharedTooltip content={t("openApiManagement.serviceAccount.ownerDisabled")}>
                        <span tabIndex={0} className="flex">
                          <Outlined.Question className="size-3.5 shrink-0" />
                        </span>
                      </SharedTooltip>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1">
                    <span>
                      {account.last_used_at
                        ? formatIsoDateTime(account.last_used_at)
                        : t("openApiManagement.serviceAccount.neverUsed")}
                    </span>
                    {account.idle ? (
                      <SharedTooltip content={t("openApiManagement.serviceAccount.idleWarning", { days: idleDays })}>
                        <span tabIndex={0} className="flex">
                          <Outlined.Question className="size-3.5 shrink-0" />
                        </span>
                      </SharedTooltip>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell>
                  <div>{account.creator_name || account.created_by || "-"}</div>
                  <div className="text-xs text-muted-foreground">{formatIsoDateTime(account.create_time)}</div>
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  <Button size="small" variant="link" onClick={handleUiRequest(() => openDetail(account.id))}>
                    {t("sysIa.common.detail")}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <ListPager current={page} pageSize={PAGE_SIZE} total={total} disabled={listLoading} onChange={(nextPage) => void loadList(nextPage)} />
      <CreateServiceAccountDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => {
          void loadList(1);
          void openDetail(id, "keys").catch(showApiError);
        }}
      />
    </div>
  );
}

export function ServiceAccount() {
  const { t } = useTranslation()
  const user = useContext(userContext).user as User | null
  const { appConfig } = useContext(locationContext)
  const canSelect = !!appConfig?.multiTenantEnabled && !!user &&
    (user.is_global_super === true || (user.is_global_super == null && user.role === "admin" && !user.is_child_admin))
  // /user/info supplies the authenticated leaf separately from legacy tenant_id.
  // Tenant admins manage that leaf; only global supers read a switchable scope.
  const ownTenantId = user?.leaf_tenant_id ?? user?.tenant_id ?? 0
  const management = useServiceAccountManagementScope({ enabled: !!canSelect,
    userId: user?.user_id ?? 0, tenantId: appConfig?.multiTenantEnabled ? ownTenantId : 1 })
  return <div className="flex h-full min-h-0 flex-1 flex-col">
    {user?.user_id && management.ready && management.requestScope ? (
      <ServiceAccountRequestScopeContext.Provider key={management.viewKey} value={management.requestScope}>
        <ServiceAccountView />
      </ServiceAccountRequestScopeContext.Provider>
    ) : <div className="space-y-2 text-sm text-muted-foreground">
      {management.loading || management.switching ? <LoadingState label={t("loading")} /> : <p>{t(management.refreshRequired
        ? "openApiManagement.tenantScope.changed" : "openApiManagement.tenantScope.choose")}</p>}
      {!management.loading && !management.switching && <Button variant="outlined" color="default"
        onClick={handleUiRequest(management.refresh)}>{t("openApiManagement.tenantScope.refresh")}</Button>}
    </div>}
  </div>
}
