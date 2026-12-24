import { useEffect, useMemo, useState } from 'react'
import { brakiZlozonego, policz } from '../logika/deck.ts'
import { liczbaKart, parsujListe } from '../logika/lista.ts'
import type { Deck } from '../logika/typy.ts'
import { magazyn, useDane, useStan } from '../stan/kontekst.ts'
import { nowyId } from '../stan/magazyn.ts'
import { WidokDecku } from './WidokDecku.tsx'
import { euro, kart } from './wspolne.tsx'

type ListaRankingu = { miejsce: number | null; bilans: string; turniej: string; data: string; graczy: number; lista: string }
type Ranking = {
  zaktualizowano: string
  dni: number
  minGraczy: number
  turniejow: number
  graczy: number
  typy: { id: string; nazwa: string; udzial: number; liczba: number; listy: ListaRankingu[] }[]
}

const tymczasowy = (nazwa: string, lista: string, baza: ReturnType<typeof useDane>['baza']): Deck => ({
  id: `ranking:${nazwa}`,
  nazwa,
  pozycje: parsujListe(lista, baza),
  zlozony: false,
  rezerwacje: {},
  zmieniony: 0,
})

export function Decki() {
  const [zakladka, setZakladka] = useState<'moje' | 'popularne'>('moje')
  const [otwarty, setOtwarty] = useState<string | null>(null)
  const [import_, setImport] = useState(false)
  const [typ, setTyp] = useState<{ id: string; lista: number } | null>(null)
  const [ranking, setRanking] = useState<Ranking | null>(null)
  const [bladRankingu, setBladRankingu] = useState('')
  const [sortuj, setSortuj] = useState<'popularnosc' | 'braki'>('popularnosc')
  const { baza } = useDane()
  const { stany, decki } = useStan()

  useEffect(() => {
    if (zakladka !== 'popularne' || ranking) return
    fetch(`${import.meta.env.BASE_URL}dane/decki.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setRanking)
      .catch(() => setBladRankingu('Nie udało się pobrać rankingu. Sprawdź internet.'))
  }, [zakladka, ranking])

  const wiersze = useMemo(() => {
    if (!ranking) return []
    const w = ranking.typy.map((t) => {
      const d = tymczasowy(t.nazwa, t.listy[0].lista, baza)
      return { typ: t, werdykt: policz(d, stany, decki, baza) }
    })
    if (sortuj === 'braki') w.sort((a, b) => a.werdykt.brakuje - b.werdykt.brakuje || b.typ.liczba - a.typ.liczba)
    return w
  }, [ranking, stany, decki, baza, sortuj])

  const wybranyTyp = typ && ranking?.typy.find((t) => t.id === typ.id)
  const deckZRankingu = useMemo(() => {
    if (!wybranyTyp || !typ) return null
    return tymczasowy(wybranyTyp.nazwa, wybranyTyp.listy[typ.lista].lista, baza)
  }, [wybranyTyp, typ, baza])

  const zapisany = otwarty ? decki.find((d) => d.id === otwarty) : undefined
  if (zapisany) return <WidokDecku deck={zapisany} zapisany wroc={() => setOtwarty(null)} />

  if (wybranyTyp && deckZRankingu && typ) {
    return (
      <>
        <WidokDecku
          key={`${typ.id}-${typ.lista}`}
          deck={deckZRankingu}
          naglowek={
            <>
              <label className="wybor-listy">
                Lista
                <select value={typ.lista} onChange={(e) => setTyp({ id: typ.id, lista: Number(e.target.value) })}>
                  {wybranyTyp.listy.map((l, i) => (
                    <option key={i} value={i}>
                      {l.miejsce ? `${l.miejsce}. miejsce` : 'bez miejsca'} z {l.graczy}, {l.bilans}, {l.data}
                    </option>
                  ))}
                </select>
              </label>
              <p className="cichy">{wybranyTyp.listy[typ.lista].turniej}</p>
            </>
          }
          zapisany={false}
          wroc={() => setTyp(null)}
          poZapisie={(id) => {
            setTyp(null)
            setZakladka('moje')
            setOtwarty(id)
          }}
        />
      </>
    )
  }

  return (
    <section>
      <div className="przelacznik">
        <button className={zakladka === 'moje' ? 'wybrany' : ''} onClick={() => setZakladka('moje')}>
          Moje decki
        </button>
        <button className={zakladka === 'popularne' ? 'wybrany' : ''} onClick={() => setZakladka('popularne')}>
          Popularne
        </button>
      </div>

      {zakladka === 'moje' && (
        <>
          {import_ ? (
            <Import
              anuluj={() => setImport(false)}
              gotowe={(id) => {
                setImport(false)
                setOtwarty(id)
              }}
            />
          ) : (
            <button className="glowny" onClick={() => setImport(true)}>
              Wklej listę decku
            </button>
          )}
          {!decki.length && !import_ && <p className="cichy">Nie masz jeszcze decków. Wklej listę z Limitless albo wybierz coś z popularnych.</p>}
          {decki.map((d) => {
            const w = policz(d, stany, decki, baza)
            const niekompletny = brakiZlozonego(d, baza)
            return (
              <button key={d.id} className="pozycja-listy" onClick={() => setOtwarty(d.id)}>
                <span>
                  <strong>{d.nazwa}</strong>
                  {d.zlozony && <em>{niekompletny ? `złożony, brakuje ${niekompletny}` : 'złożony'}</em>}
                </span>
                <span className={`znacznik ${w.rodzaj}`}>
                  {w.rodzaj === 'mozna' ? 'Możesz złożyć' : w.rodzaj === 'po-odpieciu' ? 'Po odpięciu' : `Brakuje ${w.brakuje}`}
                </span>
              </button>
            )
          })}
        </>
      )}

      {zakladka === 'popularne' && (
        <>
          {bladRankingu && !ranking && <p className="uwaga-box">{bladRankingu}</p>}
          {!ranking && !bladRankingu && <p className="cichy">Wczytuję…</p>}
          {ranking && (
            <>
              <p className="cichy">
                {ranking.turniejow} turniejów Standard z ostatnich {ranking.dni} dni (min. {ranking.minGraczy} graczy), stan na{' '}
                {ranking.zaktualizowano}. To turnieje rozgrywane przez platformę Limitless, a nie duże turnieje stacjonarne.
              </p>
              <div className="przelacznik">
                <button className={sortuj === 'popularnosc' ? 'wybrany' : ''} onClick={() => setSortuj('popularnosc')}>
                  Najpopularniejsze
                </button>
                <button className={sortuj === 'braki' ? 'wybrany' : ''} onClick={() => setSortuj('braki')}>
                  Najmniej braków
                </button>
              </div>
              {wiersze.map(({ typ: t, werdykt }) => (
                <button key={t.id} className="pozycja-listy" onClick={() => setTyp({ id: t.id, lista: 0 })}>
                  <span>
                    <strong>{t.nazwa}</strong>
                    <em>{String(t.udzial).replace('.', ',')}% graczy</em>
                  </span>
                  <span className={`znacznik ${werdykt.rodzaj}`}>
                    {werdykt.brakuje
                      ? `brakuje ${werdykt.brakuje} · ${werdykt.koszt ? `${euro(werdykt.koszt)}${werdykt.kosztNiepelny ? ' + bez ceny' : ''}` : 'brak ceny'}`
                      : 'masz wszystko'}
                  </span>
                </button>
              ))}
            </>
          )}
        </>
      )}
    </section>
  )
}

function Import({ gotowe, anuluj }: { gotowe: (id: string) => void; anuluj: () => void }) {
  const { baza } = useDane()
  const [tekst, setTekst] = useState('')
  const [nazwa, setNazwa] = useState('')
  const pozycje = useMemo(() => parsujListe(tekst, baza), [tekst, baza])
  const nieznane = pozycje.filter((p) => p.nieznana).length

  const zapisz = () => {
    const domyslna = pozycje.find((p) => !p.nieznana)?.nazwa ?? 'Deck'
    const deck: Deck = { id: nowyId(), nazwa: nazwa.trim() || domyslna, pozycje, zlozony: false, rezerwacje: {}, zmieniony: Date.now() }
    magazyn.zapiszDeck(deck)
    gotowe(deck.id)
  }

  return (
    <div className="import">
      <input placeholder="Nazwa decku" value={nazwa} onChange={(e) => setNazwa(e.target.value)} />
      <textarea
        rows={10}
        placeholder={'Pokémon: 20\n4 Dreepy TWM 128\n\nTrainer: 26\n3 Boss\'s Orders MEG 114\n\nEnergy: 14\n3 Fire Energy MEE 2'}
        value={tekst}
        onChange={(e) => setTekst(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      {pozycje.length > 0 && (
        <p className="cichy">
          {kart(liczbaKart(pozycje))}
          {nieznane ? `, nierozpoznanych linii: ${nieznane}` : ''}
        </p>
      )}
      <div className="akcje">
        <button className="glowny" disabled={!pozycje.length} onClick={zapisz}>
          Sprawdź deck
        </button>
        <button onClick={anuluj}>Anuluj</button>
      </div>
    </div>
  )
}
