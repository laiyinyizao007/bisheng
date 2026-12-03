// @ts-strict-ignore
import { beforeEach, describe, expect, it, vi } from "vitest";

import { render, screen } from "@/test/test-utils";
import { locationContext } from "@/contexts/locationContext";
import { userContext } from "@/contexts/userContext";
import SystemPage from "@/pages/SystemPage";
import { HeaderMenu } from "@/layout/HeaderMenu";

beforeEach(() => vi.clearAllMocks());

// Stub the heavy children — we only assert which tabs / segments render.
vi.mock("@/pages/SystemPage/components/Config", () => ({
  default: () => <div data-testid="config" />,
}));
vi.mock("@/pages/SystemPage/components/OrganizationAndMembers", () => ({
  default: () => <div data-testid="org" />,
}));
vi.mock("@/pages/SystemPage/components/OrgSync", () => ({
  default: () => <div data-testid="org-sync" />,
}));
vi.mock("@/pages/SystemPage/components/RolesAndPermissions", () => ({
  MenuRolesPage: () => <div data-testid="roles" />,
  ActionLevelsPage: () => <div data-testid="action-levels" />,
  PermissionModelsPage: () => <div data-testid="permission-models" />,
}));
vi.mock("@/pages/SystemPage/theme", () => ({
  BrandCustomPage: () => <div data-testid="theme" />,
  WorkbenchThemePage: () => <div data-testid="workbench-theme" />,
  AdminThemePage: () => <div data-testid="admin-theme" />,
}));
vi.mock("@/pages/SystemPage/components/UserGroup", () => ({
  default: () => <div data-testid="user-group" />,
}));
vi.mock("@/pages/SystemPage/components/ServiceAccount", () => ({
  ServiceAccount: () => <div data-testid="service-accounts" />,
}));
vi.mock("@/pages/SystemPage/components/PersonalToken", () => ({
  PersonalToken: () => <div data-testid="personal-tokens" />,
}));
vi.mock("@/pages/SystemPage/components/ResourceTierTab", () => ({
  ResourceTierTab: () => <div data-testid="resource-tiers" />,
}));
vi.mock("@/pages/SystemPage/tenant/TenantManagement", () => ({
  TenantManagement: () => <div data-testid="tenant-management" />,
}));
vi.mock("@/pages/SystemPage/components/InviteCodeTab", () => ({
  InviteCodeTab: () => <div data-testid="invite-code" />,
}));
vi.mock("@/pages/SystemPage/config/ConfigPages", () => ({
  GenericConfigPage: () => <div data-testid="config-page" />,
  LoginPage: () => <div data-testid="login-page" />,
  GuestIdentityPage: () => <div data-testid="guest-page" />,
  ExecutionSafetyPage: () => <div data-testid="execution-page" />,
  ParserEnginePage: () => <div data-testid="parser-page" />,
}));
vi.mock("@/controllers/API/user", () => ({
  getSysConfigApi: vi.fn().mockResolvedValue(""),
  setSysConfigApi: vi.fn(),
  getUsersApi: vi.fn().mockResolvedValue({ data: [], total: 0 }),
}));

type UserShape = Record<string, unknown>;

/** The Open API pages need admin rights AND the deployment opt-in, so every case
 *  has to say which one it is exercising. The resource-tier page (F055 AC-45)
 *  has the same shape with the app-factory runtime switch. */
const renderWithUser = (
  user: UserShape,
  openApiManagementEnabled = true,
  appRuntimeEnabled = true,
  search = "",
  multiTenantEnabled = false,
) => {
  const value = {
    user,
    setUser: () => {},
    contextOpen: false,
    setContextOpen: () => {},
  } as unknown as React.ContextType<typeof userContext>;
  const location = {
    appConfig: { openApiManagementEnabled, appRuntimeEnabled, multiTenantEnabled },
  } as unknown as React.ContextType<typeof locationContext>;
  // test-utils already wraps in a BrowserRouter; drive it through window.location.
  window.history.pushState({}, "", `/sys${search}`);
  return render(
    <locationContext.Provider value={location}>
      <userContext.Provider value={value}>
        <SystemPage />
      </userContext.Provider>
    </locationContext.Provider>,
  );
};

/** 顶栏的胶囊切换器单独渲染：它挂在布局头部，不在 SystemPage 里。 */
const renderHeader = (
  user: UserShape,
  openApiManagementEnabled = true,
  appRuntimeEnabled = true,
  search = "",
  multiTenantEnabled = false,
) => {
  const value = {
    user,
    setUser: () => {},
    contextOpen: false,
    setContextOpen: () => {},
  } as unknown as React.ContextType<typeof userContext>;
  const location = {
    appConfig: { openApiManagementEnabled, appRuntimeEnabled, multiTenantEnabled },
  } as unknown as React.ContextType<typeof locationContext>;
  window.history.pushState({}, "", `/sys${search}`);
  return render(
    <locationContext.Provider value={location}>
      <userContext.Provider value={value}>
        <HeaderMenu />
      </userContext.Provider>
    </locationContext.Provider>,
  );
};

const tab = (name: string) => screen.queryByRole("tab", { name });
const segment = (name: string) => screen.queryByRole("radio", { name });

const DOMAIN_ORG = "sysIa.domain.org";
const DOMAIN_ROLES = "sysIa.domain.roles";
const DOMAIN_SECURITY = "sysIa.domain.security";
const DOMAIN_ENGINE = "sysIa.domain.engine";
const DOMAIN_BRAND = "sysIa.domain.brand";
const DOMAIN_TENANT = "sysIa.domain.tenant";
const PAGE_TENANT_LIST = "sysIa.page.tenantList";
const PAGE_ORG = "sysIa.page.organization";
const PAGE_USER_GROUP = "sysIa.page.userGroup";
const PAGE_ORG_SYNC = "sysIa.page.orgSync";
const PAGE_SERVICE_ACCOUNT = "sysIa.page.serviceAccount";
const PAGE_LOGIN = "sysIa.page.login";
const PAGE_RESOURCE_TIER = "sysIa.page.resourceTier";
const PAGE_MENU_ROLES = "sysIa.page.menuRoles";
const PAGE_ACTION_LEVELS = "sysIa.page.actionLevels";
const PAGE_PERMISSION_MODELS = "sysIa.page.permissionModels";
const PAGE_BRAND_CUSTOM = "sysIa.page.brandCustom";
const PAGE_WORKBENCH_THEME = "sysIa.page.workbenchTheme";
const PAGE_ADMIN_THEME = "sysIa.page.adminTheme";
const LEGACY = "system.userManagement";

describe("System settings: domain pills in the header and second-level tabs in the page", () => {
  it("keeps DSH management out of system settings", () => {
    renderWithUser({ role: "admin", user_id: 1 });
    expect(tab("dsh.title")).toBeNull();
  });

  it("offers the 5 domains in the header pills and no longer shows the legacy user table", () => {
    renderHeader({ role: "admin", user_id: 1 });
    for (const d of [DOMAIN_ORG, DOMAIN_ROLES, DOMAIN_SECURITY, DOMAIN_ENGINE, DOMAIN_BRAND]) {
      expect(segment(d)).toBeInTheDocument();
    }
    // a single-tenant deployment has no tenants to manage
    expect(segment(DOMAIN_TENANT)).toBeNull();
    expect(screen.queryByText(LEGACY)).toBeNull();
  });

  describe("tenant domain", () => {
    it("shows up as the 6th domain for a global super admin on a multi-tenant deployment", () => {
      renderHeader({ role: "admin", user_id: 1 }, true, true, "", true);
      for (const d of [DOMAIN_ORG, DOMAIN_ROLES, DOMAIN_SECURITY, DOMAIN_ENGINE, DOMAIN_BRAND, DOMAIN_TENANT]) {
        expect(segment(d)).toBeInTheDocument();
      }
    });

    it("opens the tenant list from the deep link and keeps the tab row with its single page", () => {
      renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=tenant&section=tenantList", true);
      expect(tab(PAGE_TENANT_LIST)).toBeInTheDocument();
      expect(screen.getByTestId("tenant-management")).toBeInTheDocument();
    });

    it("is never offered to child admins or department admins, even on a multi-tenant deployment", () => {
      const child = renderHeader({ role: "user", is_child_admin: true, user_id: 2 }, true, true, "", true);
      expect(segment(DOMAIN_TENANT)).toBeNull();
      child.unmount();
      renderHeader({ role: "user", is_department_admin: true, user_id: 3 }, true, true, "", true);
      expect(segment(DOMAIN_TENANT)).toBeNull();
    });

    it("falls back to the first visible page when a child admin deep-links to it", () => {
      renderWithUser({ role: "user", is_child_admin: true, user_id: 2 }, true, true, "?tab=tenant&section=tenantList", true);
      expect(screen.queryByTestId("tenant-management")).toBeNull();
      expect(screen.getByTestId("org")).toBeInTheDocument();
    });

    it("stays hidden from a super admin when the deployment is single-tenant", () => {
      renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=tenant&section=tenantList", false);
      expect(screen.queryByTestId("tenant-management")).toBeNull();
    });
  });

  it("lists the second-level pages of the current domain as in-page tabs", () => {
    renderWithUser({ role: "admin", user_id: 1 });
    for (const p of [PAGE_ORG, PAGE_USER_GROUP, PAGE_ORG_SYNC]) {
      expect(tab(p)).toBeInTheDocument();
    }
    // 全局搜索与导入导出只给超管（放在页签行的 extra 插槽）
    expect(screen.getByRole("button", { name: "sysIa.escape.button" })).toBeInTheDocument();
  });

  it("engine domain hides the resource-tier section when the app-factory runtime layer is not deployed", () => {
    renderWithUser({ role: "admin", user_id: 1 }, true, false, "?tab=engine");
    expect(tab("sysIa.page.parser")).toBeInTheDocument();
    expect(tab(PAGE_RESOURCE_TIER)).toBeNull();
  });

  it("Child Admin sees org/roles/security(open API only); engine and brand domains are hidden entirely", () => {
    renderHeader({ role: "user", is_child_admin: true, user_id: 2 }, true, true, "?tab=security");
    expect(segment(DOMAIN_ORG)).toBeInTheDocument();
    expect(segment(DOMAIN_ROLES)).toBeInTheDocument();
    expect(segment(DOMAIN_SECURITY)).toBeInTheDocument();
    expect(segment(DOMAIN_ENGINE)).toBeNull();
    expect(segment(DOMAIN_BRAND)).toBeNull();

    renderWithUser({ role: "user", is_child_admin: true, user_id: 2 }, true, true, "?tab=security");
    expect(tab(PAGE_SERVICE_ACCOUNT)).toBeInTheDocument();
    expect(tab(PAGE_LOGIN)).toBeNull();
    expect(screen.queryByRole("button", { name: "sysIa.escape.button" })).toBeNull();
  });

  it("hides the whole security domain from a Child Admin when the deployment has not opted in to Open API", () => {
    renderHeader({ role: "user", is_child_admin: true, user_id: 2 }, false);
    expect(segment(DOMAIN_SECURITY)).toBeNull();
  });

  it("Department Admin sees only org and roles domains", () => {
    renderHeader({ role: "user", is_department_admin: true, user_id: 3 });
    expect(segment(DOMAIN_ORG)).toBeInTheDocument();
    expect(segment(DOMAIN_ROLES)).toBeInTheDocument();
    expect(segment(DOMAIN_SECURITY)).toBeNull();
    expect(segment(DOMAIN_ENGINE)).toBeNull();
    expect(segment(DOMAIN_BRAND)).toBeNull();

    renderWithUser({ role: "user", is_department_admin: true, user_id: 3 });
    // 域里只剩一页也照常显示页签行：位置与口径在所有域里一致
    expect(tab(PAGE_ORG)).toBeInTheDocument();
    expect(screen.getByTestId("org")).toBeInTheDocument();
  });

  it("roles domain: the three views are three tabs like every other domain; a department admin sees only menu roles but still gets the tab row", () => {
    const first = renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=roles");
    for (const p of [PAGE_MENU_ROLES, PAGE_ACTION_LEVELS, PAGE_PERMISSION_MODELS]) {
      expect(tab(p)).toBeInTheDocument();
    }
    expect(screen.queryByRole("radio")).toBeNull();
    first.unmount();
    renderWithUser({ role: "user", is_department_admin: true, user_id: 3 }, true, true, "?tab=roles");
    expect(tab(PAGE_MENU_ROLES)).toBeInTheDocument();
    expect(tab(PAGE_ACTION_LEVELS)).toBeNull();
    expect(screen.getByTestId("roles")).toBeInTheDocument();
  });

  it("brand domain: the three appearance pages are second-level tabs, no nested tabs", () => {
    renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=brand&section=workbenchTheme");
    for (const p of [PAGE_BRAND_CUSTOM, PAGE_WORKBENCH_THEME, PAGE_ADMIN_THEME, "sysIa.page.copy"]) {
      expect(tab(p)).toBeInTheDocument();
    }
    expect(screen.getByTestId("workbench-theme")).toBeInTheDocument();
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
  });

  it("deep link ?tab=roles&section=actionLevels opens the action levels page", () => {
    renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=roles&section=actionLevels");
    expect(screen.getByTestId("action-levels")).toBeInTheDocument();
  });

  it("plain user has nothing to manage: no tabs, no legacy user table", () => {
    renderWithUser({ role: "user", user_id: 4 });
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.queryByText(LEGACY)).toBeNull();
    expect(screen.getByText("sysIa.nothingVisible")).toBeInTheDocument();
  });

  it("user-group manager sees the user-group page even without admin flags", () => {
    renderWithUser({ role: "user", can_manage_user_groups: true, user_id: 5 });
    expect(screen.getByTestId("user-group")).toBeInTheDocument();
  });

  it("deep link opens the requested section; a hidden target falls back to the first visible page", () => {
    const first = renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=brand&section=brandCustom");
    expect(screen.getByTestId("theme")).toBeInTheDocument();
    first.unmount();
    renderWithUser({ role: "user", is_department_admin: true, user_id: 3 }, true, true, "?tab=engine&section=parser");
    expect(screen.getByTestId("org")).toBeInTheDocument();
  });
});
