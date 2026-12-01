import { LoadingState } from "@/components/bs-icons/loading/LoadingState"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { getUsersApi } from "@/controllers/API/user"
import type { User } from "@/types/api/user"
import { Alert, Button, RadioCard, RadioGroup, Select, Switch, Tag } from "@bisheng/ui"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { InviteCodeTab } from "../components/InviteCodeTab"
import { ConfigCard, groupPaths } from "./ConfigCard"
import { CONFIG_PAGES, type GroupDef } from "./fields"
import { useSysConfigStore } from "./sysConfigStore"

interface PageProps {
  pageKey: string
  highlightField?: string | null
}

/** IA 页键 → 该页承载的配置段（字段清单按配置段命名，页面按 IA 命名）。 */
export const PAGE_GROUPS: Record<string, GroupDef[]> = {
  login: CONFIG_PAGES.password.groups,
  guest: CONFIG_PAGES.guest.groups,
  execution: CONFIG_PAGES.execution.groups,
  parser: CONFIG_PAGES.parser.groups,
  workflow: CONFIG_PAGES.workflow.groups,
  assistant: CONFIG_PAGES.assistant.groups,
  platform: [...CONFIG_PAGES.env.groups, ...CONFIG_PAGES.external.groups],
  copy: CONFIG_PAGES.copy.groups,
}

/** 专用页面接管的路径，也计入页面脏状态 */
export const PAGE_EXTRA_PATHS: Record<string, string[]> = {
  guest: ["default_operator.user"],
  execution: ["workflow.code_node_enabled"],
  parser: ["knowledges.loader_provider"],
}

/** 页面骨架：读取态 / 失败态，内容区纵向滚动（同 PersonalToken 页）。 */
function ConfigPageFrame({ pageKey, children }: { pageKey: string; children: React.ReactNode }) {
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
      <div className="px-2 py-4">
        <Alert type="error" live description={t("sysIa.loadFailed")} actions={[{ label: t("sysIa.retry"), onClick: () => void load() }]} />
      </div>
    )
  }
  if (!loaded) {
    return (
      <p role="status" className="px-2 py-4 text-sm text-muted-foreground">
        <LoadingState label={t("sysIa.loading")} />
      </p>
    )
  }
  return (
    <div className="h-full min-h-0 flex-1 space-y-5 overflow-y-auto px-2 pb-8 pt-4" data-config-page={pageKey}>
      {children}
    </div>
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
      <section className="rounded-md border p-4">
        <div className="mb-2">
          <h2 className="font-semibold">{t("system.inviteCode.tab")}</h2>
        </div>
        <div className="min-h-[320px]">
          <InviteCodeTab />
        </div>
      </section>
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
      <ConfigCard group={group} highlightField={highlightField} extraPaths={[PATH]}>
        {currentIsHigh && (
          <Alert type="error" className="mb-4" title={t("sysIa.guest.warnTitle")} description={t("sysIa.guest.warnBody")} />
        )}
        <div className="mb-4 flex flex-wrap items-start gap-6">
          <label data-field={PATH} className={highlightField === PATH ? "w-96 space-y-1 text-sm rounded-md ring-2 ring-primary/40 ring-offset-2" : "w-96 space-y-1 text-sm"}>
            <span>{t("sysIa.field.guestOperator")}</span>
            <Select
              aria-label={t("sysIa.field.guestOperator")}
              status={currentIsHigh ? "error" : undefined}
              placeholder={t("sysIa.guest.pickUser")}
              value={value === undefined || value === null ? null : String(value)}
              options={options}
              onChange={(v) => v !== null && setValue(PATH, Number(v))}
            />
            <span className="block text-xs text-muted-foreground">
              {t("sysIa.field.guestOperatorHelp")}
            </span>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{t("sysIa.guest.filteredHint", { count: users.length - candidates.length })}</p>
      </ConfigCard>
    </ConfigPageFrame>
  )
}

/* ---------------- 执行安全：代码节点 ---------------- */

export function ExecutionSafetyPage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  const group: GroupDef = CONFIG_PAGES.execution.groups[0]
  const PATH = "workflow.code_node_enabled"
  const value = useSysConfigStore((s) => s.value(PATH))
  const setValue = useSysConfigStore((s) => s.set)
  const enabled = Boolean(value)

  // 开启走 bsConfirm 的 destructive 确认（同 PersonalToken 收窄范围、ResourceTier 停用）
  const onToggle = (next: boolean) => {
    if (!next) {
      setValue(PATH, false)
      return
    }
    bsConfirm({
      variant: "destructive",
      title: t("sysIa.codeNode.alertTitle"),
      desc: t("sysIa.codeNode.ack"),
      okTxt: t("sysIa.codeNode.enableConfirm"),
      onOk: (close) => {
        setValue(PATH, true)
        close()
      },
    })
  }

  return (
    <ConfigPageFrame pageKey="execution">
      <ConfigCard group={group} highlightField={highlightField} extraPaths={[PATH]}>
        <Alert
          type="error"
          className="mb-4"
          title={t("sysIa.codeNode.alertTitle")}
          description={`${t("sysIa.codeNode.alertLine1")} ${t("sysIa.codeNode.alertLine2")}`}
        />
        <div className="rounded-md border p-4">
          <div data-field={PATH} className="flex items-center justify-between gap-6">
            <div>
              <label className="text-sm">{t("sysIa.field.codeNodeEnabled")}</label>
              <p className="text-xs text-muted-foreground">{enabled ? t("sysIa.codeNode.stateOn") : t("sysIa.codeNode.stateOff")}</p>
            </div>
            <Switch checked={enabled} onCheckedChange={onToggle} />
          </div>
        </div>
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

export function ParserEnginePage({ highlightField }: PageProps) {
  const { t } = useTranslation()
  const def = CONFIG_PAGES.parser
  const PATH = "knowledges.loader_provider"
  const provider = String(useSysConfigStore((s) => s.value(PATH)) ?? "etl4lm")
  const setValue = useSysConfigStore((s) => s.set)
  const selected = PROVIDERS.find((p) => p.value === provider) ?? PROVIDERS[0]
  const selectedGroup = def.groups.find((g) => g.key === selected.group)!
  const urlPath = `${selected.group}.${selected.urlKey}`
  const url = useSysConfigStore((s) => s.value(urlPath))
  const effective = url ? t(selected.labelKey) : t("sysIa.engine.fallbackLocal")
  const versionGroup = def.groups.find((g) => g.key === "knowledges.version_management")!

  return (
    <ConfigPageFrame pageKey="parser">
      {/* 引擎选择与选中引擎的参数在同一张卡里：选哪个、就只显示哪个的字段 */}
      <ConfigCard key={selectedGroup.key} group={{ ...selectedGroup, titleKey: "sysIa.field.loaderProvider", descKey: "sysIa.engine.pickHelp" }} highlightField={highlightField} extraPaths={[PATH]}>
        <div className="mb-4 space-y-3">
          <RadioGroup
            aria-label={t("sysIa.field.loaderProvider")}
            value={provider}
            onValueChange={(v) => setValue(PATH, v)}
            className="grid grid-cols-2 gap-2 xl:grid-cols-5"
          >
            {PROVIDERS.map((p) => (
              <RadioCard key={p.value} value={p.value} aria-label={t(p.labelKey)} label={t(p.labelKey)} description={t(p.descKey)} />
            ))}
          </RadioGroup>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("sysIa.engine.effectiveLabel")}</span>
            <Tag size="small" dot color={url ? "success" : "warning"}>{effective}</Tag>
          </div>
          {!url && <Alert type="warning" description={t("sysIa.engine.urlMissing", { name: t(selected.labelKey) })} />}
        </div>
      </ConfigCard>
      <ConfigCard group={versionGroup} highlightField={highlightField} />
    </ConfigPageFrame>
  )
}
