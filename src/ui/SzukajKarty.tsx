import { useMemo, useState } from 'react'
import { idKarty, normalizujNazwe, type Baza } from '../logika/baza.ts'
import type { Karta } from '../logika/typy.ts'
import { useDane } from '../stan/kontekst.ts'
import { Obrazek } from './wspolne.tsx'

export function szukaj(baza: Baza, zapytanie: string, limit = 40): Karta[] {
  const q = normalizujNazwe(zapytanie)
  if (q.length < 2) return []
  const kod = zapytanie.trim().match(/^([A-Za-z0-9]{2,3})[\s-]+([A-Za-z]{0,3}\d{1,3}|[RGB])$/)
  if (kod) {
    const k = baza.znajdz(kod[1], kod[2])
    if (k) return [k]
  }
  const poczatek: Karta[] = []
  const srodek: Karta[] = []
  for (const k of baza.karty) {
    const n = normalizujNazwe(k.nazwa)
    if (n.startsWith(q)) poczatek.push(k)
    else if (n.includes(q)) srodek.push(k)
    if (poczatek.length >= limit) break
  }
  return [...poczatek, ...srodek].slice(0, limit)
}

export function SzukajKarty({ wybierz }: { wybierz: (id: string) => void }) {
  const { baza } = useDane()
  const [q, setQ] = useState('')
  const wyniki = useMemo(() => szukaj(baza, q), [baza, q])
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
      <div className="siatka">
        {wyniki.map((k) => (
          <button key={idKarty(k.set, k.numer)} className="kafel" onClick={() => wybierz(idKarty(k.set, k.numer))}>
            <Obrazek karta={k} />
            <span className="podpis">
              {k.nazwa} {k.set} {k.numer}
            </span>
          </button>
        ))}
      </div>
      {q.length >= 2 && !wyniki.length && <p className="cichy">Nie ma takiej karty w bazie.</p>}
    </div>
  )
}
