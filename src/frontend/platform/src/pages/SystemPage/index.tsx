import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { locationContext } from "@/contexts/locationContext"
import { userContext } from "@/contexts/userContext"
import { Segmented, Tabs } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
// TODO(bisheng-icons): Replace these fallbacks when security / appearance icons are available.
import { Palette, ShieldCheck } from "lucide-react"
import { useCallback, useContext, useEffect, useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import OrganizationAndMembers from "./components/OrganizationAndMembers"
import OrgSync from "./components/OrgSync"
import { PersonalToken } from "./components/PersonalToken"
import { ResourceTierTab } from "./components/ResourceTierTab"
import { RolesAndPermissions } from "./components/RolesAndPermissions"
import { ServiceAccount } from "./components/ServiceAccount"
import UserGroups from "./components/UserGroup"
import {
  ExecutionSafetyPage,
  GenericConfigPage,
  GuestIdentityPage,
  LoginPage,
  PAGE_EXTRA_PATHS,
  PAGE_GROUPS,
  ParserEnginePage,
} from "./config/ConfigPages"
import { ConfigSearch } from "./config/ConfigSearch"
import { useSysConfigStore } from "./config/sysConfigStore"
import { YamlEscapeHatch } from "./config/YamlEscapeHatch"
import { resolveSysTarget, resolveVisibleDomains, type SysDomainKey, type SysVisibility } from "./ia/registry"
import Theme from "./theme"

const DOMAIN_ICONS: Record<SysDomainKey, ReactNode> = {
  org: <Outlined.City aria-hidden="true" />,
  roles: <Outlined.PeopleSafe aria-hidden="true" />,
  security: <ShieldCheck aria-hidden="true" />,
  engine: <Outlined.Layer aria-hidden="true" />,
  brand: <Palette aria-hidden="true" />,
}

/**
 * 系统设置：顶部 Tabs = 5 个职责域，域内 Segmented 分页（同 LogPage 的二级切换）。
 * 地址栏 `?tab=&section=&field=` 可直接分享；非法目标回落到第一个可见页（同 DshPage）。
 */
export default function SystemPage() {
  const { user } = useContext(userContext)
  const { appConfig } = useContext(locationContext)
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()

  const visibility: SysVisibility = {
    isSuperAdmin: user?.role === "admin",
    isDeptAdmin: !!user?.is_department_admin,
    isChildAdmin: !!user?.is_child_admin,
    canManageUserGroups: !!user?.can_manage_user_groups,
    openApiManagementEnabled: !!appConfig?.openApiManagementEnabled,
    appRuntimeEnabled: !!appConfig?.appRuntimeEnabled,
  }
  const domains = useMemo(
    () => resolveVisibleDomains(visibility),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [visibility.isSuperAdmin, visibility.isDeptAdmin, visibility.isChildAdmin, visibility.canManageUserGroups, visibility.openApiManagementEnabled, visibility.appRuntimeEnabled],
  )

  const params = new URLSearchParams(location.search)
  const target = resolveSysTarget(domains, params.get("tab"), params.get("section"))
  const highlightField = params.get("field")

  const dirtyPaths = useSysConfigStore((s) => Object.keys(s.draft))
  const dirtyPages = useMemo(() => {
    const out: Record<string, boolean> = {}
    for (const [key, groups] of Object.entries(PAGE_GROUPS)) {
      const paths = new Set([...groups.flatMap((g) => g.fields.map((f) => f.path)), ...(PAGE_EXTRA_PATHS[key] ?? [])])
      out[key] = dirtyPaths.some((p) => paths.has(p))
    }
    return out
  }, [dirtyPaths])
  const anyDirty = dirtyPaths.length > 0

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

  const go = useCallback(
    (tab: string, section: string, field?: string) => {
      const q = new URLSearchParams({ tab, section })
      if (field) q.set("field", field)
      const jump = () => navigate(`/sys?${q.toString()}`)
      if (target && dirtyPages[target.page.key] && section !== target.page.key) {
        // 同 Roles.tsx 关闭编辑弹窗前的确认
        bsConfirm({
          desc: t("flow.unsavedChangesConfirmation"),
          okTxt: t("flow.leave"),
          onOk: (close) => {
            close()
            jump()
          },
        })
        return
      }
      jump()
    },
    [navigate, target, dirtyPages, t],
  )

  if (!target) {
    return <div className="px-6 py-8 text-sm text-muted-foreground">{t("sysIa.nothingVisible")}</div>
  }

  const visibleConfigPages = new Set(domains.flatMap((d) => d.pages.filter((p) => p.config).map((p) => p.key)))

  const renderPage = () => {
    switch (target.page.key) {
      case "organization":
        return <OrganizationAndMembers />
      case "userGroup":
        return <UserGroups />
      case "orgSync":
        return <OrgSync />
      case "catalog":
        return <RolesAndPermissions />
      case "serviceAccount":
        return <ServiceAccount />
      case "personalToken":
        return <PersonalToken />
      case "resourceTier":
        return <ResourceTierTab />
      case "theme":
        return <Theme />
      case "login":
        return <LoginPage pageKey="login" highlightField={highlightField} />
      case "guest":
        return <GuestIdentityPage pageKey="guest" highlightField={highlightField} />
      case "execution":
        return <ExecutionSafetyPage pageKey="execution" highlightField={highlightField} />
      case "parser":
        return <ParserEnginePage pageKey="parser" highlightField={highlightField} />
      default:
        return <GenericConfigPage pageKey={target.page.key} highlightField={highlightField} />
    }
  }

  return (
    <div className="flex h-full w-full flex-col px-4 pt-4" data-sys-ia>
      <Tabs
        aria-label={t("sysIa.title")}
        activeKey={target.domain.key}
        onChange={(key) => {
          const d = domains.find((x) => x.key === key)
          if (d) go(d.key, d.pages[0].key)
        }}
        className="shrink-0"
        items={domains.map((d) => ({ key: d.key, label: t(d.labelKey), icon: DOMAIN_ICONS[d.key] }))}
        extra={
          visibility.isSuperAdmin ? (
            <div className="flex items-center gap-2">
              <ConfigSearch visiblePages={visibleConfigPages} onPick={(d, p, f) => go(d, p, f)} />
              <YamlEscapeHatch />
            </div>
          ) : undefined
        }
      />
      {target.domain.pages.length > 1 && (
        <div className="mt-3 flex shrink-0 items-center gap-6">
          <Segmented
            aria-label={t(target.domain.labelKey)}
            size="medium"
            value={target.page.key}
            onChange={(v) => go(target.domain.key, v)}
            options={target.domain.pages.map((p) => ({ value: p.key, label: t(p.labelKey) }))}
          />
        </div>
      )}
      <div className="mt-2 min-h-0 flex-1 overflow-hidden">{renderPage()}</div>
    </div>
  )
}
