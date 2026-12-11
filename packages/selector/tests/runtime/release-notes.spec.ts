import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error - plain-JS script without a declaration file
import { MODEL_FACING, buildNotes, splitModelFacing } from '../../../../scripts/release-notes.mjs'

const PLAIN = 'This release only refactors storage internals and adds tests, so no model-facing text changed at all.'
const MARKED = '- **⚠️ MODEL-FACING TEXT CHANGE** the card now names the recall tool explicitly.'

function changelogDir(sectionBody: string, heading = '## 1.2.3 (2026-12-17)'): string {
  const dir = mkdtempSync(join(tmpdir(), 'cci-release-notes-'))
  writeFileSync(join(dir, 'CHANGELOG.md'), '# Changelog\n' + heading + '\n\n' + sectionBody + '\n')
  return dir
}

describe('splitModelFacing (R3)', () => {
  it('leaves a body without markers byte-identical', () => {
    const { rest, modelFacing } = splitModelFacing(PLAIN)
    expect(modelFacing).toEqual([])
    expect(rest).toBe(PLAIN)
  })

  it('pulls out one marked line', () => {
    const { rest, modelFacing } = splitModelFacing(PLAIN + '\n' + MARKED)
    expect(modelFacing).toEqual([MARKED])
    expect(rest).toBe(PLAIN)
  })

  it('keeps two marked lines in order', () => {
    const second = MARKED.replace('the card', 'the recall refusal')
    const { modelFacing } = splitModelFacing([MARKED, PLAIN, second].join('\n'))
    expect(modelFacing).toEqual([MARKED, second])
  })
})

describe('buildNotes P1 (R3)', () => {
  it('appends the model-facing section when the marker is present', () => {
    const dir = changelogDir(PLAIN + '\n' + MARKED)
    const notes = buildNotes({ cwd: dir, version: '1.2.3', tag: 'v1.2.3' })
    expect(notes.level).toBe('P1')
    expect(notes.body).toContain('### Model-facing 变更')
    expect(notes.body).toContain(MODEL_FACING)
    expect(notes.body.indexOf(PLAIN)).toBeLessThan(notes.body.indexOf('### Model-facing 变更'))
  })

  it('stays byte-identical to the old body when unmarked', () => {
    const dir = changelogDir(PLAIN)
    const notes = buildNotes({ cwd: dir, version: '1.2.3', tag: 'v1.2.3' })
    expect(notes.body).toBe('## 1.2.3\n\n' + PLAIN)
  })

  // 0.24.0-rc.1 shipped a Pre-release whose body was titled `## 0.24.0`: the
  // heading used the normalized version, so the rc page claimed the stable
  // number. The heading now names the version being released.
  it('keeps the rc suffix in the heading of a pre-release body', () => {
    const dir = changelogDir(PLAIN, '## 0.24.0-rc.1 (2026-12-17)')
    const notes = buildNotes({ cwd: dir, version: '0.24.0-rc.1', tag: 'v0.24.0-rc.1' })
    expect(notes.level).toBe('P1')
    expect(notes.body).toBe('## 0.24.0-rc.1\n\n' + PLAIN)
  })
})

describe('R3 wiring guards', () => {
  it('release-notes exposes the split and verify-release owns the source list', () => {
    const notes = readFileSync(new URL('../../../../scripts/release-notes.mjs', import.meta.url), 'utf8')
    const verify = readFileSync(new URL('../../../../scripts/verify-release.mjs', import.meta.url), 'utf8')
    expect(notes).toContain('splitModelFacing')
    expect(verify).toContain('MODEL_FACING_SOURCES')
  })
})
