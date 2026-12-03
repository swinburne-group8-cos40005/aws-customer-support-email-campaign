import { act, renderHook } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"

afterEach(() => {
  vi.useRealTimers()
})

describe("useDebouncedValue", () => {
  it("only updates after the delay has elapsed", () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    )

    rerender({ value: "ab" })
    expect(result.current).toBe("a")

    act(() => vi.advanceTimersByTime(299))
    expect(result.current).toBe("a")

    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toBe("ab")
  })

  it("restarts the timer when the value changes again", () => {
    vi.useFakeTimers()
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: "a" } },
    )

    rerender({ value: "ab" })
    act(() => vi.advanceTimersByTime(200))
    rerender({ value: "abc" })
    act(() => vi.advanceTimersByTime(200))
    expect(result.current).toBe("a")

    act(() => vi.advanceTimersByTime(100))
    expect(result.current).toBe("abc")
  })
})
