import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { HelpPage } from "@/pages/HelpPage"

describe("HelpPage", () => {
  it("lists the keyboard shortcuts with the platform modifier", () => {
    render(<HelpPage />)

    expect(
      screen.getByRole("heading", { name: "Keyboard shortcuts" }),
    ).toBeInTheDocument()
    expect(screen.getByText("Open the command palette")).toBeInTheDocument()
    expect(screen.getByText("Close a dialog, menu or the command palette")).toBeInTheDocument()
    expect(screen.getByText("Ctrl")).toBeInTheDocument()
  })
})
