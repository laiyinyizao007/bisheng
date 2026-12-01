import { Select } from "@bisheng/ui"
import { useEffect, useMemo } from "react"
import { useTranslation } from "react-i18next"
import { SEARCH_PAGE_ALIAS } from "../ia/registry"
import { allSearchableFields } from "./fields"
import { useSysConfigStore } from "./sysConfigStore"

interface Props {
  /** 只显示当前用户可见的页（IA 页键） */
  visiblePages: Set<string>
  onPick: (domain: string, page: string, field: string) => void
}

/**
 * 全局配置搜索：复用 @bisheng/ui Select 的内置搜索（showSearch），
 * 关键词匹配中文字段名、原始键名、用途说明；选中即跳转到字段。
 */
export function ConfigSearch({ visiblePages, onPick }: Props) {
  const { t, i18n } = useTranslation()
  const loaded = useSysConfigStore((s) => s.loaded)
  const loading = useSysConfigStore((s) => s.loading)
  const load = useSysConfigStore((s) => s.load)
  // 搜索结果要显示当前值，所以在非配置页上也把配置读进来
  useEffect(() => {
    if (!loaded && !loading) void load()
  }, [loaded, loading, load])

  const index = useMemo(
    () =>
      allSearchableFields()
        .map((f) => ({ ...f, page: SEARCH_PAGE_ALIAS[f.page] ?? f.page }))
        .filter((f) => visiblePages.has(f.page)),
    [visiblePages],
  )

  const options = useMemo(
    () =>
      index.map((f) => ({
        value: `${f.domain}|${f.page}|${f.field.path}`,
        // 页 › 卡片 › 字段：五种引擎都有"服务地址"，带上卡片名才分得开
        label: `${t(`sysIa.page.${f.page}`)} › ${t(f.group.titleKey)} › ${t(f.field.labelKey)}`,
      })),
    [index, t],
  )

  const haystack = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of index) {
      const helpKey = `${f.field.labelKey}Help`
      const help = typeof i18n.exists === "function" && i18n.exists(helpKey) ? t(helpKey) : ""
      m.set(
        `${f.domain}|${f.page}|${f.field.path}`,
        `${t(`sysIa.domain.${f.domain}`)} ${t(`sysIa.page.${f.page}`)} ${t(f.field.labelKey)} ${f.field.path} ${t(f.group.titleKey)} ${help}`.toLowerCase(),
      )
    }
    return m
  }, [index, t, i18n])

  return (
    <div className="w-64">
      <Select
        aria-label={t("sysIa.search.label")}
        placeholder={t("sysIa.search.placeholder")}
        value={null}
        options={options}
        showSearch
        filterOption={(kw, option) => (haystack.get(String(option.value)) ?? "").includes(kw.toLowerCase())}
        onChange={(v) => {
          if (v === null) return
          const [domain, page, field] = String(v).split("|")
          onPick(domain, page, field)
        }}
      />
    </div>
  )
}
