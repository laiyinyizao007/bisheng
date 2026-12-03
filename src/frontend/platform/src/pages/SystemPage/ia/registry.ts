/**
 * 系统设置的信息架构：6 个职责域（一级），域内分页（二级）。
 * 页的可见性由身份布尔量决定（与改造前 11 个 Tab 的判定一一对应），
 * 域内所有页都不可见时整个域隐藏（域级隐藏，不做项级隐藏）。
 * 一级域的切换器在顶栏（HeaderMenu 的胶囊切换器），二级在页内（Tabs 行）。
 */
export type SysDomainKey = "org" | "roles" | "security" | "engine" | "brand" | "tenant"

export interface SysVisibility {
  isSuperAdmin: boolean
  /** Global (root-tenant) super admin; tenant management is theirs alone, child admins never see it. */
  isGlobalSuper: boolean
  /** Whether the deployment runs multi-tenant; a single-tenant install has no tenants to manage. */
  multiTenantEnabled: boolean
  isDeptAdmin: boolean
  isChildAdmin: boolean
  canManageUserGroups: boolean
  openApiManagementEnabled: boolean
  /** F055：应用托管运行时已部署时才有资源档位可管 */
  appRuntimeEnabled: boolean
  /** 部署开关是否已取回；未取回前不要根据可见性改写地址栏 */
  configLoaded?: boolean
}

export interface SysPageDef {
  key: string
  /** i18n key under `sysIa.page.*` */
  labelKey: string
  visible: (v: SysVisibility) => boolean
  /** true when the page is a structured-config page backed by the YAML document */
  config?: boolean
}

export interface SysDomainDef {
  key: SysDomainKey
  labelKey: string
  pages: SysPageDef[]
}

const superOnly = (v: SysVisibility) => v.isSuperAdmin
const anyAdmin = (v: SysVisibility) => v.isSuperAdmin || v.isDeptAdmin || v.isChildAdmin
/** Tenant management: global super admin only, and only when multi-tenant is on. */
const tenantOnly = (v: SysVisibility) => v.isGlobalSuper && v.multiTenantEnabled
const openApi = (v: SysVisibility) =>
  (v.isSuperAdmin || v.isChildAdmin) && v.openApiManagementEnabled

/** 每个域最多 5 页（分段/标签控件的项数上限）。 */
export const SYS_DOMAINS: SysDomainDef[] = [
  {
    key: "org",
    labelKey: "sysIa.domain.org",
    pages: [
      { key: "organization", labelKey: "sysIa.page.organization", visible: anyAdmin },
      {
        key: "userGroup",
        labelKey: "sysIa.page.userGroup",
        visible: (v) => v.isSuperAdmin || v.canManageUserGroups || v.isChildAdmin,
      },
      { key: "orgSync", labelKey: "sysIa.page.orgSync", visible: superOnly },
    ],
  },
  {
    key: "roles",
    labelKey: "sysIa.domain.roles",
    // 三页共用同一份权限目录与发布流程：菜单角色管"能进哪些页"，后两页管"能对资源做什么"
    pages: [
      { key: "menuRoles", labelKey: "sysIa.page.menuRoles", visible: anyAdmin },
      { key: "actionLevels", labelKey: "sysIa.page.actionLevels", visible: superOnly },
      { key: "permissionModels", labelKey: "sysIa.page.permissionModels", visible: superOnly },
    ],
  },
  {
    key: "security",
    labelKey: "sysIa.domain.security",
    pages: [
      { key: "login", labelKey: "sysIa.page.login", visible: superOnly, config: true },
      { key: "guest", labelKey: "sysIa.page.guest", visible: superOnly, config: true },
      { key: "serviceAccount", labelKey: "sysIa.page.serviceAccount", visible: openApi },
      { key: "personalToken", labelKey: "sysIa.page.personalToken", visible: openApi },
      { key: "execution", labelKey: "sysIa.page.execution", visible: superOnly, config: true },
    ],
  },
  {
    key: "engine",
    labelKey: "sysIa.domain.engine",
    pages: [
      { key: "parser", labelKey: "sysIa.page.parser", visible: superOnly, config: true },
      { key: "workflow", labelKey: "sysIa.page.workflow", visible: superOnly, config: true },
      { key: "assistant", labelKey: "sysIa.page.assistant", visible: superOnly, config: true },
      { key: "platform", labelKey: "sysIa.page.platform", visible: superOnly, config: true },
      { key: "resourceTier", labelKey: "sysIa.page.resourceTier", visible: (v) => v.isSuperAdmin && v.appRuntimeEnabled },
    ],
  },
  {
    key: "brand",
    labelKey: "sysIa.domain.brand",
    pages: [
      { key: "brandCustom", labelKey: "sysIa.page.brandCustom", visible: superOnly },
      { key: "workbenchTheme", labelKey: "sysIa.page.workbenchTheme", visible: superOnly },
      { key: "adminTheme", labelKey: "sysIa.page.adminTheme", visible: superOnly },
      { key: "copy", labelKey: "sysIa.page.copy", visible: superOnly, config: true },
    ],
  },
  {
    key: "tenant",
    labelKey: "sysIa.domain.tenant",
    // One page to start with: the tenant list (a row opens its detail). Later pages such as sharing policy belong here.
    pages: [{ key: "tenantList", labelKey: "sysIa.page.tenantList", visible: tenantOnly }],
  },
]

export interface VisibleDomain extends SysDomainDef {
  pages: SysPageDef[]
}

/** Domains with only their visible pages; empty domains dropped. */
export function resolveVisibleDomains(v: SysVisibility): VisibleDomain[] {
  return SYS_DOMAINS.map((d) => ({ ...d, pages: d.pages.filter((p) => p.visible(v)) })).filter(
    (d) => d.pages.length > 0,
  )
}

/**
 * Resolve `?tab=&section=` against what the current user may see.
 * Unknown or hidden targets fall back to the first visible page.
 */
export function resolveSysTarget(
  domains: VisibleDomain[],
  tab: string | null,
  section: string | null,
): { domain: VisibleDomain; page: SysPageDef } | null {
  if (!domains.length) return null
  const domain = domains.find((d) => d.key === tab) ?? domains[0]
  const page = domain.pages.find((p) => p.key === section) ?? domain.pages[0]
  return { domain, page }
}

/** 搜索索引里的旧页键 → 当前页键（字段清单按配置段命名，页面按 IA 命名）。 */
export const SEARCH_PAGE_ALIAS: Record<string, string> = {
  password: "login",
  env: "platform",
  external: "platform",
}
