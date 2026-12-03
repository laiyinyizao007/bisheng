import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Tabs } from "@bisheng/ui"
import OrganizationAndMembers from "./components/OrganizationAndMembers"
import OrgSync from "./components/OrgSync"
import { PersonalToken } from "./components/PersonalToken"
import { ResourceTierTab } from "./components/ResourceTierTab"
import { ActionLevelsPage, MenuRolesPage, PermissionModelsPage } from "./components/RolesAndPermissions"
import { ServiceAccount } from "./components/ServiceAccount"
import UserGroups from "./components/UserGroup"
import {
  ExecutionSafetyPage,
  GenericConfigPage,
  GuestIdentityPage,
  LoginPage,
  ParserEnginePage,
} from "./config/ConfigPages"
import { ConfigSearch } from "./config/ConfigSearch"
import { useSysConfigStore } from "./config/sysConfigStore"
import { YamlEscapeHatch } from "./config/YamlEscapeHatch"
import { PAGE_ICONS, useSysNav } from "./ia/sysNav"
import { TenantManagement } from "./tenant/TenantManagement"
import { AdminThemePage, BrandCustomPage, WorkbenchThemePage } from "./theme"

/**
 * 系统设置：一级职责域的切换器在顶栏的胶囊切换器（同"构建"页的应用/工具/客户端），
 * 页内这一行 Tabs 是域内的二级页（同"知识库"页的页签）。域里只有一页也照常显示页签行，
 * 位置与口径在所有域里保持一致。内容区由这里统一提供内边距与滚动，各页不再各自设置。
 * 地址栏 `?tab=&section=&field=` 可直接分享；非法目标回落到第一个可见页（同 DshPage）。
 */
export default function SystemPage() {
  const { t } = useTranslation()
  const { domains, visibility, target, highlightField, go } = useSysNav()
  const anyDirty = useSysConfigStore((s) => Object.keys(s.draft).length > 0)

  // 关闭 / 刷新页面前拦截未保存改动（同 flow/hooks/useBeforeUnload）
  useEffect(() => {
    if (!anyDirty) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [anyDirty])

  if (!target) {
    return <div className="px-6 py-8 text-sm text-muted-foreground">{t("sysIa.nothingVisible")}</div>
  }

  // 搜索可直达任意域下的配置项
  const visibleConfigPages = new Set(
    domains.flatMap((d) => d.pages.filter((p) => p.config).map((p) => p.key)),
  )

  const toolbar = visibility.isSuperAdmin ? (
    <div className="flex items-center gap-3">
      <ConfigSearch visiblePages={visibleConfigPages} onPick={(d, p, f) => go(d, p, f)} />
      <YamlEscapeHatch />
    </div>
  ) : undefined

  const renderPage = () => {
    switch (target.page.key) {
      case "organization":
        return <OrganizationAndMembers />
      case "userGroup":
        return <UserGroups />
      case "orgSync":
        return <OrgSync />
      case "menuRoles":
        return <MenuRolesPage />
      case "actionLevels":
        return <ActionLevelsPage />
      case "permissionModels":
        return <PermissionModelsPage />
      case "serviceAccount":
        return <ServiceAccount />
      case "personalToken":
        return <PersonalToken />
      case "resourceTier":
        return <ResourceTierTab />
      case "brandCustom":
        return <BrandCustomPage />
      case "workbenchTheme":
        return <WorkbenchThemePage />
      case "adminTheme":
        return <AdminThemePage />
      case "login":
        return <LoginPage pageKey="login" highlightField={highlightField} />
      case "guest":
        return <GuestIdentityPage pageKey="guest" highlightField={highlightField} />
      case "execution":
        return <ExecutionSafetyPage pageKey="execution" highlightField={highlightField} />
      case "parser":
        return <ParserEnginePage pageKey="parser" highlightField={highlightField} />
      case "tenantList":
        return <TenantManagement />
      default:
        return <GenericConfigPage pageKey={target.page.key} highlightField={highlightField} />
    }
  }

  return (
    <div className="flex h-full w-full flex-col px-2 pt-4" data-sys-ia>
      <Tabs
        aria-label={t(target.domain.labelKey)}
        activeKey={target.page.key}
        onChange={(key) => go(target.domain.key, key)}
        className="shrink-0 [&>div:first-child]:mx-2 [&>div:first-child]:shrink-0"
        items={target.domain.pages.map((p) => ({
          key: p.key,
          label: t(p.labelKey),
          icon: PAGE_ICONS[p.key],
        }))}
        extra={toolbar}
      />
      {/* 唯一的滚动容器与内边距提供者；需要内部滚动的页（看板、两栏编辑器）用 min-h-0 flex-1 撑满 */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-8 pt-4" data-sys-content>
        {renderPage()}
      </div>
    </div>
  )
}
