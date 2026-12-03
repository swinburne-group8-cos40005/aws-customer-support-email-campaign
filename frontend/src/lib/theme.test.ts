import { afterEach, describe, expect, it, vi } from "vitest"
import {
  applyTheme,
  persistTheme,
  prefersDarkMode,
  readStoredTheme,
  resolveInitialTheme,
  THEME_STORAGE_KEY,
} from "@/lib/theme"

function storageWith(value: string | null) {
  return {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  delete (window as { matchMedia?: unknown }).matchMedia
})

describe("theme storage", () => {
  it("reads an explicit light or dark choice", () => {
    expect(readStoredTheme(storageWith("true"))).toBe(true)
    expect(readStoredTheme(storageWith("false"))).toBe(false)
  })

  it("returns null for missing or unrecognised values", () => {
    expect(readStoredTheme(storageWith(null))).toBeNull()
    expect(readStoredTheme(storageWith("sepia"))).toBeNull()
  })

  it("treats storage failures as no choice", () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error("blocked")
      }),
      setItem: vi.fn(),
    }

    expect(readStoredTheme(storage)).toBeNull()
  })

  it("persists the choice as a string and ignores storage failures", () => {
    const storage = storageWith(null)
    persistTheme(true, storage)
    expect(storage.setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, "true")

    const blocked = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(() => {
        throw new Error("quota")
      }),
    }
    expect(() => persistTheme(false, blocked)).not.toThrow()
  })
})

describe("system preference", () => {
  it("follows matchMedia when available", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    expect(prefersDarkMode()).toBe(true)
  })

  it("falls back to light when matchMedia is unavailable", () => {
    expect(prefersDarkMode()).toBe(false)
  })

  it("prefers a stored choice over the system preference", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })

    expect(resolveInitialTheme(storageWith("false"))).toBe(false)
    expect(resolveInitialTheme(storageWith(null))).toBe(true)
  })
})

describe("applying the theme", () => {
  it("toggles the class and native colour scheme on the given root", () => {
    const root = document.createElement("div")

    applyTheme(true, root)
    expect(root.classList.contains("theme-dark")).toBe(true)
    expect(root.style.colorScheme).toBe("dark")

    applyTheme(false, root)
    expect(root.classList.contains("theme-dark")).toBe(false)
    expect(root.style.colorScheme).toBe("light")
  })
})
