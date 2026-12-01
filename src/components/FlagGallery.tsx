import { Check, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { atlasUrl, type Country } from '../atlas'

const regions = ['すべて', 'アジア', 'ヨーロッパ', 'アフリカ', '北アメリカ', '南アメリカ', 'オセアニア']

type FlagGalleryProps = {
  countries: Country[]
  mastered: ReadonlySet<string>
  selectedCode?: string
  onSelect: (country: Country) => void
  onRandom: () => void
}

export function FlagGallery({ countries, mastered, selectedCode, onSelect, onRandom }: FlagGalleryProps) {
  const [region, setRegion] = useState(regions[0])
  const visible = countries.filter((country) => region === regions[0] || country.region === region)

  return (
    <section className="gallery" id="flag-gallery" aria-labelledby="flags-title">
      <div className="gallery-heading">
        <h2 id="flags-title" tabIndex={-1}>国旗一覧</h2>
        <span className="flag-count">{visible.length}か国</span>
        {!selectedCode && (
          <button className="button button-primary gallery-random" type="button" onClick={onRandom}>
            <Shuffle size={15} aria-hidden="true" /> ランダムに出題
          </button>
        )}
      </div>
      <div className="region-filters" role="group" aria-label="地域で絞り込む">
        {regions.map((filter) => (
          <button key={filter} type="button" aria-pressed={region === filter} onClick={() => setRegion(filter)}>
            {filter}
          </button>
        ))}
      </div>
      <div className="flag-scroll">
        <ul className="flag-grid">
          {visible.map((country, index) => {
            const completed = mastered.has(country.code)
            return (
              <li key={country.code}>
                <button
                  type="button"
                  className="flag-tile"
                  aria-label={`国旗 ${index + 1}${completed ? '（正解済み）' : ''}`}
                  aria-pressed={country.code === selectedCode}
                  onClick={() => onSelect(country)}
                >
                  <img className="flag-preview" src={atlasUrl(country.flag)} alt="" loading="lazy" decoding="async" />
                  {completed && <span className="flag-completed"><Check size={12} strokeWidth={3} aria-hidden="true" /></span>}
                </button>
              </li>
            )
          })}
        </ul>
        <footer className="site-footer">
          <a href={atlasUrl('atlas/credits.txt')}>データの出典とライセンス</a>
        </footer>
      </div>
    </section>
  )
}
