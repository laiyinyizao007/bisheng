import { Button, Modal, Tooltip } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import Config from "../components/Config"
import { useSysConfigStore } from "./sysConfigStore"

/**
 * Import / export the whole configuration text.
 * The prototype reuses the original YAML editor; the structured forms reload after the dialog closes.
 * It is a low-frequency operator entry, so it is an icon button with a tooltip rather than a labelled one.
 */
export function YamlEscapeHatch() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const reload = useSysConfigStore((s) => s.load)
  const label = t("sysIa.escape.button")
  return (
    <>
      <Tooltip content={label}>
        <Button
          type="button"
          variant="outlined"
          color="default"
          iconOnly
          icon={<Outlined.FileExport aria-hidden />}
          aria-label={label}
          onClick={() => setOpen(true)}
        />
      </Tooltip>
      <Modal
        open={open}
        size="large"
        title={t("sysIa.escape.title")}
        description={t("sysIa.escape.desc")}
        footer={null}
        closeLabel={t("close")}
        onOpenChange={(v) => {
          setOpen(v)
          if (!v) void reload()
        }}
        bodyClassName="h-[70vh] overflow-hidden"
      >
        <div className="h-[68vh] min-h-0">
          <Config />
        </div>
      </Modal>
    </>
  )
}
