// @ts-strict-ignore
import { beforeEach, describe, expect, it, vi } from "vitest";

import { render, screen } from "@/test/test-utils";
import { locationContext } from "@/contexts/locationContext";
import { userContext } from "@/contexts/userContext";
import SystemPage from "@/pages/SystemPage";

beforeEach(() => vi.clearAllMocks());

// Stub the heavy children — we only assert which domain tabs / section segments render.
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
  RolesAndPermissions: () => <div data-testid="roles" />,
}));
vi.mock("@/pages/SystemPage/theme", () => ({
  default: () => <div data-testid="theme" />,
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
vi.mock("@/pages/SystemPage/components/InviteCodeTab", () => ({
  InviteCodeTab: () => <div data-testid="invite-code" />,
}));
vi.mock("@/pages/SystemPage/config/ConfigPages", () => ({
  PAGE_GROUPS: {},
  PAGE_EXTRA_PATHS: {},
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
) => {
  const value = {
    user,
    setUser: () => {},
    contextOpen: false,
    setContextOpen: () => {},
  } as unknown as React.ContextType<typeof userContext>;
  const location = {
    appConfig: { openApiManagementEnabled, appRuntimeEnabled },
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

const tab = (name: string) => screen.queryByRole("tab", { name });
const segment = (name: string) => screen.queryByRole("radio", { name });

const DOMAIN_ORG = "sysIa.domain.org";
const DOMAIN_ROLES = "sysIa.domain.roles";
const DOMAIN_SECURITY = "sysIa.domain.security";
const DOMAIN_ENGINE = "sysIa.domain.engine";
const DOMAIN_BRAND = "sysIa.domain.brand";
const PAGE_ORG = "sysIa.page.organization";
const PAGE_USER_GROUP = "sysIa.page.userGroup";
const PAGE_ORG_SYNC = "sysIa.page.orgSync";
const PAGE_SERVICE_ACCOUNT = "sysIa.page.serviceAccount";
const PAGE_LOGIN = "sysIa.page.login";
const PAGE_RESOURCE_TIER = "sysIa.page.resourceTier";
const LEGACY = "system.userManagement";

describe("SystemPage domain tabs + section segments (PRD §3.3, IA 重构)", () => {
  it("keeps DSH management out of system settings", () => {
    renderWithUser({ role: "admin", user_id: 1 });
    expect(tab("dsh.title")).toBeNull();
  });

  it("global super admin sees all five domain tabs; legacy user table is gone", () => {
    renderWithUser({ role: "admin", user_id: 1 });
    for (const d of [DOMAIN_ORG, DOMAIN_ROLES, DOMAIN_SECURITY, DOMAIN_ENGINE, DOMAIN_BRAND]) {
      expect(tab(d)).toBeInTheDocument();
    }
    // 第一个域的三页以 Segmented 呈现
    for (const p of [PAGE_ORG, PAGE_USER_GROUP, PAGE_ORG_SYNC]) {
      expect(segment(p)).toBeInTheDocument();
    }
    expect(screen.queryByText(LEGACY)).toBeNull();
    // 全局搜索与导入导出只给超管（放在 Tabs 的 extra 插槽）
    expect(screen.getByText("sysIa.escape.button")).toBeInTheDocument();
  });

  it("engine domain hides the resource-tier section when the app-factory runtime layer is not deployed", () => {
    renderWithUser({ role: "admin", user_id: 1 }, true, false, "?tab=engine");
    expect(segment("sysIa.page.parser")).toBeInTheDocument();
    expect(segment(PAGE_RESOURCE_TIER)).toBeNull();
  });

  it("Child Admin sees org/roles/security(open API only); engine and brand tabs are hidden entirely", () => {
    renderWithUser({ role: "user", is_child_admin: true, user_id: 2 }, true, true, "?tab=security");
    expect(tab(DOMAIN_ORG)).toBeInTheDocument();
    expect(tab(DOMAIN_ROLES)).toBeInTheDocument();
    expect(tab(DOMAIN_SECURITY)).toBeInTheDocument();
    expect(tab(DOMAIN_ENGINE)).toBeNull();
    expect(tab(DOMAIN_BRAND)).toBeNull();
    expect(segment(PAGE_SERVICE_ACCOUNT)).toBeInTheDocument();
    expect(segment(PAGE_LOGIN)).toBeNull();
    expect(screen.queryByText("sysIa.escape.button")).toBeNull();
  });

  it("hides the whole security tab from a Child Admin when the deployment has not opted in to Open API", () => {
    renderWithUser({ role: "user", is_child_admin: true, user_id: 2 }, false);
    expect(tab(DOMAIN_SECURITY)).toBeNull();
  });

  it("Department Admin sees only org and roles tabs", () => {
    renderWithUser({ role: "user", is_department_admin: true, user_id: 3 });
    expect(tab(DOMAIN_ORG)).toBeInTheDocument();
    expect(tab(DOMAIN_ROLES)).toBeInTheDocument();
    expect(tab(DOMAIN_SECURITY)).toBeNull();
    expect(tab(DOMAIN_ENGINE)).toBeNull();
    expect(tab(DOMAIN_BRAND)).toBeNull();
    // 域里只剩一页时不显示 Segmented
    expect(segment(PAGE_ORG)).toBeNull();
    expect(screen.getByTestId("org")).toBeInTheDocument();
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
    const first = renderWithUser({ role: "admin", user_id: 1 }, true, true, "?tab=brand&section=theme");
    expect(screen.getByTestId("theme")).toBeInTheDocument();
    first.unmount();
    renderWithUser({ role: "user", is_department_admin: true, user_id: 3 }, true, true, "?tab=engine&section=parser");
    expect(screen.getByTestId("org")).toBeInTheDocument();
  });
});
