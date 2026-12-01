import { Check, MapPin, MessageCircle, Shuffle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { atlasUrl, type AtlasGeography, type Country } from '../atlas'
import { CountryMap } from './WorldMap'

type ResultDialogProps = {
  country: Country
  geography: AtlasGeography
  onClose: () => void
  onNext: () => void
}

export function ResultDialog({ country, geography, onClose, onNext }: ResultDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const capitalLabel = country.capitalLabel ?? '首都'
  const cityHeading = country.cities.length ? '首都・主な都市' : capitalLabel

  useEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="result-dialog"
      aria-labelledby="result-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <article className="result-card">
        <header className="result-header">
          <div className="result-flag"><img src={atlasUrl(country.flag)} alt={`${country.name}の国旗`} /></div>
          <div>
            <p className="result-success"><Check size={14} strokeWidth={3} aria-hidden="true" /> 正解！</p>
            <h2 id="result-title">{country.name}</h2>
          </div>
          <button type="button" className="icon-button close-result" aria-label="解説を閉じる" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="result-body">
          <div className="result-map"><CountryMap country={country} geography={geography} /></div>
          <div className="result-facts">
            <section className="greeting" aria-label="現地のあいさつ">
              <h3><MessageCircle size={16} aria-hidden="true" /> {country.language}のあいさつ</h3>
              <p lang={country.languageTag} dir="auto">{country.greeting}</p>
            </section>
            <section className="result-cities" aria-labelledby="cities-title">
              <h3 id="cities-title"><MapPin size={16} aria-hidden="true" /> {cityHeading}</h3>
              <ul>
                <li><span className="city-dot capital-dot" />{country.capital.name}<span className="capital-label">{capitalLabel}</span></li>
                {country.cities.map((city) => <li key={city.name}><span className="city-dot" />{city.name}</li>)}
              </ul>
              {country.capitalNote && <p className="capital-note">{country.capitalNote}</p>}
            </section>
          </div>
        </div>
        <footer className="result-footer">
          <button type="button" className="button button-secondary" onClick={onClose}>閉じる</button>
          <button type="button" className="button button-primary" onClick={onNext}><Shuffle size={17} aria-hidden="true" /> 次の問題</button>
        </footer>
      </article>
    </dialog>
  )
}
