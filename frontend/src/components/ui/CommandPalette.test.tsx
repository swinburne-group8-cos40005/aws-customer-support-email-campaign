import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { CommandPalette } from "@/components/ui/CommandPalette"

function renderPalette(overrides: { view?: "overview" | "customers" } = {}) {
  const onNavigate = vi.fn()
  const onClose = vi.fn()

  render(
    <CommandPalette
      onClose={onClose}
      onNavigate={onNavigate}
      open
      view={overrides.view ?? "overview"}
    />,
  )

  return { onNavigate, onClose }
}

describe("CommandPalette", () => {
  it("focuses the search field and lists every page", () => {
    renderPalette()

    expect(
      screen.getByRole("dialog", { name: "Command palette" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Search pages" })).toHaveFocus()
    expect(screen.getByRole("option", { name: "Customers" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "Settings" })).toBeInTheDocument()
  })

  it("filters by label and synonym", async () => {
    const user = userEvent.setup()
    renderPalette()

    await user.type(screen.getByRole("combobox"), "people")

    expect(screen.getByRole("option", { name: "Customers" })).toBeInTheDocument()
    expect(
      screen.queryByRole("option", { name: "Templates" }),
    ).not.toBeInTheDocument()
  })

  it("opens the active result with Enter", async () => {
    const user = userEvent.setup()
    const { onNavigate, onClose } = renderPalette()

    await user.type(screen.getByRole("combobox"), "cust")
    await user.keyboard("{Enter}")

    expect(onNavigate).toHaveBeenCalledWith("customers")
    expect(onClose).toHaveBeenCalled()
  })

  it("moves the selection with the arrow keys", async () => {
    const user = userEvent.setup()
    const { onNavigate } = renderPalette()

    await user.keyboard("{ArrowDown}{Enter}")

    expect(onNavigate).toHaveBeenCalledWith("campaign")
  })

  it("shows a no-results message and ignores Enter", async () => {
    const user = userEvent.setup()
    const { onNavigate } = renderPalette()

    await user.type(screen.getByRole("combobox"), "zzzz")
    expect(screen.getByText(/No pages match/)).toBeInTheDocument()

    await user.keyboard("{Enter}")
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it("marks the current view and closes on Escape", () => {
    const { onClose } = renderPalette({ view: "customers" })

    expect(screen.getByRole("option", { name: /Customers.*Current/ })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: "Escape" })
    expect(onClose).toHaveBeenCalled()
  })
})
