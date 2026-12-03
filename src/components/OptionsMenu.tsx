import { Moon, Settings, Sun } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ThemePreference } from '../country-notes'
import type { Theme } from '../theme'
import { BackupControls, type BackupImport } from './BackupControls'
import './OptionsMenu.css'

type OptionsMenuProps = {
  theme: Theme
  themePreference: ThemePreference
  onThemeChange: (theme: Theme) => void
  solvedCountries: ReadonlySet<string>
  clears: number
  onImport: (result: BackupImport) => void
}

const themes = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
] as const

export function OptionsMenu({
  theme,
  themePreference,
  onThemeChange,
  solvedCountries,
  clears,
  onImport,
}: OptionsMenuProps) {
  const panelId = useId()
  const themeHeadingId = useId()
  const backupHeadingId = useId()
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const menu = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return

    function closeOutside(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setOpen(false)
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

  return (
    <div ref={menu} className="options-menu">
      <button
        ref={toggle}
        type="button"
        className="icon-button options-menu__toggle"
        aria-label="Options"
        aria-expanded={open}
        aria-controls={panelId}
        title="Options"
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setOpen(!open)
        }}
      >
        <Settings size={17} aria-hidden="true" />
        <span>Options</span>
      </button>
      <div id={panelId} className="options-menu__panel" role="group" aria-label="Options" hidden={!open}>
        <section className="options-menu__section" aria-labelledby={themeHeadingId}>
          <h2 id={themeHeadingId}>Theme</h2>
          <div className="options-menu__choices">
            {themes.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                className="button button-secondary"
                aria-pressed={theme === value}
                onClick={() => onThemeChange(value)}
              >
                <Icon size={15} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
        </section>
        <section className="options-menu__section" aria-labelledby={backupHeadingId}>
          <h2 id={backupHeadingId}>Backup</h2>
          <BackupControls
            solvedCountries={solvedCountries}
            clears={clears}
            theme={themePreference}
            onImport={onImport}
            onStatusChange={setAnnouncement}
          />
        </section>
      </div>
      <p className="options-menu__announcement" role="status">{announcement}</p>
    </div>
  )
}
