import { Check, MapPin, MessageCircle, Shuffle, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { atlasUrl, type AtlasGeography, type City, type Country } from '../atlas'
import { CountryMap } from './WorldMap'

type ResultDialogProps = {
  country: Country
  geography: AtlasGeography
  onClose: () => void
  onNext?: () => void
}

function CityName({ city }: { city: City }) {
  return (
    <span className="city-name">
      {city.nameEn}{city.nameLocal && <> (<bdi>{city.nameLocal}</bdi>)</>}
    </span>
  )
}

export function ResultDialog({ country, geography, onClose, onNext }: ResultDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const capitalLabel = country.capitalLabelEn ?? 'Capital'
  const cityHeading = country.cities.length ? 'Capital and major cities' : capitalLabel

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
          <div className="result-flag"><img src={atlasUrl(country.flag)} alt={`Flag of ${country.nameEn}`} /></div>
          <div>
            {onNext && <p className="result-success answer-correct"><Check size={14} strokeWidth={3} aria-hidden="true" /> Correct!</p>}
            <h2 id="result-title">{country.nameEn}</h2>
          </div>
          <button type="button" className="icon-button close-result" aria-label="Close country details" onClick={onClose}>
            <X size={22} aria-hidden="true" />
          </button>
        </header>
        <div className="result-body">
          <div className="result-map"><CountryMap country={country} geography={geography} /></div>
          <div className="result-facts">
            <section className="greeting" aria-labelledby="greeting-title">
              <h3 id="greeting-title"><MessageCircle size={16} aria-hidden="true" /> Greeting in {country.languageEn}</h3>
              <p lang={country.languageTag} dir="auto">{country.greeting}</p>
            </section>
            <section className="result-cities" aria-labelledby="cities-title">
              <h3 id="cities-title"><MapPin size={16} aria-hidden="true" /> {cityHeading}</h3>
              <ul>
                <li><span className="city-dot capital-dot" /><CityName city={country.capital} /><span className="capital-label">{capitalLabel}</span></li>
                {country.cities.map((city) => <li key={city.name}><span className="city-dot" /><CityName city={city} /></li>)}
              </ul>
              {country.capitalNoteEn && <p className="capital-note">{country.capitalNoteEn}</p>}
            </section>
          </div>
        </div>
        <footer className="result-footer">
          <button type="button" className="button button-secondary" onClick={onClose}>Close</button>
          {onNext && (
            <button type="button" className="button button-primary" onClick={onNext}><Shuffle size={17} aria-hidden="true" /> Next question</button>
          )}
        </footer>
      </article>
    </dialog>
  )
}
