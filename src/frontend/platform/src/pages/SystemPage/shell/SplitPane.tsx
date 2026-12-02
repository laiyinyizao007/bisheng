import { Button, Tooltip } from "@bisheng/ui"
import { Outlined } from "bisheng-icons"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { HintTip } from "./HintTip"

interface Props {
  /** Pane title, rendered as the section heading. */
  title: string
  /** Icon buttons on the right of the title (new, filters). */
  actions?: ReactNode
  /** Explanatory copy behind an info icon in the pane header. */
  hint?: ReactNode
  /** Search box or other control between the title and the list. */
  search?: ReactNode
  /** The list or tree. */
  children: ReactNode
  /** Right pane. */
  content: ReactNode
  defaultWidth?: number
}

interface CreateActionProps {
  label: string
  onClick: (trigger: HTMLButtonElement) => void
}

/** The "new" button of a pane header: icon-only with a tooltip, same as the department tree. */
export function SplitPaneCreateAction({ label, onClick }: CreateActionProps) {
  return (
    <Tooltip content={label}>
      <Button
        type="button"
        size="small"
        color="primary"
        variant="text"
        iconOnly
        icon={<Outlined.Plus aria-hidden />}
        aria-label={label}
        onClick={(event) => onClick(event.currentTarget)}
      />
    </Tooltip>
  )
}

/**
 * Master-detail page: a borderless left pane with a divider, resizable by dragging it,
 * and the detail on the right. The only expression of this shape in the system module.
 */
export function SplitPane({ title, actions, hint, search, children, content, defaultWidth = 260 }: Props) {
  const [width, setWidth] = useState(defaultWidth)
  const resizing = useRef(false)
  const container = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const handleMove = (event: MouseEvent) => {
      if (!resizing.current || !container.current) return
      const rect = container.current.getBoundingClientRect()
      setWidth(Math.max(240, Math.min(Math.min(520, Math.max(240, rect.width - 360)), event.clientX - rect.left)))
    }
    const handleStop = () => {
      resizing.current = false
      document.body.style.cursor = ""
      document.body.style.userSelect = ""
    }
    window.addEventListener("mousemove", handleMove)
    window.addEventListener("mouseup", handleStop)
    return () => {
      window.removeEventListener("mousemove", handleMove)
      window.removeEventListener("mouseup", handleStop)
      handleStop()
    }
  }, [])

  return (
    <div ref={container} className="flex h-full min-h-0 overflow-hidden">
      <div className="flex min-h-0 min-w-[240px] shrink-0 flex-col border-r pr-4 pt-4" style={{ width }}>
        {/* The pane is a fixed width and English labels run long: let the controls wrap as one group. */}
        <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="shrink-0 font-semibold">{title}</h2>
          {(actions || hint) && (
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {hint && <HintTip content={hint} />}
              {actions}
            </div>
          )}
        </div>
        {search}
        {children}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        className="w-1 shrink-0 cursor-col-resize hover:bg-border"
        onMouseDown={() => {
          resizing.current = true
          document.body.style.cursor = "col-resize"
          document.body.style.userSelect = "none"
        }}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-2 pl-4 pt-4">{content}</div>
    </div>
  )
}
