import { Button, Modal } from "@bisheng/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import Config from "../components/Config"
import { useSysConfigStore } from "./sysConfigStore"

/**
 * 高级：导入 / 导出整份配置。
 * 原型阶段直接复用原 YAML 编辑器；关闭后让结构化表单重新加载。
 */
export function YamlEscapeHatch() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const reload = useSysConfigStore((s) => s.load)
  return (
    <>
      <Button variant="outlined" color="default" onClick={() => setOpen(true)}>
        {t("sysIa.escape.button")}
      </Button>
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
