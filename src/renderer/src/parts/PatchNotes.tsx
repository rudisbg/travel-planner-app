import type { ReactNode } from 'react'
import changelog from '../../../../CHANGELOG.md?raw'
import { readNotes, type Notes } from '../../../shared/notes'
import { Dialog } from './controls'

export const NOTES = readNotes(changelog)

/** Turns `code` into markup. */
const marked = (text: string): ReactNode[] => text.split(/(`.+?`)/).map((part, i) => (part.startsWith('`') ? <i key={i}>{part.slice(1, -1)}</i> : part))

/** What changed in some versions, a sentence for each. */
export const NotesList = ({ notes }: { notes: Notes[] }) => (
  <dl className="notes">{notes.map((n) => <div key={n.version}><dt className="num">{n.version}</dt><dd>{marked(n.text)}</dd></div>)}</dl>
)

/** Shown once after an update, with everything since the version the person had. */
export function PatchNotes({ news, onClose }: { news: Notes[]; onClose: () => void }) {
  return (
    <Dialog title={`What's new in ${news[0]!.version}`} onClose={onClose} onSubmit={onClose} footer={<button className="main-button" autoFocus>Got it</button>}>
      <div className="field all">
        {news.length > 1 ? <NotesList notes={news} /> : <p>{marked(news[0]!.text)}</p>}
      </div>
    </Dialog>
  )
}
