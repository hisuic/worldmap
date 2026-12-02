import { Download, NotebookPen, Paperclip, Upload } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ClipboardEvent } from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  createNoteImage,
  exportCountryNotes,
  getCountryNote,
  importCountryNotes,
  NoteStorageError,
  saveCountryNote,
  type CountryNote,
} from '../country-notes'
import './CountryNotes.css'

export type NotesCloseState = 'idle' | 'dirty' | 'saving'

type CountryNotesProps = {
  countryCode: string
  onCloseStateChange: (state: NotesCloseState) => void
}

type Operation = 'attach' | 'save' | 'import' | 'export'
type Notice = { message: string; error?: boolean }

const attachmentScheme = 'attachment:'
const markdownPlugins = [remarkGfm]
const markdownComponents: Components = {
  img: ({ src, alt }) => src
    ? <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" />
    : <span>{alt}</span>,
}

function imageError(error: unknown) {
  if (error instanceof NoteStorageError) {
    if (error.reason === 'image-too-large') return 'Each image must be 1 MB or smaller.'
    if (error.reason === 'invalid-image-type') return 'Choose a PNG, JPEG, GIF, or WebP image.'
  }
  return 'Could not attach the image. Try again.'
}

function downloadBackup(backup: Blob) {
  const url = URL.createObjectURL(backup)
  const link = document.createElement('a')
  link.href = url
  link.download = 'world-atlas-notes.json'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CountryNotes({ countryCode, onCloseStateChange }: CountryNotesProps) {
  const headingId = useId()
  const editorId = useId()
  const [note, setNote] = useState<CountryNote | null>(null)
  const [draft, setDraft] = useState<CountryNote | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [operation, setOperation] = useState<Operation | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [imageUrls, setImageUrls] = useState<ReadonlyMap<string, string>>(new Map())
  const textarea = useRef<HTMLTextAreaElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const savedImages = note?.images
  const dirty = Boolean(draft && (draft.markdown !== note?.markdown || draft.images !== savedImages))
  const closeState = operation && operation !== 'export' ? 'saving' : dirty ? 'dirty' : 'idle'

  useEffect(() => {
    let active = true
    getCountryNote(countryCode).then(
      (saved) => {
        if (active) setNote(saved ?? { code: countryCode, markdown: '', images: [] })
      },
      () => {
        if (active) setLoadFailed(true)
      },
    )
    return () => { active = false }
  }, [countryCode, loadAttempt])

  useEffect(() => {
    const urls = new Map(savedImages?.map((image) => [image.id, URL.createObjectURL(image.blob)]))
    setImageUrls(urls)
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url)
    }
  }, [savedImages])

  useLayoutEffect(() => {
    onCloseStateChange(closeState)
  }, [closeState, onCloseStateChange])

  function reload() {
    setLoadFailed(false)
    setNote(null)
    setLoadAttempt((attempt) => attempt + 1)
  }

  function editNote() {
    setNotice(null)
    setDraft(note)
    requestAnimationFrame(() => textarea.current?.focus())
  }

  function closeEditor() {
    setDraft(null)
    requestAnimationFrame(() => editButton.current?.focus())
  }

  async function attachImages(files: File[]) {
    if (!draft || operation || files.length === 0) return

    const start = textarea.current?.selectionStart ?? draft.markdown.length
    const end = textarea.current?.selectionEnd ?? start
    setNotice(null)
    setOperation('attach')

    const results = await Promise.allSettled(files.map((file) => createNoteImage(file)))
    const added = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : [])
    const rejected = results.find((result) => result.status === 'rejected')
    if (rejected) setNotice({ message: imageError(rejected.reason), error: true })

    let caret = start
    if (added.length > 0) {
      const before = draft.markdown.slice(0, start)
      const after = draft.markdown.slice(end)
      const links = added.map(({ id, name }) => {
        const alt = name.replace(/[\r\n]/g, ' ').replace(/[\\[\]]/g, '\\$&')
        return `![${alt}](${attachmentScheme}${id})`
      }).join('\n\n')
      const inserted = `${before && !before.endsWith('\n\n') ? '\n\n' : ''}${links}\n\n`
      setDraft({ ...draft, markdown: before + inserted + after, images: [...draft.images, ...added] })
      caret += inserted.length
    }

    setOperation(null)
    requestAnimationFrame(() => {
      textarea.current?.focus()
      textarea.current?.setSelectionRange(caret, caret)
    })
  }

  function pasteImage(event: ClipboardEvent<HTMLTextAreaElement>) {
    const clipboard = event.clipboardData
    const files = clipboard.files.length ? Array.from(clipboard.files) : Array.from(clipboard.items).flatMap((item) => {
      const file = item.kind === 'file' ? item.getAsFile() : null
      return file ? [file] : []
    })
    if (!files.length) return

    event.preventDefault()
    void attachImages(files)
  }

  async function saveNote() {
    if (!draft || operation) return

    if (!dirty) {
      closeEditor()
      return
    }

    const referencedIds = new Set(Array.from(draft.markdown.matchAll(/attachment:([\w-]+)/g), (match) => match[1]))
    const toSave = { ...draft, images: draft.images.filter(({ id }) => referencedIds.has(id)) }
    setOperation('save')
    setNotice(null)
    try {
      await saveCountryNote(toSave)
      setNote(toSave)
      closeEditor()
      setNotice({ message: 'Notes saved.' })
    } catch {
      setNotice({ message: 'Could not save your notes. Your edits are still open.', error: true })
    } finally {
      setOperation(null)
    }
  }

  async function importBackup(file: File) {
    if (draft || operation) return

    setOperation('import')
    setNotice(null)
    try {
      const { imported, skipped } = await importCountryNotes(file)
      setNotice({ message: `${imported} imported, ${skipped} skipped.` })
      reload()
    } catch (error) {
      const invalid = error instanceof NoteStorageError && error.reason === 'invalid-backup'
      setNotice({ message: invalid ? 'Choose a valid World Atlas notes backup.' : 'Could not import the backup.', error: true })
    } finally {
      setOperation(null)
    }
  }

  async function exportBackup() {
    if (draft || operation) return

    setOperation('export')
    setNotice(null)
    try {
      downloadBackup(await exportCountryNotes())
      setNotice({ message: 'Notes backup downloaded.' })
    } catch {
      setNotice({ message: 'Could not export your notes.', error: true })
    } finally {
      setOperation(null)
    }
  }

  return (
    <section className="country-notes" aria-labelledby={headingId}>
      <header className="country-notes__header">
        <h3 id={headingId}><NotebookPen size={16} aria-hidden="true" /> Personal notes</h3>
        {!draft && note && (
          <button ref={editButton} className="button button-secondary" type="button" onClick={editNote} disabled={Boolean(operation)}>
            Edit
          </button>
        )}
      </header>

      {draft ? (
        <div className="country-notes__editor">
          <label htmlFor={editorId}>Markdown notes</label>
          <textarea
            ref={textarea}
            id={editorId}
            rows={8}
            value={draft.markdown}
            readOnly={Boolean(operation)}
            onChange={(event) => setDraft({ ...draft, markdown: event.currentTarget.value })}
            onPaste={pasteImage}
          />
          <p className="country-notes__hint">Paste or attach images up to 1 MB each.</p>
          <div className="country-notes__editor-actions">
            <input
              ref={imageInput}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              multiple
              hidden
              onChange={(event) => {
                const files = Array.from(event.currentTarget.files ?? [])
                event.currentTarget.value = ''
                void attachImages(files)
              }}
            />
            <button className="button button-secondary" type="button" disabled={Boolean(operation)} onClick={() => imageInput.current?.click()}>
              <Paperclip size={14} aria-hidden="true" /> Attach images
            </button>
            <div className="country-notes__actions">
              <button className="button button-secondary" type="button" disabled={Boolean(operation)} onClick={() => {
                setNotice(null)
                closeEditor()
              }}>Cancel</button>
              <button className="button button-primary" type="button" disabled={Boolean(operation)} onClick={saveNote}>
                {operation === 'save' ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      ) : note?.markdown.trim() ? (
        <div className="country-notes__markdown">
          <Markdown
            remarkPlugins={markdownPlugins}
            components={markdownComponents}
            skipHtml
            urlTransform={(url, key) => key === 'src' && url.startsWith(attachmentScheme)
              ? imageUrls.get(url.slice(attachmentScheme.length))
              : defaultUrlTransform(url)}
          >
            {note.markdown}
          </Markdown>
        </div>
      ) : loadFailed ? (
        <div className="country-notes__load-error">
          <p className="country-notes__hint" role="status">Could not open your notes.</p>
          <button className="button button-secondary" type="button" onClick={reload} disabled={Boolean(operation)}>Try again</button>
        </div>
      ) : (
        <p className="country-notes__hint" role={note ? undefined : 'status'}>{note ? 'No notes for this country yet.' : 'Loading notes…'}</p>
      )}

      <p className={`country-notes__status${notice?.error ? ' answer-incorrect' : ''}`} role="status">
        {operation === 'attach' ? 'Attaching images…' : notice?.message}
      </p>

      {!draft && (
        <footer className="country-notes__backups">
          <p className="country-notes__hint">Backups include all notes and images. Imports skip countries with saved notes.</p>
          <div className="country-notes__actions">
            <input
              ref={importInput}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                if (file) void importBackup(file)
              }}
            />
            <button className="button button-secondary" type="button" onClick={() => importInput.current?.click()} disabled={Boolean(operation)}>
              <Upload size={14} aria-hidden="true" /> {operation === 'import' ? 'Importing…' : 'Import notes'}
            </button>
            <button className="button button-secondary" type="button" onClick={exportBackup} disabled={Boolean(operation)}>
              <Download size={14} aria-hidden="true" /> {operation === 'export' ? 'Exporting…' : 'Export notes'}
            </button>
          </div>
        </footer>
      )}
    </section>
  )
}
