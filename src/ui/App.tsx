import { useEffect, useState } from 'react'
import { Baza } from '../logika/baza.ts'
import { Dane, magazyn, type Meta } from '../stan/kontekst.ts'
import { Decki } from './Decki.tsx'
import { Kolekcja } from './Kolekcja.tsx'
import { Skaner } from './Skaner.tsx'
import { Wiecej } from './Wiecej.tsx'

// Ikony dolnego menu (kreski 24x24).
const ZAKLADKI = [
  ['decki', 'Decki', 'M8 3h10a2 2 0 0 1 2 2v12M4 9a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z'],
  ['skaner', 'Skaner', 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10'],
  ['kolekcja', 'Kolekcja', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
  ['wiecej', 'Więcej', 'M5 12h.01M12 12h.01M19 12h.01'],
] as const

async function json<T>(sciezka: string): Promise<T> {
  const r = await fetch(import.meta.env.BASE_URL + sciezka)
  if (!r.ok) throw new Error(`${sciezka}: HTTP ${r.status}`)
  return r.json()
}

export function App() {
  const [dane, setDane] = useState<{ baza: Baza; meta: Meta } | null>(null)
  const [blad, setBlad] = useState('')
  const [zakladka, setZakladka] = useState<(typeof ZAKLADKI)[number][0]>('decki')

  useEffect(() => {
    magazyn.bladZapisu = () => setBlad('Nie udało się zapisać w telefonie. Zrób kopię do pliku w zakładce „Więcej”.')
    Promise.all([
      json<any>('dane/karty.json'),
      json<any>('dane/sety.json'),
      json<Meta>('dane/meta.json').catch(() => ({ karty: 0 })),
      magazyn.wczytaj(),
    ])
      .then(([karty, sety, meta]) => {
        setDane({ baza: new Baza(karty, sety), meta })
        // Zalogowany wczesniej: synchronizacja rusza od razu, bez wchodzenia w ustawienia.
        if (localStorage.getItem('chmura.konto')) void import('../stan/chmura.ts').catch(() => {})
      })
      .catch((e) => setBlad(`Nie udało się uruchomić aplikacji: ${e.message}`))
  }, [])

  return (
    <>
      <main>
        {blad && <p className="uwaga-box">{blad}</p>}
        {!dane && !blad && <p className="cichy">Wczytuję bazę kart…</p>}
        {dane && (
          <Dane.Provider value={dane}>
            {zakladka === 'decki' && <Decki />}
            {zakladka === 'skaner' && <Skaner />}
            {zakladka === 'kolekcja' && <Kolekcja />}
            {zakladka === 'wiecej' && <Wiecej />}
          </Dane.Provider>
        )}
      </main>
      <nav>
        {ZAKLADKI.map(([id, nazwa, ikona]) => (
          <button key={id} className={zakladka === id ? 'wybrany' : ''} onClick={() => setZakladka(id)} aria-current={zakladka === id}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ikona} />
            </svg>
            {nazwa}
          </button>
        ))}
      </nav>
    </>
  )
}
