// Dodawanie kart bez aparatu: szukanie z licznikiem przy kazdej karcie albo wklejenie calej listy.
import { useMemo, useState } from 'react'
import { idKarty } from '../logika/baza.ts'
import { zarezerwowane } from '../logika/deck.ts'
import { kartyZListy, liczbaKart, parsujListe } from '../logika/lista.ts'
import { magazyn, useDane, useStan } from '../stan/kontekst.ts'
import { szukaj } from './SzukajKarty.tsx'
import { kart, kartDoDodania, Obrazek, Panel } from './wspolne.tsx'

export function Dodawanie({ zamknij }: { zamknij: () => void }) {
  const [sposob, setSposob] = useState<'szukaj' | 'lista'>('szukaj')
  return (
    <Panel tytul="Dodaj bez skanowania" zamknij={zamknij}>
      <div className="przelacznik" role="group" aria-label="Sposób dodawania">
        <button className={sposob === 'szukaj' ? 'wybrany' : ''} onClick={() => setSposob('szukaj')}>
          Po jednej
        </button>
        <button className={sposob === 'lista' ? 'wybrany' : ''} onClick={() => setSposob('lista')}>
          Wklej listę
        </button>
      </div>
      {sposob === 'szukaj' ? <PoJednej /> : <ZListy />}
    </Panel>
  )
}

function PoJednej() {
  const { baza } = useDane()
  const { stany, decki } = useStan()
  const [q, setQ] = useState('')
  const wyniki = useMemo(() => szukaj(baza, q, 30), [baza, q])
  const zajete = useMemo(() => zarezerwowane(decki), [decki])

  return (
    <div>
      <input
        type="search"
        placeholder="Nazwa albo np. TWM 128"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoCorrect="off"
        autoCapitalize="off"
        aria-label="Szukaj karty"
      />
      {q.length < 2 && <p className="cichy">Wpisz nazwę karty albo kod i numer z jej dolnego rogu. Plus dodaje jedną sztukę.</p>}
      {q.length >= 2 && !wyniki.length && <p className="cichy">Nie ma takiej karty w bazie.</p>}
      <ul className="lista-kart">
        {wyniki.map((k) => {
          const id = idKarty(k.set, k.numer)
          const ile = stany[id] ?? 0
          return (
            <li key={id} className={ile ? 'wiersz-karty mam' : 'wiersz-karty'}>
              <Obrazek karta={k} />
              <span className="opis">
                <strong>{k.nazwa}</strong>
                <span className="cichy">
                  {k.set} {k.numer} · {k.rzadkosc || k.typ}
                  {/* Kart zarezerwowanych przez zlozone talie nie da sie tu odjac. */}
                  {zajete[id] ? ` · w decku: ${zajete[id]}` : ''}
                </span>
              </span>
              <span className="licznik">
                <button aria-label={`Mniej: ${k.nazwa} ${id}`} disabled={ile <= (zajete[id] ?? 0)} onClick={() => magazyn.zmien(id, -1)}>
                  −
                </button>
                <strong>{ile}</strong>
                <button aria-label={`Więcej: ${k.nazwa} ${id}`} className="plus" onClick={() => magazyn.zmien(id, 1)}>
                  +
                </button>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function ZListy() {
  const { baza } = useDane()
  const [tekst, setTekst] = useState('')
  const [dodane, setDodane] = useState<[string, number][] | null>(null)
  const pozycje = useMemo(() => parsujListe(tekst, baza), [tekst, baza])
  const karty = useMemo(() => kartyZListy(pozycje, baza), [pozycje, baza])
  const razem = karty.reduce((a, [, ile]) => a + ile, 0)
  const pominiete = liczbaKart(pozycje) - razem

  if (dodane) {
    const n = dodane.reduce((a, [, ile]) => a + ile, 0)
    return (
      <div className="ok-box">
        Dodano {kartDoDodania(n)} do kolekcji.
        <div className="akcje">
          <button
            onClick={() => {
              for (const [id, ile] of dodane) magazyn.zmien(id, -ile)
              setDodane(null)
            }}
          >
            Cofnij
          </button>
          <button
            onClick={() => {
              setDodane(null)
              setTekst('')
            }}
          >
            Wklej następną
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="import">
      <textarea
        rows={9}
        placeholder={'4 Dreepy TWM 128\n3 Boss\'s Orders MEG 114\n8 Fire Energy MEE 10'}
        value={tekst}
        onChange={(e) => setTekst(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Lista kart do dodania"
      />
      {pozycje.length > 0 && (
        <p className="cichy">
          Rozpoznane: {kart(razem)}.{pominiete > 0 && ` Pominięte (nie ma ich w bazie albo brak numeru): ${kart(pominiete)}.`}
        </p>
      )}
      {pozycje.some((p) => p.nieznana) && (
        <pre>
          {pozycje
            .filter((p) => p.nieznana)
            .map((p) => p.nieznana)
            .join('\n')}
        </pre>
      )}
      <button
        className="glowny"
        disabled={!razem}
        onClick={() => {
          for (const [id, ile] of karty) magazyn.zmien(id, ile)
          setDodane(karty)
        }}
      >
        {razem ? `Dodaj ${kartDoDodania(razem)} do kolekcji` : 'Wklej listę powyżej'}
      </button>
    </div>
  )
}
