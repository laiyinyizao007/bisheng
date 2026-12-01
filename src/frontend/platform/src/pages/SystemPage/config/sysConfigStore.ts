import { getSysConfigApi, setSysConfigApi } from "@/controllers/API/user"
import { parseDocument, type Document } from "yaml"
import { create } from "zustand"

/**
 * 结构化系统配置的草稿与保存。
 *
 * 原型阶段的妥协：后端仍只有「整份保存」接口，所以这里用 yaml 的 Document
 * 在前端做「只改动的键、保留注释与未知键」，再把整份文本写回去。
 * 方案第 5 节的按段接口落地后，saveGroups 只需改为逐组提交。
 */
type Scalar = string | number | boolean | null
export type ConfigValue = Scalar | Record<string, Scalar>

interface SysConfigState {
  loaded: boolean
  loading: boolean
  loadError: boolean
  /** YAML 文档（带注释） */
  doc: Document.Parsed | null
  /** 已改但未保存的值，键为点分路径 */
  draft: Record<string, ConfigValue>
  /** 最近一次保存结果，键为 group key */
  status: Record<string, { kind: "saved" | "error"; message?: string }>
  saving: boolean
  /** 正在保存的 group（只有这张卡的按钮转圈） */
  savingKey: string | null

  load: () => Promise<void>
  get: (path: string) => ConfigValue | undefined
  /** 当前值 = 草稿优先，否则取文档 */
  value: (path: string) => ConfigValue | undefined
  set: (path: string, v: ConfigValue) => void
  revert: (paths: string[]) => void
  isDirty: (paths: string[]) => boolean
  dirtyPaths: () => string[]
  /** 保存若干 group；每个 group 给出它拥有的路径 */
  saveGroups: (groups: { key: string; paths: string[] }[]) => Promise<boolean>
  clearStatus: (key: string) => void
}

const split = (path: string) => path.split(".")

function readPath(doc: Document.Parsed | null, path: string): ConfigValue | undefined {
  if (!doc) return undefined
  const v = doc.getIn(split(path), false) as unknown
  if (v === undefined || v === null) return v as null | undefined
  if (typeof v === "object" && "toJSON" in (v as object)) {
    return (v as { toJSON: () => ConfigValue }).toJSON()
  }
  return v as ConfigValue
}

export const useSysConfigStore = create<SysConfigState>((set, get) => ({
  loaded: false,
  loading: false,
  loadError: false,
  doc: null,
  draft: {},
  status: {},
  saving: false,
  savingKey: null,

  async load() {
    set({ loading: true, loadError: false })
    try {
      const text = await getSysConfigApi()
      const doc = parseDocument(text ?? "")
      set({ doc, loaded: true, loading: false, draft: {} })
    } catch {
      set({ loading: false, loadError: true })
    }
  },

  get(path) {
    return readPath(get().doc, path)
  },

  value(path) {
    const { draft } = get()
    if (path in draft) return draft[path]
    return readPath(get().doc, path)
  },

  set(path, v) {
    const base = readPath(get().doc, path)
    const next = { ...get().draft }
    if (JSON.stringify(base) === JSON.stringify(v)) delete next[path]
    else next[path] = v
    set({ draft: next })
  },

  revert(paths) {
    const next = { ...get().draft }
    for (const p of paths) delete next[p]
    set({ draft: next })
  },

  isDirty(paths) {
    const { draft } = get()
    return paths.some((p) => p in draft)
  },

  dirtyPaths() {
    return Object.keys(get().draft)
  },

  async saveGroups(groups) {
    const { doc, draft } = get()
    if (!doc) return false
    const touched = groups.flatMap((g) => g.paths.filter((p) => p in draft))
    if (!touched.length) return true
    set({ saving: true, savingKey: groups[0]?.key ?? null })
    // 在副本上写，失败时不污染当前文档
    const next = doc.clone() as Document.Parsed
    for (const p of touched) next.setIn(split(p), draft[p])
    try {
      await setSysConfigApi({ data: next.toString() })
      const rest = { ...draft }
      for (const p of touched) delete rest[p]
      const status = { ...get().status }
      for (const g of groups) if (g.paths.some((p) => touched.includes(p))) status[g.key] = { kind: "saved" }
      set({ doc: next, draft: rest, status, saving: false, savingKey: null })
      return true
    } catch (e) {
      const status = { ...get().status }
      const message = (e as { msg?: string; message?: string })?.msg ?? (e as Error)?.message
      for (const g of groups) if (g.paths.some((p) => touched.includes(p))) status[g.key] = { kind: "error", message }
      set({ status, saving: false, savingKey: null })
      return false
    }
  },

  clearStatus(key) {
    const status = { ...get().status }
    delete status[key]
    set({ status })
  },
}))
