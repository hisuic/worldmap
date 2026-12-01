import { Check, CircleCheck, CircleX, Flag, Search } from 'lucide-react'
import { useState } from 'react'
import { atlasUrl, type Country } from '../atlas'

export type Round =
  | { stage: 'name'; country: Country; wrongName?: string }
  | { stage: 'map'; country: Country; wrongCode?: string }
  | { stage: 'done'; country: Country }

type QuizPanelProps = {
  countries: Country[]
  round: Round
  onRandom: () => void
  onName: (country: Country) => void
  onFlags: () => void
  onResult: () => void
}

function normalizedName(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (kana) =>
    String.fromCharCode(kana.charCodeAt(0) - 0x60),
  )
}

function NameChoices({
  countries,
  wrongName,
  onName,
}: {
  countries: Country[]
  wrongName?: string
  onName: (country: Country) => void
}) {
  const [query, setQuery] = useState('')
  const normalizedQuery = normalizedName(query.trim())
  const choices = countries.filter((country) => normalizedName(country.name).includes(normalizedQuery))

  return (
    <>
      <label className="name-search">
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          aria-label="国名を検索"
          placeholder="国名を検索"
          value={query}
          onChange={({ target }) => setQuery(target.value)}
        />
      </label>
      <ul className="name-choices" aria-label="国名の候補">
        {choices.map((country) => (
          <li key={country.code}>
            <button
              type="button"
              className={country.code === wrongName ? 'wrong-choice' : undefined}
              onClick={() => onName(country)}
            >
              {country.name}
            </button>
          </li>
        ))}
        {choices.length === 0 && <li className="empty-choices">該当する国名がありません。</li>}
      </ul>
    </>
  )
}

export function QuizPanel({ countries, round, onRandom, onName, onFlags, onResult }: QuizPanelProps) {
  const nameDone = round.stage !== 'name'

  return (
    <section className="panel quiz-panel" aria-labelledby="quiz-title">
      <header className="panel-header">
        <h2 id="quiz-title" tabIndex={-1}><Flag size={18} aria-hidden="true" />クイズ</h2>
        <button className="text-button change-flag" type="button" onClick={onFlags}>別の国旗を選ぶ</button>
      </header>
      <ol className="quiz-steps" aria-label="クイズの進み具合">
        <li className={nameDone ? 'step-complete' : 'step-active'} aria-current={!nameDone ? 'step' : undefined}>
          <span>{nameDone ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '1'}</span>
          国名を当てる
        </li>
        <li className={round.stage === 'map' ? 'step-active' : round.stage === 'done' ? 'step-complete' : ''} aria-current={round.stage === 'map' ? 'step' : undefined}>
          <span>{round.stage === 'done' ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '2'}</span>
          場所を当てる
        </li>
      </ol>
      <div className="quiz-round">
        <div className="round-prompt">
          <div className="round-flag">
            <img src={atlasUrl(round.country.flag)} alt="" />
          </div>
          {round.stage === 'name' ? <h3>どこの国の国旗？</h3> : (
            <div>
              <p className="answer-status" role="status">
                <CircleCheck size={16} aria-hidden="true" /> {round.stage === 'map' ? '国名は正解！' : '正解！'}
              </p>
              <h3>{round.country.name}</h3>
            </div>
          )}
        </div>
        {round.stage === 'name' && (
          <>
            <NameChoices key={round.country.code} countries={countries} wrongName={round.wrongName} onName={onName} />
            <div className="name-feedback" role="status">
              {round.wrongName && <><CircleX size={15} aria-hidden="true" /> 不正解。もう一度選んでください。</>}
            </div>
          </>
        )}
        {round.stage === 'done' && (
          <div className="quiz-actions">
            <button className="button button-secondary" type="button" onClick={onResult}>解説を見る</button>
            <button className="button button-primary" type="button" onClick={onRandom}>次の問題</button>
          </div>
        )}
      </div>
    </section>
  )
}
