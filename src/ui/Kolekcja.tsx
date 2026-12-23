import { useMemo, useState } from 'react'
import { idKarty, normalizujNazwe, rodzaj, type Rodzaj } from '../logika/baza.ts'
import { nadmiarRezerwacji, odepnijKarte, zarezerwowane } from '../logika/deck.ts'
import { magazyn, useDane, useStan } from '../stan/kontekst.ts'
import { SzukajKarty } from './SzukajKarty.tsx'
import { euro, kart, Obrazek, Panel } from './wspolne.tsx'

type Filtr = 'wszystkie' | 'pokemony' | 'trenerzy' | 'supporterzy' | 'energie' | 'item' | 'tool' | 'stadium'

const PASUJE: Record<Filtr, (r: Rodzaj) => boolean> = {
  wszystkie: () => true,
  pokemony: (r) => r === 'Pokemon',
  trenerzy: (r) => r === 'Item' || r === 'Tool' || r === 'Stadium' || r === 'Supporter',
  supporterzy: (r) => r === 'Supporter',
  energie: (r) => r === 'Energia' || r === 'EnergiaPodstawowa',
  item: (r) => r === 'Item',
  tool: (r) => r === 'Tool',
  stadium: (r) => r === 'Stadium',
}

export function Kolekcja() {
  const { baza } = useDane()
  const { stany, decki } = useStan()
  const [filtr, setFiltr] = useState<Filtr>('wszystkie')
  const [q, setQ] = useState('')
  const [set, setSet] = useState('')
  const [otwarta, setOtwarta] = useState<string | null>(null)
  const [dodawanie, setDodawanie] = useState(false)

  const zajete = useMemo(() => zarezerwowane(decki), [decki])
  const posiadane = useMemo(
    () =>
      Object.entries(stany)
        .flatMap(([id, ile]) => {
          const karta = baza.karta(id)
          return karta ? [{ id, ile, karta }] : []
        })
        .sort((a, b) => a.karta.nazwa.localeCompare(b.karta.nazwa) || a.id.localeCompare(b.id)),
    [stany, baza],
  )
  const widoczne = posiadane.filter(
    ({ karta }) =>
      PASUJE[filtr](rodzaj(karta)) && (!set || karta.set === set) && (!q || normalizujNazwe(karta.nazwa).includes(normalizujNazwe(q))),
  )
  const sety = [...new Set(posiadane.map((x) => x.karta.set))].sort()
  const razem = posiadane.reduce((a, x) => a + x.ile, 0)

  const grupaTrenerow = filtr === 'trenerzy' || filtr === 'item' || filtr === 'tool' || filtr === 'stadium'
  const guzik = (f: Filtr, t: string, aktywny = filtr === f) => (
    <button className={aktywny ? 'wybrany' : ''} onClick={() => setFiltr(f)}>
      {t}
    </button>
  )

  return (
    <section>
      <div className="rzad-glowny">
        <span className="cichy">
          {kart(razem)}, {posiadane.length} różnych
        </span>
        <button onClick={() => setDodawanie(true)}>Dodaj ręcznie</button>
      </div>
      <input type="search" placeholder="Szukaj w kolekcji" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj w kolekcji" />
      <div className="filtry">
        {guzik('wszystkie', 'Wszystkie')}
        {guzik('pokemony', 'Pokémony')}
        {guzik('trenerzy', 'Trenerzy', grupaTrenerow)}
        {guzik('supporterzy', 'Supporterzy')}
        {guzik('energie', 'Energie')}
        <select value={set} onChange={(e) => setSet(e.target.value)} aria-label="Set">
          <option value="">Każdy set</option>
          {sety.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {grupaTrenerow && (
        <div className="filtry">
          {guzik('trenerzy', 'Wszyscy trenerzy')}
          {guzik('item', 'Item')}
          {guzik('tool', 'Tool')}
          {guzik('stadium', 'Stadium')}
        </div>
      )}
      {!posiadane.length && <p className="cichy">Kolekcja jest pusta. Zeskanuj karty albo dodaj je ręcznie.</p>}
      <div className="siatka">
        {widoczne.map(({ id, ile, karta }) => (
          <button key={id} className="kafel" onClick={() => setOtwarta(id)}>
            <Obrazek karta={karta} />
            <span className="ile">{zajete[id] ? `${ile}, wolne ${Math.max(0, ile - zajete[id])}` : ile}</span>
            <span className="podpis">
              {karta.nazwa} {karta.set} {karta.numer}
            </span>
          </button>
        ))}
      </div>
      {otwarta && <Szczegoly id={otwarta} zamknij={() => setOtwarta(null)} />}
      {dodawanie && (
        <Panel tytul="Dodaj kartę" zamknij={() => setDodawanie(false)}>
          <SzukajKarty
            wybierz={(id) => {
              magazyn.zmien(id, 1)
              setDodawanie(false)
              setOtwarta(id)
            }}
          />
        </Panel>
      )}
    </section>
  )
}

function Szczegoly({ id, zamknij }: { id: string; zamknij: () => void }) {
  const { baza } = useDane()
  const { stany, decki } = useStan()
  const [docelowo, setDocelowo] = useState<number | null>(null)
  const karta = baza.karta(id)
  if (!karta) return null
  const ile = stany[id] ?? 0
  const { decki: trzymaja } = nadmiarRezerwacji(id, ile, decki)
  const inne = baza.wydania(baza.grupa(karta)).filter((k) => idKarty(k.set, k.numer) !== id && stany[idKarty(k.set, k.numer)])

  const ustaw = (nowy: number) => {
    if (nowy < 0) return
    if (nadmiarRezerwacji(id, nowy, decki).nadmiar > 0) return setDocelowo(nowy)
    magazyn.zmien(id, nowy - ile)
  }
  const odepnijZ = (deckId: string, sztuk: number) => {
    const d = decki.find((x) => x.id === deckId)
    if (d) magazyn.zapiszDeck(odepnijKarte(d, id, sztuk))
  }
  const pytanie = docelowo !== null ? nadmiarRezerwacji(id, docelowo, decki) : null

  return (
    <Panel tytul={karta.nazwa} zamknij={zamknij}>
      <div className="szczegoly">
        <Obrazek karta={karta} rozmiar="LG" />
      </div>
      <p className="cichy">
        {karta.set} {karta.numer} · {karta.typ} · {karta.rzadkosc} · {karta.eur === null ? 'brak ceny' : euro(karta.eur)}
      </p>
      <div className="licznik">
        <button onClick={() => ustaw(ile - 1)} disabled={!ile} aria-label="Mniej">
          −
        </button>
        <strong>{ile}</strong>
        <button onClick={() => ustaw(ile + 1)} aria-label="Więcej">
          +
        </button>
        <button className="grozny" onClick={() => ustaw(0)} disabled={!ile}>
          Usuń
        </button>
      </div>
      {pytanie && pytanie.nadmiar > 0 && (
        <div className="uwaga-box">
          Ta karta siedzi w deckach. Z którego odpiąć 1 sztukę?
          <div className="akcje">
            {pytanie.decki.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  odepnijZ(d.id, 1)
                  if (pytanie.nadmiar === 1) {
                    magazyn.zmien(id, docelowo! - ile)
                    setDocelowo(null)
                  }
                }}
              >
                {d.nazwa}
              </button>
            ))}
            <button onClick={() => setDocelowo(null)}>Anuluj</button>
          </div>
        </div>
      )}
      {trzymaja.length > 0 && (
        <>
          <h3>W deckach</h3>
          {trzymaja.map((d) => (
            <div key={d.id} className="rzad-glowny">
              <span>
                {d.nazwa}: {d.ile}
              </span>
              <button onClick={() => odepnijZ(d.id, d.ile)}>Odepnij z decku {d.nazwa}</button>
            </div>
          ))}
        </>
      )}
      {inne.length > 0 && (
        <p className="cichy">
          Masz też równoważne wydania: {inne.map((k) => `${k.set} ${k.numer} ×${stany[idKarty(k.set, k.numer)]}`).join(', ')}
        </p>
      )}
    </Panel>
  )
}
