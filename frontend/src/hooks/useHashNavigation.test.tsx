import { act, renderHook } from "@testing-library/react"
import { beforeEach, describe, expect, it } from "vitest"
import { useHashNavigation } from "@/hooks/useHashNavigation"

beforeEach(() => {
  window.history.replaceState(null, "", "/")
})

function emitHashChange() {
  act(() => {
    window.dispatchEvent(new Event("hashchange"))
  })
}

describe("useHashNavigation", () => {
  it("starts on the view encoded in a deep link", () => {
    window.history.replaceState(null, "", "#/customers")

    const { result } = renderHook(() => useHashNavigation())

    expect(result.current.view).toBe("customers")
  })

  it("normalises an unknown hash without leaving the app on a blank view", () => {
    window.history.replaceState(null, "", "#/nope")

    const { result } = renderHook(() => useHashNavigation())

    expect(result.current.view).toBe("overview")
    expect(window.location.hash).toBe("#/overview")
  })

  it("writes the hash when navigating", () => {
    const { result } = renderHook(() => useHashNavigation())

    act(() => result.current.navigate("templates"))

    expect(result.current.view).toBe("templates")
    expect(window.location.hash).toBe("#/templates")
  })

  it("follows browser back/forward hash changes", () => {
    const { result } = renderHook(() => useHashNavigation())

    act(() => {
      window.history.replaceState(null, "", "#/audit-logs")
    })
    emitHashChange()

    expect(result.current.view).toBe("audit-logs")
  })
})
