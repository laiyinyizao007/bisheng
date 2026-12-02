import { LoadingState } from "@/components/bs-icons/loading/LoadingState";
import { toast } from '@bisheng/ui';


import { userContext } from "@/contexts/userContext";
import {
  createPermissionCatalogDraftApi,
  getPermissionCatalogApi,
  publishPermissionCatalogDraftApi,
  type PermissionCatalogChange,
  type PermissionCatalogDraft,
  type PermissionCatalogRelease,
  type PublishPermissionCatalogDraftRequest,
} from "@/controllers/API/permission";
import { Alert } from "@bisheng/ui";

import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Roles from "./Roles";
import { ActionLevelBoard } from "./permission/ActionLevelBoard";
import { ImpactDialog } from "./permission/ImpactDialog";
import { PermissionModelsView } from "./permission/PermissionModelsView";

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

/**
 * The three pages share one permission catalog: menu roles decide which pages a
 * user can open, operation levels and permission templates decide what they can
 * do to a resource. Each page loads the catalog itself (one extra read per tab
 * switch, cheap); drafting, impact review and publishing close inside the page.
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

/** Status of the published catalog plus the publish flow shared by the three pages. */
function useCatalogHint(catalog: PermissionCatalogRelease | null): string {
  const { t } = useTranslation("permission");
  const status = catalog
    ? `${t("bs:sysIa.catalog.status")} · ${t("bs:sysIa.catalog.release", { id: catalog.id })} · ${t("bs:sysIa.catalog.actions", { count: catalog.actions.length })} · ${t("bs:sysIa.catalog.models", { count: catalog.models.length })}。`
    : "";
  return `${status}${t("bs:sysIa.catalog.publishFlow")}`;
}

/** Menu roles: visible to every admin; the catalog status goes to the super admin only. */
export function MenuRolesPage() {
  const { isPlatformSuperAdmin, catalog } = usePermissionCatalog();
  const hint = useCatalogHint(catalog);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Roles hint={isPlatformSuperAdmin ? hint : undefined} />
    </div>
  );
}

/** Operation level board (super admin only). */
export function ActionLevelsPage() {
  const c = usePermissionCatalog();
  const hint = useCatalogHint(c.catalog);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CatalogState loading={c.loading} error={c.loadFailed} onRetry={() => void c.loadCatalog()} />
      {!c.loading && !c.loadFailed && c.catalog && (
        <ActionLevelBoard actions={c.catalog.actions} hint={hint} onCreateDraft={c.handleCreateDraft} onReviewImpact={c.handleReviewImpact} />
      )}
      {c.impactDialog}
    </div>
  );
}

/** Permission template list and editor (super admin only). */
export function PermissionModelsPage() {
  const c = usePermissionCatalog();
  const hint = useCatalogHint(c.catalog);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CatalogState loading={c.loading} error={c.loadFailed} onRetry={() => void c.loadCatalog()} />
      {!c.loading && !c.loadFailed && c.catalog && (
        <PermissionModelsView
          hint={hint}
          catalog={c.catalog}
          onCreateDraft={c.handleCreateDraft}
          onDeleteModel={c.handleDeleteModel}
          onReviewImpact={c.handleReviewImpact}
        />
      )}
      {c.impactDialog}
    </div>
  );
}
