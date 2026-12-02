import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SegmentMembersModal } from "@/components/audience/SegmentMembersModal"
import { campaignApi, type ApiCustomer, type ApiSegment } from "@/lib/api"

const segment: ApiSegment = {
  segmentId: "segment-1",
  name: "Gold customers",
  description: null,
}

const member: ApiCustomer = {
  customerId: "customer-1",
  email: "an@example.com",
  firstName: "An",
  attributes: {},
  createdAt: "2026-12-02T00:00:00.000Z",
}

const candidate: ApiCustomer = {
  customerId: "customer-2",
  email: "binh@example.com",
  firstName: null,
  attributes: {},
  createdAt: "2026-12-02T00:00:00.000Z",
}

function pageOf(data: ApiCustomer[], totalPages = 1, totalItems = data.length) {
  return {
    data,
    pagination: { currentPage: 1, totalPages, totalItems },
  }
}

beforeEach(() => {
  vi.spyOn(campaignApi, "segmentCustomers").mockResolvedValue(pageOf([member]))
  vi.spyOn(campaignApi, "listCustomers").mockResolvedValue(pageOf([candidate]))
  vi.spyOn(campaignApi, "addSegmentCustomers").mockResolvedValue({
    addedCount: 1,
  })
  vi.spyOn(campaignApi, "removeSegmentCustomer").mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("SegmentMembersModal members tab", () => {
  it("loads members and removes one with a status notice", async () => {
    const user = userEvent.setup()
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    expect(screen.getByText("Loading customers…")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    expect(screen.getByText("an@example.com")).toBeInTheDocument()
    expect(screen.getByText("1 customer")).toBeInTheDocument()
    expect(screen.getByText("1 / 1")).toBeInTheDocument()

    await user.click(
      screen.getByRole("button", {
        name: "Remove an@example.com from segment",
      }),
    )

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "an@example.com removed from this segment.",
      ),
    )
    expect(campaignApi.removeSegmentCustomer).toHaveBeenCalledWith(
      "segment-1",
      "customer-1",
    )
    await waitFor(() =>
      expect(campaignApi.segmentCustomers).toHaveBeenCalledTimes(2),
    )
  })

  it("shows load and remove failures as alerts", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.removeSegmentCustomer).mockRejectedValueOnce(
      new Error("Remove failed."),
    )
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(
      screen.getByRole("button", {
        name: "Remove an@example.com from segment",
      }),
    )

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Remove failed."),
    )
  })

  it("renders the empty state and pages through members", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.segmentCustomers).mockResolvedValueOnce(
      pageOf([], 0, 0),
    )
    const { container, unmount } = render(
      <SegmentMembersModal segment={segment} onClose={vi.fn()} />,
    )

    await waitFor(() =>
      expect(
        screen.getByText("No customers in this segment yet."),
      ).toBeInTheDocument(),
    )
    expect(screen.getByText("0 / 0")).toBeInTheDocument()

    const pagerButtons = () =>
      Array.from(container.querySelectorAll("footer button"))
    expect(pagerButtons()).toHaveLength(2)
    expect(pagerButtons()[0]).toBeDisabled()
    expect(pagerButtons()[1]).toBeDisabled()

    unmount()
    vi.mocked(campaignApi.segmentCustomers).mockResolvedValue(
      pageOf([member], 2, 11),
    )
    const second = render(
      <SegmentMembersModal segment={segment} onClose={vi.fn()} />,
    )

    await waitFor(() => expect(screen.getByText("1 / 2")).toBeInTheDocument())
    const nextButton = Array.from(
      second.container.querySelectorAll("footer button"),
    )[1] as HTMLButtonElement
    await user.click(nextButton)
    await waitFor(() =>
      expect(campaignApi.segmentCustomers).toHaveBeenLastCalledWith(
        "segment-1",
        { search: "", page: 2, limit: 10 },
        expect.any(AbortSignal),
      ),
    )
  })

  it("searches members and resets to page one", async () => {
    const user = userEvent.setup()
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.type(screen.getByLabelText("Search members"), "an")

    await waitFor(() =>
      expect(campaignApi.segmentCustomers).toHaveBeenLastCalledWith(
        "segment-1",
        { search: "an", page: 1, limit: 10 },
        expect.any(AbortSignal),
      ),
    )
  })

  it("reports a members load failure", async () => {
    vi.mocked(campaignApi.segmentCustomers).mockRejectedValueOnce(
      new Error("Members unavailable."),
    )
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Members unavailable.",
      ),
    )
  })
})

describe("SegmentMembersModal add tab", () => {
  it("loads the customer directory and adds a customer", async () => {
    const user = userEvent.setup()
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Add customers" }))

    await waitFor(() =>
      expect(screen.getAllByText("binh@example.com")[0]).toBeInTheDocument(),
    )
    expect(campaignApi.listCustomers).toHaveBeenCalledWith(
      { search: "", page: 1, limit: 10 },
      expect.any(AbortSignal),
    )

    await user.click(screen.getByRole("button", { name: "Add" }))

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "binh@example.com added to this segment.",
      ),
    )
    expect(campaignApi.addSegmentCustomers).toHaveBeenCalledWith("segment-1", [
      "customer-2",
    ])
    await waitFor(() =>
      expect(campaignApi.segmentCustomers).toHaveBeenCalledTimes(2),
    )
  })

  it("explains when the customer is already a member", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.addSegmentCustomers).mockResolvedValueOnce({
      addedCount: 0,
    })
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Add customers" }))
    await waitFor(() =>
      expect(screen.getAllByText("binh@example.com")[0]).toBeInTheDocument(),
    )
    await user.click(screen.getByRole("button", { name: "Add" }))

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "binh@example.com is already a member.",
      ),
    )
    expect(campaignApi.segmentCustomers).toHaveBeenCalledTimes(1)
  })

  it("shows add failures", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.addSegmentCustomers).mockRejectedValueOnce(
      new Error("Add failed."),
    )
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Add customers" }))
    await waitFor(() =>
      expect(screen.getAllByText("binh@example.com")[0]).toBeInTheDocument(),
    )
    await user.click(screen.getByRole("button", { name: "Add" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Add failed."),
    )
  })

  it("renders the empty directory state", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.listCustomers).mockResolvedValueOnce(pageOf([], 0, 0))
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Add customers" }))

    await waitFor(() =>
      expect(
        screen.getByText("No customers match this search."),
      ).toBeInTheDocument(),
    )
    expect(campaignApi.listCustomers).toHaveBeenCalledTimes(1)
  })

  it("reports directory failures", async () => {
    const user = userEvent.setup()
    vi.mocked(campaignApi.listCustomers).mockRejectedValueOnce(
      new Error("Directory unavailable."),
    )
    render(<SegmentMembersModal segment={segment} onClose={vi.fn()} />)

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Add customers" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Directory unavailable.",
      ),
    )
  })
})

describe("SegmentMembersModal dismissal", () => {
  it("closes from the header button and the backdrop", async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    const { unmount } = render(
      <SegmentMembersModal segment={segment} onClose={onClose} />,
    )

    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    await user.click(screen.getByRole("button", { name: "Close dialog" }))
    expect(onClose).toHaveBeenCalledTimes(1)

    unmount()
    const second = render(
      <SegmentMembersModal segment={segment} onClose={onClose} />,
    )
    await waitFor(() => expect(screen.getByText("An")).toBeInTheDocument())
    fireEvent.mouseDown(second.container.firstElementChild!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
