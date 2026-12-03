import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { useTheme } from "@/hooks/useTheme"
import { THEME_STORAGE_KEY } from "@/lib/theme"

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove("theme-dark")
})

afterEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove("theme-dark")
})

describe("useTheme", () => {
  it("applies a stored dark choice and persists the next toggle", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "true")

    const { result } = renderHook(() => useTheme())

    expect(result.current.darkMode).toBe(true)
    expect(document.documentElement.classList.contains("theme-dark")).toBe(true)

    act(() => result.current.toggleTheme())

    expect(result.current.darkMode).toBe(false)
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("false")
    expect(document.documentElement.classList.contains("theme-dark")).toBe(false)
  })
})
