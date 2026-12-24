import { useMemo, useState, type ReactNode } from 'react'
import { idKarty } from '../logika/baza.ts'
import { brakiZlozonego, eksportBrakow, odepnij, policz, rozloz, zloz, type Dzial, type Wiersz } from '../logika/deck.ts'
import { liczbaKart } from '../logika/lista.ts'
import type { Deck } from '../logika/typy.ts'
import { magazyn, useDane, useStan } from '../stan/kontekst.ts'
import { nowyId } from '../stan/magazyn.ts'
import { Szczegoly } from './Kolekcja.tsx'
import { dzien, euro, kart, kartBraku, kartDoDodania, Obrazek, Postep } from './wspolne.tsx'

const DZIALY: [Dzial, string][] = [
  ['Pokemon', 'Pokémon'],
  ['Trainer', 'Trainer'],
  ['Energy', 'Energy'],
]

export function WidokDecku({
  deck,
  zapisany,
  wroc,
  poZapisie,
  naglowek,
}: {
  deck: Deck
  zapisany: boolean
  wroc: () => void
  /** Deck z rankingu po zapisaniu staje sie wlasnym deckiem. */
  poZapisie?: (id: string) => void
  /** Np. wybor listy z rankingu, pod przyciskiem powrotu. */
  naglowek?: ReactNode
}) {
  const { baza, meta } = useDane()
  const { stany, decki } = useStan()
  const [tylkoWolne, setTylkoWolne] = useState(false)
  const [zZajetymi, setZZajetymi] = useState(false)
  const [skopiowane, setSkopiowane] = useState('')
  const [otwarta, setOtwarta] = useState<string | null>(null)

  const w = useMemo(() => policz(deck, stany, decki, baza, tylkoWolne), [deck, stany, decki, baza, tylkoWolne])
  const niekompletny = brakiZlozonego(deck, baza)
  const nieznane = deck.pozycje.filter((p) => p.nieznana)
  const razem = liczbaKart(deck.pozycje)
  const braki = eksportBrakow(w, zZajetymi)

  const kopiuj = async () => {
    try {
      await navigator.clipboard.writeText(braki)
      setSkopiowane('Skopiowano. Wklej na limitlesstcg.com/tools/proxies')
    } catch {
      setSkopiowane('Nie udało się skopiować. Zaznacz tekst poniżej.')
    }
  }

  const utrwal = (d: Deck) => {
    if (zapisany) return magazyn.zapiszDeck(d)
    const id = nowyId()
    magazyn.zapiszDeck({ ...d, id })
    poZapisie?.(id)
  }

  // Karty z listy, ktorych brakuje, a ktore da sie dodac do kolekcji jednym ruchem.
  const doDodania = w.wiersze.flatMap((x) => {
    const karta = x.pozycja.set && x.pozycja.numer && !x.pozycja.nieznana ? baza.znajdz(x.pozycja.set, x.pozycja.numer) : undefined
    return karta && x.brak > 0 ? [[idKarty(karta.set, karta.numer), x.brak] as const] : []
  })
  const ileDoDodania = doDodania.reduce((a, [, ile]) => a + ile, 0)
  const mamBrakujace = () => {
    if (!confirm(`Dodać do kolekcji ${kartDoDodania(ileDoDodania)} z tej listy, których tu brakuje? Zrób to tylko, jeśli naprawdę je masz.`)) return
    for (const [id, ile] of doDodania) magazyn.zmien(id, ile)
  }

  const odepnijZ = (id: string, wiersz: Wiersz) => {
    const inny = decki.find((d) => d.id === id)
    if (inny && wiersz.grupa) magazyn.zapiszDeck(odepnij(inny, wiersz.grupa, wiersz.zajete, baza))
  }

  return (
    <section>
      <button className="wroc" onClick={wroc}>
        ‹ Wróć
      </button>
      {naglowek}
      {zapisany ? (
        <input
          className="nazwa-decku"
          aria-label="Nazwa decku"
          defaultValue={deck.nazwa}
          onBlur={(e) => e.target.value.trim() && e.target.value !== deck.nazwa && magazyn.zapiszDeck({ ...deck, nazwa: e.target.value.trim() })}
        />
      ) : (
        <h2>{deck.nazwa}</h2>
      )}

      <div className={`werdykt ${w.rodzaj}`} role="status">
        {w.rodzaj === 'mozna' && <strong>Możesz złożyć</strong>}
        {w.rodzaj === 'po-odpieciu' && <strong>Możesz złożyć po odpięciu kart z decku {w.deckiDoOdpiecia.join(', ')}</strong>}
        {w.rodzaj === 'brakuje' && (
          <strong>
            Brakuje {kartBraku(w.brakuje)}
            {w.koszt > 0 ? `, około ${euro(w.koszt)}` : w.kosztNiepelny ? ', brak ceny' : ''}
          </strong>
        )}
        <Postep mam={razem - w.brakuje} z={razem} />
        <small>
          Masz {razem - w.brakuje} z {razem}.
          {w.rodzaj === 'brakuje' && (
            <>
              {' '}
              {w.kosztNiepelny && 'Suma niepełna: część kart nie ma ceny. '}
              Ceny Cardmarket z {dzien(meta.ceny ?? '2026-12-23')}, najtańsze równoważne wydanie.
            </>
          )}
        </small>
      </div>

      {ileDoDodania > 0 && (
        <button className="szeroki" onClick={mamBrakujace}>
          Mam te karty ({ileDoDodania}): dodaj bez skanowania
        </button>
      )}

      {deck.zlozony && (
        <div className={niekompletny ? 'uwaga-box' : 'ok-box'}>
          {niekompletny ? `Złożony, ale niekompletny: brakuje w nim ${kartBraku(niekompletny)}.` : 'Ten deck jest złożony, karty są zarezerwowane.'}
        </div>
      )}
      {razem !== 60 && <div className="uwaga-box">Ta lista ma {kart(razem)}, a deck powinien mieć 60.</div>}
      {nieznane.length > 0 && (
        <div className="uwaga-box">
          Nierozpoznane linie (liczone jako braki):
          <ul>
            {nieznane.map((p, i) => (
              <li key={i}>
                <code>{p.nieznana}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="przelacznik" role="group" aria-label="Sposób liczenia">
        <button className={!tylkoWolne ? 'wybrany' : ''} onClick={() => setTylkoWolne(false)}>
          Licz całą kolekcję
        </button>
        <button className={tylkoWolne ? 'wybrany' : ''} onClick={() => setTylkoWolne(true)}>
          Licz tylko wolne
        </button>
      </div>

      {DZIALY.map(([dzial, tytul]) => {
        const wiersze = w.wiersze.filter((x) => x.dzial === dzial)
        if (!wiersze.length) return null
        return (
          <div key={dzial}>
            <h3>
              {tytul} <span className="cichy">{wiersze.reduce((a, x) => a + x.potrzeba, 0)}</span>
            </h3>
            <div className="siatka">
              {wiersze.flatMap((x, i) => {
                const karta = x.pozycja.set && x.pozycja.numer ? baza.znajdz(x.pozycja.set, x.pozycja.numer) : undefined
                // Dotkniecie karty pozwala od razu poprawic, ile sztuk mam.
                const kafel = (klucz: string, ile: number, klasa: string, dopisek?: string) => (
                  <button key={`${i}${klucz}`} className={`kafel ${klasa}`} disabled={!karta} onClick={() => karta && setOtwarta(idKarty(karta.set, karta.numer))}>
                    <Obrazek karta={karta} nazwa={x.pozycja.nazwa} />
                    <span className="ile">×{ile}</span>
                    {dopisek && <span className="etykieta">{dopisek}</span>}
                    <span className="podpis">
                      {x.pozycja.nazwa} {x.pozycja.set} {x.pozycja.numer}
                    </span>
                  </button>
                )
                return [
                  x.wolne > 0 && kafel('w', x.wolne, ''),
                  x.zajete > 0 && (
                    <div key={`${i}z`} className="kafel-z">
                      {kafel('zk', x.zajete, tylkoWolne ? 'zajety szary' : 'zajety', `w decku ${x.wDeckach.map((d) => d.nazwa).join(', ')}`)}
                      {x.wDeckach.map((d) => (
                        <button key={d.id} className="maly-guzik" onClick={() => odepnijZ(d.id, x)}>
                          Odepnij z decku {d.nazwa}
                        </button>
                      ))}
                    </div>
                  ),
                  x.brak > 0 && kafel('b', x.brak, 'szary'),
                ]
              })}
            </div>
          </div>
        )
      })}

      <div className="akcje">
        {!deck.zlozony && (
          <button className="glowny" onClick={() => utrwal(zloz(deck, stany, decki, baza))}>
            Złożyłem ten deck
          </button>
        )}
        {deck.zlozony && niekompletny > 0 && (
          <button className="glowny" onClick={() => magazyn.zapiszDeck(zloz(deck, stany, decki, baza))}>
            Dobierz wolne karty
          </button>
        )}
        {deck.zlozony && <button onClick={() => magazyn.zapiszDeck(rozloz(deck))}>Rozłóż deck</button>}
        {!zapisany && <button onClick={() => utrwal(deck)}>Zapisz do moich decków</button>}
      </div>

      <div className="eksport">
        <h3>Braki do wydruku</h3>
        <label>
          <input type="checkbox" checked={zZajetymi} onChange={(e) => setZZajetymi(e.target.checked)} /> dolicz karty zajęte w innych deckach
        </label>
        <button onClick={kopiuj} disabled={!braki}>
          {braki ? 'Kopiuj braki' : 'Nic do wydrukowania'}
        </button>
        {skopiowane && <p className="cichy">{skopiowane}</p>}
        {braki && <pre>{braki}</pre>}
      </div>

      {zapisany && (
        <button
          className="grozny"
          onClick={() => {
            if (confirm(`Usunąć deck „${deck.nazwa}”? Karty zostaną w kolekcji.`)) {
              magazyn.usunDeck(deck.id)
              wroc()
            }
          }}
        >
          Usuń deck
        </button>
      )}
      {otwarta && <Szczegoly id={otwarta} zamknij={() => setOtwarta(null)} />}
    </section>
  )
}
