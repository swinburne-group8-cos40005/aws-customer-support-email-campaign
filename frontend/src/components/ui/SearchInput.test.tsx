import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { SearchInput } from "@/components/ui/SearchInput"

describe("SearchInput", () => {
  it("reports typed values and clears from the button", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    const { rerender } = render(
      <SearchInput label="Search customers" onChange={onChange} value="" />,
    )
    const input = screen.getByRole("textbox", { name: "Search customers" })

    await user.type(input, "an")
    expect(onChange).toHaveBeenCalled()

    rerender(
      <SearchInput label="Search customers" onChange={onChange} value="an" />,
    )
    await user.click(screen.getByRole("button", { name: "Clear search" }))

    expect(onChange).toHaveBeenLastCalledWith("")
    expect(input).toHaveFocus()
  })

  it("clears with Escape while the query is not empty", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(
      <SearchInput
        label="Search templates"
        onChange={onChange}
        value="welcome"
      />,
    )
    const input = screen.getByRole("textbox", { name: "Search templates" })

    await user.type(input, "{Escape}")

    expect(onChange).toHaveBeenLastCalledWith("")
  })

  it("hides the clear button when empty and keeps Escape inert", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<SearchInput label="Search segments" onChange={onChange} value="" />)

    expect(
      screen.queryByRole("button", { name: "Clear search" }),
    ).not.toBeInTheDocument()

    await user.type(
      screen.getByRole("textbox", { name: "Search segments" }),
      "{Escape}",
    )
    expect(onChange).not.toHaveBeenCalled()
  })
})
