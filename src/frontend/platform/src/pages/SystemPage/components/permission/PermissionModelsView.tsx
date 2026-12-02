import { Button, Tag } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import { useMemo, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/bs-ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/bs-ui/table"
import type {
  PermissionCatalogChange,
  PermissionCatalogDraft,
  PermissionCatalogModel,
  PermissionCatalogRelease,
} from "@/controllers/API/permission"
import { EmptyRow, PageToolbar } from "../../shell"
import { ModelEditor } from "./ModelEditor"

/** The template a "new template" dialog starts from; it only becomes a model on save. */
const NEW_CUSTOM_MODEL: PermissionCatalogModel = {
  key: "__new_custom_model__",
  name: "",
  kind: "CUSTOM",
  config_scope: "PLATFORM",
  derived_level: null,
  active: true,
  allow_same_level: false,
  action_codes: [],
  version: 0,
}

interface Props {
  catalog: PermissionCatalogRelease
  /** Catalog status and publish flow, shown behind the toolbar's info icon. */
  hint?: ReactNode
  onCreateDraft: (changes: PermissionCatalogChange[]) => Promise<PermissionCatalogDraft>
  onDeleteModel: (modelKey: string) => Promise<PermissionCatalogDraft>
  onReviewImpact: (draft: PermissionCatalogDraft) => void
}

/**
 * Permission templates: the same page shape as the menu roles page — toolbar
 * (search + new) → table → per-row edit / delete, with the editor in a dialog.
 * One shape per page: templates do not get a page shape of their own.
 */
export function PermissionModelsView({
  catalog,
  hint,
  onCreateDraft,
  onDeleteModel,
  onReviewImpact,
}: Props) {
  const { t } = useTranslation()
  const { t: tp } = useTranslation("permission")
  const [keyword, setKeyword] = useState("")
  const [editing, setEditing] = useState<PermissionCatalogModel | null>(null)
  const [creating, setCreating] = useState(false)

  const models = useMemo(() => {
    const query = keyword.trim().toLowerCase()
    if (!query) return catalog.models
    return catalog.models.filter((model) => model.name.toLowerCase().includes(query))
  }, [catalog.models, keyword])

  const levelText = (model: PermissionCatalogModel) =>
    model.derived_level == null
      ? tp("actionLevel.unassigned")
      : tp("actionLevel.level", { level: model.derived_level })

  const closeEditor = () => {
    setEditing(null)
    setCreating(false)
  }

  const handleDelete = (model: PermissionCatalogModel) => {
    bsConfirm({
      desc: tp("model.confirmDelete", { name: model.name }),
      okTxt: tp("model.delete"),
      async onOk(next) {
        try {
          const draft = await onDeleteModel(model.key)
          onReviewImpact(draft)
        } catch {
          // The reason (which grants still point here) is already reported by the caller.
        } finally {
          next()
        }
      },
    })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageToolbar
        hint={hint}
        search={{
          placeholder: tp("model.searchPlaceholder"),
          value: keyword,
          onChange: setKeyword,
        }}
        actions={(
          <Button onClick={() => {
            setEditing(NEW_CUSTOM_MODEL)
            setCreating(true)
          }}>
            <Outlined.Plus className="mr-1 size-4" />
            {tp("model.create")}
          </Button>
        )}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{tp("model.name")}</TableHead>
            <TableHead>{tp("model.level")}</TableHead>
            <TableHead>{tp("model.status")}</TableHead>
            <TableHead className="text-right">{t("operations")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {models.length === 0 ? (
            <EmptyRow colSpan={4} text={tp("model.empty")} />
          ) : (
            models.map((model) => (
              <TableRow key={model.key}>
                <TableCell className="font-medium">
                  {model.name}
                  <div className="text-xs text-muted-foreground">
                    {tp(`model.kind.${model.kind.toLowerCase()}`)}
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap tabular-nums">{levelText(model)}</TableCell>
                <TableCell>
                  {model.active ? (
                    <Tag size="small" dot>{tp("model.statusActive")}</Tag>
                  ) : (
                    <Tag size="small" dot color="warning">{tp("model.inactive")}</Tag>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button
                      size="small"
                      variant="link"
                      onClick={() => {
                        setEditing(model)
                        setCreating(false)
                      }}
                    >
                      {t("edit")}
                    </Button>
                    {/* Built-in templates are part of the catalog; only custom ones can go away. */}
                    {model.kind !== "STANDARD" && (
                      <Button size="small" variant="link" color="danger" onClick={() => handleDelete(model)}>
                        {t("delete")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Dialog open={editing != null} onOpenChange={(open) => { if (!open) closeEditor() }}>
        <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 p-0">
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>{creating ? tp("model.create") : tp("model.editTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {editing && (
              <ModelEditor
                model={editing}
                actions={catalog.actions}
                presets={catalog.presets ?? []}
                createMode={creating}
                embedded
                onCancel={closeEditor}
                onCreateDraft={onCreateDraft}
                onReviewImpact={onReviewImpact}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
