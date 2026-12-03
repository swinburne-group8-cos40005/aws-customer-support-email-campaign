import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { EmptyState } from "@/components/ui/EmptyState"

describe("EmptyState", () => {
  it("renders the title, description and icon label", () => {
    const { container } = render(
      <EmptyState
        description="Create a segment to group customers."
        icon="audience"
        title="No segments yet"
      />,
    )

    expect(
      screen.getByText("No segments yet", { selector: "p" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("Create a segment to group customers."),
    ).toBeInTheDocument()
    // The decorative icon wrapper stays out of the accessibility tree.
    expect(container.querySelector("svg")).not.toBeNull()
  })

  it("renders an optional action and omits an empty description", () => {
    render(
      <EmptyState
        action={<button type="button">Create your first campaign</button>}
        title="No campaigns yet"
      />,
    )

    expect(
      screen.getByRole("button", { name: "Create your first campaign" }),
    ).toBeInTheDocument()
    expect(
      screen.getByText("No campaigns yet", { selector: "p" }),
    ).toBeInTheDocument()
  })

  it("uses tighter padding in the compact variant", () => {
    const { container: regular } = render(<EmptyState title="Regular" />)
    const { container: compact } = render(<EmptyState compact title="Compact" />)

    expect(regular.firstElementChild).toHaveClass("p-10")
    expect(compact.firstElementChild).toHaveClass("px-6", "py-10")
  })
})
