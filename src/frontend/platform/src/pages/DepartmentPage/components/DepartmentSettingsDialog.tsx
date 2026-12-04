import { useRef, useState, type ReactNode } from "react";
import { Button, Tabs, Tooltip, notification } from "@bisheng/ui";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/bs-ui/dialog";
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";
import { showApiError } from "@/controllers/request";
import { isGuestDepartmentDeptId } from "@/pages/DepartmentPage/constants/systemDepartments";
import type { DepartmentTreeNode } from "@/types/api/department";
import { useDepartmentSettingsController } from "./DepartmentSettings";
import { DepartmentSettingsView } from "./DepartmentSettingsView";
import {
  DepartmentTrafficView,
  useDepartmentTrafficController,
} from "./DepartmentTrafficControl";

interface DepartmentSettingsDialogProps {
  dept: DepartmentTreeNode;
  showTrafficControl: boolean;
  onChanged: (removedDeptId?: string) => void;
  onClose: () => void;
  tenantAdminsOnTab?: boolean;
  /**
   * Set for a department that was upgraded to a tenant: the dialog becomes "tenant settings", one page
   * with no tabs. The tenant's own sections wrap the department's (`render` gets them as one block), and the
   * single Save button saves both through `save`.
   */
  tenantSettings?: TenantSettingsSlot;
}

export interface TenantSettingsSlot {
  /**
   * `onNameChange` keeps the department name equal to the tenant name: a tenant is a department, so the page
   * shows one name field and the department follows it (unless a third-party sync owns the department name).
   */
  render: (departmentBlock: ReactNode, ctx: { onNameChange: (name: string) => void }) => ReactNode;
  dirty: boolean;
  /** Resolves true when there was nothing to save or the save went through. */
  save: () => Promise<boolean>;
}

export function DepartmentSettingsDialog({
  dept,
  showTrafficControl,
  onChanged,
  onClose,
  tenantAdminsOnTab,
  tenantSettings,
}: DepartmentSettingsDialogProps) {
  const settings = useDepartmentSettingsController({
    dept,
    onChanged,
    tenantAdminsOnTab,
  });
  const traffic = useDepartmentTrafficController(
    dept,
    showTrafficControl && dept.status !== "archived"
  );
  const { t, isArchived } = settings;
  const isTenant = tenantSettings != null;
  const [tab, setTab] = useState<string>("basic");
  const fieldsRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentHeight, setContentHeight] = useState<string>();
  const handleTabChange = (nextTab: string) => {
    if (contentRef.current) {
      const height = window.getComputedStyle(contentRef.current).height;
      setContentHeight((current) => current ?? height);
    }
    setTab(nextTab);
  };
  const [saving, setSaving] = useState(false);
  const [partiallySaved, setPartiallySaved] = useState(false);
  const dirty = settings.hasUnsavedSettingsChanges() || traffic.dirty || !!tenantSettings?.dirty;
  const handleLeave = (leave = onClose) => {
    if (saving) return;
    const finishLeave = () => {
      if (partiallySaved || settings.hasCommittedChanges) onChanged();
      leave();
    };
    if (!dirty) {
      finishLeave();
      return;
    }
    bsConfirm({
      variant: "destructive",
      title: t("bs:organization.discardChangesTitle"),
      desc: t("bs:organization.discardChanges"),
      canelTxt: t("bs:organization.keepEditing"),
      okTxt: t("bs:organization.discardChangesAction"),
      onOk(next) {
        finishLeave();
        next();
      },
    });
  };
  const handleSave = async () => {
    // Only the department tabs belong to this dialog's save; the tenant tab saves itself.
    const invalidInput = fieldsRef.current?.querySelector<HTMLInputElement>("input:invalid");
    if (invalidInput) {
      handleTabChange("traffic");
      window.requestAnimationFrame(() => {
        if (!invalidInput.isConnected) return;
        invalidInput.focus();
        invalidInput.reportValidity();
      });
      return;
    }
    setSaving(true);
    let basicsSaved = false;
    try {
      if (!(await settings.handleGlobalSave(true))) {
        handleTabChange("basic");
        return;
      }
      basicsSaved = true;
      if (!(await traffic.save())) {
        handleTabChange("traffic");
        setPartiallySaved(true);
        return;
      }
      if (tenantSettings && !(await tenantSettings.save())) {
        setPartiallySaved(true);
        return;
      }
      notification.open({
        type: "success",
        title: t("prompt"),
        description: t("saved"),
      });
      onChanged();
      onClose();
    } catch (error) {
      if (basicsSaved) {
        setPartiallySaved(true);
        handleTabChange("traffic");
      }
      showApiError(error);
    } finally {
      setSaving(false);
    }
  };
  const canArchive =
    !isArchived &&
    !isTenant &&
    !settings.isSynced &&
    dept.parent_id !== null &&
    !isGuestDepartmentDeptId(dept.dept_id);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) handleLeave();
      }}
    >
      <DialogContent
        ref={contentRef}
        style={{ height: contentHeight }}
        className={`flex max-h-[85vh] flex-col gap-0 ${isTenant ? "max-w-3xl" : ""}`}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="shrink-0 pb-4">
          <DialogTitle>{isTenant ? t("bs:tenant.settings") : t("bs:department.settings")}</DialogTitle>
          <DialogDescription className="sr-only">{dept.name}</DialogDescription>
        </DialogHeader>
        {!isTenant && showTrafficControl && !isArchived && (
          <Tabs
            activeKey={tab}
            onChange={handleTabChange}
            className="mb-4 shrink-0"
            items={[
              { key: "basic", label: t("bs:department.sectionBasic") },
              { key: "traffic", label: t("bs:department.trafficControl") },
            ]}
          />
        )}
        <fieldset
          disabled={saving}
          aria-busy={saving}
          className="contents"
          onPointerDownCapture={(event) => {
            if (saving) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onKeyDownCapture={(event) => {
            if (saving) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
        >
          {/* The scroll container is an inner div: a fieldset does not reliably clip its own overflow. */}
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {settings.partialBasicSave ? (
            <p role="alert" className="mb-4 text-sm text-destructive">
              {t("bs:organization.partialBasicSave")}
            </p>
          ) : (
            partiallySaved && (
              <p role="alert" className="mb-4 text-sm text-destructive">
                {t("bs:organization.partialSave")}
              </p>
            )
          )}
          {tenantSettings ? (
            <div ref={fieldsRef} className="space-y-6 [&>section+section]:border-t [&>section+section]:pt-6">
              {tenantSettings.render(
                <>
                  <section>
                    <h2 className="mb-4 font-semibold">{t("bs:tenant.deptInfo")}</h2>
                    <DepartmentSettingsView
                      controller={{ ...settings, FORM_CONTROL_WIDTH: "w-full" }}
                      hideActions
                    />
                  </section>
                  {showTrafficControl && !isArchived && (
                    <section>
                      <h2 className="mb-4 font-semibold">{t("bs:department.trafficControl")}</h2>
                      <DepartmentTrafficView controller={traffic} />
                    </section>
                  )}
                </>,
                {
                  onNameChange: (name) => {
                    if (!settings.isSynced && !isArchived) settings.setName(name);
                  },
                },
              )}
            </div>
          ) : (
            <div ref={fieldsRef}>
              <div hidden={tab !== "basic"}>
                <DepartmentSettingsView
                  controller={{ ...settings, FORM_CONTROL_WIDTH: "w-full" }}
                  hideActions
                />
              </div>
              {showTrafficControl && !isArchived && (
                <div hidden={tab !== "traffic"}>
                  <DepartmentTrafficView controller={traffic} />
                </div>
              )}
            </div>
          )}
          </div>
        </fieldset>
        <DialogFooter className="mt-4 flex-wrap items-center gap-2 border-t pt-4 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {isArchived ? (
              <>
                <Button
                  variant="outlined"
                  color="default"
                  onClick={settings.handleRestore}
                >
                  {t("bs:department.restore")}
                </Button>
                {!isGuestDepartmentDeptId(dept.dept_id) && (
                  <Button
                    variant="text"
                    color="danger"
                    onClick={settings.handlePurge}
                  >
                    {t("bs:department.permanentDelete")}
                  </Button>
                )}
              </>
            ) : (
              null
            )}
          </div>
          <div className="flex gap-2">
            {canArchive && (
              <Tooltip content={t("bs:organization.archiveHint")}>
                <span>
                  <Button
                    variant="outlined"
                    color="default"
                    disabled={saving}
                    onClick={() => handleLeave(settings.handleDelete)}
                  >
                    {t("bs:organization.archive")}
                  </Button>
                </span>
              </Tooltip>
            )}
            <Button
              variant="outlined"
              color="default"
              disabled={saving}
              onClick={() => handleLeave()}
            >
              {t("cancel")}
            </Button>
            {!isArchived && (
              <Button
                loading={saving}
                disabled={saving || settings.loading || traffic.loading}
                onClick={() => void handleSave()}
              >
                {t("save")}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
