import { describe, expect, it } from "vitest"
import {
  renderTemplateString,
  sanitizePreviewHtml,
  stripHtmlToText,
} from "./templatePreview.ts"

describe("renderTemplateString", () => {
  it("replaces known customer variables and preserves unknown ones", () => {
    const rendered = renderTemplateString(
      "Hi {{first_name}}, tier={{ tier }}, code={{unknown_var}}",
    )
    expect(rendered).toBe("Hi An, tier=gold, code={{unknown_var}}")
  })
})

describe("stripHtmlToText", () => {
  it("converts HTML paragraphs and entities to clean plain text", () => {
    const text = stripHtmlToText(
      "<p>Hello <strong>{{first_name}}</strong>,</p><p>A &amp; B<br/>Line 2</p>",
    )
    expect(text).toBe("Hello {{first_name}},\nA & B\nLine 2")
  })
})

describe("sanitizePreviewHtml", () => {
  it("strips script tags, inline handlers, and javascript URIs", () => {
    const sanitized = sanitizePreviewHtml(
      '<p onclick="alert(1)">Hi</p><script>alert(1)</script><a href="javascript:alert(2)">Link</a>',
    )
    expect(sanitized.includes("<script")).toBe(false)
    expect(sanitized.includes("onclick")).toBe(false)
    expect(sanitized.includes("javascript:")).toBe(false)
  })
})
