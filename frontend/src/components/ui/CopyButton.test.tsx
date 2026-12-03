import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CopyButton } from "@/components/ui/CopyButton"
import { ToastProvider } from "@/components/ui/Toast"

const writeText = vi.fn()

function stubClipboard(value: typeof writeText | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: value ? { writeText: value } : undefined,
  })
}

beforeEach(() => {
  writeText.mockReset()
})

afterEach(() => {
  delete (navigator as { clipboard?: unknown }).clipboard
})

describe("CopyButton", () => {
  it("copies the value and confirms it with a toast", async () => {
    writeText.mockResolvedValue(undefined)
    stubClipboard(writeText)

    render(
      <ToastProvider>
        <CopyButton label="Email" value="an@example.com" />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Copy Email" }))

    expect(writeText).toHaveBeenCalledWith("an@example.com")
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Email copied"),
    )
    expect(screen.getByRole("status")).toHaveTextContent("an@example.com")
  })

  it("reports a failure when the clipboard is unavailable", async () => {
    stubClipboard(undefined)

    render(
      <ToastProvider>
        <CopyButton label="Customer ID" value="customer-1" />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Copy Customer ID" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Could not copy"),
    )
  })

  it("reports a failure when the clipboard rejects", async () => {
    writeText.mockRejectedValue(new Error("denied"))
    stubClipboard(writeText)

    render(
      <ToastProvider>
        <CopyButton label="Campaign ID" value="campaign-1" />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "Copy Campaign ID" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Could not copy"),
    )
  })
})
