import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect } from 'vitest'

// <RadioIcon> lives in @sentinel/ui; this guard stays with the app because it
// scans the shell's own call site for a re-declared copy of the glyph.
describe('RadioIcon usage', () => {
  it('is the only copy of the glyph left in the shell', () => {
    // The SDR mark once existed as several hand-copied SVGs that drifted apart.
    // A new inline copy would re-open that. The sections check their own files.
    const source = 'src/components/shared/SectionIcon.vue'
    const markup = readFileSync(resolve(process.cwd(), source), 'utf8')
    expect(markup).toContain('<RadioIcon')
    expect(markup).not.toMatch(/<rect[^>]*x="3"[^>]*y="9"|d="M5 7h14v12H5z"/)
  })
})
