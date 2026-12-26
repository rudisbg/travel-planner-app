import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readNotes } from '../../src/shared/notes'

it('has patch notes for the version that is about to be released', () => {
  const [newest] = readNotes(readFileSync('CHANGELOG.md', 'utf8'))
  expect(newest!.version).toBe(JSON.parse(readFileSync('package.json', 'utf8')).version)
  expect(newest!.groups.length).toBeGreaterThan(0)
  expect(newest!.groups.every((g) => g.lines.length > 0)).toBe(true)
})
