import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useAutoRefresh } from "@/hooks/useAutoRefresh"

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: state,
  })
}

afterEach(() => {
  vi.useRealTimers()
  setVisibility("visible")
})

describe("useAutoRefresh", () => {
  it("refreshes on the interval while the document is visible", () => {
    vi.useFakeTimers()
    const refresh = vi.fn()

    renderHook(() => useAutoRefresh(refresh, { intervalMs: 1000 }))
    act(() => vi.advanceTimersByTime(3000))

    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it("pauses while hidden and refreshes immediately when visible again", () => {
    vi.useFakeTimers()
    const refresh = vi.fn()

    renderHook(() => useAutoRefresh(refresh, { intervalMs: 1000 }))
    act(() => vi.advanceTimersByTime(1000))
    expect(refresh).toHaveBeenCalledTimes(1)

    setVisibility("hidden")
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"))
      vi.advanceTimersByTime(5000)
    })
    expect(refresh).toHaveBeenCalledTimes(1)

    setVisibility("visible")
    act(() => document.dispatchEvent(new Event("visibilitychange")))
    expect(refresh).toHaveBeenCalledTimes(2)

    act(() => vi.advanceTimersByTime(1000))
    expect(refresh).toHaveBeenCalledTimes(3)
  })

  it("does not schedule refreshes when disabled", () => {
    vi.useFakeTimers()
    const refresh = vi.fn()

    renderHook(() =>
      useAutoRefresh(refresh, { enabled: false, intervalMs: 1000 }),
    )
    act(() => vi.advanceTimersByTime(5000))

    expect(refresh).not.toHaveBeenCalled()
  })

  it("uses the latest refresh callback without restarting the timer", () => {
    vi.useFakeTimers()
    const first = vi.fn()
    const second = vi.fn()

    const { rerender } = renderHook(
      ({ callback }: { callback: () => void }) =>
        useAutoRefresh(callback, { intervalMs: 1000 }),
      { initialProps: { callback: first } },
    )

    rerender({ callback: second })
    act(() => vi.advanceTimersByTime(2000))

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(2)
  })
})
