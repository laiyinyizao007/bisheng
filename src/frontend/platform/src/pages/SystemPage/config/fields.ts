/**
 * 结构化系统配置的字段清单。
 * 每个 group 是一张卡片，对应 YAML 里的一个键路径子树；字段 path 是点分路径。
 * 依据：docs/信息架构重构方案.md 3.2 节。
 */
export type FieldType =
  | "switch"
  | "int"
  | "float"
  | "text"
  | "textarea"
  | "password"
  | "select"
  | "kv"

export interface FieldDef {
  path: string
  /** i18n key under sysIa.field.* ; help text at `${labelKey}Help` if present */
  labelKey: string
  type: FieldType
  min?: number
  max?: number
  step?: number
  /** `0 表示不限制` 之类的零值语义 */
  zeroMeansKey?: string
  options?: { value: string; labelKey?: string; label?: string }[]
  /** 折进「高级参数」 */
  advanced?: boolean
  /** 密钥：只写不读 */
  secret?: boolean
  /** 外部地址：显示「测试连接」 */
  testable?: boolean
  required?: boolean
  placeholder?: string
  /** 切换需二次确认（文案 key）；默认在开启时确认，confirmOn="off" 时改为关闭时确认 */
  confirmKey?: string
  confirmOn?: "on" | "off"
  /** 确认形式：行内（默认）或 bsConfirm 弹窗（高危项） */
  confirmStyle?: "inline" | "dialog"
  confirmTitleKey?: string
  confirmOkKey?: string
  /** 开关行用状态文案代替帮助文案 */
  stateKeys?: { on: string; off: string }
  /** 只读说明，不渲染控件 */
  readonlyNoteKey?: string
  /** 纯说明行：只有标题和文字，没有控件 */
  note?: boolean
}

export interface GroupDef {
  key: string
  titleKey: string
  descKey?: string
  /** 卡片顶部常驻的说明（预算语义等） */
  noteKey?: string
  fields: FieldDef[]
}

export interface ConfigPageDef {
  key: string
  groups: GroupDef[]
}

const url = (path: string, labelKey: string, extra: Partial<FieldDef> = {}): FieldDef => ({
  path,
  labelKey,
  type: "text",
  testable: true,
  placeholder: "http(s)://",
  ...extra,
})

export const CONFIG_PAGES: Record<string, ConfigPageDef> = {
  password: {
    key: "password",
    groups: [
      {
        key: "password_conf",
        titleKey: "sysIa.group.passwordPolicy",
        descKey: "sysIa.group.passwordPolicyDesc",
        fields: [
          { path: "password_conf.password_valid_period", labelKey: "sysIa.field.passwordValidPeriod", type: "int", min: 0, max: 3650, zeroMeansKey: "sysIa.zero.noLimit" },
          { path: "password_conf.login_error_time_window", labelKey: "sysIa.field.loginErrorWindow", type: "int", min: 0, max: 1440, zeroMeansKey: "sysIa.zero.noLimit" },
          { path: "password_conf.max_error_times", labelKey: "sysIa.field.maxErrorTimes", type: "int", min: 0, max: 100, zeroMeansKey: "sysIa.zero.noBan" },
        ],
      },
      {
        key: "login",
        titleKey: "sysIa.group.login",
        fields: [
          { path: "system_login_method.allow_multi_login", labelKey: "sysIa.field.allowMultiLogin", type: "switch" },
          { path: "use_captcha", labelKey: "sysIa.field.useCaptcha", type: "switch" },
          { path: "system_login_method.admin_username", labelKey: "sysIa.field.adminUsername", type: "text", advanced: true },
        ],
      },
      {
        key: "registration",
        titleKey: "sysIa.group.registration",
        descKey: "sysIa.group.registrationDesc",
        fields: [
          { path: "env.enable_registration", labelKey: "sysIa.field.enableRegistration", type: "switch", confirmKey: "sysIa.confirm.enableRegistration" },
          { path: "linsight_invitation_code", labelKey: "sysIa.field.linsightInvitationCode", type: "switch" },
        ],
      },
    ],
  },
  guest: {
    key: "guest",
    groups: [
      {
        key: "default_operator",
        titleKey: "sysIa.group.guestIdentity",
        descKey: "sysIa.group.guestDesc",
        fields: [
          { path: "default_operator.enable_guest_access", labelKey: "sysIa.field.enableGuestAccess", type: "switch", confirmKey: "sysIa.confirm.disableGuest", confirmOn: "off" },
          // default_operator.user 由 GuestIdentityPage 用账号下拉单独渲染
        ],
      },
    ],
  },
  execution: {
    key: "execution",
    groups: [
      {
        key: "workflow.code_node",
        titleKey: "sysIa.group.codeNode",
        fields: [
          // 红色警示块由 ExecutionSafetyPage 放在卡片顶部；开关本身走通用控件，开启时弹窗确认
          {
            path: "workflow.code_node_enabled",
            labelKey: "sysIa.field.codeNodeEnabled",
            type: "switch",
            confirmStyle: "dialog",
            confirmTitleKey: "sysIa.codeNode.alertTitle",
            confirmKey: "sysIa.codeNode.ack",
            confirmOkKey: "sysIa.codeNode.enableConfirm",
            stateKeys: { on: "sysIa.codeNode.stateOn", off: "sysIa.codeNode.stateOff" },
          },
        ],
      },
    ],
  },
  parser: {
    key: "parser",
    groups: [
      {
        key: "knowledges.etl4lm",
        titleKey: "sysIa.engine.etl4lm",
        fields: [
          url("knowledges.etl4lm.url", "sysIa.field.serviceUrl", { required: true }),
          { path: "knowledges.etl4lm.timeout", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 3600 },
          url("knowledges.etl4lm.ocr_sdk_url", "sysIa.field.ocrSdkUrl", { advanced: true }),
          { path: "knowledges.etl4lm.request_kwargs", labelKey: "sysIa.field.requestKwargs", type: "kv", advanced: true },
        ],
      },
      {
        key: "knowledges.mineru",
        titleKey: "sysIa.engine.mineru",
        fields: [
          url("knowledges.mineru.url", "sysIa.field.serviceUrl", { required: true }),
          { path: "knowledges.mineru.timeout", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 3600 },
          { path: "knowledges.mineru.headers", labelKey: "sysIa.field.headers", type: "kv", advanced: true, secret: true },
          { path: "knowledges.mineru.request_kwargs", labelKey: "sysIa.field.requestKwargs", type: "kv", advanced: true },
        ],
      },
      {
        key: "knowledges.mineru_v4",
        titleKey: "sysIa.engine.mineruV4",
        fields: [
          url("knowledges.mineru_v4.api_url", "sysIa.field.serviceUrl", { required: true }),
          { path: "knowledges.mineru_v4.api_key_env", labelKey: "sysIa.field.apiKeyEnv", type: "text" },
          { path: "knowledges.mineru_v4.tier", labelKey: "sysIa.field.mineruTier", type: "select", options: ["standard", "pro"].map((v) => ({ value: v, label: v })) },
          { path: "knowledges.mineru_v4.ocr_mode", labelKey: "sysIa.field.ocrMode", type: "select", options: ["auto", "on", "off"].map((v) => ({ value: v, label: v })) },
          { path: "knowledges.mineru_v4.job_timeout_seconds", labelKey: "sysIa.field.jobTimeoutSec", type: "int", min: 1, max: 86400 },
          { path: "knowledges.mineru_v4.connect_timeout_seconds", labelKey: "sysIa.field.connectTimeoutSec", type: "int", min: 1, max: 600, advanced: true },
          { path: "knowledges.mineru_v4.request_timeout_seconds", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 3600, advanced: true },
          { path: "knowledges.mineru_v4.transfer_timeout_seconds", labelKey: "sysIa.field.transferTimeoutSec", type: "int", min: 1, max: 3600, advanced: true },
          { path: "knowledges.mineru_v4.poll_interval_seconds", labelKey: "sysIa.field.pollIntervalSec", type: "int", min: 1, max: 60, advanced: true },
          { path: "knowledges.mineru_v4.request_kwargs", labelKey: "sysIa.field.requestKwargs", type: "kv", advanced: true },
        ],
      },
      {
        key: "knowledges.paddle_ocr",
        titleKey: "sysIa.engine.paddleOcr",
        fields: [
          url("knowledges.paddle_ocr.url", "sysIa.field.serviceUrl", { required: true }),
          { path: "knowledges.paddle_ocr.auth_token", labelKey: "sysIa.field.authToken", type: "password", secret: true },
          { path: "knowledges.paddle_ocr.timeout", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 3600 },
          { path: "knowledges.paddle_ocr.max_retries", labelKey: "sysIa.field.maxRetries", type: "int", min: 0, max: 20, advanced: true },
          { path: "knowledges.paddle_ocr.retry_backoff", labelKey: "sysIa.field.retryBackoff", type: "int", min: 0, max: 60, advanced: true },
          { path: "knowledges.paddle_ocr.headers", labelKey: "sysIa.field.headers", type: "kv", advanced: true, secret: true },
          { path: "knowledges.paddle_ocr.request_kwargs", labelKey: "sysIa.field.requestKwargs", type: "kv", advanced: true },
        ],
      },
      {
        key: "knowledges.minicpm_ocr",
        titleKey: "sysIa.engine.minicpmOcr",
        fields: [
          url("knowledges.minicpm_ocr.base_url", "sysIa.field.serviceUrl", { required: true }),
          { path: "knowledges.minicpm_ocr.model", labelKey: "sysIa.field.modelName", type: "text" },
          { path: "knowledges.minicpm_ocr.api_key", labelKey: "sysIa.field.apiKey", type: "password", secret: true },
          { path: "knowledges.minicpm_ocr.prompt", labelKey: "sysIa.field.ocrPrompt", type: "select", options: ["Text Recognition:", "Table Recognition:", "Formula Recognition:"].map((v) => ({ value: v, label: v })) },
          { path: "knowledges.minicpm_ocr.timeout", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 3600 },
          { path: "knowledges.minicpm_ocr.concurrency", labelKey: "sysIa.field.concurrency", type: "int", min: 1, max: 64, advanced: true },
          { path: "knowledges.minicpm_ocr.dpi", labelKey: "sysIa.field.dpi", type: "int", min: 72, max: 600, advanced: true },
          { path: "knowledges.minicpm_ocr.max_tokens", labelKey: "sysIa.field.maxTokens", type: "int", min: 256, max: 32768, advanced: true },
          { path: "knowledges.minicpm_ocr.temperature", labelKey: "sysIa.field.temperature", type: "float", min: 0, max: 2, step: 0.1, advanced: true },
          { path: "knowledges.minicpm_ocr.max_retries", labelKey: "sysIa.field.maxRetries", type: "int", min: 0, max: 20, advanced: true },
          { path: "knowledges.minicpm_ocr.retry_backoff", labelKey: "sysIa.field.retryBackoff", type: "int", min: 0, max: 60, advanced: true },
          { path: "knowledges.minicpm_ocr.headers", labelKey: "sysIa.field.headers", type: "kv", advanced: true, secret: true },
          { path: "knowledges.minicpm_ocr.request_kwargs", labelKey: "sysIa.field.requestKwargs", type: "kv", advanced: true },
        ],
      },
      {
        key: "knowledges.version_management",
        titleKey: "sysIa.group.versionManagement",
        descKey: "sysIa.group.versionManagementDesc",
        fields: [
          { path: "knowledges.version_management.enabled", labelKey: "sysIa.field.versionEnabled", type: "switch" },
          { path: "knowledges.version_management.simhash_similarity_threshold", labelKey: "sysIa.field.simhashThreshold", type: "float", min: 0, max: 1, step: 0.01 },
        ],
      },
    ],
  },
  workflow: {
    key: "workflow",
    groups: [
      {
        key: "workflow",
        titleKey: "sysIa.group.workflow",
        fields: [
          { path: "workflow.max_steps", labelKey: "sysIa.field.wfMaxSteps", type: "int", min: 1, max: 1000 },
          { path: "workflow.timeout", labelKey: "sysIa.field.wfTimeoutMin", type: "int", min: 1, max: 1440 },
          { path: "workflow.auto_rerun_on_open", labelKey: "sysIa.field.wfAutoRerun", type: "switch" },
        ],
      },
      {
        key: "knowledge_space",
        titleKey: "sysIa.group.knowledgeSpace",
        fields: [
          { path: "knowledge_space.tree_structured_directory_display", labelKey: "sysIa.field.treeDirectory", type: "switch" },
        ],
      },
    ],
  },
  assistant: {
    key: "assistant",
    groups: [
      {
        key: "daily_chat",
        titleKey: "sysIa.group.dailyChat",
        noteKey: "sysIa.note.historyTokens",
        fields: [
          { path: "daily_chat.agent_max_iterations", labelKey: "sysIa.field.agentMaxIterations", type: "int", min: 1, max: 200 },
          { path: "daily_chat.history_max_tokens", labelKey: "sysIa.field.historyMaxTokens", type: "int", min: 1000, max: 200000 },
        ],
      },
      {
        key: "linsight.budget",
        titleKey: "sysIa.group.linsightBudget",
        noteKey: "sysIa.note.linsightSteps",
        fields: [
          { path: "linsight.max_model_turns", labelKey: "sysIa.field.lsMaxModelTurns", type: "int", min: 1, max: 5000 },
          { path: "linsight.max_model_turns_subagent", labelKey: "sysIa.field.lsMaxModelTurnsSub", type: "int", min: 1, max: 2000 },
          { path: "linsight.soft_landing_turns", labelKey: "sysIa.field.lsSoftLanding", type: "int", min: 0, max: 100 },
          { path: "linsight.max_steps", labelKey: "sysIa.field.lsMaxSteps", type: "int", min: 1, max: 100000, advanced: true },
        ],
      },
      {
        key: "linsight.retry",
        titleKey: "sysIa.group.linsightRetry",
        fields: [
          { path: "linsight.retry_num", labelKey: "sysIa.field.lsRetryNum", type: "int", min: 0, max: 20 },
          { path: "linsight.retry_sleep", labelKey: "sysIa.field.lsRetrySleep", type: "int", min: 0, max: 600 },
          { path: "linsight.default_temperature", labelKey: "sysIa.field.lsDefaultTemp", type: "float", min: 0, max: 2, step: 0.1, advanced: true },
          { path: "linsight.retry_temperature", labelKey: "sysIa.field.lsRetryTemp", type: "float", min: 0, max: 2, step: 0.1, advanced: true },
          { path: "linsight.max_file_num", labelKey: "sysIa.field.lsMaxFileNum", type: "int", min: 0, max: 100, advanced: true },
          { path: "linsight.max_knowledge_num", labelKey: "sysIa.field.lsMaxKnowledgeNum", type: "int", min: 0, max: 200, advanced: true },
          { path: "linsight.file_content_length", labelKey: "sysIa.field.lsFileContentLength", type: "int", min: 100, max: 100000, advanced: true },
          { path: "linsight.tool_buffer", labelKey: "sysIa.field.lsToolBuffer", type: "int", min: 1000, max: 1000000, advanced: true },
        ],
      },
      {
        key: "linsight.skill",
        titleKey: "sysIa.group.linsightSkill",
        noteKey: "sysIa.note.skillSize",
        fields: [
          { path: "linsight.skill_upload_max_size_mb", labelKey: "sysIa.field.lsSkillUpload", type: "int", min: 1, max: 1024 },
          { path: "linsight.skill_unpacked_max_size_mb", labelKey: "sysIa.field.lsSkillUnpacked", type: "int", min: 1, max: 1024 },
        ],
      },
      {
        key: "memory",
        titleKey: "sysIa.group.memory",
        descKey: "sysIa.group.memoryDesc",
        fields: [
          { path: "memory.auto_consolidation_enabled", labelKey: "sysIa.field.memAutoConsolidation", type: "switch" },
          { path: "memory.resident_max_items", labelKey: "sysIa.field.memResidentItems", type: "int", min: 1, max: 1000 },
          { path: "memory.resident_max_chars", labelKey: "sysIa.field.memResidentChars", type: "int", min: 100, max: 100000 },
          { path: "memory.experience_max_items", labelKey: "sysIa.field.memExperienceItems", type: "int", min: 1, max: 1000, advanced: true },
          { path: "memory.experience_max_chars", labelKey: "sysIa.field.memExperienceChars", type: "int", min: 100, max: 100000, advanced: true },
          { path: "memory.quiet_minutes", labelKey: "sysIa.field.memQuietMinutes", type: "int", min: 1, max: 10080, advanced: true },
          { path: "memory.scan_interval_minutes", labelKey: "sysIa.field.memScanInterval", type: "int", min: 1, max: 1440, advanced: true },
          { path: "memory.lock_ttl_minutes", labelKey: "sysIa.field.memLockTtl", type: "int", min: 1, max: 1440, advanced: true },
          {
            path: "memory.default_timezone",
            labelKey: "sysIa.field.memDefaultTimezone",
            type: "select",
            advanced: true,
            options: ["Asia/Shanghai", "Asia/Tokyo", "Asia/Singapore", "UTC", "Europe/London", "America/New_York"].map((v) => ({ value: v, label: v })),
          },
        ],
      },
    ],
  },
  env: {
    key: "env",
    groups: [
      {
        key: "env",
        titleKey: "sysIa.group.env",
        fields: [
          url("env.office_url", "sysIa.field.officeUrl"),
          { path: "env.uploaded_files_maximum_size", labelKey: "sysIa.field.uploadMaxMb", type: "int", min: 1, max: 10240 },
          { path: "env.show_github_and_help", labelKey: "sysIa.field.showGithubHelp", type: "switch" },
          { path: "env.enable_media_upload", labelKey: "sysIa.field.enableMediaUpload", type: "switch" },
          { path: "env.uploaded_media_maximum_size", labelKey: "sysIa.field.mediaMaxMb", type: "int", min: 1, max: 102400 },
          { path: "office_jwt_secret", labelKey: "sysIa.field.officeJwtSecret", type: "password", secret: true, advanced: true },
          { path: "env.workbench_menu_unavailable_message", labelKey: "sysIa.field.menuUnavailableMsg", type: "textarea", advanced: true },
          { path: "dept_id_prefix", labelKey: "sysIa.field.deptIdPrefix", type: "text", advanced: true },
        ],
      },
    ],
  },
  external: {
    key: "external",
    groups: [
      {
        key: "external",
        titleKey: "sysIa.group.external",
        descKey: "sysIa.group.externalDesc",
        fields: [
          url("information_conf.base_url", "sysIa.field.serviceUrl"),
          { path: "information_conf.api_key", labelKey: "sysIa.field.apiKey", type: "password", secret: true },
          { path: "information_conf.kwargs.timeout", labelKey: "sysIa.field.timeoutSec", type: "int", min: 1, max: 86400 },
          { path: "information_conf.information_subscription_auto_unsubscribe_enabled", labelKey: "sysIa.field.autoUnsubscribe", type: "switch" },
          { path: "information_conf.information_knowledge_delivery_enabled", labelKey: "sysIa.field.knowledgeDelivery", type: "switch" },
          { path: "information_conf.information_initial_article_limit", labelKey: "sysIa.field.initialArticleLimit", type: "int", min: 1, max: 1000, advanced: true },
          { path: "information_conf.information_sync_jitter_seconds", labelKey: "sysIa.field.syncJitter", type: "int", min: 0, max: 86400, advanced: true },
          {
            path: "information_conf.information_business_timezone",
            labelKey: "sysIa.field.businessTimezone",
            type: "select",
            advanced: true,
            options: ["Asia/Shanghai", "Asia/Tokyo", "Asia/Singapore", "UTC", "Europe/London", "America/New_York"].map((v) => ({ value: v, label: v })),
          },
          { path: "mcp.enable_stdio", labelKey: "sysIa.field.mcpStdio", type: "switch", note: true },
        ],
      },
    ],
  },
  copy: {
    key: "copy",
    groups: [
      {
        key: "dialog_tips",
        titleKey: "sysIa.group.dialogTips",
        fields: [{ path: "dialog_tips", labelKey: "sysIa.field.dialogTips", type: "textarea" }],
      },
    ],
  },
}

/** Flat index used by the global search box. */
export interface SearchableField {
  domain: string
  page: string
  group: GroupDef
  field: FieldDef
}

const PAGE_DOMAIN: Record<string, string> = {
  password: "security",
  guest: "security",
  execution: "security",
  parser: "engine",
  workflow: "engine",
  assistant: "engine",
  env: "engine",
  external: "engine",
  copy: "brand",
}

export function allSearchableFields(): SearchableField[] {
  const out: SearchableField[] = []
  for (const page of Object.values(CONFIG_PAGES)) {
    for (const group of page.groups) {
      for (const field of group.fields) {
        out.push({ domain: PAGE_DOMAIN[page.key], page: page.key, group, field })
      }
    }
  }
  // 由专用页面渲染的两个字段也要能搜到
  out.push({
    domain: "security",
    page: "guest",
    group: CONFIG_PAGES.guest.groups[0],
    field: { path: "default_operator.user", labelKey: "sysIa.field.guestOperator", type: "select" },
  })
  out.push({
    domain: "engine",
    page: "parser",
    group: CONFIG_PAGES.parser.groups[0],
    field: { path: "knowledges.loader_provider", labelKey: "sysIa.field.loaderProvider", type: "select" },
  })
  return out
}
