import { Popover, PopoverContent, PopoverTrigger } from '@/components/bs-ui/popover'
import { Button, Checkbox } from '@bisheng/ui'
import { Outlined } from 'bisheng-icons'
import type { Dispatch, ReactElement, ReactNode, SetStateAction } from 'react'

export interface CheckboxFilterOption<V extends string | number> {
    value: V
    label: ReactNode
}

interface CheckboxFilterPopoverProps<V extends string | number> {
    open: boolean
    onOpenChange: (open: boolean) => void
    options: CheckboxFilterOption<V>[]
    /** Applied selection: what the page is filtering by right now. */
    selected: V[]
    /** Pending selection inside the popover; only `onApply` commits it. */
    draft: V[]
    onDraftChange: Dispatch<SetStateAction<V[]>>
    onApply: () => void
    onReset: () => void
    resetLabel: ReactNode
    confirmLabel: ReactNode
    /** Trigger element; defaults to a filter icon button that turns colored when something is applied. */
    trigger?: ReactElement
    triggerLabel?: string
}

/**
 * The shared "filter by checkboxes" popover: a list of checkboxes with reset and confirm.
 * Changes stay in the draft until confirm, so a half-made selection never reaches the page.
 */
export function CheckboxFilterPopover<V extends string | number>({
    open,
    onOpenChange,
    options,
    selected,
    draft,
    onDraftChange,
    onApply,
    onReset,
    resetLabel,
    confirmLabel,
    trigger,
    triggerLabel,
}: CheckboxFilterPopoverProps<V>) {
    return <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>
            {trigger ?? <Button variant="ghost" size="small" iconOnly aria-label={triggerLabel} color={selected.length ? 'primary' : 'default'}>
                <Outlined.Filter />
            </Button>}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto min-w-[200px] p-2">
            <div className="flex flex-col gap-1">{options.map(option => <Checkbox key={String(option.value)} checked={draft.includes(option.value)}
                label={option.label}
                onCheckedChange={() => onDraftChange(previous => previous.includes(option.value)
                    ? previous.filter(item => item !== option.value) : [...previous, option.value])} />)}</div>
            <div className="mt-2 flex justify-around gap-2 border-t border-border-base pt-2">
                <Button variant="ghost" size="small" disabled={!draft.length} onClick={event => { event.stopPropagation(); onReset() }}>{resetLabel}</Button>
                <Button size="small" onClick={event => { event.stopPropagation(); onApply() }}>{confirmLabel}</Button>
            </div>
        </PopoverContent>
    </Popover>
}
