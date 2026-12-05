import { LoadingState } from "@/components/bs-icons/loading/LoadingState"
import { getUsersApi } from "@/controllers/API/user"
import type { User } from "@/types/api/user"
import { Alert, RadioCard, RadioGroup, Select, Tag, Tooltip } from "@bisheng/ui"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { InviteCodeTab } from "../components/InviteCodeTab"
import { toast } from "@bisheng/ui"
import { PageSaveBar, SettingsSection } from "../shell"
import { ConfigCard } from "./ConfigCard"
import { FieldBlock } from "./FieldControl"
import { CONFIG_PAGES, type GroupDef } from "./fields"
import { PAGE_EXTRA_PATHS, PAGE_GROUPS } from "./pageGroups"
import { useSysConfigStore } from "./sysConfigStore"

interface PageProps {
  pageKey: string
  highlightField?: string | null
}

/** 页面骨架：读取态 / 失败态，内容区纵向滚动（同 PersonalToken 页）。 */
export function ConfigPageFrame({ pageKey, children, withSaveBar = true }: { pageKey: string; children: React.ReactNode; withSaveBar?: boolean }) {
  const { t } = useTranslation()
  const loaded = useSysConfigStore((s) => s.loaded)
  const loading = useSysConfigStore((s) => s.loading)
  const loadError = useSysConfigStore((s) => s.loadError)
  const load = useSysConfigStore((s) => s.load)

  useEffect(() => {
    if (!loaded && !loading) void load()
  }, [loaded, loading, load])

  if (loadError) {
    return (
      <div>
        <Alert type="error" live description={t("sysIa.loadFailed")} actions={[{ label: t("sysIa.retry"), onClick: () => void load() }]} />
      </div>
    )
  }
  if (!loaded) {
    return (
      <p role="status" className="py-4 text-sm text-muted-foreground">
        <LoadingState label={t("sysIa.loading")} />
      </p>
    )
  }
  return (
    <div className="space-y-6 [&>section+section]:border-t [&>section+section]:pt-6" data-config-page={pageKey}>
      {children}
      {withSaveBar && <ConfigPageSaveBar pageKey={pageKey} />}
    </div>
  )
}

/**
 * The page's only save control. The config document is written as one file, so a save is one request
 * for everything edited on the page: it either lands whole or fails whole and the bar says why.
 */
export function ConfigPageSaveBar({ pageKey }: { pageKey: string }) {
  const { t } = useTranslation()
  const paths = useMemo(
    () => [...(PAGE_GROUPS[pageKey] ?? []).flatMap((g) => g.fields.map((f) => f.path)), ...(PAGE_EXTRA_PATHS[pageKey] ?? [])],
    [pageKey],
  )
  const dirty = useSysConfigStore((s) => s.isDirty(paths))
  const saving = useSysConfigStore((s) => s.saving)
  const status = useSysConfigStore((s) => s.status[pageKey])
  const saveGroups = useSysConfigStore((s) => s.saveGroups)
  const revert = useSysConfigStore((s) => s.revert)
  const clearStatus = useSysConfigStore((s) => s.clearStatus)
  return (
    <PageSaveBar
      dirty={dirty}
      saving={saving}
      error={status?.kind === "error" ? (status.message || t("sysIa.card.saveFailed")) : undefined}
      onCancel={() => { revert(paths); clearStatus(pageKey) }}
      onSave={() =>
        void saveGroups([{ key: pageKey, paths }]).then((ok) => {
          if (ok) toast.show({ type: "success", message: String(t("sysIa.card.saved") ?? "") })
        })
      }
    />
  )
}

/** 由字段清单驱动的通用页面 */
export function GenericConfigPage({ pageKey, highlightField }: PageProps) {
  const groups = PAGE_GROUPS[pageKey] ?? []
  return (
    <ConfigPageFrame pageKey={pageKey}>
      {groups.map((g) => (
        <ConfigCard key={g.key} group={g} highlightField={highlightField} />
      ))}
    </ConfigPageFrame>
  )
}

/** 登录与注册：密码策略、登录方式、注册与邀请，最后是邀请码台账（原独立 Tab） */
export function LoginPage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  return (
    <ConfigPageFrame pageKey="login">
      {PAGE_GROUPS.login.map((g) => (
        <ConfigCard key={g.key} group={g} highlightField={highlightField} />
      ))}
      <SettingsSection
        headingId="grp-invite"
        title={t("system.inviteCode.tab")}
        description={t("sysIa.group.inviteCodeDesc")}
        className="lg:grid-cols-[240px_minmax(0,1fr)]"
      >
        <InviteCodeTab />
      </SettingsSection>
    </ConfigPageFrame>
  )
}

/* ---------------- 访客与免登录身份 ---------------- */

const ADMIN_ROLE = "admin"
const isHighPrivilege = (u: Partial<User> & { role?: string; is_global_super?: boolean; is_child_admin?: boolean }) =>
  u.role === ADMIN_ROLE || Boolean(u.is_global_super) || Boolean(u.is_child_admin) || u.user_id === 1

export function GuestIdentityPage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  const group = CONFIG_PAGES.guest.groups[0]
  const PATH = "default_operator.user"
  const value = useSysConfigStore((s) => s.value(PATH))
  const setValue = useSysConfigStore((s) => s.set)
  const operatorDirty = useSysConfigStore((s) => s.isDirty([PATH]))
  const [users, setUsers] = useState<User[]>([])
  useEffect(() => {
    getUsersApi({ name: "", page: 1, pageSize: 200, simple: true })
      .then((r) => setUsers(r.data ?? []))
      .catch(() => setUsers([]))
  }, [])
  const current = users.find((u) => u.user_id === Number(value))
  const currentIsHigh = current ? isHighPrivilege(current) : Number(value) === 1
  const candidates = users.filter((u) => !isHighPrivilege(u))
  const options = [
    // 存量高权限值仍可见（标红），但不能从列表里再选到任何超管
    ...(current && currentIsHigh
      ? [{ value: String(current.user_id), label: `${current.user_name}（#${current.user_id}） · ${t("sysIa.guest.highPrivilege")}` }]
      : []),
    ...candidates.map((u) => ({ value: String(u.user_id), label: `${u.user_name}（#${u.user_id}）` })),
  ]

  return (
    <ConfigPageFrame pageKey="guest">
      {/* 总开关先于它控制的账号：两段各管一件事；下拉是专用控件，外壳与通用字段一致 */}
      <ConfigCard group={group} highlightField={highlightField} />
      <SettingsSection
        groupKey="guest_operator"
        headingId="grp-guest-operator"
        title={t("sysIa.group.guestOperator")}
        description={t("sysIa.group.guestDesc")}
        badge={operatorDirty && <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>}
      >
        {currentIsHigh && (
          <Alert type="error" title={t("sysIa.guest.warnTitle")} description={t("sysIa.guest.warnBody")} />
        )}
        <div className="space-y-2">
          <FieldBlock path={PATH} label={t("sysIa.field.guestOperator")} highlighted={highlightField === PATH} help={t("sysIa.field.guestOperatorHelp")}>
            <Select
              aria-label={t("sysIa.field.guestOperator")}
              status={currentIsHigh ? "error" : undefined}
              placeholder={t("sysIa.guest.pickUser")}
              value={value === undefined || value === null ? null : String(value)}
              options={options}
              onChange={(v) => v !== null && setValue(PATH, Number(v))}
            />
          </FieldBlock>
          <p className="text-xs text-muted-foreground">{t("sysIa.guest.filteredHint", { count: users.length - candidates.length })}</p>
        </div>
      </SettingsSection>
    </ConfigPageFrame>
  )
}

/* ---------------- 执行安全：代码节点 ---------------- */

export function ExecutionSafetyPage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  const group: GroupDef = CONFIG_PAGES.execution.groups[0]
  // 开关走通用控件（开启时 bsConfirm 弹窗确认，见字段清单）；这里只负责卡片顶部的红色警示
  return (
    <ConfigPageFrame pageKey="execution">
      <ConfigCard group={group} highlightField={highlightField}>
        <Alert
          type="error"
          className="mb-4"
          title={t("sysIa.codeNode.alertTitle")}
          description={`${t("sysIa.codeNode.alertLine1")} ${t("sysIa.codeNode.alertLine2")}`}
        />
      </ConfigCard>
    </ConfigPageFrame>
  )
}

/* ---------------- 文档解析引擎：五选一 + 条件渲染 ---------------- */

const PROVIDERS = [
  { value: "etl4lm", group: "knowledges.etl4lm", urlKey: "url", labelKey: "sysIa.engine.etl4lm", descKey: "sysIa.engine.etl4lmDesc" },
  { value: "mineru", group: "knowledges.mineru", urlKey: "url", labelKey: "sysIa.engine.mineru", descKey: "sysIa.engine.mineruDesc" },
  { value: "mineru_v4", group: "knowledges.mineru_v4", urlKey: "api_url", labelKey: "sysIa.engine.mineruV4", descKey: "sysIa.engine.mineruV4Desc" },
  { value: "paddle_ocr", group: "knowledges.paddle_ocr", urlKey: "url", labelKey: "sysIa.engine.paddleOcr", descKey: "sysIa.engine.paddleOcrDesc" },
  { value: "minicpm_ocr", group: "knowledges.minicpm_ocr", urlKey: "base_url", labelKey: "sysIa.engine.minicpmOcr", descKey: "sysIa.engine.minicpmOcrDesc" },
] as const

/** 知识库：解析引擎、文档版本、知识空间、文件上传 */
export function KnowledgePage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  const def = CONFIG_PAGES.parser
  const PATH = "knowledges.loader_provider"
  const provider = String(useSysConfigStore((s) => s.value(PATH)) ?? "etl4lm")
  const setValue = useSysConfigStore((s) => s.set)
  // 搜索跳到某个引擎的字段时，只切换"看哪个引擎"，不改生效引擎
  const [viewProvider, setViewProvider] = useState<string | null>(null)
  useEffect(() => {
    if (!highlightField) return
    const hit = PROVIDERS.find((p) => highlightField.startsWith(`${p.group}.`))
    if (hit && hit.value !== provider) setViewProvider(hit.value)
  }, [highlightField, provider])
  const shown = PROVIDERS.find((p) => p.value === (viewProvider ?? provider)) ?? PROVIDERS[0]
  const selected = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0]
  const selectedGroup = def.groups.find((g) => g.key === shown.group)!
  const urlPath = `${selected.group}.${selected.urlKey}`
  const url = useSysConfigStore((s) => s.value(urlPath))
  const effective = url ? t(selected.labelKey) : t("sysIa.engine.fallbackLocal")
  const versionGroup = def.groups.find((g) => g.key === "knowledges.version_management")!
  // 保存 / 取消覆盖五个引擎段的全部字段：切换引擎后另一引擎的改动不会变成够不到的草稿
  const allEnginePaths = PROVIDERS.flatMap((p) => def.groups.find((g) => g.key === p.group)!.fields.map((f) => f.path)).filter((p) => !selectedGroup.fields.some((f) => f.path === p))

  return (
    <ConfigPageFrame pageKey="knowledge">
      {/* 引擎选择与选中引擎的参数在同一张卡里：选哪个、就只显示哪个的字段 */}
      <ConfigCard key={selectedGroup.key} group={{ ...selectedGroup, titleKey: "sysIa.engine.pickTitle", descKey: "sysIa.engine.pickHelp" }} highlightField={highlightField} extraPaths={[PATH, ...allEnginePaths]} badge={<Tag size="small" dot color={url ? "success" : "warning"}>{t("sysIa.engine.effectiveLabel")}：{effective}</Tag>}>
        <div className="space-y-3">
          <RadioGroup
            aria-label={t("sysIa.field.loaderProvider")}
            value={shown.value}
            onValueChange={(v) => { setViewProvider(null); setValue(PATH, v) }}
            className="flex flex-wrap gap-2"
          >
            {PROVIDERS.map((p) => (
              // What each engine is sits in the bubble, so the cards stay one short line each.
              <Tooltip key={p.value} side="top" align="center" content={t(p.descKey)}>
                <div className="min-w-0">
                  <RadioCard value={p.value} aria-label={t(p.labelKey)} label={t(p.labelKey)} />
                </div>
              </Tooltip>
            ))}
          </RadioGroup>
          {!url && <Alert type="warning" className="mt-3" description={t("sysIa.engine.urlMissing", { name: t(selected.labelKey) })} />}
          {viewProvider && viewProvider !== provider && (
            <p className="text-xs text-muted-foreground">{t("sysIa.engine.viewingOther", { name: t(shown.labelKey) })}</p>
          )}
        </div>
      </ConfigCard>
      <ConfigCard group={versionGroup} highlightField={highlightField} />
      {PAGE_GROUPS.knowledge.slice(-2).map((g) => (
        <ConfigCard key={g.key} group={g} highlightField={highlightField} />
      ))}
    </ConfigPageFrame>
  )
}
