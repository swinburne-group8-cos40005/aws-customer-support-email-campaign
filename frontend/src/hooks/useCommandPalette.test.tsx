import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { useCommandPalette } from "@/hooks/useCommandPalette"

function press(key: string, init: KeyboardEventInit = {}) {
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key, ...init }))
  })
}

describe("useCommandPalette", () => {
  it("toggles with Ctrl+K and Cmd+K", () => {
    const { result } = renderHook(() => useCommandPalette())

    expect(result.current.open).toBe(false)
    press("k", { ctrlKey: true })
    expect(result.current.open).toBe(true)
    press("K", { metaKey: true })
    expect(result.current.open).toBe(false)
  })

  it("ignores other keys", () => {
    const { result } = renderHook(() => useCommandPalette())

    press("k")
    press("j", { ctrlKey: true })

    expect(result.current.open).toBe(false)
  })

  it("closes on request", () => {
    const { result } = renderHook(() => useCommandPalette())

    press("k", { ctrlKey: true })
    expect(result.current.open).toBe(true)

    act(() => result.current.close())
    expect(result.current.open).toBe(false)
  })
})
