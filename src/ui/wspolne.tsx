import type { ReactNode } from 'react'
import type { Karta } from '../logika/typy.ts'

export const obraz = (k: Karta, rozmiar: 'XS' | 'SM' | 'LG' = 'SM') => k.obraz.replace(/_XS\.png$/, `_${rozmiar}.png`)

export const euro = (x: number) => `${x.toFixed(2).replace('.', ',')} €`

export function odmiana(n: number, jeden: string, kilka: string, wiele: string) {
  if (n === 1) return jeden
  const j = n % 10
  const d = n % 100
  return j >= 2 && j <= 4 && (d < 12 || d > 14) ? kilka : wiele
}
export const kart = (n: number) => `${n} ${odmiana(n, 'karta', 'karty', 'kart')}`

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
