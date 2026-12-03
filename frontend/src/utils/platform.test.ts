import { afterEach, describe, expect, it } from "vitest"
import { commandPaletteShortcutLabel, isMacLike } from "@/utils/platform"

function stubPlatform(value: string) {
  Object.defineProperty(navigator, "platform", {
    configurable: true,
    value,
  })
}

afterEach(() => {
  delete (navigator as { platform?: unknown }).platform
})

describe("platform shortcut labels", () => {
  it("uses the Ctrl label on non-Apple platforms", () => {
    stubPlatform("Win32")

    expect(isMacLike()).toBe(false)
    expect(commandPaletteShortcutLabel()).toBe("Ctrl K")
  })

  it("uses the command glyph on Apple platforms", () => {
    stubPlatform("MacIntel")

    expect(isMacLike()).toBe(true)
    expect(commandPaletteShortcutLabel()).toBe("⌘K")
  })
})
