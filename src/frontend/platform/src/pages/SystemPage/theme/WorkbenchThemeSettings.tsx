import { Alert, Tag, toast } from '@bisheng/ui';
import { Outlined } from "bisheng-icons";

import { LoadingState } from "@/components/bs-icons/loading/LoadingState";
import { BrandTickSpinner } from "@/components/bs-icons/loading/BrandTickSpinner";

import { cname } from "@/components/bs-ui/utils";
import {
BrandConfig,
WorkbenchTheme,
getBrandConfigApi,
saveBrandConfigApi,
} from "@/controllers/API";
import { showApiError } from "@/controllers/request";
import { useCallback,useEffect,useState } from "react";
import { useTranslation } from "react-i18next";
import { SaveBar } from "../shell";

// Preset accent colors must mirror `.theme-green` / default `--primary` in the
// client app's style.css, so the preview here matches what the workbench renders.
const PRESETS: Array<{ value: WorkbenchTheme; color: string; labelKey: string }> = [
    { value: "blue", color: "#165DFF", labelKey: "theme.workbenchThemeBlue" },
    { value: "green", color: "#187C54", labelKey: "theme.workbenchThemeGreen" },
];

/** Strip linsightAgentName (server ignores it; BrandConfigUpdate omits it). */
function toUpdatePayload(config: BrandConfig, workbenchTheme: WorkbenchTheme) {
    const { linsightAgentName, ...rest } = config;
    return { ...rest, workbenchTheme };
}

/**
 * 工作台主题 — admin picks the end-user app's accent preset (blue | green).
 * Stored in the global brand config; the client applies it before first paint
 * via brand-runtime.js, and its loading spinner follows the resulting --primary.
 * Picking a tile only edits the form; the change lands on save, like every other card.
 */
export default function WorkbenchThemeSettings() {
    const { t } = useTranslation();

    const [config, setConfig] = useState<BrandConfig | null>(null);
    const [savedTheme, setSavedTheme] = useState<WorkbenchTheme>("blue");
    const [selected, setSelected] = useState<WorkbenchTheme>("blue");
    const [saving, setSaving] = useState(false);
    /** Load failure: an in-page alert with a retry action, not a toast that disappears */
    const [loadFailed, setLoadFailed] = useState(false);
    const dirty = selected !== savedTheme;

    const load = useCallback(async () => {
        try {
            const data = await getBrandConfigApi();
            if (!data) {
                setLoadFailed(true);
                return;
            }
            const theme: WorkbenchTheme = data.workbenchTheme === "green" ? "green" : "blue";
            setConfig(data);
            setSavedTheme(theme);
            setSelected(theme);
            setLoadFailed(false);
        } catch (error) {
            showApiError(error);
            setLoadFailed(true);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const handleSave = async () => {
        if (saving || !config || !dirty) return;
        setSaving(true);
        try {
            const saved = await saveBrandConfigApi(toUpdatePayload(config, selected));
            setConfig(saved);
            setSavedTheme(selected);
            toast.show({ type: "success", message: String(t("theme.workbenchThemeSaved") ?? '') });
        } catch (error) {
            showApiError(error);
        } finally {
            setSaving(false);
        }
    };

    if (loadFailed) {
        return (
            <Alert
                type="error"
                live
                description={t("sysIa.loadFailed")}
                actions={[{ label: t("sysIa.retry"), onClick: () => void load() }]}
            />
        );
    }

    if (!config) {
        return (
            <p role="status" className="py-4 text-sm text-muted-foreground">
                <LoadingState label={t("sysIa.common.loading")} />
            </p>
        );
    }

    return (
        <section className="border-t pt-6 first:border-t-0 first:pt-0">
            <div className="mb-4">
                <div className="flex items-center gap-2">
                    <h2 className="font-semibold">{t("theme.workbenchThemeSection")}</h2>
                    {dirty && <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{t("theme.workbenchThemeDesc")}</p>
            </div>

            <div className="flex flex-wrap gap-4">
                {PRESETS.map((preset) => {
                    const active = selected === preset.value;
                    return (
                        <button
                            key={preset.value}
                            type="button"
                            disabled={saving}
                            aria-pressed={active}
                            onClick={() => setSelected(preset.value)}
                            className={cname(
                                "relative flex w-44 flex-col items-center gap-3 rounded-md border p-4 transition-colors",
                                active ? "border-primary ring-1 ring-primary" : "border-border hover:border-primary/50",
                                saving && "cursor-not-allowed opacity-70",
                            )}
                        >
                            {active && (
                                <span className="absolute right-2 top-2 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                    <Outlined.Check className="size-3.5" />
                                </span>
                            )}
                            {/* Preview the workbench spinner tinted with the preset color. */}
                            <span className="flex size-12 items-center justify-center" style={{ color: preset.color }}>
                                <BrandTickSpinner className="size-12" />
                            </span>
                            <div className="flex items-center gap-2">
                                <span className="inline-block size-3.5 rounded-full" style={{ backgroundColor: preset.color }} />
                                <span className="text-sm">{t(preset.labelKey)}</span>
                            </div>
                        </button>
                    );
                })}
            </div>

            <SaveBar dirty={dirty} saving={saving} onSave={() => void handleSave()} onCancel={() => setSelected(savedTheme)} />
        </section>
    );
}
