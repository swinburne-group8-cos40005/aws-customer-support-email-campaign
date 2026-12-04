import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CustomersPage } from "@/pages/CustomersPage"
import { campaignApi, type ApiCustomer } from "@/lib/api"

const customers: ApiCustomer[] = [
  {
    customerId: "customer-1",
    email: "an@example.com",
    firstName: "An",
    attributes: { city: "Hanoi", tier: "gold", orders: 4, active: true },
    createdAt: "2026-12-01T00:00:00.000Z",
  },
  {
    customerId: "customer-2",
    email: "binh@example.com",
    firstName: "Binh",
    attributes: { city: "Da Nang" },
    createdAt: "2026-12-02T00:00:00.000Z",
  },
]

function pageOf(data: ApiCustomer[] = customers) {
  return {
    data,
    pagination: {
      currentPage: 1,
      totalPages: 1,
      totalItems: data.length,
    },
  }
}

beforeEach(() => {
  vi.spyOn(campaignApi, "listCustomers").mockResolvedValue(pageOf())
  vi.spyOn(campaignApi, "deleteCustomer").mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("CustomersPage responsive list", () => {
  it("renders customer cards for narrow screens alongside the table", async () => {
    render(<CustomersPage />)

    const list = await screen.findByRole("list", { name: "Customers" })
    expect(within(list).getByText("An")).toBeInTheDocument()
    expect(within(list).getByText("an@example.com")).toBeInTheDocument()
    expect(within(list).getByText("city: Hanoi")).toBeInTheDocument()
    expect(within(list).getByText("+1")).toBeInTheDocument()

    expect(screen.getByRole("table")).toBeInTheDocument()
    expect(
      screen.getByRole("columnheader", { name: /Customer/ }),
    ).toBeInTheDocument()
  })

  it("opens the editor from a customer card", async () => {
    const user = userEvent.setup()
    render(<CustomersPage />)

    const list = await screen.findByRole("list", { name: "Customers" })
    await user.click(within(list).getAllByRole("button", { name: "Edit" })[0])

    expect(
      screen.getByRole("dialog", { name: "Edit customer" }),
    ).toBeInTheDocument()
  })

  it("sorts cards with the mobile sort control", async () => {
    const user = userEvent.setup()
    render(<CustomersPage />)

    const list = await screen.findByRole("list", { name: "Customers" })
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("Binh")

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Sort customers" }),
      "customer:asc",
    )

    await waitFor(() =>
      expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent("An"),
    )
  })

  it("deletes a customer from its card after confirmation", async () => {
    const user = userEvent.setup()
    render(<CustomersPage />)

    const list = await screen.findByRole("list", { name: "Customers" })
    await user.click(
      within(list).getByRole("button", { name: "Delete an@example.com" }),
    )
    await user.click(within(list).getByRole("button", { name: "Confirm" }))

    await waitFor(() =>
      expect(campaignApi.deleteCustomer).toHaveBeenCalledWith("customer-1"),
    )
    expect(campaignApi.listCustomers).toHaveBeenCalledTimes(2)
  })
})
