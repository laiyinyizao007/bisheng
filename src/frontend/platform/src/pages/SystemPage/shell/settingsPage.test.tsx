import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@/test/test-utils"
import { ConfigPageSaveBar } from "../config/ConfigPages"
import { PAGE_GROUPS } from "../config/pageGroups"
import { useSysConfigStore } from "../config/sysConfigStore"
import { PageSaveBar } from "./PageSaveBar"
import { SettingsSection } from "./SettingsSection"

describe("PageSaveBar", () => {
  it("renders nothing while the page has no unsaved edit", () => {
    const { container } = render(<PageSaveBar dirty={false} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("floats up with save and cancel once something is edited", () => {
    const onSave = vi.fn()
    const onCancel = vi.fn()
    render(<PageSaveBar dirty onSave={onSave} onCancel={onCancel} />)
    expect(screen.getByText("sysIa.pageSave.unsaved")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "save" }))
    fireEvent.click(screen.getByRole("button", { name: "cancel" }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it("stays up with the reason after a failed save, and blocks save on invalid input", () => {
    render(<PageSaveBar dirty saveDisabled error="boom" onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole("alert")).toHaveTextContent("boom")
    expect(screen.getByRole("button", { name: "save" })).toBeDisabled()
  })
})

describe("SettingsSection", () => {
  it("puts the title in one column and the controls in the other, with the explanation behind an info icon", () => {
    render(
      <SettingsSection headingId="h" title="Title" description="One sentence" badge={<span>marker</span>}>
        <input aria-label="field" />
      </SettingsSection>,
    )
    const section = screen.getByRole("region", { name: "Title" })
    expect(section.className).toContain("lg:grid-cols-[240px_minmax(0,640px)]")
    // no small print on the page: the sentence is only in the bubble
    expect(screen.queryByText("One sentence")).toBeNull()
    expect(screen.getByRole("button", { name: "sysIa.common.about" })).toBeInTheDocument()
    expect(screen.getByText("marker")).toBeInTheDocument()
    expect(screen.getByLabelText("field")).toBeInTheDocument()
  })

  it("shows no info icon when there is nothing to explain", () => {
    render(<SettingsSection title="Title"><span>x</span></SettingsSection>)
    expect(screen.queryByRole("button", { name: "sysIa.common.about" })).toBeNull()
  })
})

describe("ConfigPageSaveBar", () => {
  const firstPath = PAGE_GROUPS.login[0].fields[0].path
  const secondPath = PAGE_GROUPS.login[1].fields[0].path
  const saveGroups = vi.fn()
  const revert = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    saveGroups.mockResolvedValue(true)
    useSysConfigStore.setState({ draft: {}, status: {}, saving: false, saveGroups, revert } as never)
  })

  it("has no bar until a field on this page is edited, and ignores edits made on other pages", () => {
    useSysConfigStore.setState({ draft: { "dialog_tips": "x" } } as never)
    const { container } = render(<ConfigPageSaveBar pageKey="login" />)
    expect(container).toBeEmptyDOMElement()
  })

  it("saves everything edited on the page in one request", () => {
    useSysConfigStore.setState({ draft: { [firstPath]: 1, [secondPath]: true } } as never)
    render(<ConfigPageSaveBar pageKey="login" />)
    fireEvent.click(screen.getByRole("button", { name: "save" }))
    expect(saveGroups).toHaveBeenCalledTimes(1)
    const [groups] = saveGroups.mock.calls[0]
    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe("login")
    expect(groups[0].paths).toEqual(expect.arrayContaining([firstPath, secondPath]))
  })

  it("cancel rolls back every path of the page", () => {
    useSysConfigStore.setState({ draft: { [firstPath]: 1 } } as never)
    render(<ConfigPageSaveBar pageKey="login" />)
    fireEvent.click(screen.getByRole("button", { name: "cancel" }))
    expect(revert).toHaveBeenCalledTimes(1)
    expect(revert.mock.calls[0][0]).toEqual(expect.arrayContaining([firstPath, secondPath]))
  })

  it("keeps the bar up and shows the reason when the write fails", () => {
    useSysConfigStore.setState({ draft: { [firstPath]: 1 }, status: { login: { kind: "error", message: "denied" } } } as never)
    render(<ConfigPageSaveBar pageKey="login" />)
    expect(screen.getByRole("alert")).toHaveTextContent("denied")
  })
})
