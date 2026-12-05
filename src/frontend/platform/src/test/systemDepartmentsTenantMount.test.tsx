import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { locationContext } from "@/contexts/locationContext";
import { userContext } from "@/contexts/userContext";
import Departments from "@/pages/SystemPage/components/Departments";
import { getDepartmentChildrenApi } from "@/controllers/API/department";
import { getTenantsApi } from "@/controllers/API/tenant";
import type { DepartmentTreeNode } from "@/types/api/department";
import type { LazyDepartmentTree } from "@/components/bs-comp/department/useLazyDepartmentTree";

// A sub-tenant is a department upgraded in place: its "department settings" become "tenant settings"
// (a superset: tenant info with the department info inside it) and the other nodes get an "upgrade" button,
// both for a global super admin on a multi-tenant deployment.
vi.mock("@/contexts/locationContext", async () => {
  const { createContext } = await import("react");
  return { locationContext: createContext({ appConfig: {} }) };
});
vi.mock("@/contexts/userContext", async () => {
  const { createContext } = await import("react");
  return { userContext: createContext({ user: { role: "admin", is_global_super: true } }) };
});
vi.mock("@/controllers/API/department", () => ({
  getDepartmentChildrenApi: vi.fn(),
  getDepartmentPathTreeApi: vi.fn(),
  searchDepartmentsApi: vi.fn(),
}));
vi.mock("@/controllers/API/tenant", () => ({ getTenantsApi: vi.fn() }));
vi.mock("@/controllers/request", () => ({ showApiError: vi.fn() }));
vi.mock("@/pages/DepartmentPage/components/CreateDepartmentDialog", () => ({
  CreateDepartmentDialog: () => null,
}));
vi.mock("@/pages/DepartmentPage/components/OrganizationSearchPanel", () => ({
  OrganizationSearchPanel: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/pages/DepartmentPage/components/MemberTable", () => ({
  MemberTable: ({ deptId, toolbarActions }: { deptId: string; toolbarActions: ReactNode }) => (
    <div data-testid="members">{deptId}{toolbarActions}</div>
  ),
}));
vi.mock("@/pages/SystemPage/tenant/TenantPanel", async () => {
  const { forwardRef } = await import("react");
  return {
    TenantPanel: forwardRef(({ tenantId, children }: { tenantId: number; children?: ReactNode }) => (
      <div data-testid="tenant-panel">tenant {tenantId}{children}</div>
    )),
  };
});
vi.mock("@/pages/SystemPage/tenant/UpgradeToTenantDialog", () => ({
  UpgradeToTenantDialog: ({ open, presetDept }: { open: boolean; presetDept?: { name: string } | null }) =>
    open ? <div data-testid="upgrade-dialog">upgrade {presetDept?.name}</div> : null,
}));
vi.mock("@/pages/DepartmentPage/components/DepartmentSettingsDialog", () => ({
  DepartmentSettingsDialog: ({ tenantSettings }: { tenantSettings?: { render: (block: ReactNode, ctx: { onNameChange: (name: string) => void }) => ReactNode } }) => (
    <div data-testid="settings-dialog">{tenantSettings?.render(<div data-testid="department-block" />, { onNameChange: () => {} })}</div>
  ),
}));

function department(id: number, parentId: number | null, tenant = false): DepartmentTreeNode {
  return {
    id, dept_id: `BS@${id}`, name: `Department ${id}`, parent_id: parentId,
    path: `/1/${id}/`, sort_order: 0, source: "local", status: "active",
    is_tenant_root: tenant, mounted_tenant_id: tenant ? 7 : null, has_children: id === 1, children: [],
  };
}
const NODES: Record<string, DepartmentTreeNode> = {
  tenant: department(95, 1, true),
  plain: department(96, 1),
  nested: department(97, 95),
};

vi.mock("@/components/bs-comp/department", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/bs-comp/department")>();
  return {
    ...actual,
    LazyDepartmentTree: ({ onSelect }: { controller: LazyDepartmentTree; onSelect: (node: DepartmentTreeNode) => void }) => (
      <>
        {Object.entries(NODES).map(([key, node]) => (
          <button key={key} onClick={() => onSelect(node)}>{`select ${key}`}</button>
        ))}
      </>
    ),
  };
});

async function renderOrg(opts: { multiTenantEnabled?: boolean; isGlobalSuper?: boolean } = {}) {
  const { multiTenantEnabled = true, isGlobalSuper = true } = opts;
  render(
    <locationContext.Provider value={{ appConfig: { multiTenantEnabled } } as never}>
      <userContext.Provider value={{ user: { role: "admin", is_global_super: isGlobalSuper } } as never}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <Departments />
          </MemoryRouter>
        </QueryClientProvider>
      </userContext.Provider>
    </locationContext.Provider>,
  );
  await screen.findByRole("button", { name: "select tenant" }, { timeout: 20000 });
  // The tree auto-selects the first root once its first layer arrives; wait for that before picking a node.
  await waitFor(() => expect(screen.getByTestId("members")).toHaveTextContent("BS@1"), { timeout: 20000 });
}
async function select(key: keyof typeof NODES) {
  fireEvent.click(screen.getByRole("button", { name: `select ${key}` }));
  await waitFor(() => expect(screen.getByTestId("members")).toHaveTextContent(`BS@${NODES[key].id}`), { timeout: 20000 });
}

describe("System organization chart: a department upgraded to a sub-tenant", () => {
  // The first render pulls in the whole department stack; allow for a cold, loaded machine.
  vi.setConfig({ testTimeout: 30000 });
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDepartmentChildrenApi).mockImplementation(async (parentId) =>
      parentId == null ? [department(1, null)] : parentId === 1 ? [NODES.tenant, NODES.plain] : [],
    );
    vi.mocked(getTenantsApi).mockResolvedValue({ data: [{ id: 7, status: "disabled" }], total: 1 } as never);
  });

  it("turns the department settings of an upgraded node into tenant settings that carry the tenant tab", async () => {
    await renderOrg();
    await select("tenant");
    // no tab pair on the page: the member table stays the page, the tenant lives in the settings
    expect(screen.queryByRole("tab", { name: "bs:tenant.tab.tenant" })).toBeNull();
    expect(screen.queryByRole("button", { name: "bs:department.settings" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "bs:tenant.settings" }));
    expect(await screen.findByTestId("tenant-panel", {}, { timeout: 20000 })).toHaveTextContent("tenant 7");
    // the department's own settings sit inside the tenant page, not on a second tab
    expect(screen.getByTestId("department-block")).toBeInTheDocument();
    // an upgraded node is not offered the upgrade again
    expect(screen.queryByRole("button", { name: "bs:tenant.upgrade" })).toBeNull();
  });

  it("offers the upgrade on an ordinary department and opens it with that department fixed", async () => {
    await renderOrg();
    await select("plain");
    expect(screen.queryByRole("button", { name: "bs:tenant.settings" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "bs:department.settings" }));
    expect(await screen.findByTestId("settings-dialog", {}, { timeout: 20000 })).toBeInTheDocument();
    expect(screen.queryByTestId("tenant-panel")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "bs:tenant.upgrade" }));
    expect(await screen.findByTestId("upgrade-dialog", {}, { timeout: 20000 })).toHaveTextContent("upgrade Department 96");
  });

  it("greys the upgrade out below a sub-tenant: only two levels exist", async () => {
    await renderOrg();
    // tenants are hidden from the tree by default; the nested node is only reachable with them shown
    fireEvent.click(screen.getByRole("button", { name: /bs:organization.filter/ }));
    fireEvent.click(await screen.findByRole("checkbox", { name: "bs:organization.showTenants" }));
    fireEvent.click(screen.getByRole("button", { name: "bs:confirm" }));
    await select("tenant");
    await select("nested");
    expect(screen.getByRole("button", { name: "bs:tenant.upgrade" })).toBeDisabled();
  });

  it("shows neither the tenant settings nor the upgrade on a single-tenant deployment", async () => {
    await renderOrg({ multiTenantEnabled: false });
    await select("tenant");
    expect(screen.queryByRole("button", { name: "bs:tenant.settings" })).toBeNull();
    await select("plain");
    expect(screen.queryByRole("button", { name: "bs:tenant.upgrade" })).toBeNull();
    expect(getTenantsApi).not.toHaveBeenCalled();
  });

  it("shows neither the tenant settings nor the upgrade to someone who is not a global super admin", async () => {
    await renderOrg({ isGlobalSuper: false });
    await select("tenant");
    expect(screen.queryByRole("button", { name: "bs:tenant.settings" })).toBeNull();
    await select("plain");
    expect(screen.queryByRole("button", { name: "bs:tenant.upgrade" })).toBeNull();
  });
});
