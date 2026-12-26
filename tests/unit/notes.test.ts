import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { notesSince, readNotes } from '../../src/shared/notes'

it('has patch notes for the version that is about to be released', () => {
  const [newest] = readNotes(readFileSync('CHANGELOG.md', 'utf8'))
  expect(newest!.version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
  expect(newest!.groups.length).toBeGreaterThan(0)
  expect(newest!.groups.every((g) => g.lines.length > 0)).toBe(true)
})

it('shows everything since the version someone had, and nothing when there is nothing to tell', () => {
  const notes = readNotes('## 0.3.0\n### New\n- Third\n## 0.2.0\n### New\n- Second\n## 0.1.0\n### New\n- First')
  const since = (version: string | null) => notesSince(notes, version).map((n) => n.version)
  expect(since('0.1.0')).toEqual(['0.3.0', '0.2.0'])
  expect(since('0.3.0')).toEqual([])
  expect(since(null)).toEqual(['0.3.0'])
})
