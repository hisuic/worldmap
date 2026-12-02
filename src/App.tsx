import { CircleX, Map, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { loadAtlas, type Atlas, type Country } from './atlas'
import { ExploreTools } from './components/ExploreTools'
import { FlagGallery } from './components/FlagGallery'
import { QuizPanel, type Round } from './components/QuizPanel'
import { ResultDialog } from './components/ResultDialog'
import { ThemeToggle } from './components/ThemeToggle'
import { WorldMap } from './components/WorldMap'

const storageKey = 'worldmap.mastered'
const noCountries: Country[] = []

function readMastered(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (Array.isArray(saved)) return new Set(saved.filter((code): code is string => typeof code === 'string'))
  } catch {
    // The quiz also works if the browser blocks storage.
  }
  return new Set()
}

function focusElement(id: string, scroll = false) {
  requestAnimationFrame(() => {
    const element = document.getElementById(id)
    element?.focus({ preventScroll: true })
    if (scroll || window.matchMedia('(max-width: 800px)').matches) {
      element?.scrollIntoView({ block: 'start' })
    }
  })
}

function focusMapCountry(code: string) {
  const previousFocus = document.activeElement
  requestAnimationFrame(() => {
    if (document.activeElement !== previousFocus && document.activeElement !== document.body) return
    document.querySelector<SVGGElement>(`[data-country-code="${code}"]`)?.focus({ preventScroll: true })
  })
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mastered, setMastered] = useState(readMastered)
  const [mode, setMode] = useState<'quiz' | 'explore'>('quiz')
  const [countryFocus, setCountryFocus] = useState<{ code: string }>()
  const [round, setRound] = useState<Round | null>(null)
  const [details, setDetails] = useState<Country | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    loadAtlas(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          const collator = new Intl.Collator('en')
          data.countries.sort((first, second) => collator.compare(first.nameEn, second.nameEn))
          setAtlas(data)
        }
      },
      () => {
        if (!controller.signal.aborted) setLoadFailed(true)
      },
    )
    return () => controller.abort()
  }, [attempt])

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...mastered]))
    } catch {
      // Storage restrictions do not affect the current session.
    }
  }, [mastered])

  const countries = atlas?.countries ?? noCountries
  const completedCount = countries.filter((country) => mastered.has(country.code)).length
  const exploring = mode === 'explore'

  function selectFlag(country: Country) {
    setDetails(null)
    setRound({ stage: 'name', country })
    focusElement('quiz-title')
  }

  function selectRandom() {
    const others = countries.filter((country) => country.code !== round?.country.code)
    const unanswered = others.filter((country) => !mastered.has(country.code))
    const pool = unanswered.length ? unanswered : others
    const country = pool[Math.floor(Math.random() * pool.length)]
    if (country) selectFlag(country)
  }

  function selectName(country: Country) {
    if (round?.stage !== 'name') return

    if (round.country.code === country.code) {
      setRound({ stage: 'map', country: round.country })
      focusElement('map-panel')
    } else {
      setRound({ ...round, wrongName: country.code })
    }
  }

  function selectLocation(code: string) {
    if (exploring) {
      const country = countries.find((entry) => entry.code === code)
      if (country) setDetails(country)
      return
    }
    if (round?.stage !== 'map') return

    if (round.country.code === code) {
      setMastered((previous) => new Set(previous).add(code))
      setRound({ stage: 'done', country: round.country })
      setDetails(round.country)
    } else {
      setRound({ ...round, wrongCode: code })
    }
  }

  function showFlags() {
    setRound(null)
    focusElement('flags-title', true)
  }

  function focusExploreCountry(country: Country) {
    setCountryFocus({ code: country.code })
    focusMapCountry(country.code)
  }

  function closeResult() {
    setDetails(null)
    if (exploring && details) {
      focusMapCountry(details.code)
    } else {
      focusElement('quiz-title')
    }
  }

  return (
    <>
      <header className="site-header">
        <h1>
          <a className="brand" href={import.meta.env.BASE_URL}>
            <span className="brand-icon"><Map size={18} strokeWidth={1.8} aria-hidden="true" /></span>
            World Atlas
          </a>
        </h1>
        <div className="mode-switch" role="group" aria-label="Atlas mode">
          <button type="button" aria-pressed={!exploring} onClick={() => setMode('quiz')}>Quiz</button>
          <button type="button" aria-pressed={exploring} onClick={() => setMode('explore')}>Explore</button>
        </div>
        <div className="header-tools">
          {atlas && !exploring && (
            <div className="progress-summary">
              <span><span className="progress-label">Solved </span><strong>{completedCount}</strong> / {countries.length}</span>
              <progress max={countries.length} value={completedCount} aria-label="Countries solved" />
            </div>
          )}
          <ThemeToggle />
        </div>
      </header>

      <main className={exploring ? 'workspace is-exploring' : atlas ? 'workspace' : 'workspace is-loading'}>
        <section className="panel map-panel" id="map-panel" tabIndex={-1} aria-label="World map">
          {exploring && atlas && (
            <ExploreTools countries={countries} selectedCode={countryFocus?.code} onSelect={focusExploreCountry} />
          )}
          <div className="map-stage">
            {atlas ? (
              <WorldMap
                geography={atlas.geography}
                countries={countries}
                interactive={exploring || round?.stage === 'map'}
                onSelectCountry={selectLocation}
                countryFocus={exploring ? countryFocus : undefined}
                solvedCountryCodes={exploring ? undefined : mastered}
                incorrectCountryId={!exploring && round?.stage === 'map' ? round.wrongCode : undefined}
                correctCountryId={!exploring && round?.stage === 'done' ? round.country.code : undefined}
              />
            ) : (
              <div className="atlas-loading" role="status">
                {loadFailed ? (
                  <>
                    <p>Could not load the atlas.</p>
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => {
                        setLoadFailed(false)
                        setAttempt((previous) => previous + 1)
                      }}
                    >
                      <RotateCw size={16} aria-hidden="true" /> Try again
                    </button>
                  </>
                ) : <p>Loading map…</p>}
              </div>
            )}
            <div className="map-feedback" role="status">
              {!exploring && round?.stage === 'map' && (
                <span>
                  {round.wrongCode && (
                    <strong className="answer-incorrect"><CircleX size={15} aria-hidden="true" /> Incorrect!</strong>
                  )}
                  <span>Find {round.country.nameEn} on the map.</span>
                </span>
              )}
            </div>
          </div>
        </section>

        {!exploring && round && (
          <QuizPanel
            countries={countries}
            round={round}
            onRandom={selectRandom}
            onName={selectName}
            onFlags={showFlags}
            onResult={() => setDetails(round.country)}
          />
        )}

        {!exploring && atlas && (
          <FlagGallery
            countries={countries}
            mastered={mastered}
            selectedCode={round?.country.code}
            onSelect={selectFlag}
            onRandom={selectRandom}
          />
        )}
      </main>

      {atlas && details && (
        <ResultDialog
          country={details}
          geography={atlas.geography}
          showNotes={exploring}
          onClose={closeResult}
          onNext={exploring ? undefined : selectRandom}
        />
      )}
    </>
  )
}
