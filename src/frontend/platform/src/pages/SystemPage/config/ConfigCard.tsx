import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/bs-ui/accordion"
import { Button, Tag, toast } from "@bisheng/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { FieldControl } from "./FieldControl"
import type { GroupDef } from "./fields"
import { useSysConfigStore } from "./sysConfigStore"

interface Props {
  group: GroupDef
  highlightField?: string | null
  /** 额外渲染在字段之前的内容（专用控件） */
  children?: ReactNode
  /** 由专用页面接管的路径，也计入本卡脏状态 */
  extraPaths?: string[]
}

export function groupPaths(group: GroupDef, extra: string[] = []) {
  return [...group.fields.map((f) => f.path), ...extra]
}

/**
 * 一段配置 = 一个 section。
 * 容器、标题、说明、保存按钮位置沿用 PersonalToken 设置区；
 * 脏状态门控与「取消」「已保存」沿用 dsh/CreditSettingsPanel；
 * 未保存标记沿用看板编辑器的 Tag。
 */
export function ConfigCard({ group, highlightField, children, extraPaths = [] }: Props) {
  const { t, i18n } = useTranslation()
  const paths = groupPaths(group, extraPaths)
  const dirty = useSysConfigStore((s) => s.isDirty(paths))
  const saving = useSysConfigStore((s) => s.saving)
  const status = useSysConfigStore((s) => s.status[group.key])
  const saveGroups = useSysConfigStore((s) => s.saveGroups)
  const revert = useSysConfigStore((s) => s.revert)
  const clearStatus = useSysConfigStore((s) => s.clearStatus)

  const notes = group.fields.filter((f) => f.note)
  const switches = group.fields.filter((f) => !f.advanced && !f.note && f.type === "switch")
  const inputs = group.fields.filter((f) => !f.advanced && !f.note && f.type !== "switch")
  const advanced = group.fields.filter((f) => f.advanced && !f.note)
  const advancedOpen = advanced.some((f) => f.path === highlightField)

  const handleSave = async () => {
    const ok = await saveGroups([{ key: group.key, paths }])
    if (ok) toast.show({ type: "success", message: String(t("sysIa.card.saved") ?? "") })
  }

  return (
    <section data-group={group.key} className="rounded-md border p-4" aria-labelledby={`grp-${group.key}`}>
      <div className="mb-4">
        <div className="flex items-center gap-2">
          <h2 id={`grp-${group.key}`} className="font-semibold">{t(group.titleKey)}</h2>
          {dirty && <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>}
        </div>
        {group.descKey && typeof i18n.exists === "function" && i18n.exists(group.descKey) && (
          <p className="mt-1 text-sm text-muted-foreground">{t(group.descKey)}</p>
        )}
        {group.noteKey && <p className="mt-1 text-sm text-muted-foreground">{t(group.noteKey)}</p>}
      </div>

      {children}

      {inputs.length > 0 && (
        <div className="flex flex-wrap items-start gap-6">
          {inputs.map((f) => (
            <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
          ))}
        </div>
      )}

      {switches.length > 0 && (
        <div className={inputs.length || children ? "mt-4 space-y-4 rounded-md border p-4" : "space-y-4 rounded-md border p-4"}>
          {switches.map((f) => (
            <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
          ))}
        </div>
      )}

      {notes.length > 0 && (
        <div className="mt-4 space-y-2 border-t pt-3">
          {notes.map((f) => (
            <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
          ))}
        </div>
      )}

      {advanced.length > 0 && (
        <Accordion type="single" collapsible defaultValue={advancedOpen ? "adv" : undefined} className="mt-2">
          <AccordionItem value="adv" className="border-b-0">
            <AccordionTrigger className="py-2 text-sm">
              <span>{t("sysIa.card.advanced", { count: advanced.length })}</span>
            </AccordionTrigger>
            <AccordionContent className="py-2">
              <div className="flex flex-wrap items-start gap-6">
                {advanced.filter((f) => f.type !== "switch").map((f) => (
                  <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
                ))}
              </div>
              {advanced.some((f) => f.type === "switch") && (
                <div className="mt-4 space-y-4 rounded-md border p-4">
                  {advanced.filter((f) => f.type === "switch").map((f) => (
                    <FieldControl key={f.path} field={f} highlighted={highlightField === f.path} />
                  ))}
                </div>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}

      <div className="mt-4 flex items-center gap-2">
        <Button loading={saving && dirty} aria-busy={saving} disabled={!dirty || saving} onClick={() => void handleSave()}>
          {t("save")}
        </Button>
        {dirty && (
          <Button variant="outlined" color="default" disabled={saving} onClick={() => { revert(paths); clearStatus(group.key) }}>
            {t("cancel")}
          </Button>
        )}
        {status?.kind === "saved" && !dirty && (
          <span role="status" className="text-xs text-muted-foreground">{t("sysIa.card.saved")}</span>
        )}
        {status?.kind === "error" && (
          <span role="alert" className="text-xs text-destructive">{status.message || t("sysIa.card.saveFailed")}</span>
        )}
      </div>
    </section>
  )
}
