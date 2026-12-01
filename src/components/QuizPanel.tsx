import { ArrowDown, Check, CircleCheck, CircleX, Flag, MapPin, Search, Shuffle } from 'lucide-react'
import { useState } from 'react'
import { atlasUrl, type Country } from '../atlas'

export type Round =
  | { stage: 'name'; country: Country; wrongName?: string }
  | { stage: 'map'; country: Country; wrongCode?: string }
  | { stage: 'done'; country: Country }

type QuizPanelProps = {
  countries: Country[]
  round: Round | null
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
  const nameDone = round?.stage === 'map' || round?.stage === 'done'

  return (
    <section className={round ? 'panel quiz-panel' : 'panel quiz-panel is-idle'} aria-labelledby="quiz-title">
      <header className="panel-header">
        <h2 id="quiz-title" tabIndex={-1}><Flag size={18} aria-hidden="true" />クイズ</h2>
      </header>
      <ol className="quiz-steps" aria-label="クイズの進み具合">
        <li className={nameDone ? 'step-complete' : 'step-active'} aria-current={!nameDone ? 'step' : undefined}>
          <span>{nameDone ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '1'}</span>
          国名を当てる
        </li>
        <li className={round?.stage === 'map' ? 'step-active' : round?.stage === 'done' ? 'step-complete' : ''} aria-current={round?.stage === 'map' ? 'step' : undefined}>
          <span>{round?.stage === 'done' ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : '2'}</span>
          場所を当てる
        </li>
      </ol>
      {!round ? (
        <div className="quiz-idle">
          <span className="idle-flag"><Flag size={26} strokeWidth={1.6} aria-hidden="true" /></span>
          <h3>国旗を選ぶ</h3>
          <p>下の一覧から好きな国旗を選ぶか、<br />ランダムに出題できます。</p>
          <button type="button" className="button button-primary" onClick={onRandom} disabled={countries.length === 0}>
            <Shuffle size={17} aria-hidden="true" /> ランダムに出題
          </button>
        </div>
      ) : (
        <div className="quiz-round">
          <div className="round-flag">
            <img src={atlasUrl(round.country.flag)} alt="" />
          </div>
          {round.stage === 'name' && (
            <>
              <h3>どこの国の国旗？</h3>
              <NameChoices key={round.country.code} countries={countries} wrongName={round.wrongName} onName={onName} />
              <div className="name-feedback" role="status">
                {round.wrongName && <><CircleX size={15} aria-hidden="true" /> 不正解。もう一度選んでください。</>}
              </div>
            </>
          )}
          {round.stage === 'map' && (
            <>
              <p className="answer-status success" role="status"><CircleCheck size={16} aria-hidden="true" /> 国名は正解！</p>
              <h3>{round.country.name}</h3>
              <p className="quiz-help"><MapPin size={16} aria-hidden="true" /> 世界地図で場所を選んでください。</p>
            </>
          )}
          {round.stage === 'done' && (
            <>
              <p className="answer-status success" role="status"><CircleCheck size={16} aria-hidden="true" /> 正解！</p>
              <h3>{round.country.name}</h3>
              <div className="quiz-actions">
                <button className="button button-secondary" type="button" onClick={onResult}>解説を見る</button>
                <button className="button button-primary" type="button" onClick={onRandom}>次の問題</button>
              </div>
            </>
          )}
          <button className="text-button change-flag" type="button" onClick={onFlags}>
            別の国旗を選ぶ <ArrowDown size={15} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}
