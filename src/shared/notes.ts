export interface Notes { version: string; text: string }

/** Reads the patch notes out of CHANGELOG.md, newest version first. Each version has a sentence or two. */
export function readNotes(file: string): Notes[] {
  const out: Notes[] = []
  for (const line of file.split(/\r?\n/)) {
    const version = line.match(/^## (\S+)/)?.[1], last = out.at(-1)
    if (version) out.push({ version, text: '' })
    else if (last && line.trim()) last.text = [last.text, line.trim()].filter(Boolean).join(' ')
  }
  return out
}

/** What changed since a version, newest first. Without one, or with one that has no notes, that is just the newest. */
export function notesSince(notes: Notes[], version: string | null): Notes[] {
  const at = notes.findIndex((n) => n.version === version)
  return notes.slice(0, at < 0 ? 1 : at)
}
