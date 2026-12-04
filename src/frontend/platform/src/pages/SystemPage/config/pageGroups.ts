/**
 * IA 页键 → 该页承载的配置段（字段清单按配置段命名，页面按 IA 命名）。
 * 纯数据，无组件依赖：顶栏切换器（layout/HeaderMenu）与页面都要用。
 *
 * 能力与引擎按产品对象分页：知识库（解析引擎、文档版本、知识空间、文件上传）、
 * 工作流与助手、平台与外部服务。字段的配置键不变，只是换了所在的页。
 */
import { CONFIG_PAGES, type FieldDef, type GroupDef } from "./fields"

const group = (page: keyof typeof CONFIG_PAGES, key: string): GroupDef => {
  const g = CONFIG_PAGES[page].groups.find((x) => x.key === key)
  if (!g) throw new Error(`config group ${page}/${key} not found`)
  return g
}

export const PAGE_GROUPS: Record<string, GroupDef[]> = {
  login: CONFIG_PAGES.password.groups,
  guest: CONFIG_PAGES.guest.groups,
  execution: CONFIG_PAGES.execution.groups,
  knowledge: [...CONFIG_PAGES.parser.groups, group("workflow", "knowledge_space"), group("env", "upload")],
  flowAssistant: [group("workflow", "workflow"), ...CONFIG_PAGES.assistant.groups],
  platform: [group("env", "env"), ...CONFIG_PAGES.external.groups],
  // The copy section sits on the brand page, which has its own save flow for text and assets.
  brandCustom: CONFIG_PAGES.copy.groups,
}

/** 专用页面接管的路径，也计入页面脏状态 */
export const PAGE_EXTRA_PATHS: Record<string, string[]> = {
  guest: ["default_operator.user"],
  knowledge: ["knowledges.loader_provider"],
}

const PAGE_DOMAIN: Record<string, string> = {
  login: "security",
  guest: "security",
  execution: "security",
  knowledge: "engine",
  flowAssistant: "engine",
  platform: "engine",
  brandCustom: "brand",
}

/** Flat index used by the global search box. */
export interface SearchableField {
  domain: string
  page: string
  group: GroupDef
  field: FieldDef
}

export function allSearchableFields(): SearchableField[] {
  const out: SearchableField[] = []
  for (const [page, groups] of Object.entries(PAGE_GROUPS)) {
    for (const g of groups) {
      for (const field of g.fields) out.push({ domain: PAGE_DOMAIN[page], page, group: g, field })
    }
  }
  // 由专用页面渲染的两个字段也要能搜到
  out.push({
    domain: "security",
    page: "guest",
    group: { key: "guest_operator", titleKey: "sysIa.group.guestOperator", fields: [] },
    field: { path: "default_operator.user", labelKey: "sysIa.field.guestOperator", type: "select" },
  })
  out.push({
    domain: "engine",
    page: "knowledge",
    group: CONFIG_PAGES.parser.groups[0],
    field: { path: "knowledges.loader_provider", labelKey: "sysIa.field.loaderProvider", type: "select" },
  })
  return out
}
