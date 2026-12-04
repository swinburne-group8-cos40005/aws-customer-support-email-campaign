import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { Sidebar } from "@/components/layout/Sidebar"
import type { WorkspaceSettings } from "@/types"

vi.mock("@/lib/auth", () => ({
  getSessionUser: () => ({ email: "qa@example.com", sub: "user-1" }),
}))

const workspaceSettings: WorkspaceSettings = {
  fullName: "QA User",
  email: "qa@example.com",
  workspaceName: "QA Workspace",
  timezone: "Asia/Ho_Chi_Minh",
  senderName: "QA Team",
  replyTo: "qa@example.com",
  campaignUpdates: true,
  weeklyDigest: false,
  audienceAlerts: true,
}

function Harness({
  open,
  onClose = vi.fn(),
}: {
  open: boolean
  onClose?: () => void
}) {
  return (
    <>
      <button type="button">Open menu</button>
      <Sidebar
        mobileOpen={open}
        onCloseMobile={onClose}
        onLogout={vi.fn()}
        onViewChange={vi.fn()}
        view="overview"
        workspaceSettings={workspaceSettings}
      />
    </>
  )
}

beforeEach(() => {
  document.body.style.overflow = ""
})

describe("Sidebar mobile drawer", () => {
  it("locks scroll, focuses the drawer, and restores focus on close", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const view = render(<Harness onClose={onClose} open={false} />)
    const trigger = screen.getByRole("button", { name: "Open menu" })
    trigger.focus()

    view.rerender(<Harness onClose={onClose} open />)

    const dialog = screen.getByRole("dialog", { name: "Navigation" })
    expect(
      within(dialog).getByRole("button", { name: "Close navigation menu" }),
    ).toHaveFocus()
    expect(document.body.style.overflow).toBe("hidden")

    await user.keyboard("{Escape}")
    expect(onClose).toHaveBeenCalledTimes(1)

    view.rerender(<Harness onClose={onClose} open={false} />)
    expect(document.body.style.overflow).toBe("")
    expect(trigger).toHaveFocus()
  })

  it("keeps Tab focus inside the open drawer", async () => {
    const user = userEvent.setup()
    const view = render(<Harness open={false} />)

    view.rerender(<Harness open />)

    const dialog = screen.getByRole("dialog", { name: "Navigation" })
    const close = within(dialog).getByRole("button", {
      name: "Close navigation menu",
    })
    const signOut = within(dialog).getByRole("button", { name: "Sign out" })

    expect(close).toHaveFocus()

    await user.tab({ shift: true })
    expect(signOut).toHaveFocus()

    await user.tab()
    expect(close).toHaveFocus()
  })
})
