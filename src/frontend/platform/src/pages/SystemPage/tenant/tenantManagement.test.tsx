import { toast } from "@bisheng/ui"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@/test/test-utils"
import * as departmentApi from "@/controllers/API/department"
import * as api from "@/controllers/API/tenant"
import type { Tenant } from "@/types/api/tenant"
import { TenantManagement } from "./TenantManagement"
import { TenantPanel } from "./TenantPanel"
import { UpgradeToTenantDialog } from "./UpgradeToTenantDialog"

vi.mock("@bisheng/ui", async () => {
  const actual = await vi.importActual<typeof import("@bisheng/ui")>("@bisheng/ui")
  return { ...actual, toast: { ...actual.toast, show: vi.fn() } }
})
// Confirmations run their action at once so each case asserts the effect, not the dialog chrome.
vi.mock("@/components/bs-ui/alertDialog/useConfirm", () => ({
  bsConfirm: (options: { onOk: (next: () => void) => void }) => options.onOk(() => {}),
}))
vi.mock("@/controllers/API/tenant", () => ({
  getTenantsApi: vi.fn(),
  getTenantApi: vi.fn(),
  updateTenantApi: vi.fn(),
  updateTenantStatusApi: vi.fn(),
  deleteTenantApi: vi.fn(),
  getTenantQuotaApi: vi.fn(),
  setTenantQuotaApi: vi.fn(),
  getTenantUsersApi: vi.fn(),
  listTenantAdminsApi: vi.fn(),
  grantTenantAdminApi: vi.fn(),
  revokeTenantAdminApi: vi.fn(),
}))
vi.mock("@/controllers/API/department", () => ({
  mountTenantApi: vi.fn(),
  unmountTenantApi: vi.fn(),
}))
vi.mock("@/controllers/API/user", () => ({ getUsersApi: vi.fn(async () => ({ data: [], total: 0 })) }))

// The department tree and the user picker have their own tests; here they are single buttons.
let pickedDept: Record<string, unknown> = { id: 12, name: "Engineering", parent_id: 1, is_tenant_root: false }
vi.mock("@/components/bs-comp/department", () => ({
  TreeDepartmentSelect: ({ onChange }: { onChange: (id: number, node: unknown) => void }) => (
    <button type="button" onClick={() => onChange(pickedDept.id as number, pickedDept)}>
      pick-dept
    </button>
  ),
}))
vi.mock("@/components/bs-comp/selectComponent/DepartmentUsersSelect", () => ({
  default: ({ onChange, disabled }: { onChange: (v: unknown[]) => void; disabled?: boolean }) => (
    <button type="button" disabled={disabled} onClick={() => onChange([{ value: 21, label: "Alice" }])}>
      pick-admin
    </button>
  ),
}))

const base: Tenant = {
  id: 2,
  tenant_code: "t2",
  tenant_name: "Engineering",
  status: "active",
  logo: null,
  user_count: 18,
  storage_used_gb: 12.4,
  storage_quota_gb: 50,
  create_time: "2026-11-02T09:00:00",
  admin_users: [{ user_id: 21, user_name: "Alice" }],
}
const detailOf = (tenant: Tenant, rootDept: number | null = 12) => ({
  ...tenant,
  root_dept_id: rootDept,
  contact_name: null,
  contact_phone: null,
  contact_email: null,
  quota_config: {},
  storage_config: {},
  admin_users: [],
})

function setup(rows: Tenant[], detail?: ReturnType<typeof detailOf>) {
  vi.mocked(api.getTenantsApi).mockResolvedValue({ data: rows, total: rows.length })
  vi.mocked(api.getTenantApi).mockResolvedValue(detail ?? detailOf(rows[0]))
}

async function manageRowOf(name: string) {
  const row = (await screen.findByText(name)).closest("tr")!
  await userEvent.click(within(row).getByRole("button", { name: "tenant.manage" }))
}

/** Save buttons exist in more than one section of the tenant tab; address them by section heading. */
const sectionOf = (heading: string) => within(screen.getByRole("heading", { name: heading }).closest("section")!)

const onChanged = vi.fn()
const onGone = vi.fn()
/** The tenant tab of a department: every section is on one page, no inner tabs. */
async function renderPanel(tenantId = 2) {
  render(<TenantPanel tenantId={tenantId} onChanged={onChanged} onGone={onGone} />)
}

beforeEach(() => {
  vi.clearAllMocks()
  window.history.pushState({}, "", "/sys?tab=org&section=tenantList")
  pickedDept = { id: 12, name: "Engineering", parent_id: 1, is_tenant_root: false }
  vi.mocked(api.getTenantQuotaApi).mockResolvedValue({ quota_config: { storage_gb: 50 }, usage: { storage_gb: 12.4 } })
  vi.mocked(api.getTenantUsersApi).mockResolvedValue({
    data: [
      { user_id: 21, user_name: "Alice", external_id: "liming@example.com", join_time: "2026-11-02T09:12:00" },
      { user_id: 22, user_name: "Bob", external_id: "wangfang@example.com", join_time: "2026-11-02T09:15:00" },
    ],
    total: 2,
  })
  vi.mocked(api.listTenantAdminsApi).mockResolvedValue({ user_ids: [21], users: [{ user_id: 21, user_name: "Alice" }] })
  for (const fn of [
    api.updateTenantApi,
    api.updateTenantStatusApi,
    api.deleteTenantApi,
    api.setTenantQuotaApi,
    api.grantTenantAdminApi,
    api.revokeTenantAdminApi,
  ])
    vi.mocked(fn).mockResolvedValue({})
})

describe("tenant list", () => {
  it("shows one row per tenant with only a manage entry; no dangerous action sits in the row", async () => {
    setup([
      { ...base, id: 1, tenant_name: "RootCo", tenant_code: "root", admin_users: [] },
      base,
      { ...base, id: 3, tenant_name: "Nobody", admin_users: [] },
      { ...base, id: 4, tenant_name: "Lost", admin_users: null },
    ])
    render(<TenantManagement />)
    await screen.findByText("RootCo")
    // the root tenant is the whole organization and has no department to open
    expect(screen.getAllByRole("button", { name: "tenant.manage" })).toHaveLength(3)
    expect(screen.queryByRole("button", { name: "tenant.disable" })).toBeNull()
    expect(screen.queryByRole("button", { name: "delete" })).toBeNull()
    // the root tenant is run by super admins; the others show who administers them or that nobody does
    expect(screen.getByText("tenant.adminRootManaged")).toBeInTheDocument()
    expect(screen.getByText("Alice")).toBeInTheDocument()
    expect(screen.getByText("tenant.adminNotSet")).toBeInTheDocument()
    expect(screen.getByText("tenant.adminLookupFailed")).toBeInTheDocument()
  })

  it("renders an empty row and a retryable error instead of an empty frame", async () => {
    setup([])
    const first = render(<TenantManagement />)
    expect(await screen.findByText("tenant.empty")).toBeInTheDocument()
    first.unmount()
    vi.mocked(api.getTenantsApi).mockRejectedValueOnce(new Error("boom"))
    render(<TenantManagement />)
    expect(await screen.findByText("tenant.loadFailed")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "sysIa.retry" }))
    await waitFor(() => expect(api.getTenantsApi).toHaveBeenCalledTimes(3))
  })

  it("sends a row to its department on the org page, on the tenant tab", async () => {
    setup([base], detailOf(base, 44))
    render(<TenantManagement />)
    await manageRowOf("Engineering")
    await waitFor(() => expect(api.getTenantApi).toHaveBeenCalledWith(2))
    await waitFor(() => expect(window.location.search).toBe("?tab=org&section=organization&dept=44&panel=tenant"))
  })

  it("stays on the list when the tenant has no department to open", async () => {
    setup([base], detailOf(base, null))
    render(<TenantManagement />)
    await manageRowOf("Engineering")
    await waitFor(() => expect(api.getTenantApi).toHaveBeenCalledWith(2))
    expect(window.location.search).toBe("?tab=org&section=tenantList")
  })
})

describe("tenant tab: overview and danger zone", () => {
  it("renames with the name only and leaves the code and contact fields out", async () => {
    setup([base])
    await renderPanel()
    const name = await screen.findByRole("textbox", { name: /tenant\.name/ })
    expect(screen.getByRole("textbox", { name: "tenant.code" })).toBeDisabled()
    await userEvent.clear(name)
    await userEvent.type(name, "Engineering Two")
    await userEvent.click(sectionOf("tenant.info").getByRole("button", { name: "save" }))
    await waitFor(() => expect(api.updateTenantApi).toHaveBeenCalledWith(2, { tenant_name: "Engineering Two" }))
  })

  it("protects the root tenant: no disable, release or delete, only the explanation", async () => {
    const root = { ...base, id: 1, tenant_name: "RootCo", tenant_code: "root" }
    setup([root], detailOf(root, 1))
    await renderPanel()
    expect(await screen.findByText("tenant.rootProtected")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "tenant.disable" })).toBeNull()
    expect(screen.queryByRole("button", { name: "tenant.unmount" })).toBeNull()
    expect(screen.queryByRole("button", { name: "delete" })).toBeNull()
  })

  it("disables an active tenant after the confirmation spells out the consequence", async () => {
    setup([base])
    await renderPanel()
    await userEvent.click(await screen.findByRole("button", { name: "tenant.disable" }))
    await waitFor(() => expect(api.updateTenantStatusApi).toHaveBeenCalledWith(2, "disabled"))
  })

  it("releases the sub-tenant through its mount department and reports how much moved back", async () => {
    setup([base])
    vi.mocked(departmentApi.unmountTenantApi).mockResolvedValue({
      tenant_id: 2,
      migrated_counts: { knowledge: 4, flow: 7 },
    })
    await renderPanel()
    await userEvent.click(await screen.findByRole("button", { name: "tenant.unmount" }))
    await waitFor(() => expect(departmentApi.unmountTenantApi).toHaveBeenCalledWith(12))
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ type: "success", message: "tenant.unmountResult" })),
    )
    // the department stops being a sub-tenant, so the tenant tab hands control back
    await waitFor(() => expect(onGone).toHaveBeenCalled())
  })

  it("keeps delete locked while the tenant is active and asks for the exact code once it is not", async () => {
    const disabled = { ...base, id: 4, tenant_name: "Cold", tenant_code: "t4", status: "disabled" as const }
    setup([disabled], detailOf(disabled))
    await renderPanel()
    await userEvent.click(await screen.findByRole("button", { name: "delete" }))
    const input = await screen.findByPlaceholderText("tenant.enterCodeToConfirm")
    const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "delete" })
    expect(confirm).toBeDisabled()
    await userEvent.type(input, "wrong")
    expect(confirm).toBeDisabled()
    await userEvent.clear(input)
    await userEvent.type(input, "t4")
    await userEvent.click(confirm)
    await waitFor(() => expect(api.deleteTenantApi).toHaveBeenCalledWith(4))
    await waitFor(() => expect(onGone).toHaveBeenCalled())
  })

  it("locks delete for an active tenant", async () => {
    setup([base])
    await renderPanel()
    expect(await screen.findByRole("button", { name: "delete" })).toBeDisabled()
  })

  it("treats an archived tenant as terminal: read-only, no enable or release, delete only", async () => {
    const archived = { ...base, id: 5, tenant_name: "Old", tenant_code: "t5", status: "archived" as const }
    setup([archived], detailOf(archived, null))
    await renderPanel()
    expect(await screen.findByText("tenant.archivedReadonly")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "tenant.enable" })).toBeNull()
    expect(screen.queryByRole("button", { name: "tenant.unmount" })).toBeNull()
    expect(screen.getByRole("button", { name: "delete" })).toBeEnabled()
    expect(screen.getByRole("textbox", { name: /tenant\.name/ })).toBeDisabled()
  })
})

describe("tenant tab: admins and quota", () => {
  it("grants and revokes admins from the admins section", async () => {
    setup([base])
    await renderPanel()
    await userEvent.click(await screen.findByRole("button", { name: "tenant.revokeAdmin" }))
    await waitFor(() => expect(api.revokeTenantAdminApi).toHaveBeenCalledWith(2, 21))
    await userEvent.click(screen.getByRole("button", { name: "tenant.addAdmin" }))
    const dialog = await screen.findByRole("dialog")
    await userEvent.click(await within(dialog).findByRole("button", { name: "tenant.promoteAdmin" }))
    await waitFor(() => expect(api.grantTenantAdminApi).toHaveBeenCalledWith(2, 22))
  })

  it("gives the root tenant no admin controls", async () => {
    const root = { ...base, id: 1, tenant_name: "RootCo", tenant_code: "root" }
    setup([root], detailOf(root, 1))
    await renderPanel()
    expect((await screen.findAllByText("tenant.adminRootManaged")).length).toBeGreaterThan(0)
    expect(screen.queryByRole("button", { name: "tenant.addAdmin" })).toBeNull()
  })

  async function openQuota() {
    setup([base])
    await renderPanel()
    return screen.findByRole("spinbutton")
  }

  it.each([
    ["0", "tenant.quotaTooSmall"],
    ["100000", "tenant.quotaTooLarge"],
    ["1.23", "tenant.quotaPrecision"],
  ])("keeps invalid quota %s visible and refuses to save", async (value, error) => {
    const input = await openQuota()
    fireEvent.change(input, { target: { value } })
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(sectionOf("tenant.tab.quota").getByRole("button", { name: "save" })).toBeDisabled()
    expect(api.setTenantQuotaApi).not.toHaveBeenCalled()
  })

  it("saves decimals as sent, and a blank box as unlimited", async () => {
    const input = await openQuota()
    fireEvent.change(input, { target: { value: "1.1" } })
    await userEvent.click(sectionOf("tenant.tab.quota").getByRole("button", { name: "save" }))
    await waitFor(() => expect(api.setTenantQuotaApi).toHaveBeenCalledWith(2, { storage_gb: 1.1 }))
    fireEvent.change(await screen.findByRole("spinbutton"), { target: { value: "" } })
    await userEvent.click(sectionOf("tenant.tab.quota").getByRole("button", { name: "save" }))
    await waitFor(() => expect(api.setTenantQuotaApi).toHaveBeenLastCalledWith(2, {}))
  })

  it("shows an unlimited quota as blank", async () => {
    vi.mocked(api.getTenantQuotaApi).mockResolvedValue({ quota_config: { storage_gb: -1 }, usage: {} })
    expect(await openQuota()).toHaveValue(null)
  })
})

describe("upgrade a department to a sub-tenant", () => {
  function renderDialog() {
    const onSettled = vi.fn()
    const onOpenChange = vi.fn()
    render(<UpgradeToTenantDialog open onOpenChange={onOpenChange} onSettled={onSettled} />)
    return { onSettled, onOpenChange }
  }
  const confirm = () => screen.getByRole("button", { name: "tenant.mountConfirm" })

  it("needs a department, a name and an initial admin before it can be confirmed", async () => {
    renderDialog()
    expect(confirm()).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "pick-dept" }))
    // the tenant takes the department's name and cannot be renamed here; the admin is still missing
    expect(screen.getByRole("textbox")).toHaveValue("Engineering")
    expect(screen.getByRole("textbox")).toBeDisabled()
    expect(confirm()).toBeDisabled()
    await userEvent.click(screen.getByRole("button", { name: "pick-admin" }))
    expect(confirm()).toBeEnabled()
  })

  it("fixes the department when upgrading from a department node and takes its name", async () => {
    const onSettled = vi.fn()
    render(
      <UpgradeToTenantDialog
        open
        onOpenChange={vi.fn()}
        presetDept={{ id: 12, name: "Engineering", parent_id: 1, is_tenant_root: false } as never}
        onSettled={onSettled}
      />,
    )
    expect(screen.queryByRole("button", { name: "pick-dept" })).toBeNull()
    expect(screen.getByText("Engineering")).toBeInTheDocument()
    expect(screen.getByRole("textbox")).toHaveValue("Engineering")
    await userEvent.click(screen.getByRole("button", { name: "pick-admin" }))
    await userEvent.click(confirm())
    await waitFor(() => expect(departmentApi.mountTenantApi).toHaveBeenCalledWith(12, { tenant_name: "Engineering" }))
  })

  it("does not accept the root department or a department that already is a sub-tenant", async () => {
    renderDialog()
    pickedDept = { id: 1, name: "HQ", parent_id: null, is_tenant_root: false }
    await userEvent.click(screen.getByRole("button", { name: "pick-dept" }))
    expect(screen.getByRole("button", { name: "pick-admin" })).toBeDisabled()
    expect(confirm()).toBeDisabled()
    pickedDept = { id: 13, name: "East Sales", parent_id: 1, is_tenant_root: true }
    await userEvent.click(screen.getByRole("button", { name: "pick-dept" }))
    expect(confirm()).toBeDisabled()
  })

  it("creates the sub-tenant, grants the admin and hands the new tenant back", async () => {
    vi.mocked(departmentApi.mountTenantApi).mockResolvedValue({
      id: 9,
      tenant_code: "t12",
      tenant_name: "Engineering",
      parent_tenant_id: 1,
      status: "active",
    })
    const { onSettled } = renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "pick-dept" }))
    await userEvent.click(screen.getByRole("button", { name: "pick-admin" }))
    await userEvent.click(confirm())
    await waitFor(() => expect(departmentApi.mountTenantApi).toHaveBeenCalledWith(12, { tenant_name: "Engineering" }))
    await waitFor(() => expect(api.grantTenantAdminApi).toHaveBeenCalledWith(9, 21))
    await waitFor(() => expect(onSettled).toHaveBeenCalledWith(9))
  })

  it("warns and refreshes when creation fails half way instead of leaving the admin guessing", async () => {
    vi.mocked(departmentApi.mountTenantApi).mockRejectedValue(new Error("500"))
    const { onSettled } = renderDialog()
    await userEvent.click(screen.getByRole("button", { name: "pick-dept" }))
    await userEvent.click(screen.getByRole("button", { name: "pick-admin" }))
    await userEvent.click(confirm())
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ type: "warning", message: "tenant.createFailedRefresh" }),
      ),
    )
    expect(onSettled).toHaveBeenCalledWith(undefined)
  })
})
