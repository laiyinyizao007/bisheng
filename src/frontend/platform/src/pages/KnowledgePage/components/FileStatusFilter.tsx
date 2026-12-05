import { CheckboxFilterPopover } from '@/components/bs-comp/checkboxFilter/CheckboxFilterPopover'
import { Tag } from '@bisheng/ui'
import type { Dispatch, ReactElement, SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { FILE_STATUSES } from './KnowledgeFileStatus'

interface FileStatusFilterProps {
    open: boolean
    onOpenChange: (open: boolean) => void
    selected: number[]
    draft: number[]
    onDraftChange: Dispatch<SetStateAction<number[]>>
    onApply: () => void
    onReset: () => void
    trigger?: ReactElement
}

const STATUS_VALUES = [2, 1, 3, 6, 7]

export function FileStatusFilter({ open, onOpenChange, selected, draft, onDraftChange, onApply, onReset, trigger }: FileStatusFilterProps) {
    const { t } = useTranslation('knowledge')
    return <CheckboxFilterPopover
        open={open}
        onOpenChange={onOpenChange}
        options={STATUS_VALUES.map(value => ({
            value,
            label: <Tag size="small" dot color={FILE_STATUSES[value].color}>{t(FILE_STATUSES[value].labelKey)}</Tag>,
        }))}
        selected={selected}
        draft={draft}
        onDraftChange={onDraftChange}
        onApply={onApply}
        onReset={onReset}
        resetLabel={t('reset')}
        confirmLabel={t('confirm')}
        trigger={trigger}
        triggerLabel={t('status')}
    />
}
