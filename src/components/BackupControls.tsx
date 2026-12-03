import { Archive, Download, Upload } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import {
  exportAppBackup,
  importAppBackup,
  NoteStorageError,
  type ThemePreference,
} from '../country-notes'
import './BackupControls.css'

type BackupControlsProps = {
  solvedCountries: ReadonlySet<string>
  clears: number
  theme: ThemePreference
  onImport: (result: Awaited<ReturnType<typeof importAppBackup>>) => void
}

type Notice = { message: string; error?: boolean }

function downloadBackup(backup: Blob) {
  const url = URL.createObjectURL(backup)
  const link = document.createElement('a')
  link.href = url
  link.download = 'world-atlas-backup.json'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function BackupControls({ solvedCountries, clears, theme, onImport }: BackupControlsProps) {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [operation, setOperation] = useState<'import' | 'export' | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const controls = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const status = operation === 'import' ? 'Importing data…' : operation === 'export' ? 'Exporting data…' : notice?.message

  useEffect(() => {
    if (!open) return

    function closeOutside(event: Event) {
      if (event.target instanceof Node && !controls.current?.contains(event.target)) setOpen(false)
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return

      event.preventDefault()
      setOpen(false)
      toggle.current?.focus({ preventScroll: true })
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  async function importBackup(file: File) {
    if (operation) return

    setOperation('import')
    setNotice(null)
    try {
      const result = await importAppBackup(file)
      onImport(result)
      const added = `${result.imported} ${result.imported === 1 ? 'note' : 'notes'} added`
      const kept = `${result.skipped} existing ${result.skipped === 1 ? 'note' : 'notes'} kept`
      setNotice({ message: `Data imported. ${added}, ${kept}.` })
    } catch (error) {
      const invalid = error instanceof NoteStorageError && error.reason === 'invalid-backup'
      setNotice({ message: invalid ? 'Choose a valid World Atlas backup file.' : 'Could not import your data.', error: true })
    } finally {
      setOperation(null)
    }
  }

  async function exportBackup() {
    if (operation) return

    setOperation('export')
    setNotice(null)
    try {
      downloadBackup(await exportAppBackup({ solvedCountries: [...solvedCountries], clears, theme }))
      setNotice({ message: 'Backup file downloaded.' })
    } catch {
      setNotice({ message: 'Could not export your data.', error: true })
    } finally {
      setOperation(null)
    }
  }

  return (
    <div ref={controls} className="backup-controls">
      <button
        ref={toggle}
        type="button"
        className="icon-button backup-controls__toggle"
        aria-label="Backup"
        aria-expanded={open}
        aria-controls={panelId}
        title="Backup"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setOpen(!open)
        }}
      >
        <Archive size={17} aria-hidden="true" />
        <span>Backup</span>
      </button>
      <div id={panelId} className="backup-controls__panel" role="group" aria-label="Data backup" hidden={!open}>
        <div className="backup-controls__actions">
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void importBackup(file)
            }}
          />
          <button type="button" className="button button-secondary" disabled={Boolean(operation)} onClick={() => fileInput.current?.click()}>
            <Upload size={15} aria-hidden="true" /> Import data
          </button>
          <button type="button" className="button button-secondary" disabled={Boolean(operation)} onClick={exportBackup}>
            <Download size={15} aria-hidden="true" /> Export data
          </button>
        </div>
        <p>Backups include notes, images, quiz progress, and your theme. Import keeps existing notes.</p>
        {status && (
          <p className={notice?.error ? 'backup-controls__error' : 'backup-controls__status'} aria-hidden="true">{status}</p>
        )}
      </div>
      <p className="backup-controls__announcement" role="status">{status}</p>
    </div>
  )
}
