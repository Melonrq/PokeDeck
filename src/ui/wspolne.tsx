import type { ReactNode } from 'react'
import type { Karta } from '../logika/typy.ts'

export const obraz = (k: Karta, rozmiar: 'XS' | 'SM' | 'LG' = 'SM') => k.obraz.replace(/_XS\.png$/, `_${rozmiar}.png`)

/** Twarda spacja: znak waluty nie spada sam do nowej linii. */
export const euro = (x: number) => `${x.toFixed(2).replace('.', ',')}\u00a0€`

const ENERGIE: Record<string, string> = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal', N: 'Dragon', C: 'Colorless', Y: 'Fairy' }
/** "N Stage 1" z bazy -> "Dragon · Stage 1". Inne opisy zostaja. */
export const opisTypu = (typ: string) =>
  typ.replace(/^([GRWLPFDMNCY]{1,2}) (.+)$/, (_, litery: string, reszta: string) => `${[...litery].map((l) => ENERGIE[l]).join('/')} · ${reszta}`)

/** "2026-12-24" -> "24.12.2026". Inny zapis zostaje bez zmian. */
export const dzien = (d: string) => d.replace(/^(\d{4})-(\d{2})-(\d{2}).*$/, '$3.$2.$1')

export function odmiana(n: number, jeden: string, kilka: string, wiele: string) {
  if (n === 1) return jeden
  const j = n % 10
  const d = n % 100
  return j >= 2 && j <= 4 && (d < 12 || d > 14) ? kilka : wiele
}
export const kart = (n: number) => `${n} ${odmiana(n, 'karta', 'karty', 'kart')}`
/** Po "brakuje": 1 karty, 2 kart, 5 kart. */
export const kartBraku = (n: number) => (n === 1 ? '1 karty' : `${n} kart`)
/** Po "dodaj": 1 kartę, 2 karty, 5 kart. */
export const kartDoDodania = (n: number) => (n === 1 ? '1 kartę' : kart(n))

export function Obrazek({ karta, nazwa, rozmiar }: { karta?: Karta; nazwa?: string; rozmiar?: 'XS' | 'SM' | 'LG' }) {
  if (!karta) return <div className="brak-obrazka">{nazwa}</div>
  return (
    <img
      src={obraz(karta, rozmiar)}
      alt={`${karta.nazwa} ${karta.set} ${karta.numer}`}
      loading="lazy"
      onError={(e) => {
        const i = e.currentTarget
        if (!i.dataset.zapas) {
          i.dataset.zapas = '1'
          i.src = karta.obraz
        }
      }}
    />
  )
}

/** Duzy tytul ekranu z krotkim opisem pod spodem. */
export function Naglowek({ tytul, opis }: { tytul: string; opis?: string }) {
  return (
    <header className="naglowek">
      <h1>{tytul}</h1>
      {opis && <p>{opis}</p>}
    </header>
  )
}

/** Pasek "ile z talii juz mam". */
export function Postep({ mam, z }: { mam: number; z: number }) {
  return (
    <span className="postep" role="img" aria-label={`Masz ${mam} z ${z}`}>
      <span style={{ width: `${z ? Math.round((100 * mam) / z) : 0}%` }} />
    </span>
  )
}

/** Panel wysuwany od dolu. */
export function Panel({ tytul, zamknij, children }: { tytul: string; zamknij: () => void; children: ReactNode }) {
  return (
    <div className="tlo" onClick={zamknij}>
      <div className="panel" role="dialog" aria-label={tytul} onClick={(e) => e.stopPropagation()}>
        <div className="panel-glowa">
          <h2>{tytul}</h2>
          <button onClick={zamknij}>Zamknij</button>
        </div>
        {children}
      </div>
    </div>
  )
}
