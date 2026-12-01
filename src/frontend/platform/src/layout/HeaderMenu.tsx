import { Segmented } from "@bisheng/ui";
import { Outlined } from "bisheng-icons";

import { userContext } from "@/contexts/userContext";
import { canManageWorkbenchConfig } from "@/pages/ModelPage/manage/permissions";
import { DOMAIN_ICONS, useSysNav } from "@/pages/SystemPage/ia/sysNav";
import { useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

export function HeaderMenu() {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();

    const { user } = useContext(userContext);
    // Resolve navigation from the current administrative identity.
    const isAdmin = useMemo(() => {
        return user.role === "admin";
    }, [user]);
    const canOpenBuild =
        isAdmin ||
        Boolean(user.is_child_admin) ||
        Boolean(user.web_menu?.includes("build")) ||
        Boolean(user.web_menu?.includes("create_app"));
    const canManageWorkbench = canManageWorkbenchConfig(user);
    const path = location.pathname.replace(__APP_ENV__.BASE_URL, "");
    const { domains, go } = useSysNav();

    // 系统设置：一级职责域的胶囊切换器（与"构建"页的应用/工具/客户端同一位置）。
    // 域内的二级页在页内，用 Tabs 行；这里的值取自地址栏的 tab 参数。
    if (path === "/sys" && domains.length) {
        const current = new URLSearchParams(location.search).get("tab");
        const active = domains.some((d) => d.key === current) ? current : domains[0].key;
        return (
            <div className="build-tab flex justify-center h-16 items-center relative">
                <Segmented
                    size="large"
                    className="rounded-full [&>span[aria-hidden]]:rounded-full"
                    aria-label={t("sysIa.title")}
                    value={active}
                    onChange={(value) => {
                        const domain = domains.find((d) => d.key === value);
                        if (domain) go(domain.key, domain.pages[0].key);
                    }}
                    options={domains.map((d) => ({
                        value: d.key,
                        label: t(d.labelKey),
                        icon: DOMAIN_ICONS[d.key],
                    }))}
                />
            </div>
        );
    }

    if (["/build/apps", "/build/tools", "/build/client"].includes(path)) {
        return (
            <div className="build-tab flex justify-center h-16 items-center relative">
                <Segmented
                    size="large"
                    className="rounded-full [&>span[aria-hidden]]:rounded-full"
                    aria-label={t("menu.skills")}
                    value={path.split("/").pop()}
                    onChange={(value) => navigate(`/build/${value}`)}
                    options={[
                        ...(canOpenBuild ? [
                            { value: "apps", label: t("build.app"), icon: <Outlined.Application aria-hidden="true" /> },
                            { value: "tools", label: t("build.tools"), icon: <Outlined.Hammer aria-hidden="true" /> },
                        ] : []),
                        ...(canManageWorkbench ? [{ value: "client", label: t("build.workbench"), icon: <Outlined.DeviceDesktopExchange aria-hidden="true" /> }] : []),
                    ]}
                />
            </div>
        );
    }

    if (["/model/management", "/model/finetune"].includes(path)) {
        return (
            <div className="build-tab flex justify-center h-16 items-center relative">
                <Segmented
                    size="large"
                    className="rounded-full [&>span[aria-hidden]]:rounded-full"
                    aria-label={t("model.modelManagement")}
                    value={path.split("/").pop()}
                    onChange={(value) => navigate(`/model/${value}`)}
                    options={[
                        { value: "management", label: t("model.modelManagement"), icon: <Outlined.BlocksAndArrows aria-hidden="true" /> },
                        { value: "finetune", label: t("model.modelFineTune"), icon: <Outlined.Setting aria-hidden="true" /> },
                    ]}
                />
            </div>
        );
    }

    if (path === "/approval") {
        return <div id="approval-header-menu" className="flex h-16 items-center justify-center" />;
    }

    return null;
}
