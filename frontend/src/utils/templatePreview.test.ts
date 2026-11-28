import assert from "node:assert/strict"
import { describe, it } from "node:test"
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
    assert.equal(rendered, "Hi An, tier=gold, code={{unknown_var}}")
  })
})

describe("stripHtmlToText", () => {
  it("converts HTML paragraphs and entities to clean plain text", () => {
    const text = stripHtmlToText(
      "<p>Hello <strong>{{first_name}}</strong>,</p><p>A &amp; B<br/>Line 2</p>",
    )
    assert.equal(text, "Hello {{first_name}},\nA & B\nLine 2")
  })
})

describe("sanitizePreviewHtml", () => {
  it("strips script tags, inline handlers, and javascript URIs", () => {
    const sanitized = sanitizePreviewHtml(
      '<p onclick="alert(1)">Hi</p><script>alert(1)</script><a href="javascript:alert(2)">Link</a>',
    )
    assert.equal(sanitized.includes("<script"), false)
    assert.equal(sanitized.includes("onclick"), false)
    assert.equal(sanitized.includes("javascript:"), false)
  })
})
