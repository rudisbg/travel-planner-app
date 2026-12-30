import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { notesSince, readNotes } from '../../src/shared/notes'

it('has patch notes for the version that is about to be released', () => {
  const [newest] = readNotes(readFileSync('CHANGELOG.md', 'utf8'))
  expect(newest!.version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
})

it('says it in a sentence or two for every version', () => {
  const all = readNotes(readFileSync('CHANGELOG.md', 'utf8'))
  expect(all.at(-1)!.version).toBe('0.2.0')
  for (const n of all) {
    expect(n.text.length).toBeGreaterThan(20)
    expect(n.text.length).toBeLessThan(280)
  }
})

it('shows everything since the version someone had, and nothing when there is nothing to tell', () => {
  const notes = readNotes('## 0.3.0\nThird\n## 0.2.0\nSecond\n## 0.1.0\nFirst')
  const since = (version: string | null) => notesSince(notes, version).map((n) => n.version)
  expect(since('0.1.0')).toEqual(['0.3.0', '0.2.0'])
  expect(since('0.3.0')).toEqual([])
  expect(since(null)).toEqual(['0.3.0'])
})
