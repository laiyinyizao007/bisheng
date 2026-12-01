/**
 * IA 页键 → 该页承载的配置段（字段清单按配置段命名，页面按 IA 命名）。
 * 纯数据，无组件依赖：顶栏切换器（layout/HeaderMenu）与页面都要用。
 */
import { CONFIG_PAGES, type GroupDef } from "./fields"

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
