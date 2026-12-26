export interface Notes {
  version: string
  groups: { title: string; lines: string[] }[]
}

/** Reads the patch notes out of CHANGELOG.md, newest version first. */
export function readNotes(file: string): Notes[] {
  const out: Notes[] = []
  for (const line of file.split(/\r?\n/)) {
    const version = line.match(/^## (\S+)/)?.[1]
    const title = line.match(/^### (.+)/)?.[1]
    const entry = line.match(/^- (.+)/)?.[1]
    if (version) out.push({ version, groups: [] })
    else if (title) out.at(-1)?.groups.push({ title, lines: [] })
    else if (entry) out.at(-1)?.groups.at(-1)?.lines.push(entry)
  }
  return out
}

/** What changed since a version, newest first. Without one, or with one that has no notes, that is just the newest. */
export function notesSince(notes: Notes[], version: string | null): Notes[] {
  const at = notes.findIndex((n) => n.version === version)
  return notes.slice(0, at < 0 ? 1 : at)
}
