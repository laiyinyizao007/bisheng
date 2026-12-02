// @ts-strict-ignore
import { Button, toast } from '@bisheng/ui';
import { EmptyRow, ListPager, LoadFailedAlert, LoadingRow, PageToolbar } from "../shell";
import { Tag } from "@bisheng/ui";
import { Outlined } from "bisheng-icons";
import { useTranslation } from "react-i18next";




import { bsConfirm } from "@/components/bs-ui/alertDialog/useConfirm";
import {
ColumnResizeHandle,
useResizableColumns,
type ResizableColumnDef,
} from "@/components/bs-ui/table/useResizableColumns";

import { cname } from "@/components/bs-ui/utils";
import { userContext } from "@/contexts/userContext";
import { deleteUserGroupV2,listUserGroupsV2,UserGroupV2 } from "@/controllers/API/userGroups";
import { showApiError } from "@/controllers/request";
import { useContext,useEffect,useMemo,useRef,useState } from "react";
import {
Table,
TableBody,
TableCell,
TableHead,
TableHeader,
TableRow
} from "../../../components/bs-ui/table";
import EditUserGroup from "./EditUserGroup";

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

export default function UserGroups() {
    const { t } = useTranslation()
    const { user } = useContext(userContext)
    const [userGroups, setUserGroups] = useState<UserGroupV2[]>([])
    const [total, setTotal] = useState(0)
    const [page, setPage] = useState(1)
    const [keyword, setKeyword] = useState("")
    const [loading, setLoading] = useState(false)
    /** Load failure: an in-page alert with a retry action, not a toast that disappears */
    const [loadFailed, setLoadFailed] = useState(false)
    const [userGroup, setUserGroup] = useState<UserGroupV2 | Record<string, never> | null>(null)
    const tempRef = useRef<UserGroupV2[]>([])

    const PAGE_SIZE = 20

    const loadData = async (nextPage = page, nextKeyword = keyword) => {
        setLoading(true)
        try {
            const res = await listUserGroupsV2({
                page: nextPage,
                limit: PAGE_SIZE,
                keyword: nextKeyword || undefined,
            })
            const records = res?.data ?? []
            setUserGroups(records)
            tempRef.current = records
            setTotal(res?.total ?? records.length)
            setPage(nextPage)
            setLoadFailed(false)
        } catch (error) {
            showApiError(error)
            setLoadFailed(true)
        } finally {
            setLoading(false)
        }
    }

    const handleSearch = (word: string) => {
        setKeyword(word)
        void loadData(1, word)
    }
    const handleDelete = (ug: UserGroupV2) => {
        bsConfirm({
            title: t("prompt"),
            desc: t('system.deleteGroup', { name: ug.group_name }),
            okTxt: t('delete'),
            onOk: async (next) => {
                    await deleteUserGroupV2(ug.id).then(() => loadData())
                    toast.show({ type: "success", message: String(t("deleteSuccess") ?? '') })
                    next()
            },
        })
    }

    const checkSameName = (name: string) => {
        return (userGroups.find(ug =>
            ug.group_name === name && ug.id !== (userGroup as UserGroupV2)?.id))
    }
    const handleChange = async (flag: boolean) => {
        if (flag) {
            await loadData()
        }
        setUserGroup(null)
    }

    useEffect(() => {
        void loadData()
    }, [])

    const groupTableCols = useMemo((): ResizableColumnDef[] => {
        return [
            { defaultWidth: 200, minWidth: 140 },
            { defaultWidth: 220, minWidth: 120 },
            { defaultWidth: 160, minWidth: 130 },
            { defaultWidth: 120, minWidth: 88 },
            { defaultWidth: 150, minWidth: 110 },
        ]
    }, [])
    const ugRc = useResizableColumns(groupTableCols)
    const ugLast = groupTableCols.length - 1

    if (userGroup !== null) return <EditUserGroup
        key={(userGroup as UserGroupV2).id ?? 'new'}
        data={userGroup}
        onBeforeChange={checkSameName}
        onChange={handleChange}
    />

    const displayCreator = (ug: UserGroupV2) => {
        const name = ug.create_user_name?.trim()
        if (name) return name
        const fromList = ug.group_admins?.map((a) => a.user_name).filter(Boolean).join(", ")
        if (fromList) return fromList
        return ug.create_user != null ? String(ug.create_user) : "—"
    }

    return <div>
        <div>
            <PageToolbar
                search={{ placeholder: t('system.groupName'), onChange: handleSearch }}
                actions={(
                    <Button disabled={loading} onClick={() => setUserGroup({})}>
                        <Outlined.Plus className="mr-1 size-4" />
                        {t('create')}
                    </Button>
                )}
            />
            {loadFailed && <LoadFailedAlert onRetry={() => void loadData()} />}
            <div>
                <Table
                    noScroll
                    className="!w-auto min-w-full"
                    style={{ tableLayout: "fixed", width: ugRc.totalWidth }}
                >
                    <TableHeader>
                        <TableRow>
                            <TableHead {...ugRc.getThProps(0)}>
                                {t('system.groupName')}
                                <ColumnResizeHandle columnIndex={0} lastColumn={0 === ugLast} startResize={ugRc.startResize} />
                            </TableHead>
                            <TableHead {...ugRc.getThProps(1)}>
                                {t('system.groupCreator')}
                                <ColumnResizeHandle columnIndex={1} lastColumn={1 === ugLast} startResize={ugRc.startResize} />
                            </TableHead>
                            <TableHead {...ugRc.getThProps(2)}>
                                {t('system.changeTime')}
                                <ColumnResizeHandle
                                    columnIndex={2}
                                    lastColumn={2 === ugLast}
                                    startResize={ugRc.startResize}
                                />
                            </TableHead>
                            <TableHead {...ugRc.getThProps(3)}>
                                {t('system.groupVisibility')}
                                <ColumnResizeHandle
                                    columnIndex={3}
                                    lastColumn={3 === ugLast}
                                    startResize={ugRc.startResize}
                                />
                            </TableHead>
                            <TableHead
                                style={ugRc.getThProps(4).style}
                                className={cname(ugRc.getThProps(4).className, "text-right")}
                            >
                                {t('operations')}
                            </TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {userGroups.map((ug) => (
                            <TableRow key={ug.id}>
                                <TableCell {...ugRc.getTdProps(0)} className="font-medium">{ug.group_name}</TableCell>
                                <TableCell {...ugRc.getTdProps(1)} className="break-all">{displayCreator(ug)}</TableCell>
                                <TableCell {...ugRc.getTdProps(2)}>
                                    {(ug.update_time || "").replace("T", " ")}
                                </TableCell>
                                <TableCell {...ugRc.getTdProps(3)}>
                                    <Tag size="small" color="default">
                                        {ug.visibility === 'private' ? t('system.visibilityPrivate') : t('system.visibilityPublic')}
                                    </Tag>
                                </TableCell>
                                <TableCell
                                    {...ugRc.getTdProps(4)}
                                    className="whitespace-nowrap text-right"
                                >
                                    <div className="flex justify-end gap-2">
                                        <Button size="small" variant="link" disabled={loading || !canEditUserGroup(user, ug)} onClick={() => setUserGroup({ ...ug })}>{t('edit')}</Button>
                                        <Button size="small" variant="link" color="danger" disabled={loading || !canDeleteUserGroup(user, ug)} onClick={() => handleDelete(ug)}>{t('delete')}</Button>
                                    </div>
                                </TableCell>
                            </TableRow>
                        ))}
                        {loading && !userGroups.length && <LoadingRow colSpan={5} />}
                        {!loading && !userGroups.length && <EmptyRow colSpan={5} />}
                    </TableBody>
                </Table>
            </div>
        </div>
        <ListPager current={page} pageSize={PAGE_SIZE} total={total} disabled={loading} onChange={(nextPage) => { if (!loading) void loadData(nextPage) }} />
    </div>
}
