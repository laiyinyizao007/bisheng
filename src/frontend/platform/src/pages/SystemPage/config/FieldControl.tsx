import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { Button, Input, InputNumber, PasswordInput, Select, Switch, Tag, Textarea, cn } from "@bisheng/ui"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import type { FieldDef } from "./fields"
import { useSysConfigStore, type ConfigValue } from "./sysConfigStore"

interface Props {
  field: FieldDef
  highlighted?: boolean
}

/** 浏览器侧可达性探测。阶段三接入后端探测端点后替换。 */
async function probe(url: string): Promise<{ ok: boolean; reason?: string; ms: number }> {
  const start = performance.now()
  if (!/^https?:\/\//i.test(url)) return { ok: false, reason: "invalidUrl", ms: 0 }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 5000)
  try {
    await fetch(url, { method: "HEAD", mode: "no-cors", signal: ctrl.signal })
    return { ok: true, ms: Math.round(performance.now() - start) }
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "AbortError" ? "timeout" : "unreachable", ms: Math.round(performance.now() - start) }
  } finally {
    clearTimeout(timer)
  }
}

export function TestConnectionButton({ url }: { url: string }) {
  const { t } = useTranslation()
  const [state, setState] = useState<"idle" | "testing" | "ok" | "fail">("idle")
  const [detail, setDetail] = useState("")
  const run = async () => {
    setState("testing")
    const r = await probe(url.trim())
    if (r.ok) {
      setState("ok")
      setDetail(t("sysIa.test.ok", { ms: r.ms }))
    } else {
      setState("fail")
      setDetail(t(`sysIa.test.${r.reason}`))
    }
  }
  return (
    <div className="flex items-center gap-2">
      {/* 与输入框同高：不用 small */}
      <Button type="button" variant="outlined" color="default" loading={state === "testing"} disabled={!url} onClick={run}>
        {t("sysIa.test.button")}
      </Button>
      {state === "ok" && (
        <Tag size="small" dot color="success">
          <span role="status">{detail}</span>
        </Tag>
      )}
      {state === "fail" && (
        <Tag size="small" dot color="danger">
          <span role="alert">{detail}</span>
        </Tag>
      )}
    </div>
  )
}

function KeyValueTable({ field }: { field: FieldDef }) {
  const { t } = useTranslation()
  const value = useSysConfigStore((s) => s.value(field.path)) as Record<string, string | number | boolean> | undefined
  const setValue = useSysConfigStore((s) => s.set)
  const rows = Object.entries(value ?? {})
  const update = (entries: [string, string | number | boolean][]) => {
    setValue(field.path, Object.fromEntries(entries.filter(([k]) => k !== "")))
  }
  const isSecretKey = (k: string) => field.secret && /key|token|secret|authorization/i.test(k)
  return (
    <div className="space-y-2">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-center gap-2">
          <Input className="w-48" placeholder={t("sysIa.kv.key")} value={k} onChange={(e) => { const next = [...rows]; next[i] = [e.target.value, v]; update(next) }} />
          {isSecretKey(k) ? (
            <PasswordInput className="w-72" placeholder={t("sysIa.secret.placeholder")} value={String(v)} onChange={(e) => { const next = [...rows]; next[i] = [k, e.target.value]; update(next) }} />
          ) : (
            <Input className="w-72" placeholder={t("sysIa.kv.value")} value={String(v)} onChange={(e) => { const next = [...rows]; next[i] = [k, e.target.value]; update(next) }} />
          )}
          <Button type="button" variant="text" color="default" size="small" onClick={() => update(rows.filter((_, j) => j !== i))}>
            {t("delete")}
          </Button>
        </div>
      ))}
      <Button type="button" variant="outlined" color="default" size="small" onClick={() => update([...rows, ["", ""]])}>
        {t("sysIa.kv.add")}
      </Button>
    </div>
  )
}

/**
 * 单个字段。排版沿用 PersonalToken 设置区：
 * 文本/数字类是「标签在上」的 label 块；开关类是「标签左、Switch 右」的一行。
 */
export function FieldControl({ field, highlighted }: Props) {
  const { t, i18n } = useTranslation()
  const value = useSysConfigStore((s) => s.value(field.path))
  const setValue = useSysConfigStore((s) => s.set)
  const ref = useRef<HTMLElement>(null)
  // 行内确认：记住待确认的目标值（开或关）
  const [confirming, setConfirming] = useState<boolean | null>(null)

  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [highlighted])

  const helpKey = `${field.labelKey}Help`
  const help = typeof i18n.exists === "function" && i18n.exists(helpKey) ? t(helpKey) : null
  const label = t(field.labelKey)
  const id = `cfg-${field.path.replace(/\./g, "-")}`
  const hl = highlighted ? "rounded-md ring-2 ring-primary/40 ring-offset-2" : undefined

  // 只读说明：只有一行文字，没有控件
  if (field.note) {
    return (
      <div ref={ref as React.RefObject<HTMLDivElement>} data-field={field.path} className={cn("text-sm", hl)}>
        <span className="font-medium">{label}</span>
        <p className="text-xs text-muted-foreground">{t("sysIa.note.mcpStdioDisabled")}</p>
      </div>
    )
  }

  // 开关：标签左、Switch 右（设计规范「设置列表里开关右对齐」）
  if (field.type === "switch") {
    const checked = Boolean(value)
    const onChange = (next: boolean) => {
      const confirmNow = Boolean(field.confirmKey) && (field.confirmOn === "off" ? !next : next)
      if (confirmNow && field.confirmStyle === "dialog") {
        bsConfirm({
          variant: "destructive",
          title: field.confirmTitleKey ? t(field.confirmTitleKey) : undefined,
          desc: t(field.confirmKey!),
          okTxt: field.confirmOkKey ? t(field.confirmOkKey) : t("confirm"),
          onOk: (close) => {
            setValue(field.path, next)
            close()
          },
        })
        return
      }
      if (confirmNow && !confirming) {
        setConfirming(next)
        return
      }
      setConfirming(null)
      setValue(field.path, next)
    }
    return (
      <div ref={ref as React.RefObject<HTMLDivElement>} data-field={field.path} className={cn("flex items-center justify-between gap-6 py-3", hl)}>
        <div className="min-w-0">
          <label htmlFor={id} className="text-sm">{label}</label>
          {field.stateKeys ? (
            <p className="text-xs text-muted-foreground">{t(checked ? field.stateKeys.on : field.stateKeys.off)}</p>
          ) : (
            help && <p className="text-xs text-muted-foreground">{help}</p>
          )}
          {field.readonlyNoteKey && <p className="text-xs text-muted-foreground">{t(field.readonlyNoteKey)}</p>}
          {confirming !== null && (
            <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <span>{t(field.confirmKey!)}</span>
              <Button type="button" size="small" variant="outlined" color="default" onClick={() => { const v = confirming; setConfirming(null); setValue(field.path, v) }}>{t("confirm")}</Button>
              <Button type="button" size="small" variant="text" color="default" onClick={() => setConfirming(null)}>{t("cancel")}</Button>
            </div>
          )}
        </div>
        {field.readonlyNoteKey ? (
          <Switch id={id} checked={checked} disabled />
        ) : (
          <Switch id={id} checked={checked} onCheckedChange={onChange} />
        )}
      </div>
    )
  }


  // 排版同 dsh/CreditSettingsPanel：标题、控件、说明各占一行，说明在控件下方。
  const block = (control: React.ReactNode, width = "w-48") => (
    <div ref={ref as React.RefObject<HTMLDivElement>} data-field={field.path} className={cn("space-y-1 text-sm", width, hl)}>
      <label htmlFor={id}>
        {label}
        {field.required && <span className="ml-0.5 text-destructive">*</span>}
      </label>
      {control}
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  )

  switch (field.type) {
    case "int":
    case "float": {
      const num = value === undefined || value === null ? null : Number(value)
      const zero = field.zeroMeansKey && num === 0
      return block(
        <div className="space-y-1">
          <InputNumber
            id={id}
            min={field.min}
            max={field.max}
            step={field.step ?? (field.type === "float" ? 0.01 : 1)}
            precision={field.type === "float" ? 2 : 0}
            value={num}
            onChange={(v) => setValue(field.path, v)}
          />
          {/* 范围 / 零值语义与帮助文案并列，不互相挤掉 */}
          {(zero || (field.min !== undefined && field.max !== undefined)) && (
            <p className="text-xs text-muted-foreground">
              {zero ? t(field.zeroMeansKey!) : `${field.min}–${field.max}`}
            </p>
          )}
        </div>,
      )
    }
    case "text":
      return block(
        <div className="space-y-2">
          {/* 按钮与输入同行等高（设计规范） */}
          <div className="flex items-start gap-2">
            <Input
              id={id}
              className={field.testable ? "w-80" : undefined}
              value={String(value ?? "")}
              placeholder={field.placeholder}
              onChange={(e) => setValue(field.path, e.target.value)}
            />
            {field.testable && <TestConnectionButton url={String(value ?? "")} />}
          </div>
        </div>,
        field.testable ? "w-full max-w-xl" : "w-72",
      )
    case "textarea":
      return block(<Textarea id={id} rows={3} value={String(value ?? "")} onChange={(e) => setValue(field.path, e.target.value)} />, "w-[32rem] max-w-full")
    case "password": {
      const hasStored = Boolean(value)
      return block(
        <div className="space-y-1">
          <PasswordInput id={id} value={String(value ?? "")} placeholder={hasStored ? t("sysIa.secret.set") : t("sysIa.secret.placeholder")} onChange={(e) => setValue(field.path, e.target.value)} />
          {!help && <p className="text-xs text-muted-foreground">{t("sysIa.secret.hint")}</p>}
        </div>,
        "w-72",
      )
    }
    case "select":
      return block(
        <Select
          aria-label={label}
          value={String(value ?? "")}
          options={(field.options ?? []).map((o) => ({ value: o.value, label: o.labelKey ? t(o.labelKey) : (o.label ?? o.value) }))}
          onChange={(v) => setValue(field.path, v === null ? "" : String(v))}
        />,
        "w-72",
      )
    case "kv":
      return (
        <div ref={ref as React.RefObject<HTMLDivElement>} data-field={field.path} className={cn("space-y-1 text-sm", hl)}>
          <span className="block">{label}</span>
          <KeyValueTable field={field} />
          {help && <p className="text-xs text-muted-foreground">{help}</p>}
        </div>
      )
    default:
      return null
  }
}

/**
 * 给专用控件（账号下拉等）用的字段外壳：标签、帮助、高亮环、滚动到视图都与通用字段一致。
 */
export function FieldBlock({ path, label, help, highlighted, width = "w-72", children }: {
  path: string
  label: string
  help?: ReactNode
  highlighted?: boolean
  width?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [highlighted])
  const id = `cfg-${path.replace(/\./g, "-")}`
  return (
    <div ref={ref} data-field={path} className={cn("space-y-1 text-sm", width, highlighted && "rounded-md ring-2 ring-primary/40 ring-offset-2")}>
      <label htmlFor={id}>{label}</label>
      <div id={id}>{children}</div>
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
    </div>
  )
}

export type { ConfigValue }
