import { CircleX, Globe, Map, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { atlasUrl, loadAtlas, type Atlas, type Country } from './atlas'
import { FlagGallery } from './components/FlagGallery'
import { QuizPanel, type Round } from './components/QuizPanel'
import { ResultDialog } from './components/ResultDialog'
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

function focusHeading(id: string, scroll = false) {
  requestAnimationFrame(() => {
    const heading = document.getElementById(id)
    heading?.focus({ preventScroll: true })
    if (scroll || window.matchMedia('(max-width: 800px)').matches) {
      heading?.scrollIntoView({ block: 'start' })
    }
  })
}

export default function App() {
  const [atlas, setAtlas] = useState<Atlas | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mastered, setMastered] = useState(readMastered)
  const [round, setRound] = useState<Round | null>(null)
  const [resultOpen, setResultOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    loadAtlas(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          const collator = new Intl.Collator('ja')
          data.countries.sort((first, second) => collator.compare(first.name, second.name))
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

  function selectFlag(country: Country) {
    setResultOpen(false)
    setRound({ stage: 'name', country })
    focusHeading('quiz-title')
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
      focusHeading('map-title')
    } else {
      setRound({ ...round, wrongName: country.code })
    }
  }

  function selectLocation(code: string) {
    if (round?.stage !== 'map') return

    if (round.country.code === code) {
      setMastered((previous) => new Set(previous).add(code))
      setRound({ stage: 'done', country: round.country })
      setResultOpen(true)
    } else {
      setRound({ ...round, wrongCode: code })
    }
  }

  function showFlags() {
    setRound(null)
    focusHeading('flags-title', true)
  }

  function closeResult() {
    setResultOpen(false)
    focusHeading('quiz-title')
  }

  return (
    <>
      <header className="site-header">
        <div className="page-width site-header-inner">
          <a className="brand" href={import.meta.env.BASE_URL} aria-label="世界地図帳 ホーム">
            <span className="brand-icon"><Map size={23} strokeWidth={1.8} aria-hidden="true" /></span>
            <span>世界地図帳</span>
          </a>
          {atlas && (
            <div className="progress-summary">
              <span>正解した国 <strong>{completedCount}</strong><span className="progress-total"> / {countries.length}</span></span>
              <progress max={countries.length} value={completedCount} aria-label="正解した国の割合" />
            </div>
          )}
        </div>
      </header>

      <main className="page-width">
        <div className="page-intro">
          <h1>国旗と世界地図</h1>
          <p>国旗を選び、国名と世界地図上の場所を当てましょう。</p>
        </div>
        <div className="workspace">
          <section className="panel map-panel" aria-labelledby="map-title">
            <header className="panel-header">
              <h2 id="map-title" tabIndex={-1}><Globe size={19} aria-hidden="true" />世界地図</h2>
              <div className="map-feedback" role="status">
                {round?.stage === 'map' && (
                  round.wrongCode
                    ? <span className="error"><CircleX size={15} aria-hidden="true" /> 不正解。もう一度選んでください。</span>
                    : <span className="map-instruction">地図から場所を選んでください。</span>
                )}
              </div>
            </header>
            <div className="map-stage">
              {atlas ? (
                <WorldMap
                  geography={atlas.geography}
                  countries={countries}
                  interactive={round?.stage === 'map'}
                  onSelectCountry={selectLocation}
                  incorrectCountryId={round?.stage === 'map' ? round.wrongCode : undefined}
                  correctCountryId={round?.stage === 'done' ? round.country.code : undefined}
                />
              ) : (
                <div className="atlas-loading" role="status">
                  {loadFailed ? (
                    <>
                      <p>地図データを読み込めませんでした。</p>
                      <button
                        className="button button-secondary"
                        type="button"
                        onClick={() => {
                          setLoadFailed(false)
                          setAttempt((previous) => previous + 1)
                        }}
                      >
                        <RotateCw size={16} aria-hidden="true" /> 再読み込み
                      </button>
                    </>
                  ) : <p>地図を読み込み中…</p>}
                </div>
              )}
            </div>
          </section>

          <QuizPanel
            countries={countries}
            round={round}
            onRandom={selectRandom}
            onName={selectName}
            onFlags={showFlags}
            onResult={() => setResultOpen(true)}
          />
        </div>

        {atlas && (
          <FlagGallery
            countries={countries}
            mastered={mastered}
            selectedCode={round?.country.code}
            onSelect={selectFlag}
            onRandom={selectRandom}
          />
        )}
      </main>

      <footer className="page-width site-footer">
        <a href={atlasUrl('atlas/credits.txt')}>データの出典とライセンス</a>
      </footer>

      {atlas && resultOpen && round?.stage === 'done' && (
        <ResultDialog country={round.country} geography={atlas.geography} onClose={closeResult} onNext={selectRandom} />
      )}
    </>
  )
}
