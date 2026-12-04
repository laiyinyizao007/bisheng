import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/bs-ui/accordion"
import { Tag, toast } from "@bisheng/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { SaveBar, SettingsSection } from "../shell"
import { FieldControl } from "./FieldControl"
import type { FieldDef, GroupDef } from "./fields"
import { useSysConfigStore } from "./sysConfigStore"

interface Props {
  group: GroupDef
  highlightField?: string | null
  /** 额外渲染在字段之前的内容（警示块等） */
  children?: ReactNode
  /** 额外渲染在字段之后的内容（专用控件，例如账号下拉） */
  trailing?: ReactNode
  /** 由专用页面接管的路径，也计入本卡脏状态与保存范围 */
  extraPaths?: string[]
  /**
   * Keep a save row under the section. Config pages leave it off: they save through the page-level
   * bar. Only a section embedded in a page with its own save flow (brand copy) needs it.
   */
  inlineSave?: boolean
  /** One column instead of title-left / controls-right, for a section placed inside a page that is already laid out in columns. */
  stacked?: boolean
  /** Extra marker after the title (e.g. which engine is in effect). */
  badge?: ReactNode
}

export function groupPaths(group: GroupDef, extra: string[] = []) {
  return [...group.fields.map((f) => f.path), ...extra]
}

/**
 * 字段按清单顺序渲染：连续的开关合成一个带边框的开关组，其余字段并排成行。
 * 这样"允许上传音视频"这类开关能排在它控制的上限字段之前。
 */
function runsOf(fields: FieldDef[]): { kind: "switch" | "input" | "note"; fields: FieldDef[] }[] {
  const runs: { kind: "switch" | "input" | "note"; fields: FieldDef[] }[] = []
  for (const f of fields) {
    const kind = f.note ? "note" : f.type === "switch" ? "switch" : "input"
    const last = runs[runs.length - 1]
    if (last && last.kind === kind) last.fields.push(f)
    else runs.push({ kind, fields: [f] })
  }
  return runs
}

function FieldRuns({ fields, highlightField }: { fields: FieldDef[]; highlightField?: string | null }) {
  return (
    <div className="space-y-4">
      {runsOf(fields).map((run, i) => {
        const items = run.fields.map((f) => (
          <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
        ))
        if (run.kind === "switch") return <div key={i} className="divide-y">{items}</div>
        if (run.kind === "note") return <div key={i} className="space-y-2 border-t pt-3">{items}</div>
        return <div key={i} className="flex flex-wrap items-start gap-6">{items}</div>
      })}
    </div>
  )
}

/**
 * One block of configuration = one settings section: title and a sentence on the left, controls on the
 * right. Saving is the page's business (see ConfigPageSaveBar); the section only marks its own edits.
 */
export function ConfigCard({ group, highlightField, children, trailing, extraPaths = [], inlineSave = false, stacked = false, badge }: Props) {
  const { t, i18n } = useTranslation()
  const paths = groupPaths(group, extraPaths)
  const dirty = useSysConfigStore((s) => s.isDirty(paths))
  const saving = useSysConfigStore((s) => s.saving)
  const savingKey = useSysConfigStore((s) => s.savingKey)
  const status = useSysConfigStore((s) => s.status[group.key])
  const saveGroups = useSysConfigStore((s) => s.saveGroups)
  const revert = useSysConfigStore((s) => s.revert)
  const clearStatus = useSysConfigStore((s) => s.clearStatus)

  const main = group.fields.filter((f) => !f.advanced)
  const advanced = group.fields.filter((f) => f.advanced)
  const advancedOpen = advanced.some((f) => f.path === highlightField)

  const handleSave = async () => {
    const ok = await saveGroups([{ key: group.key, paths }])
    if (ok) toast.show({ type: "success", message: String(t("sysIa.card.saved") ?? "") })
  }

  const hasDesc = group.descKey && typeof i18n.exists === "function" && i18n.exists(group.descKey)
  const description = [hasDesc ? t(group.descKey!) : null, group.noteKey ? t(group.noteKey) : null].filter(Boolean)

  return (
    <SettingsSection
      groupKey={group.key}
      className={stacked ? "lg:grid-cols-1" : undefined}
      headingId={`grp-${group.key}`}
      title={t(group.titleKey)}
      description={description}
      badge={
        <>
          {badge}
          {dirty && <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>}
        </>
      }
    >
      {children}

      {main.length > 0 && <FieldRuns fields={main} highlightField={highlightField} />}

      {trailing && <div>{trailing}</div>}

      {advanced.length > 0 && (
        // 平台 UI 库暂无折叠面板，沿用旧组件库的 Accordion（记入方案附录遗留）
        <Accordion type="single" collapsible defaultValue={advancedOpen ? "adv" : undefined}>
          <AccordionItem value="adv" className="border-b-0">
            <AccordionTrigger className="py-2 text-sm">
              <span>{t("sysIa.card.advanced", { count: advanced.length })}</span>
            </AccordionTrigger>
            <AccordionContent className="py-2">
              <FieldRuns fields={advanced} highlightField={highlightField} />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      {inlineSave && (
        <SaveBar
          className="mt-0"
          dirty={dirty}
          saving={savingKey === group.key}
          disabled={saving}
          onSave={() => void handleSave()}
          onCancel={() => { revert(paths); clearStatus(group.key) }}
          error={status?.kind === "error" ? (status.message || t("sysIa.card.saveFailed")) : undefined}
        />
      )}
    </SettingsSection>
  )
}
