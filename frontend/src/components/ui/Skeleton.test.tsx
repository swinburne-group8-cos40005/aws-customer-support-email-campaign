import { render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import {
  CardGridSkeleton,
  ListSkeleton,
  Skeleton,
} from "@/components/ui/Skeleton"

describe("Skeleton", () => {
  it("renders a decorative block hidden from assistive technology", () => {
    const { container } = render(<Skeleton className="h-3 w-1/2" />)

    const block = container.firstElementChild
    expect(block).toHaveAttribute("aria-hidden", "true")
    expect(block).toHaveClass("animate-pulse", "h-3", "w-1/2")
  })

  it("marks a list skeleton busy and honours the row count", () => {
    const { container } = render(<ListSkeleton rows={3} />)

    const region = container.firstElementChild
    expect(region).toHaveAttribute("aria-busy", "true")
    expect(region?.children).toHaveLength(3)
  })

  it("marks a card grid busy and honours the card count", () => {
    const { container } = render(<CardGridSkeleton cards={2} />)

    const grid = container.firstElementChild
    expect(grid).toHaveAttribute("aria-busy", "true")
    expect(grid?.children).toHaveLength(2)
  })
})
