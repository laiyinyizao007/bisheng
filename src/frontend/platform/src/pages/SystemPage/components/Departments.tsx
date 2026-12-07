import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, Tooltip, toast } from "@bisheng/ui";
import { CheckboxFilterPopover } from "@/components/bs-comp/checkboxFilter/CheckboxFilterPopover";
import { SplitPane, SplitPaneCreateAction } from "../shell";
import { Outlined } from "bisheng-icons";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { departmentDisplayName } from "@/components/bs-comp/department/departmentDisplayName";
import {
  LazyDepartmentTree,
  useLazyDepartmentTree,
} from "@/components/bs-comp/department";
import { locationContext } from "@/contexts/locationContext";
import { userContext } from "@/contexts/userContext";
import { getDepartmentChildrenApi } from "@/controllers/API/department";
import { getTenantApi, getTenantsApi, updateTenantApi } from "@/controllers/API/tenant";
import {
  locateOrganizationMemberApi,
  type OrganizationDepartmentResult,
  type OrganizationMemberResult,
} from "@/controllers/API/organization";
import { showApiError } from "@/controllers/request";
import { CreateDepartmentDialog } from "@/pages/DepartmentPage/components/CreateDepartmentDialog";
import { DepartmentSettingsDialog } from "@/pages/DepartmentPage/components/DepartmentSettingsDialog";
import {
  MemberTable,
  type MemberLocationRequest,
} from "@/pages/DepartmentPage/components/MemberTable";
import { OrganizationSearchPanel } from "@/pages/DepartmentPage/components/OrganizationSearchPanel";
import type { DepartmentTreeNode } from "@/types/api/department";
import { TenantSettingsDialog } from "../tenant/TenantSettingsDialog";
import { UpgradeToTenantDialog } from "../tenant/UpgradeToTenantDialog";

type ScopeValue = "archived" | "tenants";

export default function Departments() {
  return <DepartmentDirectory />;
}

function DepartmentDirectory() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();
  const createDepartmentLabel = t("bs:department.create");
  const createChildDepartmentLabel = t("bs:organization.createChildDepartment");
  const { appConfig } = useContext(locationContext);
  const { user } = useContext(userContext);
  // A sub-tenant is a department upgraded in place: only the global super admin manages that face of it.
  const canManageTenants = !!appConfig.multiTenantEnabled && !!user?.is_global_super;
  const [includeArchived, setIncludeArchived] = useState(false);
  // Tenants are hidden from the organisation tree by default. A deep link into a tenant (from the tenant
  // overview) opens them straight away, because the department it points at lives under a tenant root.
  const [includeTenants, setIncludeTenants] = useState(() => searchParams.get("dept") != null);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [scopeDraft, setScopeDraft] = useState<ScopeValue[]>([]);
  const tree = useLazyDepartmentTree({
    includeArchived,
    excludeTenants: !includeTenants,
    autoExpandRoots: true,
  });
  const treeRef = useRef(tree);
  treeRef.current = tree;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const [selectedSnapshot, setSelectedSnapshot] =
    useState<DepartmentTreeNode | null>(null);
  const selectedDept =
    (selectedId == null ? null : tree.getNode(selectedId)) ?? selectedSnapshot;
  const [createOpen, setCreateOpen] = useState(false);
  const [createParentId, setCreateParentId] = useState<number | null>(null);
  const createTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [settingsTarget, setSettingsTarget] =
    useState<DepartmentTreeNode | null>(null);
  const [membersRefreshSignal, setMembersRefreshSignal] = useState(0);
  const [memberFilter, setMemberFilter] = useState("all");
  const [directOnly, setDirectOnly] = useState(false);
  const [memberLocation, setMemberLocation] = useState<MemberLocationRequest>();
  const locateSequence = useRef(0);
  const [treeRevealKey, setTreeRevealKey] = useState(0);
  const [tenantTarget, setTenantTarget] = useState<DepartmentTreeNode | null>(null);
  const [upgradeTarget, setUpgradeTarget] = useState<DepartmentTreeNode | null>(null);
  const [tenantStatusById, setTenantStatusById] = useState<Record<number, string>>({});
  // Deep link from the sub-tenant overview: ?dept=<department id>&panel=tenant
  const deepLinkDept = Number(searchParams.get("dept")) || null;
  const deepLinkPanel = searchParams.get("panel");
  const deepLinkHandled = useRef(false);
  const loadTenantStatuses = useCallback(async () => {
    if (!canManageTenants) return;
    try {
      const res = await getTenantsApi({ page: 1, page_size: 200 });
      setTenantStatusById(Object.fromEntries((res.data ?? []).map((item) => [item.id, item.status])));
    } catch {
      // Markers are an enhancement; the tree works without them.
    }
  }, [canManageTenants]);
  useEffect(() => {
    void loadTenantStatuses();
  }, [loadTenantStatuses]);
  const selectNode = useCallback((node: DepartmentTreeNode) => {
    setSelectedId(node.id);
    selectedIdRef.current = node.id;
    setSelectedSnapshot(node);
    setMemberLocation(undefined);
  }, []);

  useEffect(() => {
    if (selectedId == null && tree.rootIds.length > 0 && !deepLinkDept) {
      const first = tree.getNode(tree.rootIds[0]);
      if (first) selectNode(first);
    }
  }, [tree, selectedId, selectNode, deepLinkDept]);

  /** Turning tenants off while a department inside one is selected moves the selection above the tenant. */
  const applyTenantScope = (include: boolean) => {
    if (!include && selectedDept) {
      let node: DepartmentTreeNode | undefined = selectedDept;
      let tenantRoot: DepartmentTreeNode | null = null;
      while (node) {
        if (node.is_tenant_root) tenantRoot = node;
        node = node.parent_id == null ? undefined : tree.getNode(node.parent_id);
      }
      if (tenantRoot) {
        const parent = tenantRoot.parent_id == null ? undefined : tree.getNode(tenantRoot.parent_id);
        if (parent) selectNode(parent);
        else {
          setSelectedId(null);
          setSelectedSnapshot(null);
        }
      }
    }
    setIncludeTenants(include);
  };

  const handleCreateClick = (trigger: HTMLButtonElement, parentId: number | null = null) => {
    createTriggerRef.current = trigger;
    setCreateParentId(parentId);
    setCreateOpen(true);
  };
  const handleTreeChange = useCallback(
    async (removedDeptId?: string) => {
      await tree.refreshAll();
      setMembersRefreshSignal((value) => value + 1);
      if (selectedIdRef.current !== selectedDept?.id) return;
      if (removedDeptId && selectedDept?.dept_id === removedDeptId) {
        const parent =
          selectedDept.parent_id == null
            ? undefined
            : tree.getNode(selectedDept.parent_id);
        if (parent && (includeArchived || parent.status !== "archived"))
          selectNode(parent);
        else {
          const roots = await getDepartmentChildrenApi(null, includeArchived);
          const root = roots.find((node) => node.dept_id !== removedDeptId);
          if (root) selectNode(root);
          else {
            setSelectedId(null);
            setSelectedSnapshot(null);
          }
        }
      } else if (!removedDeptId && selectedDept) {
        await treeRef.current.reveal(selectedDept.id);
        if (selectedIdRef.current === selectedDept.id)
          setTreeRevealKey((value) => value + 1);
      }
    },
    [tree, selectedDept, includeArchived, selectNode]
  );

  const revealDepartment = async (id: number) => {
    const chain = await tree.reveal(id);
    await new Promise<void>((resolve) =>
      window.requestAnimationFrame(() => resolve())
    );
    // Reveal can load a new branch; read the controller from the latest render.
    const currentTree = treeRef.current;
    const node = currentTree.getNode(id);
    if (!chain.length || !node)
      throw new Error(t("bs:organization.locationChanged"));
    if (node.has_children && !currentTree.expanded.has(node.id))
      currentTree.toggle(node);
    return node;
  };
  useEffect(() => {
    if (!deepLinkDept || deepLinkHandled.current || tree.rootIds.length === 0) return;
    deepLinkHandled.current = true;
    void revealDepartment(deepLinkDept)
      .then((node) => {
        selectNode(node);
        if (deepLinkPanel === "tenant") setTenantTarget(node);
        setTreeRevealKey((value) => value + 1);
      })
      .catch(showApiError)
      .finally(() => {
        const next = new URLSearchParams(searchParams);
        next.delete("dept");
        next.delete("panel");
        setSearchParams(next, { replace: true });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when the first layer is in
  }, [deepLinkDept, tree.rootIds.length]);

  const handleSelectDepartment = async (
    result: OrganizationDepartmentResult
  ) => {
    const node = await revealDepartment(result.id);
    selectNode(node);
    setMemberLocation({
      userId: null,
      deptId: node.dept_id,
      page: 1,
      requestId: ++locateSequence.current,
    });
    setTreeRevealKey((value) => value + 1);
  };
  const handleSelectMember = async (result: OrganizationMemberResult) => {
    const [node, location] = await Promise.all([
      revealDepartment(result.department.id),
      locateOrganizationMemberApi(
        result.department.dept_id,
        result.user_id,
        memberFilter,
        includeArchived
      ),
    ]);
    selectNode(node);
    setMemberFilter(
      location.is_primary_filter == null
        ? "all"
        : String(location.is_primary_filter)
    );
    setMemberLocation({
      userId: result.user_id,
      deptId: node.dept_id,
      page: location.page,
      requestId: ++locateSequence.current,
    });
    if (location.filter_adjusted)
      toast.show({
        type: "info",
        message: t("bs:organization.filterAdjusted"),
      });
    setTreeRevealKey((value) => value + 1);
  };


  const isTenantNode =
    canManageTenants && !!selectedDept?.is_tenant_root && selectedDept.mounted_tenant_id != null;
  // The backend allows two levels only (Root + sub-tenants): a department under a sub-tenant cannot be upgraded.
  const insideTenant = (() => {
    let cursor = selectedDept?.parent_id == null ? undefined : tree.getNode(selectedDept.parent_id);
    while (cursor) {
      if (cursor.is_tenant_root) return true;
      cursor = cursor.parent_id == null ? undefined : tree.getNode(cursor.parent_id);
    }
    return false;
  })();
  const canShowUpgrade =
    canManageTenants && !!selectedDept && selectedDept.parent_id != null && !selectedDept.is_tenant_root &&
    selectedDept.status !== "archived";
  const refreshTenantViews = async () => {
    await Promise.all([tree.refreshAll(), loadTenantStatuses()]);
  };
  const tenantOf = (dept: DepartmentTreeNode | null) =>
    canManageTenants && !!dept?.is_tenant_root && dept.mounted_tenant_id != null ? (dept.mounted_tenant_id as number) : null;
  const closeSettings = () => setSettingsTarget(null);
  // A tenant is named after its root department and the name is edited only in the department settings, so
  // after a save the tenant record follows.
  const syncTenantName = async (dept: DepartmentTreeNode) => {
    const tenantId = tenantOf(dept);
    const name = treeRef.current.getNode(dept.id)?.name;
    if (tenantId == null || !name) return;
    const tenant = await getTenantApi(tenantId);
    if (tenant.tenant_name === name) return;
    await updateTenantApi(tenantId, { tenant_name: name });
    await refreshTenantViews();
  };

  const scopeSelected: ScopeValue[] = [
    ...(includeArchived ? ["archived" as const] : []),
    ...(includeTenants ? ["tenants" as const] : []),
  ];
  /** Commit the filter popover: tenants first, so a selection moved out of a tenant is judged on the current tree. */
  const applyScope = (values: ScopeValue[]) => {
    const nextTenants = values.includes("tenants");
    const nextArchived = values.includes("archived");
    if (nextTenants !== includeTenants) applyTenantScope(nextTenants);
    if (nextArchived !== includeArchived) applyIncludeArchived(nextArchived);
  };
  const applyIncludeArchived = (include: boolean) => {
    if (!include && selectedDept?.status === "archived") {
      let parent =
        selectedDept.parent_id == null
          ? undefined
          : tree.getNode(selectedDept.parent_id);
      while (parent?.status === "archived")
        parent =
          parent.parent_id == null
            ? undefined
            : tree.getNode(parent.parent_id);
      if (parent) selectNode(parent);
      else {
        setSelectedId(null);
        setSelectedSnapshot(null);
      }
    }
    setIncludeArchived(include);
  };
  const paneActions = (
    <>
      <CheckboxFilterPopover<ScopeValue>
        open={scopeOpen}
        onOpenChange={(open) => {
          if (open) setScopeDraft(scopeSelected);
          setScopeOpen(open);
        }}
        options={[
          { value: "archived", label: t("bs:organization.showArchived") },
          { value: "tenants", label: t("bs:organization.showTenants") },
        ]}
        selected={scopeSelected}
        draft={scopeDraft}
        onDraftChange={setScopeDraft}
        onApply={() => {
          setScopeOpen(false);
          applyScope(scopeDraft);
        }}
        onReset={() => setScopeDraft([])}
        resetLabel={t("bs:organization.filterReset")}
        confirmLabel={t("bs:confirm")}
        trigger={
          <Button variant="outlined" color="default">
            <Outlined.Filter className="size-4" aria-hidden="true" />
            {t("bs:organization.filter")}
            {scopeSelected.length > 0 ? ` (${scopeSelected.length})` : ""}
          </Button>
        }
      />
      <SplitPaneCreateAction label={createDepartmentLabel} onClick={(trigger) => handleCreateClick(trigger)} />
    </>
  );

  return (
    <>
    <SplitPane
      title={t("bs:department.tree")}
      actions={paneActions}
      content={selectedDept ? (
        <MemberTable
          deptId={selectedDept.dept_id}
          deptName={departmentDisplayName(
            selectedDept,
            t("bs:department.defaultOrganization")
          )}
          dept={selectedDept}
          isArchived={selectedDept.status === "archived"}
          onChanged={(removedDeptId?: string) =>
            void handleTreeChange(removedDeptId).catch(showApiError)
          }
          membersRefreshSignal={membersRefreshSignal}
          location={memberLocation}
          directOnly={directOnly}
          includeArchived={includeArchived}
          onDirectOnlyChange={(checked) => {
            setMemberLocation(undefined);
            setDirectOnly(checked);
          }}
          isPrimaryFilter={memberFilter}
          onFilterChange={(value) => {
            setMemberLocation(undefined);
            setMemberFilter(value);
          }}
          toolbarActions={
            <>
              {canShowUpgrade && (
                <Tooltip content={insideTenant ? t("bs:tenant.upgradeDisabledNested") : t("bs:tenant.upgradeHint")}>
                  <span className="inline-flex">
                    <Button
                      variant="outlined"
                      color="default"
                      disabled={insideTenant}
                      onClick={() => setUpgradeTarget(selectedDept)}
                    >
                      {t("bs:tenant.upgrade")}
                    </Button>
                  </span>
                </Tooltip>
              )}
              <Button
                variant="outlined"
                color="default"
                onClick={() => setSettingsTarget(selectedDept)}
              >
                {t("bs:department.settings")}
              </Button>
              {isTenantNode && (
                <Button
                  variant="outlined"
                  color="default"
                  onClick={() => setTenantTarget(selectedDept)}
                >
                  {t("bs:tenant.settings")}
                </Button>
              )}
            </>
          }
        />
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          {t("bs:department.selectDept")}
        </div>
      )}
    >
        <OrganizationSearchPanel
          includeArchived={includeArchived}
          preferredDepartmentId={selectedDept?.id}
          onSelectDepartment={handleSelectDepartment}
          onSelectMember={handleSelectMember}
        >
          <LazyDepartmentTree
            controller={tree}
            variant="navigation"
            showSearch={false}
            revealKey={treeRevealKey}
            tenantStatusById={tenantStatusById}
            selectedDeptId={selectedDept?.dept_id}
            onSelect={selectNode}
            renderRowSuffix={(node) => node.status !== "archived" && (
              <Tooltip content={createChildDepartmentLabel}>
                <Button
                  type="button"
                  size="small"
                  color="default"
                  variant="text"
                  iconOnly
                  icon={<Outlined.Plus aria-hidden />}
                  className="size-[var(--tree-slot)] rounded-md [opacity:var(--tree-menu-visibility)] hover:bg-fill-3 [&_svg]:size-4"
                  aria-label={t("bs:organization.createChildDepartmentFor", {
                    name: departmentDisplayName(node, t("bs:department.defaultOrganization")),
                  })}
                  aria-haspopup="dialog"
                  onClick={(event) => handleCreateClick(event.currentTarget, node.id)}
                />
              </Tooltip>
            )}
          />
        </OrganizationSearchPanel>
    </SplitPane>
      {createOpen && (
        <CreateDepartmentDialog
          defaultParentId={createParentId}
          onClose={() => setCreateOpen(false)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            createTriggerRef.current?.focus();
          }}
          onCreated={() => {
            setCreateOpen(false);
            void tree.reloadLayer(createParentId).catch(showApiError);
          }}
        />
      )}
      {settingsTarget && (
        <DepartmentSettingsDialog
          dept={settingsTarget}
          showTrafficControl={user?.role === "admin" && !!appConfig.isPro}
          onClose={closeSettings}
          onChanged={(removed) => {
            const target = settingsTarget;
            closeSettings();
            void handleTreeChange(removed)
              .then(() => (removed ? undefined : syncTenantName(target)))
              .catch(showApiError);
          }}
          tenantAdminsOnTab={tenantOf(settingsTarget) != null}
        />
      )}
      {tenantTarget && tenantOf(tenantTarget) != null && (
        <TenantSettingsDialog
          tenantId={tenantOf(tenantTarget) as number}
          deptName={tenantTarget.name}
          onClose={() => setTenantTarget(null)}
          onChanged={() => void refreshTenantViews().catch(showApiError)}
          onGone={() => {
            setTenantTarget(null);
            void refreshTenantViews().catch(showApiError);
          }}
        />
      )}
      <UpgradeToTenantDialog
        open={!!upgradeTarget}
        onOpenChange={(open) => !open && setUpgradeTarget(null)}
        presetDept={upgradeTarget}
        onSettled={(createdId) => {
          const upgradedId = upgradeTarget?.id;
          setUpgradeTarget(null);
          void refreshTenantViews()
            .then(() => {
              const node = upgradedId == null ? null : treeRef.current.getNode(upgradedId);
              if (createdId && node) setTenantTarget(node);
            })
            .catch(showApiError);
        }}
      />
    </>
  );
}
