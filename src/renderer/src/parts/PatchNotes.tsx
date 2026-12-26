import type { ReactNode } from 'react'
import changelog from '../../../../CHANGELOG.md?raw'
import { readNotes, type Notes } from '../../../shared/notes'
import { Dialog } from './controls'

export const NOTES = readNotes(changelog)

/** Turns **bold** and `code` into markup. */
const marked = (line: string): ReactNode[] =>
  line.split(/(\*\*.+?\*\*|`.+?`)/).map((part, i) => (part.startsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : part.startsWith('`') ? <i key={i}>{part.slice(1, -1)}</i> : part))

export function NotesList({ notes }: { notes: Notes }) {
  return (
    <div className="notes">
      {notes.groups.map((g) => (
        <section key={g.title}>
          <h4>{g.title}</h4>
          <ul>{g.lines.map((l) => <li key={l}>{marked(l)}</li>)}</ul>
        </section>
      ))}
    </div>
  )
}

/** Shown once after an update, with everything since the version the person had. */
export function PatchNotes({ news, onClose }: { news: Notes[]; onClose: () => void }) {
  return (
    <Dialog title={`What's new in ${news[0]!.version}`} onClose={onClose} onSubmit={onClose} footer={<button className="plank-button" autoFocus>Got it</button>}>
      <div className="field all">
        {news.map((n, i) => <div key={n.version}>{i > 0 && <h3>{n.version}</h3>}<NotesList notes={n} /></div>)}
      </div>
    </Dialog>
  )
}
