import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { locationContext } from "@/contexts/locationContext";
import { userContext } from "@/contexts/userContext";
import Departments from "@/pages/SystemPage/components/Departments";
import { getDepartmentChildrenApi } from "@/controllers/API/department";
import type { DepartmentTreeNode } from "@/types/api/department";
import type { LazyDepartmentTree } from "@/components/bs-comp/department/useLazyDepartmentTree";

// Mounting a department as a sub-tenant moved to the tenant domain; the organization chart only
// links to the tenant, and only for a global super admin on a multi-tenant deployment.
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
vi.mock("@/components/bs-comp/department", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/bs-comp/department")>();
  return {
    ...actual,
    LazyDepartmentTree: ({ controller, onSelect }: {
      controller: LazyDepartmentTree;
      onSelect: (node: DepartmentTreeNode) => void;
    }) => {
      const node = controller.getNode(95);
      return node ? <button onClick={() => onSelect(node)}>select 95</button> : null;
    },
  };
});
vi.mock("@/pages/DepartmentPage/components/DepartmentSettingsDialog", () => ({
  DepartmentSettingsDialog: ({ onViewTenant }: { onViewTenant?: (tenantId: number) => void }) =>
    onViewTenant ? <button onClick={() => onViewTenant(7)}>view tenant</button> : <span>no tenant entry</span>,
}));

function department(id: number, parentId: number | null): DepartmentTreeNode {
  return {
    id, dept_id: `BS@${id}`, name: `Department ${id}`, parent_id: parentId,
    path: id === 1 ? "/1/" : "/1/95/",
    sort_order: 0, source: "local", status: "active", is_tenant_root: id === 95,
    mounted_tenant_id: id === 95 ? 7 : null, has_children: id === 1, children: [],
  };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname + location.search}</div>;
}

async function openSettings(multiTenantEnabled = true) {
  render(
    <locationContext.Provider value={{ appConfig: { multiTenantEnabled } } as never}>
      <userContext.Provider value={{ user: { role: "admin", is_global_super: true } } as never}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <MemoryRouter>
            <Departments />
            <LocationProbe />
          </MemoryRouter>
        </QueryClientProvider>
      </userContext.Provider>
    </locationContext.Provider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "select 95" }, { timeout: 8000 }));
  await waitFor(() => expect(screen.getByTestId("members")).toHaveTextContent("BS@95"), { timeout: 8000 });
  fireEvent.click(screen.getByRole("button", { name: "bs:department.settings" }));
}

describe("System organization chart: link to the sub-tenant", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDepartmentChildrenApi).mockImplementation(async (parentId) =>
      parentId == null ? [department(1, null)] : parentId === 1 ? [department(95, 1)] : [],
    );
  });

  it("opens the sub-tenant's detail in the tenant domain", async () => {
    await openSettings();
    fireEvent.click(await screen.findByRole("button", { name: "view tenant" }, { timeout: 8000 }));
    expect(screen.getByTestId("location")).toHaveTextContent("/sys?tab=tenant&section=tenantList&tenant=7");
  });

  it("offers no tenant entry on a single-tenant deployment", async () => {
    await openSettings(false);
    expect(await screen.findByText("no tenant entry", {}, { timeout: 8000 })).toBeInTheDocument();
  });
});
