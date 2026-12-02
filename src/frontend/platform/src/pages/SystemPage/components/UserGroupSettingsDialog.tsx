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
import { deleteUserGroupV2, updateUserGroupV2, type UserGroupV2 } from "@/controllers/API/userGroups";
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";
import { showApiError } from "@/controllers/request";

interface Props {
  group: UserGroupV2
  onSaved: (group: UserGroupV2) => void
  onDeleted: () => void
  onClose: () => void
}

/**
 * 用户组设置：改名、可见性、删除。
 * 与组织架构的"部门设置"同一位置与同一交互（弹窗 + 底部按钮）。
 */
export function UserGroupSettingsDialog({ group, onSaved, onDeleted, onClose }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(group.group_name ?? "")
  const [visibility, setVisibility] = useState(group.visibility === "private" ? "private" : "public")
  const [saving, setSaving] = useState(false)

  const creator = group.create_user_name?.trim()
    || group.group_admins?.map((a) => a.user_name).filter(Boolean).join(", ")
    || (group.create_user != null ? String(group.create_user) : "—")

  const handleSave = async () => {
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
      const updated = await updateUserGroupV2(group.id, { group_name: name.trim(), visibility })
      toast.show({ type: "success", message: String(t("system.groupSettingsSaved") ?? "") })
      onSaved(updated)
      onClose()
    } catch (error) {
      showApiError(error)
      toast.show({ type: "error", message: String(t("system.groupSettingsSaveFailed") ?? "") })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = () => {
    bsConfirm({
      variant: "destructive",
      desc: String(t("system.deleteGroup", { name: group.group_name }) ?? ""),
      okTxt: String(t("delete") ?? ""),
      onOk: async (next) => {
        try {
          await deleteUserGroupV2(group.id)
          toast.show({ type: "success", message: String(t("deleteSuccess") ?? "") })
          onDeleted()
          onClose()
        } catch (error) {
          showApiError(error)
          toast.show({ type: "error", message: String(t("system.groupDeleteFailed") ?? "") })
        } finally {
          next()
        }
      },
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>{t("system.groupSettings")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="user-group-name">{t("system.groupNameLabel")}</Label>
            <Input
              id="user-group-name"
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
                <RadioGroupItem value="public" id="user-group-visibility-public" />
                <Label htmlFor="user-group-visibility-public" className="font-normal">{t("system.visibilityPublic")}</Label>
                <RadioGroupItem value="private" id="user-group-visibility-private" />
                <Label htmlFor="user-group-visibility-private" className="font-normal">{t("system.visibilityPrivate")}</Label>
              </div>
            </RadioGroup>
          </div>
          <div className="space-y-2">
            <Label>{t("system.groupCreatorLabel")}</Label>
            <p className="text-sm text-muted-foreground">{t("system.groupCreatorReadonlyHint")}</p>
            <div className="cursor-not-allowed select-none rounded-md border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
              {creator}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outlined" onClick={handleDelete} color="danger" disabled={saving}>
            {t("delete")}
          </Button>
          <div className="flex-1" />
          <Button variant="outlined" onClick={onClose} color="default" disabled={saving}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void handleSave()} loading={saving}>
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
