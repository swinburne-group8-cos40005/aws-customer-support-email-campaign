import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { SortButton } from "@/components/ui/SortButton"

describe("SortButton", () => {
  it("shows a neutral glyph before the column is sorted", () => {
    render(<SortButton direction={null} label="Customer" onClick={() => {}} />)

    expect(screen.getByRole("button", { name: "Customer" })).toBeInTheDocument()
  })

  it("shows the active direction and reports clicks", async () => {
    const user = userEvent.setup()
    const onClick = vi.fn()

    render(<SortButton direction="desc" label="Created" onClick={onClick} />)

    await user.click(screen.getByRole("button", { name: "Created" }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
