import { LoadingState } from "@/components/bs-icons/loading/LoadingState";
import { toast } from '@bisheng/ui';


import { userContext } from "@/contexts/userContext";
import {
  createPermissionCatalogDraftApi,
  getPermissionCatalogApi,
  publishPermissionCatalogDraftApi,
  type PermissionCatalogChange,
  type PermissionCatalogDraft,
  type PermissionCatalogModel,
  type PermissionCatalogRelease,
  type PublishPermissionCatalogDraftRequest,
} from "@/controllers/API/permission";
import { Alert, TreeNavigation, TreeNavigationList, TreeNavigationNode } from "@bisheng/ui";
import { Outlined } from "bisheng-icons";
import { SplitPane, SplitPaneCreateAction } from "../shell";

import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Roles from "./Roles";
import { ActionLevelBoard } from "./permission/ActionLevelBoard";
import { ImpactDialog } from "./permission/ImpactDialog";
import { ModelEditor } from "./permission/ModelEditor";

function createIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface CatalogStateProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}

function CatalogState({ loading, error, onRetry }: CatalogStateProps) {
  const { t } = useTranslation("permission");

  if (loading) {
    return (
      <LoadingState label={t("catalog.loading")} className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground" />
    );
  }
  if (error) {
    return (
      <Alert type="error" live description={t("catalog.loadFailed")} actions={[{ label: t("catalog.retry"), onClick: onRetry }]} />
    );
  }
  return null;
}

interface ModelCatalogPanelProps {
  catalog: PermissionCatalogRelease;
  selectedModelKey: string | null;
  onSelectModel: (modelKey: string) => void;
  onCreateDraft: (changes: PermissionCatalogChange[]) => Promise<PermissionCatalogDraft>;
  onDeleteModel: (modelKey: string) => Promise<PermissionCatalogDraft>;
  onReviewImpact: (draft: PermissionCatalogDraft) => void;
}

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
};

function ModelCatalogPanel({
  catalog,
  selectedModelKey,
  onSelectModel,
  onCreateDraft,
  onDeleteModel,
  onReviewImpact,
}: ModelCatalogPanelProps) {
  const { t } = useTranslation("permission");
  const [creating, setCreating] = useState(false);
  const selectedModel = creating
    ? NEW_CUSTOM_MODEL
    : (catalog.models.find((model) => model.key === selectedModelKey) ?? catalog.models[0] ?? null);

  useEffect(() => {
    setCreating(false);
  }, [catalog.id]);

  const levelText = (model: PermissionCatalogModel) =>
    model.derived_level === null ? t("actionLevel.unassigned") : t("actionLevel.level", { level: model.derived_level });

  return (
    <SplitPane
      title={t("model.list")}
      actions={<SplitPaneCreateAction label={t("model.create")} onClick={() => setCreating(true)} />}
      content={selectedModel ? (
        <ModelEditor
          model={selectedModel}
          actions={catalog.actions}
          presets={catalog.presets ?? []}
          createMode={creating}
          onCreateDraft={onCreateDraft}
          onDeleteModel={onDeleteModel}
          onReviewImpact={onReviewImpact}
        />
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
          {t("model.empty")}
        </div>
      )}
    >
      {/* Same navigation rows as the department tree, so the selected template reads the same way. */}
      <TreeNavigation aria-label={t("model.list")} size="medium" className="min-h-0 flex-1">
        <TreeNavigationList>
          {catalog.models.map((model: PermissionCatalogModel) => (
            <TreeNavigationNode
              key={model.key}
              name={model.name}
              icon={<Outlined.Setting aria-hidden />}
              hideLeafArrow
              current={!creating && selectedModel?.key === model.key}
              marker={(
                <span className="ml-2 text-xs text-muted-foreground">
                  {t(`model.kind.${model.kind.toLowerCase()}`)} · {levelText(model)}{!model.active && ` · ${t("model.inactive")}`}
                </span>
              )}
              onSelect={() => {
                setCreating(false);
                onSelectModel(model.key);
              }}
            />
          ))}
        </TreeNavigationList>
      </TreeNavigation>
    </SplitPane>
  );
}

/**
 * 三页共用同一份权限目录：菜单角色决定能进哪些页，操作等级与权限模板决定能对资源做什么。
 * 每页自己加载目录（切页重新读取一次，代价小），草稿、影响评估与发布在页内闭环。
 */
function usePermissionCatalog() {
  const { t } = useTranslation("permission");
  const { user } = useContext(userContext);
  const isPlatformSuperAdmin = Boolean(user?.is_global_super) || user?.role === "admin";
  const [catalog, setCatalog] = useState<PermissionCatalogRelease | null>(null);
  const [selectedModelKey, setSelectedModelKey] = useState<string | null>(null);
  const [impactDraft, setImpactDraft] = useState<PermissionCatalogDraft | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadCatalog = useCallback(async () => {
    if (!isPlatformSuperAdmin) return;
    setLoading(true);
    setLoadFailed(false);
    try {
      const release = await getPermissionCatalogApi();
      setCatalog(release);
      setSelectedModelKey((current) =>
        release.models.some((model) => model.key === current) ? current : (release.models[0]?.key ?? null),
      );
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [isPlatformSuperAdmin]);

  useEffect(() => {
    if (isPlatformSuperAdmin) void loadCatalog();
    else {
      setCatalog(null);
      setSelectedModelKey(null);
    }
  }, [isPlatformSuperAdmin, loadCatalog]);

  const handleCreateDraft = async (
    changes: PermissionCatalogChange[],
    config: { silent?: boolean } = {},
  ): Promise<PermissionCatalogDraft> => {
    if (!catalog) throw new Error("permission Catalog is not loaded");
    return await createPermissionCatalogDraftApi(
      {
        idempotency_key: createIdempotencyKey("catalog-draft"),
        base_release_id: catalog.id,
        changes,
      },
      config,
    );
  };

  const handleReviewImpact = (draft: PermissionCatalogDraft) => {
    setImpactDraft(draft);
    setImpactOpen(true);
  };

  const handleDeleteModel = async (modelKey: string): Promise<PermissionCatalogDraft> => {
    if (!catalog) throw new Error("permission Catalog is not loaded");
    try {
      return await handleCreateDraft([{ type: "DELETE_MODEL", model_key: modelKey }], { silent: true });
    } catch (error) {
      // Nothing else reports this: the request layer only auto-toasts a couple of
      // special codes, and a failed publish would otherwise close the dialog and
      // leave the model in place with no explanation. 25004 covers several model
      // -state conflicts, so name the one in the way.
      const detail = (error as { data?: { reason?: string; reference_count?: number } } | null)?.data;
      toast.show({ type: "error", message: String(detail?.reason === "referenced_by_grants"
            ? t("model.deleteBlockedByGrants", { count: detail.reference_count ?? 0 })
            : detail?.reason === "projection_residual"
              ? t("model.deleteBlockedByResidual")
              : t("model.deleteFailed") ?? '') });
      throw error;
    }
  };

  const handlePublish = async (
    draftId: number,
    payload: PublishPermissionCatalogDraftRequest,
    config: { silent?: boolean } = {},
  ) => {
    await publishPermissionCatalogDraftApi(draftId, payload, config);
    setImpactDraft(null);
    await loadCatalog();
    toast.show({ type: "success", message: String(t("catalog.publishSucceeded") ?? '') });
  };

  const impactDialog = (
    <ImpactDialog
      open={impactOpen}
      draft={impactDraft}
      models={catalog?.models}
      actions={catalog?.actions}
      onOpenChange={setImpactOpen}
      onPublish={handlePublish}
    />
  );

  return {
    isPlatformSuperAdmin,
    catalog,
    loading,
    loadFailed,
    loadCatalog,
    selectedModelKey,
    setSelectedModelKey,
    handleCreateDraft,
    handleReviewImpact,
    handleDeleteModel,
    impactDialog,
  };
}

/** 已发布目录的概况 + 三页共用的发布说明（同邀请码页的提示行，不画状态条）。 */
function CatalogStatusLine({ catalog }: { catalog: PermissionCatalogRelease | null }) {
  const { t } = useTranslation("permission");
  return (
    <p className="mb-4 shrink-0 text-sm text-muted-foreground">
      {catalog
        ? `${t("bs:sysIa.catalog.status")} · ${t("bs:sysIa.catalog.release", { id: catalog.id })} · ${t("bs:sysIa.catalog.actions", { count: catalog.actions.length })} · ${t("bs:sysIa.catalog.models", { count: catalog.models.length })}。`
        : null}
      {t("bs:sysIa.catalog.publishFlow")}
    </p>
  );
}

/** 菜单角色：所有管理员可见；超管额外看到目录概况 */
export function MenuRolesPage() {
  const { isPlatformSuperAdmin, catalog } = usePermissionCatalog();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {isPlatformSuperAdmin && <CatalogStatusLine catalog={catalog} />}
      <Roles />
    </div>
  );
}

/** 操作等级看板（仅超管） */
export function ActionLevelsPage() {
  const c = usePermissionCatalog();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CatalogStatusLine catalog={c.catalog} />
      <CatalogState loading={c.loading} error={c.loadFailed} onRetry={() => void c.loadCatalog()} />
      {!c.loading && !c.loadFailed && c.catalog && (
        <ActionLevelBoard actions={c.catalog.actions} onCreateDraft={c.handleCreateDraft} onReviewImpact={c.handleReviewImpact} />
      )}
      {c.impactDialog}
    </div>
  );
}

/** 权限模板目录 + 编辑器（仅超管） */
export function PermissionModelsPage() {
  const c = usePermissionCatalog();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CatalogStatusLine catalog={c.catalog} />
      <CatalogState loading={c.loading} error={c.loadFailed} onRetry={() => void c.loadCatalog()} />
      {!c.loading && !c.loadFailed && c.catalog && (
        <ModelCatalogPanel
          catalog={c.catalog}
          selectedModelKey={c.selectedModelKey}
          onSelectModel={c.setSelectedModelKey}
          onCreateDraft={c.handleCreateDraft}
          onDeleteModel={c.handleDeleteModel}
          onReviewImpact={c.handleReviewImpact}
        />
      )}
      {c.impactDialog}
    </div>
  );
}
