import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ToastProvider, useToast } from "@/components/ui/Toast"

function Trigger() {
  const { notify } = useToast()
  return (
    <div>
      <button
        onClick={() =>
          notify({
            title: "Customer created",
            description: "an@example.com",
          })
        }
        type="button"
      >
        Create
      </button>
      <button
        onClick={() =>
          notify({ title: "Delete failed", tone: "error", duration: 0 })
        }
        type="button"
      >
        Fail
      </button>
    </div>
  )
}

afterEach(() => {
  vi.useRealTimers()
})

describe("ToastProvider", () => {
  it("announces a success message and auto-dismisses it", () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Create" }))

    expect(screen.getByRole("status")).toHaveTextContent("Customer created")
    expect(screen.getByRole("status")).toHaveTextContent("an@example.com")

    act(() => vi.advanceTimersByTime(4500))

    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("keeps an error visible until dismissed", () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Fail" }))

    expect(screen.getByRole("alert")).toHaveTextContent("Delete failed")

    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }))

    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })

  it("is a harmless no-op outside a provider", () => {
    render(<Trigger />)

    expect(() =>
      fireEvent.click(screen.getByRole("button", { name: "Create" })),
    ).not.toThrow()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })
})
