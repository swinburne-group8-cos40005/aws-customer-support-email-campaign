import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { Modal } from "@/components/ui/Modal"

function Harness({ closeDisabled = false }: { closeDisabled?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(true)} type="button">
        Open dialog
      </button>
      {open && (
        <Modal
          className="rounded-2xl bg-white p-5 shadow-xl"
          closeDisabled={closeDisabled}
          labelledBy="harness-title"
          onClose={() => setOpen(false)}
        >
          <h2 id="harness-title">Harness dialog</h2>
          <button type="button">First action</button>
          <button type="button">Last action</button>
        </Modal>
      )}
    </div>
  )
}

describe("Modal", () => {
  it("locks body scroll, focuses the panel and restores focus on close", async () => {
    const user = userEvent.setup()
    render(<Harness />)

    const trigger = screen.getByRole("button", { name: "Open dialog" })
    await user.click(trigger)

    const dialog = screen.getByRole("dialog", { name: "Harness dialog" })
    expect(dialog).toHaveFocus()
    expect(document.body.style.overflow).toBe("hidden")

    fireEvent.keyDown(document, { key: "Escape" })

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
    expect(document.body.style.overflow).toBe("")
    expect(trigger).toHaveFocus()
  })

  it("traps Tab at both ends of the dialog", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole("button", { name: "Open dialog" }))

    const first = screen.getByRole("button", { name: "First action" })
    const last = screen.getByRole("button", { name: "Last action" })

    last.focus()
    fireEvent.keyDown(document, { key: "Tab" })
    expect(first).toHaveFocus()

    first.focus()
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true })
    expect(last).toHaveFocus()
  })

  it("blocks Escape and backdrop dismissal while the request is running", async () => {
    const user = userEvent.setup()
    render(<Harness closeDisabled />)
    await user.click(screen.getByRole("button", { name: "Open dialog" }))

    fireEvent.keyDown(document, { key: "Escape" })
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    fireEvent.mouseDown(screen.getByRole("dialog").parentElement!)
    expect(screen.getByRole("dialog")).toBeInTheDocument()
  })

  it("closes on a backdrop click but not on a panel click", async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole("button", { name: "Open dialog" }))

    const dialog = screen.getByRole("dialog")
    fireEvent.mouseDown(dialog)
    expect(screen.getByRole("dialog")).toBeInTheDocument()

    fireEvent.mouseDown(dialog.parentElement!)
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    )
  })

  it("does not throw when no focusable child exists", async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()

    function TextOnly() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button onClick={() => setOpen(true)} type="button">
            Open
          </button>
          {open && (
            <Modal labelledBy="text-title" onClose={onClose}>
              <h2 id="text-title">Text only</h2>
            </Modal>
          )}
        </>
      )
    }

    render(<TextOnly />)
    await user.click(screen.getByRole("button", { name: "Open" }))
    expect(screen.getByRole("dialog")).toHaveFocus()

    fireEvent.keyDown(document, { key: "Escape" })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
