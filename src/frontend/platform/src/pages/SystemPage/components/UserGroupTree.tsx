// @ts-strict-ignore
import { SearchInput } from "@bisheng/ui";
import { TreeNavigation, TreeNavigationList, TreeNavigationNode } from "@bisheng/ui";
import { Outlined } from "bisheng-icons";
import { useTranslation } from "react-i18next";
import type { UserGroupV2 } from "@/controllers/API/userGroups";

interface Props {
  groups: UserGroupV2[]
  selectedId: number | null
  keyword: string
  onKeywordChange: (value: string) => void
  onSelect: (group: UserGroupV2) => void
  emptyText?: string
}

/**
 * 用户组列表：与组织架构的部门树同一画法（树形导航 + 选中高亮），
 * 每行右侧显示可见性与成员数。
 */
export function UserGroupTree({ groups, selectedId, keyword, onKeywordChange, onSelect, emptyText }: Props) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <SearchInput
        className="mb-3 w-full"
        value={keyword}
        placeholder={t("system.searchUserGroups")}
        aria-label={t("system.searchUserGroups")}
        onChange={(event) => onKeywordChange(event.target.value)}
      />
      <TreeNavigation aria-label={t("system.userGroupList")} size="medium" className="min-h-0 flex-1">
        <TreeNavigationList>
          {groups.length === 0 ? (
            <li className="px-2 py-3 text-sm text-muted-foreground">{emptyText ?? t("sysIa.common.empty")}</li>
          ) : (
            groups.map((group) => (
              <TreeNavigationNode
                key={group.id}
                name={group.group_name}
                icon={<Outlined.PeopleGroup aria-hidden />}
                hideLeafArrow
                current={selectedId === group.id}
                marker={(
                  <span className="ml-2 text-xs text-muted-foreground">
                    {group.visibility === "private" ? t("system.visibilityPrivate") : t("system.visibilityPublic")}
                    {" · "}
                    {t("system.groupMemberCount", { count: group.member_count ?? 0 })}
                  </span>
                )}
                onSelect={() => onSelect(group)}
              />
            ))
          )}
        </TreeNavigationList>
      </TreeNavigation>
    </div>
  )
}
