// @ts-strict-ignore
import { Button, Input, toast } from '@bisheng/ui';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/bs-ui/dialog";
import { Label } from "@/components/bs-ui/label";
import { RadioGroup, Radio as RadioGroupItem } from "@bisheng/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { createUserGroupV2, type UserGroupV2 } from "@/controllers/API/userGroups";
import { showApiError } from "@/controllers/request";

interface Props {
  onCreated: (group: UserGroupV2) => void
  onClose: () => void
}

/**
 * 新建用户组：只填名称与可见性，与组织架构的"新建部门"同一形状（短表单弹窗）。
 * 成员在建好之后从右栏的成员表里添加。
 */
export function CreateUserGroupDialog({ onCreated, onClose }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState("")
  const [visibility, setVisibility] = useState<"public" | "private">("public")
  const [saving, setSaving] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) {
      toast.show({ type: "error", message: String(t("system.groupNameRequired") ?? "") })
      return
    }
    if (name.length > 30) {
      toast.show({ type: "error", message: String(t("system.groupNamePrompt") ?? "") })
      return
    }
    setSaving(true)
    try {
      const created = await createUserGroupV2({ group_name: name.trim(), visibility })
      toast.show({ type: "success", message: String(t("system.groupSettingsSaved") ?? "") })
      onCreated(created)
      onClose()
    } catch (error) {
      showApiError(error)
      toast.show({ type: "error", message: String(t("system.groupSettingsSaveFailed") ?? "") })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("system.createUserGroup")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="new-user-group-name">{t("system.groupNameLabel")}</Label>
            <Input
              id="new-user-group-name"
              value={name}
              maxLength={30}
              placeholder={t("system.userGroupName")}
              onChange={(event) => setName(event.target.value)}
              showCount
            />
          </div>
          <div className="space-y-2">
            <Label>{t("system.groupVisibilityLabel")}</Label>
            <RadioGroup value={visibility} onValueChange={(value) => setVisibility(value as "public" | "private")}>
              <div className="flex gap-4">
                <RadioGroupItem value="public" id="new-user-group-visibility-public" />
                <Label htmlFor="new-user-group-visibility-public" className="font-normal">{t("system.visibilityPublic")}</Label>
                <RadioGroupItem value="private" id="new-user-group-visibility-private" />
                <Label htmlFor="new-user-group-visibility-private" className="font-normal">{t("system.visibilityPrivate")}</Label>
              </div>
            </RadioGroup>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outlined" onClick={onClose} color="default" disabled={saving}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void handleCreate()} loading={saving}>
            {t("confirmButton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
