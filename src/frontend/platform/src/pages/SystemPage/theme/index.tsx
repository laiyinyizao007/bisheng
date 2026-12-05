// @ts-strict-ignore
import { Button, toast } from '@bisheng/ui';

import { saveThemeApi } from "@/controllers/API";
import { showApiError } from "@/controllers/request";
import { RadioGroup, Radio as RadioGroupItem } from "@bisheng/ui";
import { Outlined } from "bisheng-icons";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import Example from "./Example";
import HSLitem from "./HSLitem";

import { Label } from "@/components/bs-ui/label";
import { useTranslation } from "react-i18next";
import { PageSaveBar, SettingsSection } from "../shell";
import type { ThemeSectionHandle } from "./WorkbenchThemeSettings";
import BrandCustomization from "./BrandCustomization";
import WorkbenchThemeSettings from "./WorkbenchThemeSettings";

// Default theme configuration
const defaultTheme = {
  "--background": { h: 0, s: 0, l: 1 },
  "--foreground": { h: 222.2, s: 0.474, l: 0.112 },
  "--muted": { h: 210, s: 0.4, l: 0.98 },
  "--muted-foreground": { h: 215.4, s: 0.163, l: 0.469 },
  "--popover": { h: 0, s: 0, l: 1 },
  "--popover-foreground": { h: 222.2, s: 0.474, l: 0.112 },
  "--card": { h: 0, s: 0, l: 1 },
  "--card-foreground": { h: 222.2, s: 0.474, l: 0.112 },
  "--border": { h: 214.3, s: 0.218, l: 0.914 },
  "--input": { h: 223, s: 0.48, l: 0.44 },
  "--primary": { h: 220, s: 0.98, l: 0.45 },
  "--primary-foreground": { h: 210, s: 0.4, l: 0.98 },
  "--secondary": { h: 210, s: 0.4, l: 0.961 },
  "--secondary-foreground": { h: 222.2, s: 0.474, l: 0.112 },
  "--accent": { h: 210, s: 0.3, l: 0.961 },
  "--accent-foreground": { h: 222.2, s: 0.474, l: 0.112 },
  "--destructive": { h: 0, s: 1, l: 0.5 },
  "--destructive-foreground": { h: 210, s: 0.4, l: 0.98 },
  "--black-button": { h: 0, s: 0, l: 0.07 },
};

// Theme key mappings for internationalization
const themeKeys = {
  "--primary": "theme.primary",
  "--primary-foreground": "theme.primaryForeground",
  "--background": "theme.background",
  "--foreground": "theme.foreground",
  "--muted": "theme.muted",
  "--muted-foreground": "theme.mutedForeground",
  "--card": "theme.card",
  "--card-foreground": "theme.cardForeground",
  "--popover": "theme.popover",
  "--popover-foreground": "theme.popoverForeground",
  "--border": "theme.border",
  "--input": "theme.input",
  "--secondary": "theme.secondary",
  "--secondary-foreground": "theme.secondaryForeground",
  "--accent": "theme.accent",
  "--accent-foreground": "theme.accentForeground",
  "--destructive": "theme.destructive",
  "--destructive-foreground": "theme.destructiveForeground",
  "--ring": "theme.ring",
  "--radius": "theme.radius",
  "--warning": "theme.warning",
  "--warning-foreground": "theme.warningForeground",
  "--black-button": "theme.blackButton",
};

// hsl -> '220 98% 95%'
const handleHSLtoStr = (hsl) => `${hsl.h} ${hsl.s * 100}% ${hsl.l * 100}%`;

/** Write the colours into the document so the preview on the right shows them. */
const previewTheme = (theme) => {
  Object.keys(theme).forEach((key) => {
    document.documentElement.style.setProperty(key, handleHSLtoStr(theme[key]));
  });
};

/**
 * 后台主题 — colour variables and the workflow canvas background.
 * Edits only preview; they land on save and are rolled back on cancel. The page's one save bar drives it.
 */
const ThemeColorSettings = forwardRef<ThemeSectionHandle, { onDirtyChange?: (dirty: boolean) => void }>(function ThemeColorSettings({ onDirtyChange }, ref) {
  const { t } = useTranslation();
  const initialTheme = Object.keys(window.ThemeStyle.comp).length ? window.ThemeStyle.comp : { ...defaultTheme };
  const initialBg = window.ThemeStyle.bg || "logo";
  const [saved, setSaved] = useState({ theme: initialTheme, bg: initialBg });
  const [theme, setTheme] = useState(initialTheme);
  const [bg, setBg] = useState(initialBg);
  const [saving, setSaving] = useState(false);

  const colorsDirty = useMemo(() => JSON.stringify(theme) !== JSON.stringify(saved.theme), [theme, saved.theme]);
  const bgDirty = bg !== saved.bg;
  const dirty = colorsDirty || bgDirty;

  const handleHSLChange = (name, hsl) => {
    const next = { ...theme, [name]: hsl };
    setTheme(next);
    document.documentElement.style.setProperty(name, handleHSLtoStr(hsl));
  };

  const handleReset = () => {
    const next = { ...defaultTheme };
    setTheme(next);
    previewTheme(next);
  };

  const handleCancel = () => {
    setTheme(saved.theme);
    setBg(saved.bg);
    previewTheme(saved.theme);
  };

  const handleSave = async (): Promise<boolean> => {
    if (saving || !dirty) return true;
    setSaving(true);
    try {
      await saveThemeApi(JSON.stringify({ comp: theme, bg }));
      window.ThemeStyle = { comp: theme, bg };
      setSaved({ theme, bg });
      return true;
    } catch (error) {
      showApiError(error);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const latest = useRef<ThemeSectionHandle>({ save: handleSave, cancel: handleCancel });
  latest.current = { save: handleSave, cancel: handleCancel };
  useImperativeHandle(ref, () => ({ save: () => latest.current.save(), cancel: () => latest.current.cancel() }), []);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  return (
    <SettingsSection
      headingId="grp-admin-theme"
      title={t("theme.adminThemeSection")}
      description={t("theme.adminThemeDesc")}
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="font-medium">{t("theme.colorConfig")}</h3>
          <Button type="button" size="small" variant="text" color="default" disabled={saving} onClick={handleReset}>
            <Outlined.Refresh className="mr-1 size-4" />
            {t("theme.restoreDefault")}
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-2 gap-x-8 sm:grid-cols-2">
          {Object.keys(theme).map((key) => (
            <HSLitem key={key} label={t(themeKeys[key])} name={key} value={theme[key]} onChange={handleHSLChange} />
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-3 font-medium">{t("theme.workflowBackgroundConfig")}</h3>
        <RadioGroup value={bg} onValueChange={(val) => setBg(val)} className="flex space-x-2">
          <div>
            <Label className="flex justify-center">
              <RadioGroupItem className="mr-2" value="logo" />
              {t("theme.bishengLogo")}
            </Label>
          </div>
          <div>
            <Label className="flex justify-center">
              <RadioGroupItem className="mr-2" value="gradient" />
              {t("theme.themeColorGradientEffect")}
            </Label>
          </div>
        </RadioGroup>
      </div>
    </SettingsSection>
  );
});

/** The component preview that sits beside the admin theme while it is being edited. */
function ThemePreview() {
  const { t } = useTranslation();
  return (
    <aside className="min-w-0 rounded-lg border p-4 xl:sticky xl:top-5 xl:self-start">
      <h2 className="mb-4 font-semibold">{t("theme.componentPreview")}</h2>
      <Example />
    </aside>
  );
}

/** 品牌与外观域的两个二级页：由 SystemPage 的页签行切换，这里不再嵌套 Tabs。 */
export const BrandCustomPage = BrandCustomization;

/**
 * 主题：工作台主题与后台主题是同一页的两段，一个保存条管两段。
 * 两段各自存各自的（品牌配置与后台主题是两个接口），保存时依次提交，取消时同时回滚。
 */
export function ThemePage() {
  const { t } = useTranslation();
  const workbenchRef = useRef<ThemeSectionHandle>(null);
  const adminRef = useRef<ThemeSectionHandle>(null);
  const [workbenchDirty, setWorkbenchDirty] = useState(false);
  const [adminDirty, setAdminDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = workbenchDirty || adminDirty;

  const handleSave = async () => {
    setSaving(true);
    try {
      if (workbenchDirty && !(await workbenchRef.current?.save())) return;
      if (adminDirty) await adminRef.current?.save();
      toast.show({ type: "success", message: String(t("saved") ?? "") });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    workbenchRef.current?.cancel();
    adminRef.current?.cancel();
  };

  return (
    <>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,920px)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6 [&>section+section]:border-t [&>section+section]:pt-6">
          <WorkbenchThemeSettings ref={workbenchRef} onDirtyChange={setWorkbenchDirty} />
          <ThemeColorSettings ref={adminRef} onDirtyChange={setAdminDirty} />
        </div>
        <ThemePreview />
      </div>
      <PageSaveBar dirty={dirty} saving={saving} onSave={() => void handleSave()} onCancel={handleCancel} />
    </>
  );
}
