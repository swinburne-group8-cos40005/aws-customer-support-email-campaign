import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { CustomerEditorModal } from "@/components/customers/CustomerEditorModal"
import type { ApiCustomer } from "@/lib/api"

const customer: ApiCustomer = {
  customerId: "customer-1",
  email: "old@example.com",
  firstName: "Old",
  attributes: { city: "Hanoi" },
  createdAt: "2026-12-02T00:00:00.000Z",
}

function renderCreate(
  overrides: Partial<Parameters<typeof CustomerEditorModal>[0]> = {},
) {
  const onCreate = vi.fn(async () => customer)
  const onUpdate = vi.fn(async () => customer)
  const onClose = vi.fn()

  render(
    <CustomerEditorModal
      customer={null}
      onClose={onClose}
      onCreate={onCreate}
      onUpdate={onUpdate}
      {...overrides}
    />,
  )

  return { onCreate, onUpdate, onClose }
}

describe("CustomerEditorModal", () => {
  it("creates a customer with trimmed fields and parsed attributes", async () => {
    const user = userEvent.setup()
    const { onCreate, onClose } = renderCreate()

    await user.type(screen.getByLabelText("Email"), "  hang.le@example.com ")
    await user.type(screen.getByLabelText("First name (optional)"), " Hang ")
    fireEvent.change(screen.getByLabelText(/^Attributes/), {
      target: { value: '{"city":"Hanoi","points":200}' },
    })
    await user.click(screen.getByRole("button", { name: "Create customer" }))

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    expect(onCreate).toHaveBeenCalledWith({
      email: "hang.le@example.com",
      firstName: "Hang",
      attributes: { city: "Hanoi", points: 200 },
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("sends null for a blank optional first name", async () => {
    const user = userEvent.setup()
    const { onCreate } = renderCreate()

    await user.type(screen.getByLabelText("Email"), "hang.le@example.com")
    await user.click(screen.getByRole("button", { name: "Create customer" }))

    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1))
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: null, attributes: {} }),
    )
  })

  it("requires an email before calling the API", () => {
    const { onCreate, onClose } = renderCreate()

    fireEvent.submit(
      screen.getByRole("button", { name: "Create customer" }).closest("form")!,
    )

    expect(screen.getByRole("alert")).toHaveTextContent("Email is required.")
    expect(onCreate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it("shows attribute parser errors instead of submitting", async () => {
    const user = userEvent.setup()
    const { onCreate } = renderCreate()

    await user.type(screen.getByLabelText("Email"), "hang.le@example.com")
    fireEvent.change(screen.getByLabelText(/^Attributes/), {
      target: { value: "{bad json" },
    })
    await user.click(screen.getByRole("button", { name: "Create customer" }))

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Attributes must be valid JSON.",
    )
    expect(onCreate).not.toHaveBeenCalled()
  })

  it("prefills and updates an existing customer by id", async () => {
    const user = userEvent.setup()
    const { onCreate, onUpdate, onClose } = renderCreate({ customer })

    expect(
      screen.getByRole("heading", { name: "Edit customer" }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText("Email")).toHaveValue("old@example.com")
    expect(screen.getByLabelText("First name (optional)")).toHaveValue("Old")
    expect(screen.getByLabelText(/^Attributes/)).toHaveValue(
      '{\n  "city": "Hanoi"\n}',
    )

    await user.clear(screen.getByLabelText("First name (optional)"))
    await user.type(screen.getByLabelText("First name (optional)"), "New")
    await user.click(screen.getByRole("button", { name: "Save changes" }))

    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1))
    expect(onUpdate).toHaveBeenCalledWith("customer-1", {
      email: "old@example.com",
      firstName: "New",
      attributes: { city: "Hanoi" },
    })
    expect(onCreate).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it("keeps the modal open and shows API failures", async () => {
    const user = userEvent.setup()
    const onCreate = vi.fn(async () => {
      throw new Error("Email already exists.")
    })
    const onClose = vi.fn()

    render(
      <CustomerEditorModal
        customer={null}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={vi.fn()}
      />,
    )

    await user.type(screen.getByLabelText("Email"), "hang.le@example.com")
    await user.click(screen.getByRole("button", { name: "Create customer" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Email already exists.",
      ),
    )
    expect(onClose).not.toHaveBeenCalled()
  })

  it("shows the saving state and blocks dismissal while the request runs", async () => {
    const user = userEvent.setup()
    let resolveCreate: ((value: ApiCustomer) => void) | undefined
    const onCreate = vi.fn(
      () =>
        new Promise<ApiCustomer>((resolve) => {
          resolveCreate = resolve
        }),
    )
    const onClose = vi.fn()

    const { container } = render(
      <CustomerEditorModal
        customer={null}
        onClose={onClose}
        onCreate={onCreate}
        onUpdate={vi.fn()}
      />,
    )

    await user.type(screen.getByLabelText("Email"), "hang.le@example.com")
    await user.click(screen.getByRole("button", { name: "Create customer" }))

    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled()
    expect(screen.getByRole("button", { name: "Close modal" })).toBeDisabled()

    fireEvent.mouseDown(container.firstElementChild!)
    expect(onClose).not.toHaveBeenCalled()

    resolveCreate?.(customer)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it("closes on backdrop click and from the cancel button", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { container, unmount } = render(
      <CustomerEditorModal
        customer={null}
        onClose={onClose}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
      />,
    )

    fireEvent.mouseDown(container.firstElementChild!)
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    render(
      <CustomerEditorModal
        customer={null}
        onClose={onClose}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
      />,
    )
    await user.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
