// @ts-strict-ignore
import { Button, toast } from '@bisheng/ui';
import { Outlined } from "bisheng-icons";
import { useTranslation } from "react-i18next";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { userContext } from "@/contexts/userContext";
import {
  getUserGroupMembersV2,
  listUserGroupsV2,
  removeUserGroupMemberV2,
  type UserGroupMemberRow,
  type UserGroupV2,
} from "@/controllers/API/userGroups";
import { showApiError } from "@/controllers/request";
import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";
import { ListPager, LoadFailedAlert, SplitPane, SplitPaneCreateAction } from "../shell";
import { AddUserGroupMemberDialog } from "./AddUserGroupMemberDialog";
import { CreateUserGroupDialog } from "./CreateUserGroupDialog";
import { UserGroupMemberTable } from "./UserGroupMemberTable";
import { UserGroupSettingsDialog } from "./UserGroupSettingsDialog";
import { UserGroupTree } from "./UserGroupTree";

const isGroupCreator = (user: any, ug: UserGroupV2) => {
    const creatorId = Number(ug.create_user)
    const currentUserId = Number(user?.user_id)
    return Number.isFinite(creatorId)
        && Number.isFinite(currentUserId)
        && creatorId === currentUserId
}

export const canDeleteUserGroup = (user: any, ug: UserGroupV2) => {
    if (user?.role === "admin") return true
    const isUserGroupManager =
        user?.can_manage_user_groups
        || user?.is_department_admin
        || user?.is_child_admin
    if (isUserGroupManager && isGroupCreator(user, ug)) return true
    return false
}

/** Mirrors the backend guard on PUT /user-groups/{id}: super admin or creator only. */
export const canEditUserGroup = (user: any, ug: UserGroupV2) => {
    if (user?.role === "admin") return true
    return isGroupCreator(user, ug)
}

const PAGE_SIZE = 20

export default function UserGroups() {
    const { t } = useTranslation()
    const { user } = useContext(userContext)

    const [groups, setGroups] = useState<UserGroupV2[]>([])
    const [page, setPage] = useState(1)
    const [keyword, setKeyword] = useState("")
    const [loadFailed, setLoadFailed] = useState(false)

    const [selectedId, setSelectedId] = useState<number | null>(null)
    const [members, setMembers] = useState<UserGroupMemberRow[]>([])
    const [memberTotal, setMemberTotal] = useState(0)
    const [memberPage, setMemberPage] = useState(1)
    const [membersLoading, setMembersLoading] = useState(false)
    const [addMemberOpen, setAddMemberOpen] = useState(false)
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [createOpen, setCreateOpen] = useState(false)

    const loadData = useCallback(async (nextPage = page, nextKeyword = keyword) => {
        try {
            const res = await listUserGroupsV2({
                page: nextPage,
                limit: PAGE_SIZE,
                keyword: nextKeyword || undefined,
            })
            const records = res?.data ?? []
            setGroups(records)
            setPage(nextPage)
            setLoadFailed(false)
        } catch (error) {
            showApiError(error)
            setLoadFailed(true)
        } finally {
            // 列表读取失败由 loadFailed 的页内警示承载
        }
    }, [keyword, page])

    const loadMembers = useCallback(async (groupId: number, nextPage = 1) => {
        setMembersLoading(true)
        try {
            const res = await getUserGroupMembersV2(groupId, { page: nextPage, limit: PAGE_SIZE })
            setMembers(res?.data ?? [])
            setMemberTotal(res?.total ?? 0)
            setMemberPage(nextPage)
        } catch (error) {
            showApiError(error)
        } finally {
            setMembersLoading(false)
        }
    }, [])

    useEffect(() => {
        void loadData(1, keyword)
    }, [keyword])

    const selected = useMemo(
        () => groups.find((ug) => ug.id === selectedId) ?? null,
        [groups, selectedId],
    )

    // 选中一个组才拉它的成员；换组时回到第一页。
    useEffect(() => {
        if (selectedId == null) {
            setMembers([])
            setMemberTotal(0)
            return
        }
        void loadMembers(selectedId, 1)
    }, [selectedId, loadMembers])

    // 打开即选中第一个用户组，右栏不留空白：与组织架构打开就选中第一个部门一致。
    // 列表换了一批（搜索、删除）而选中项已不在其中时，同样落到第一个。
    useEffect(() => {
        if (groups.length === 0) return
        if (selectedId == null || !groups.some((ug) => ug.id === selectedId)) {
            setSelectedId(groups[0].id)
        }
    }, [groups, selectedId])

    const handleSelect = (group: UserGroupV2) => {
        setSelectedId(group.id)
        setMemberPage(1)
    }

    const handleRemoveMember = useCallback((group: UserGroupV2, member: UserGroupMemberRow) => {
        bsConfirm({
            variant: "destructive",
            desc: String(t("system.groupMemberRemoveConfirm", { name: member.user_name }) ?? ""),
            okTxt: String(t("system.removeFromGroup") ?? ""),
            onOk: async (next) => {
                try {
                    await removeUserGroupMemberV2(group.id, member.user_id)
                    toast.show({ type: "success", message: String(t("system.groupMemberRemoved") ?? '') })
                    void loadMembers(group.id, memberPage)
                    void loadData(page, keyword)
                } catch (error) {
                    showApiError(error)
                } finally {
                    next()
                }
            },
        })
    }, [loadData, loadMembers, memberPage, page, keyword, t])

    const treePane = (
        <div className="flex min-h-0 flex-1 flex-col">
            {loadFailed && <LoadFailedAlert onRetry={() => void loadData()} />}
            <UserGroupTree
                groups={groups}
                selectedId={selectedId}
                keyword={keyword}
                onKeywordChange={setKeyword}
                onSelect={handleSelect}
                emptyText={t("system.groupListEmpty")}
            />
        </div>
    )

    const content = selected ? (
        <div className="flex min-h-0 flex-1 flex-col">
            <div className="mb-4 flex shrink-0 flex-wrap items-center gap-3">
                <h2 className="truncate font-semibold">{selected.group_name}</h2>
                {selected.visibility === "private" && (
                    <span className="text-sm text-muted-foreground">{t("system.visibilityPrivate")}</span>
                )}
                <div className="ml-auto flex items-center gap-2">
                    <Button
                        variant="outlined"
                        color="default"
                        disabled={!canEditUserGroup(user, selected)}
                        onClick={() => setSettingsOpen(true)}
                    >
                        {t("system.groupSettings")}
                    </Button>
                    <Button onClick={() => setAddMemberOpen(true)}>
                        <Outlined.Plus aria-hidden="true" className="mr-1 size-4" />
                        {t("system.addGroupMember")}
                    </Button>
                </div>
            </div>
            {membersLoading && members.length === 0 ? (
                <UserGroupMemberTable members={[]} loading />
            ) : (
                <UserGroupMemberTable
                    members={members}
                    loading={membersLoading}
                    onRemove={(member) => handleRemoveMember(selected, member)}
                />
            )}
            <ListPager
                current={memberPage}
                pageSize={PAGE_SIZE}
                total={memberTotal}
                disabled={membersLoading}
                onChange={(nextPage) => void loadMembers(selected.id, nextPage)}
            />
        </div>
    ) : (
        <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            {groups.length === 0 ? t("system.groupListEmpty") : t("system.selectGroup")}
        </div>
    )

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col">
            <SplitPane
                title={t("system.userGroupList")}
                actions={(
                    <SplitPaneCreateAction
                        label={t("system.createUserGroup")}
                        onClick={() => setCreateOpen(true)}
                    />
                )}
                content={content}
            >
                {treePane}
            </SplitPane>
            {createOpen && (
                <CreateUserGroupDialog
                    onCreated={(created) => {
                        setGroups((current) => [created, ...current])
                        setSelectedId(created.id)
                    }}
                    onClose={() => setCreateOpen(false)}
                />
            )}
            {addMemberOpen && selected && (
                <AddUserGroupMemberDialog
                    groupId={selected.id}
                    onAdded={() => {
                        setAddMemberOpen(false)
                        void loadMembers(selected.id, 1)
                        void loadData(page, keyword)
                    }}
                    onClose={() => setAddMemberOpen(false)}
                />
            )}
            {settingsOpen && selected && (
                <UserGroupSettingsDialog
                    group={selected}
                    onSaved={(updated) => {
                        setGroups((current) => current.map((ug) => (ug.id === updated.id ? updated : ug)))
                    }}
                    onDeleted={() => {
                        // 先把它从列表里去掉，选中项随即落到列表里的第一个，不会停在空白页。
                        setGroups((current) => current.filter((ug) => ug.id !== selected.id))
                        setSelectedId(null)
                        void loadData()
                    }}
                    onClose={() => setSettingsOpen(false)}
                />
            )}
        </div>
    )
}
