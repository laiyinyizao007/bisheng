// @ts-strict-ignore
import { Alert, Button, Input, Select, Tag, toast } from '@bisheng/ui';
import { LoadingState } from "@/components/bs-icons/loading/LoadingState";
import BuiltinLoadingIcon from "@/components/bs-icons/loading/Loading.svg?react";


import { Label } from "@/components/bs-ui/label";
import { useSelectLabels } from "@/components/bs-comp/formFields/useSelectLabels";

import { darkContext } from "@/contexts/darkContext";
import type { BrandAsset,BrandAssetOption,BrandConfig,BrandText } from "@/controllers/API";
import { getBrandAssetOptionsApi,getBrandConfigApi,saveBrandConfigApi } from "@/controllers/API";
import { showApiError } from "@/controllers/request";
import { withBrandBaseUrl } from "@/utils/brand";
import { Outlined } from "bisheng-icons";

import { ChangeEvent,useCallback,useContext,useEffect,useMemo,useRef,useState } from "react";
import { useTranslation } from "react-i18next";
import { InfoHint, PageSaveBar, SettingsSection } from "../shell";
import { useSysConfigStore } from "../config/sysConfigStore";
import { ConfigCard } from "../config/ConfigCard";
import { ConfigPageFrame } from "../config/ConfigPages";
import { CONFIG_PAGES } from "../config/fields";
import BrandAssetUpload from "./BrandAssetUpload";
import BrandPreviewPanel from "./BrandPreviewPanel";
import { BrandAssetKey,BrandPreviewTarget,BrandTextKey,buildDefaultAssetOptions,cloneBrandConfig,DEFAULT_BRAND_CONFIG } from "./brandTypes";

const ASSET_ROWS: Array<{
    key: BrandAssetKey;
    labelKey: string;
    specKey: string;
}> = [
    { key: "favicon", labelKey: "theme.brandFavicon", specKey: "theme.brandFaviconSpec" },
    { key: "loginHeroLight", labelKey: "theme.brandLoginHeroLight", specKey: "theme.brandLoginHeroSpec" },
    { key: "loginHeroDark", labelKey: "theme.brandLoginHeroDark", specKey: "theme.brandLoginHeroDarkSpec" },
    { key: "headerLogoLight", labelKey: "theme.brandHeaderLogoLight", specKey: "theme.brandHeaderLogoSpec" },
    { key: "headerLogoDark", labelKey: "theme.brandHeaderLogoDark", specKey: "theme.brandHeaderLogoDarkSpec" },
];

const TEXT_ROWS: Array<{
    key: BrandTextKey;
    labelKey: string;
    descKey: string;
}> = [
    {
        key: "brandName",
        labelKey: "theme.brandSystemName",
        descKey: "theme.brandSystemNameDesc",
    },
];

const getBrandTitle = (brandName?: BrandText) => {
    const language = localStorage.getItem("i18nextLng") || navigator.language || "en-US";
    return language.toLowerCase().startsWith("zh")
        ? (brandName?.zh || brandName?.en || "")
        : (brandName?.en || brandName?.zh || "");
};

const hasInvalidBrandText = (brandName: BrandText) => (
    brandName.zh.includes("<")
    || brandName.zh.includes(">")
    || brandName.en.includes("<")
    || brandName.en.includes(">")
);

const omitLinsightAgentName = (config: BrandConfig) => {
    const payload = { ...config } as Partial<BrandConfig>;
    delete payload.linsightAgentName;
    return payload as Omit<BrandConfig, "linsightAgentName">;
};

function applyRuntimeBrandConfig(config: BrandConfig) {
    const loadingIcon = config.URLLoadingIcon || config.loading?.icon?.url || "";
    window.BRAND_CONFIG = {
        ...window.BRAND_CONFIG,
        ...omitLinsightAgentName(config),
        loadingIcon,
        URLLoadingIcon: loadingIcon,
        loadingAnimation: config.loading?.animation || "",
    };
    const title = getBrandTitle(config.brandName);
    if (title) {
        document.title = title;
    }
    const favicon = config.assets?.favicon?.url;
    if (favicon) {
        const link = document.querySelector("link[rel*='icon']") || document.createElement("link");
        link.setAttribute("rel", "icon");
        link.setAttribute("href", withBrandBaseUrl(favicon));
        document.head.appendChild(link);
    }
}

function normalizeForSave(config: BrandConfig) {
    const next = cloneBrandConfig(config);
    const loadingIconUrl = next.loading?.icon?.url || next.URLLoadingIcon || "";
    next.URLLoadingIcon = loadingIconUrl;
    next.loading.iconOptions = normalizeLoadingUrlOptions(
        next.loading?.icon?.url && !next.loading.icon.relative_path
            ? upsertAssetOption(next.loading.iconOptions, next.loading.icon)
            : next.loading.iconOptions
    );
    if (!loadingIconUrl) {
        next.loading.icon = null;
    }
    return omitLinsightAgentName(next);
}

const getAssetValue = (asset?: BrandAsset | null) => (
    asset?.relative_path || asset?.url || ""
);

const DEFAULT_OPTION_VALUE = "__default__";

const mergeAssetOptions = (options: BrandAssetOption[]) => {
    const seen = new Set<string>();
    return options.filter((option) => {
        const value = getAssetValue(option) || DEFAULT_OPTION_VALUE;
        if (seen.has(value)) return false;
        seen.add(value);
        return true;
    });
};

const upsertAssetOption = (options: BrandAsset[] = [], asset: BrandAsset) => {
    const assetValue = getAssetValue(asset);
    if (!assetValue) return options;
    return [
        {
            url: asset.url || "",
            relative_path: asset.relative_path || "",
            file_name: asset.file_name || "",
        },
        ...options.filter((option) => getAssetValue(option) !== assetValue),
    ];
};

const normalizeLoadingUrlOptions = (options: BrandAsset[] = []) => {
    const seen = new Set<string>();
    return options.filter((option) => {
        if (!option.url || option.relative_path) return false;
        const value = getAssetValue(option);
        if (!value || seen.has(value)) return false;
        seen.add(value);
        return true;
    }).map((option) => ({
        url: option.url,
        relative_path: "",
        file_name: option.file_name || "",
    }));
};

function BrandTextField({
    label,
    description,
    value,
    previewActive,
    onChange,
    onPreview,
}: {
    label: string;
    description: string;
    value: BrandText;
    previewActive: boolean;
    onChange: (next: BrandText) => void;
    onPreview: () => void;
}) {
    const { t } = useTranslation();

    const handleChange = (lang: keyof BrandText) => (event: ChangeEvent<HTMLInputElement>) => {
        onChange({
            ...value,
            [lang]: event.target.value,
        });
    };

    return (
        <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
                <Label className="text-sm text-foreground">{label}</Label>
                <InfoHint lines={[description]} />
            </div>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
                <Input value={value.zh} maxLength={20} placeholder={t("theme.brandZhPlaceholder")} onChange={handleChange("zh")} showCount />
                <Input value={value.en} maxLength={20} placeholder={t("theme.brandEnPlaceholder")} onChange={handleChange("en")} showCount />
                <Button type="button" size="small" variant={previewActive ? "default" : "outline"} onClick={onPreview}>
                    <Outlined.Eye className="mr-1 size-3.5" />
                    {t("theme.brandPreviewButton")}
                </Button>
            </div>
        </div>
    );
}

export default function BrandCustomization({ highlightField }: { highlightField?: string | null } = {}) {
    const { t } = useTranslation();
    const selectLabels = useSelectLabels();

    const { dark } = useContext(darkContext);
    const [config, setConfig] = useState<BrandConfig>(() => cloneBrandConfig(DEFAULT_BRAND_CONFIG));
    const [assetOptions, setAssetOptions] = useState<Record<BrandAssetKey, BrandAssetOption[]>>(
        () => buildDefaultAssetOptions()
    );
    const [loadingIconUploadOptions, setLoadingIconUploadOptions] = useState<BrandAssetOption[]>([]);
    const [previewTarget, setPreviewTarget] = useState<BrandPreviewTarget | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [canceling, setCanceling] = useState(false);
    const mountedRef = useRef(true);
    // 以最近一次读取 / 保存的结果为基线，判断有没有未保存改动（同配置卡的脏态）
    const [savedSnapshot, setSavedSnapshot] = useState<string>("");
    const dirty = savedSnapshot !== "" && JSON.stringify(config) !== savedSnapshot;
    // Each card carries its own unsaved tag, even though the three share one save (one config object).
    const saved = useMemo<BrandConfig | null>(() => (savedSnapshot ? JSON.parse(savedSnapshot) as BrandConfig : null), [savedSnapshot]);
    const changed = (pick: (c: BrandConfig) => unknown) => !!saved && JSON.stringify(pick(config)) !== JSON.stringify(pick(saved));
    const textDirty = changed((c) => TEXT_ROWS.map(({ key }) => c[key]));
    const assetsDirty = changed((c) => c.assets);
    const loadingDirty = changed((c) => [c.loading, c.URLLoadingIcon]);
    const unsavedTag = <Tag size="small" dot color="warning">{t("sysIa.card.unsaved")}</Tag>;

    const loadBrandData = useCallback(async () => {
        try {
            const [configData, optionEntries, loadingIconOptions] = await Promise.all([
                getBrandConfigApi(),
                Promise.all(ASSET_ROWS.map(async ({ key }) => ({
                    key,
                    options: await getBrandAssetOptionsApi(key),
                }))),
                getBrandAssetOptionsApi("loadingIcon"),
            ]);

            if (!mountedRef.current) return;

            setLoadFailed(false);
            if (configData) {
                setConfig(configData);
            }
            setSavedSnapshot(JSON.stringify(configData ?? cloneBrandConfig(DEFAULT_BRAND_CONFIG)));

            setAssetOptions((current) => {
                const next = { ...current };
                optionEntries.forEach(({ key, options }) => {
                    if (options) {
                        next[key] = options;
                    }
                });
                return next;
            });
            if (loadingIconOptions) {
                setLoadingIconUploadOptions(loadingIconOptions.filter((option) => !option.is_default));
            }
        } catch (error) {
            showApiError(error);
            if (mountedRef.current) setLoadFailed(true);
        } finally {
            if (mountedRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        mountedRef.current = true;
        void loadBrandData();
        return () => {
            mountedRef.current = false;
        };
    }, [loadBrandData]);

    const handleAssetUploaded = (key: BrandAssetKey, asset: BrandAsset) => {
        setAssetOptions((current) => {
            const uploadedOption: BrandAssetOption = { ...asset, is_default: false };
            const uploadedValue = getAssetValue(uploadedOption);
            return {
                ...current,
                [key]: [
                    uploadedOption,
                    ...(current[key] || []).filter((option) => getAssetValue(option) !== uploadedValue),
                ],
            };
        });
    };

    const handleAssetDeleted = (
        key: BrandAssetKey,
        deletedAsset: BrandAssetOption,
        fallbackAsset: BrandAsset,
        deletedWasSelected: boolean,
    ) => {
        const deletedValue = getAssetValue(deletedAsset);
        setAssetOptions((current) => ({
            ...current,
            [key]: (current[key] || []).filter((option) => getAssetValue(option) !== deletedValue),
        }));
        setConfig((current) => {
            if (!deletedWasSelected || getAssetValue(current.assets[key]) !== deletedValue) {
                return current;
            }
            return {
                ...current,
                assets: {
                    ...current.assets,
                    [key]: fallbackAsset,
                },
            };
        });
    };

    const loadingIconAsset = useMemo<BrandAsset>(() => (
        config.loading.icon || {
            url: config.URLLoadingIcon || DEFAULT_BRAND_CONFIG.URLLoadingIcon || "",
            relative_path: "",
            file_name: config.URLLoadingIcon ? "" : t("theme.brandDefaultLoadingIcon"),
        }
    ), [config.URLLoadingIcon, config.loading.icon, t]);
    const defaultLoadingAsset = useMemo<BrandAsset>(() => DEFAULT_BRAND_CONFIG.loading.icon || {
        url: DEFAULT_BRAND_CONFIG.URLLoadingIcon || "",
        relative_path: "",
        file_name: "default-loading-icon",
    }, []);
    const loadingIconOptions = useMemo<BrandAssetOption[]>(() => (
        mergeAssetOptions([
            // 1. Built-in <Loading> SVG component — empty url renders the emptyPreview component. Default.
            {
                ...defaultLoadingAsset,
                file_name: t("theme.brandDefaultLoadingIcon"),
                is_default: true,
            },
            // 2. Built-in static loading image preset (the classic /assets/bisheng/loading.svg). Selectable, not default.
            {
                url: "/assets/bisheng/loading.svg",
                relative_path: "",
                file_name: t("theme.brandStaticLoadingIcon"),
                is_default: false,
            },
            ...loadingIconUploadOptions.map((option) => ({ ...option, is_default: false })),
            ...(config.loading.iconOptions || []).map((option) => ({ ...option, is_default: false })),
        ])
    ), [config.loading.iconOptions, defaultLoadingAsset, loadingIconUploadOptions, t]);
    const handleTextChange = (key: BrandTextKey, value: BrandText) => {
        setConfig((current) => ({
            ...current,
            [key]: value,
        }));
    };

    const handleAssetChange = (key: BrandAssetKey, asset: BrandAsset) => {
        setConfig((current) => ({
            ...current,
            assets: {
                ...current.assets,
                [key]: asset,
            },
        }));
    };

    const handleLoadingIconChange = (asset: BrandAsset) => {
        setConfig((current) => ({
            ...current,
            URLLoadingIcon: asset.url,
            loading: {
                ...current.loading,
                icon: asset.url ? asset : null,
                iconOptions: asset.url && !asset.relative_path
                    ? upsertAssetOption(current.loading.iconOptions, asset)
                    : current.loading.iconOptions,
            },
        }));
    };

    const handleLoadingIconUploaded = (asset: BrandAsset) => {
        setLoadingIconUploadOptions((current) => {
            const uploadedOption: BrandAssetOption = { ...asset, is_default: false };
            const uploadedValue = getAssetValue(uploadedOption);
            return [
                uploadedOption,
                ...current.filter((option) => getAssetValue(option) !== uploadedValue),
            ];
        });
    };

    const handleLoadingUrlAdded = (asset: BrandAsset) => {
        setConfig((current) => ({
            ...current,
            loading: {
                ...current.loading,
                iconOptions: upsertAssetOption(current.loading.iconOptions, asset),
            },
        }));
    };

    const handleLoadingIconDeleted = (
        deletedAsset: BrandAssetOption,
        fallbackAsset: BrandAsset,
        deletedWasSelected: boolean,
    ) => {
        const deletedValue = getAssetValue(deletedAsset);
        if (deletedAsset.relative_path) {
            setLoadingIconUploadOptions((current) => (
                current.filter((option) => getAssetValue(option) !== deletedValue)
            ));
        }

        setConfig((current) => {
            const currentValue = getAssetValue(current.loading.icon) || current.URLLoadingIcon || "";
            const shouldResetCurrent = deletedWasSelected && currentValue === deletedValue;
            return {
                ...current,
                URLLoadingIcon: shouldResetCurrent ? fallbackAsset.url : current.URLLoadingIcon,
                loading: {
                    ...current.loading,
                    icon: shouldResetCurrent ? (fallbackAsset.url ? fallbackAsset : null) : current.loading.icon,
                    iconOptions: (current.loading.iconOptions || []).filter((option) => (
                        getAssetValue(option) !== deletedValue
                    )),
                },
            };
        });
    };

    const handleAnimationChange = (animation: BrandConfig["loading"]["animation"]) => {
        setConfig((current) => ({
            ...current,
            loading: {
                ...current.loading,
                animation,
            },
        }));
    };

    const handleReset = () => {
        setConfig(cloneBrandConfig(DEFAULT_BRAND_CONFIG));
    };

    /**
     * Discard local edits by re-reading the stored config instead of replaying a
     * local snapshot: deleting an asset rewrites the stored config server-side,
     * so a snapshot taken before that deletion can point at a deleted file.
     */
    const handleCancel = async () => {
        if (canceling) return;
        setCanceling(true);
        try {
            const stored = await getBrandConfigApi();
            if (!stored) return;
            setConfig(stored);
            setSavedSnapshot(JSON.stringify(stored));
        } catch (error) {
            showApiError(error);
        } finally {
            setCanceling(false);
        }
    };

    const handleSave = async (): Promise<boolean> => {
        if (config.brandName.zh.length > 20 || config.brandName.en.length > 20) return false;
        if (hasInvalidBrandText(config.brandName)) {
            toast.show({ type: "warning", message: String(t("theme.brandNameInvalidCharacters") ?? '') });
            return false;
        }

        setSaving(true);
        try {
        const saved = await saveBrandConfigApi(normalizeForSave(config));
        setConfig(saved);
        setSavedSnapshot(JSON.stringify(saved));
        applyRuntimeBrandConfig(saved);
        toast.show({ type: "success", message: String(t("theme.brandSaveSuccess") ?? '') });
        return true;
        } catch (error) {
            showApiError(error);
            return false;
        } finally {
            setSaving(false);
        }
    };

    // Interface copy lives in the YAML config, not in the brand object. The page still has one save bar:
    // it saves the brand object and the copy together, and cancel rolls both back.
    const copyPaths = useMemo(() => CONFIG_PAGES.copy.groups.flatMap((g) => g.fields.map((f) => f.path)), []);
    const copyDirty = useSysConfigStore((s) => s.isDirty(copyPaths));
    const saveGroups = useSysConfigStore((s) => s.saveGroups);
    const revertConfig = useSysConfigStore((s) => s.revert);
    const handleSaveAll = async () => {
        if (dirty && !(await handleSave())) return;
        if (copyDirty && (await saveGroups([{ key: "brandCustom", paths: copyPaths }]))) {
            toast.show({ type: "success", message: String(t("sysIa.card.saved") ?? "") });
        }
    };
    const handleCancelAll = async () => {
        if (copyDirty) revertConfig(copyPaths);
        if (dirty) await handleCancel();
    };

    return (
        <div className="min-h-0">
            {loadFailed ? (
                <Alert
                    type="error"
                    live
                    description={t("sysIa.loadFailed", { ns: "bs" })}
                    actions={[{ label: t("sysIa.retry", { ns: "bs" }), onClick: () => void loadBrandData() }]}
                />
            ) : loading ? (
                // Wait for the API before rendering, so the BISHENG defaults
                // don't flash in before the saved config arrives.
                <p role="status" className="py-4 text-sm text-muted-foreground">
                    <LoadingState label={t("loading", { ns: "bs" })} />
                </p>
            ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,920px)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-6 [&>section+section]:border-t [&>section+section]:pt-6">

                    <SettingsSection headingId="grp-brand-text" title={t("theme.brandTextSection")} badge={textDirty && unsavedTag}>
                        <div className="space-y-4">
                            {TEXT_ROWS.map(({ key, labelKey, descKey }) => (
                                <BrandTextField
                                    key={key}
                                    label={t(labelKey)}
                                    description={t(descKey)}
                                    value={config[key]}
                                    previewActive={previewTarget === key}
                                    onChange={(value) => handleTextChange(key, value)}
                                    onPreview={() => setPreviewTarget(key)}
                                />
                            ))}
                            <Button type="button" size="small" variant="text" color="default" disabled={saving} onClick={handleReset}>
                                <Outlined.Refresh className="mr-1 size-4" />
                                {t("theme.brandResetDefault")}
                            </Button>
                        </div>
                    </SettingsSection>

                    <SettingsSection headingId="grp-brand-assets" title={t("theme.brandAssetsSection")} badge={assetsDirty && unsavedTag}>
                        <div className="grid">
                            {ASSET_ROWS.map(({ key, labelKey, specKey }) => (
                                <BrandAssetUpload
                                    key={key}
                                    label={t(labelKey)}
                                    spec={t(specKey)}
                                    value={config.assets[key]}
                                    fallbackUrl={DEFAULT_BRAND_CONFIG.assets[key].url}
                                    category={key}
                                    options={assetOptions[key]}
                                    previewActive={previewTarget === key}
                                    onChange={(asset) => handleAssetChange(key, asset)}
                                    onPreview={() => setPreviewTarget(key)}
                                    onUploaded={(asset) => handleAssetUploaded(key, asset)}
                                    onDeleted={(deletedAsset, fallbackAsset, deletedWasSelected) => (
                                        handleAssetDeleted(key, deletedAsset, fallbackAsset, deletedWasSelected)
                                    )}
                                />
                            ))}
                        </div>
                    </SettingsSection>

                    <SettingsSection headingId="grp-brand-loading" title={t("theme.brandLoadingSection")} badge={loadingDirty && unsavedTag}>
                        <BrandAssetUpload
                            label={t("theme.brandLoadingIcon")}
                            spec={t("theme.brandLoadingIconSpec")}
                            value={loadingIconAsset}
                            category="loadingIcon"
                            options={loadingIconOptions}
                            allowUrlOption
                            emptyPreview={<BuiltinLoadingIcon className="size-6 text-primary" />}
                            previewActive={previewTarget === "loadingIcon"}
                            onChange={handleLoadingIconChange}
                            onPreview={() => setPreviewTarget("loadingIcon")}
                            onUploaded={handleLoadingIconUploaded}
                            onDeleted={handleLoadingIconDeleted}
                            onUrlAdded={handleLoadingUrlAdded}
                        />
                        <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[140px_minmax(0,240px)_auto]">
                            <Label>{t("theme.brandLoadingAnimation")}</Label>
                            <Select
                                {...selectLabels}
                                options={[
                                    { value: "none", label: t("theme.brandAnimationNone") },
                                    { value: "animate-spin", label: t("theme.brandAnimationSpin") },
                                    { value: "animate-pulse", label: t("theme.brandAnimationPulse") },
                                    { value: "animate-bounce", label: t("theme.brandAnimationBounce") },
                                ]}
                                value={config.loading.animation || "none"}
                                onChange={(value) => {
                                    if (value == null) return;
                                    handleAnimationChange(value === "none" ? "" : value as BrandConfig["loading"]["animation"]);
                                }}
                                aria-label={t("theme.brandLoadingAnimation")}
                            />
                            <Button type="button" size="small" variant={previewTarget === "loadingAnimation" ? "default" : "outline"} className="w-fit" onClick={() => setPreviewTarget("loadingAnimation")}>
                                <Outlined.Eye className="mr-1 size-4" />
                                {t("theme.brandPreviewButton")}
                            </Button>
                        </div>
                    </SettingsSection>

                    {/* Interface copy lives in the YAML config; the page's single save bar below saves it with the brand object. */}
                    <ConfigPageFrame pageKey="brandCustom" withSaveBar={false}>
                        <ConfigCard group={CONFIG_PAGES.copy.groups[0]} highlightField={highlightField} />
                    </ConfigPageFrame>
                </div>

                <BrandPreviewPanel config={config} target={previewTarget} dark={Boolean(dark)} />
            </div>
            )}
            <PageSaveBar
                dirty={dirty || copyDirty}
                saving={saving}
                saveDisabled={loadFailed || canceling}
                onSave={() => void handleSaveAll()}
                onCancel={() => void handleCancelAll()}
            />
        </div>
    );
}
