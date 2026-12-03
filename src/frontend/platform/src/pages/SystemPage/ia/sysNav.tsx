/**
 * 系统设置的一级（职责域）与二级（页）的共用信息：图标、可见性、导航。
 * 一级域的切换器在顶栏（layout/HeaderMenu 的胶囊切换器，同"构建"页的应用/工具/客户端），
 * 二级页的切换器在页内（Tabs 行，同"知识库"页）。
 * 两处都从这里取，保证看到的是同一份域列表、同一套跳转规则。
 */
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { locationContext } from "@/contexts/locationContext"
import { userContext } from "@/contexts/userContext"
import { isGlobalSuperUser } from "@/pages/ModelPage/manage/permissions"
import { Outlined } from "bisheng-icons"
// TODO(bisheng-icons): Replace these fallbacks when security / appearance icons are available.
import { Bot, KeyRound, Palette, ShieldCheck } from "lucide-react"
import { useCallback, useContext, useEffect, useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useLocation, useNavigate } from "react-router-dom"
import { PAGE_EXTRA_PATHS, PAGE_GROUPS } from "../config/pageGroups"
import { useSysConfigStore } from "../config/sysConfigStore"
import {
  resolveSysTarget,
  resolveVisibleDomains,
  type SysDomainKey,
  type SysVisibility,
} from "./registry"

export const DOMAIN_ICONS: Record<SysDomainKey, ReactNode> = {
  org: <Outlined.City aria-hidden="true" />,
  roles: <Outlined.PeopleSafe aria-hidden="true" />,
  security: <ShieldCheck aria-hidden="true" />,
  engine: <Outlined.Layer aria-hidden="true" />,
  brand: <Palette aria-hidden="true" />,
  tenant: <Outlined.BlocksAndArrows aria-hidden="true" />,
}

export const PAGE_ICONS: Record<string, ReactNode> = {
  organization: <Outlined.City aria-hidden="true" />,
  userGroup: <Outlined.PeopleGroup aria-hidden="true" />,
  orgSync: <Outlined.Exchange aria-hidden="true" />,
  menuRoles: <Outlined.SidebarMenu aria-hidden="true" />,
  actionLevels: <Outlined.SortAmountUp aria-hidden="true" />,
  permissionModels: <Outlined.ListTree aria-hidden="true" />,
  login: <KeyRound aria-hidden="true" />,
  guest: <Outlined.PeopleRound aria-hidden="true" />,
  serviceAccount: <Outlined.ApiApp aria-hidden="true" />,
  personalToken: <Bot aria-hidden="true" />,
  execution: <ShieldCheck aria-hidden="true" />,
  parser: <Outlined.FileSearch aria-hidden="true" />,
  workflow: <Outlined.Book aria-hidden="true" />,
  assistant: <Outlined.Bulb aria-hidden="true" />,
  platform: <Outlined.Setting aria-hidden="true" />,
  resourceTier: <Outlined.Layer aria-hidden="true" />,
  brandCustom: <Outlined.FileImage aria-hidden="true" />,
  workbenchTheme: <Palette aria-hidden="true" />,
  adminTheme: <Outlined.Dashboard aria-hidden="true" />,
  copy: <Outlined.Write aria-hidden="true" />,
  tenantList: <Outlined.ViewGridCard aria-hidden="true" />,
}

/** 身份 → 可见的职责域 */
export function useSysDomains() {
  const { user } = useContext(userContext)
  const { appConfig } = useContext(locationContext)

  const visibility: SysVisibility = {
    isSuperAdmin: user?.role === "admin",
    isGlobalSuper: isGlobalSuperUser(user),
    multiTenantEnabled: !!appConfig?.multiTenantEnabled,
    isDeptAdmin: !!user?.is_department_admin,
    isChildAdmin: !!user?.is_child_admin,
    canManageUserGroups: !!user?.can_manage_user_groups,
    openApiManagementEnabled: !!appConfig?.openApiManagementEnabled,
    appRuntimeEnabled: !!appConfig?.appRuntimeEnabled,
    // /api/v1/env 取回之前这些开关是 undefined，取回后才是布尔值
    configLoaded: typeof appConfig?.openApiManagementEnabled === "boolean",
  }
  const domains = useMemo(
    () => resolveVisibleDomains(visibility),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      visibility.isSuperAdmin,
      visibility.isGlobalSuper,
      visibility.multiTenantEnabled,
      visibility.isDeptAdmin,
      visibility.isChildAdmin,
      visibility.canManageUserGroups,
      visibility.openApiManagementEnabled,
      visibility.appRuntimeEnabled,
    ],
  )
  return { domains, visibility }
}

/**
 * 当前落在哪个域、哪个页，以及跳转规则。
 * 跳转会带上域与页两个参数，便于直接分享链接；离开有未保存改动的页要先确认。
 */
export function useSysNav() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { domains, visibility } = useSysDomains()

  const params = new URLSearchParams(location.search)
  const target = resolveSysTarget(domains, params.get("tab"), params.get("section"))
  const highlightField = params.get("field")

  // 非法或不可见的目标回落到第一个可见页时，把地址栏也改写掉（同 DshPage），分享出去的链接才是真实落点
  useEffect(() => {
    if (!target || location.pathname !== "/sys") return
    // 部署开关还没取回来之前，按开关隐藏的页会被误判为"不可见"，这时不能改写地址
    if (!visibility.configLoaded) return
    if (params.get("tab") === target.domain.key && params.get("section") === target.page.key) return
    const q = new URLSearchParams({ tab: target.domain.key, section: target.page.key })
    if (highlightField) q.set("field", highlightField)
    navigate(`/sys?${q.toString()}`, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.domain.key, target?.page.key, location.search])

  const dirtyPaths = useSysConfigStore((s) => Object.keys(s.draft))
  const dirtyPages = useMemo(() => {
    const out: Record<string, boolean> = {}
    for (const [key, groups] of Object.entries(PAGE_GROUPS)) {
      const paths = new Set([
        ...groups.flatMap((g) => g.fields.map((f) => f.path)),
        ...(PAGE_EXTRA_PATHS[key] ?? []),
      ])
      out[key] = dirtyPaths.some((p) => paths.has(p))
    }
    return out
  }, [dirtyPaths])

  // 字段一旦被改动，高亮环与地址栏里的 field 就没有意义了，去掉（replace，不留历史）
  useEffect(() => {
    if (!highlightField || !dirtyPaths.includes(highlightField)) return
    const q = new URLSearchParams(location.search)
    q.delete("field")
    navigate(`/sys?${q.toString()}`, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightField, dirtyPaths.join("|")])

  const go = useCallback(
    (tab: string, section: string, field?: string) => {
      const q = new URLSearchParams({ tab, section })
      if (field) q.set("field", field)
      const jump = () => navigate(`/sys?${q.toString()}`)
      if (target && dirtyPages[target.page.key] && section !== target.page.key) {
        // 同 Roles.tsx 关闭编辑弹窗前的确认
        bsConfirm({
          desc: t("sysIa.common.unsavedLeave"),
          okTxt: t("sysIa.common.leave"),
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

  return { domains, visibility, target, highlightField, dirtyPages, go }
}
