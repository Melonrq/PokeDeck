// Proba skanera na 30 prawdziwych kartach (etap 0): trafienia, pomylki i czas. Nic nie trafia do kolekcji.
import { useState } from 'react'
import type { Id } from '../logika/typy.ts'
import { useDane } from '../stan/kontekst.ts'
import { Obrazek } from './wspolne.tsx'

export type WpisProby = {
  karta: Id | null
  /** Czas od pierwszej ostrej klatki nowej karty do rozpoznania. */
  ms: number | null
  sposob: 'sam' | 'wybrana' | 'recznie' | 'brak'
  odczyt: string
  ocena?: 'dobra' | 'zla'
}

export const CEL = 30

export function podsumuj(wpisy: WpisProby[]) {
  const sam = wpisy.filter((w) => w.sposob === 'sam')
  const czasy = sam.map((w) => w.ms).filter((x): x is number => x !== null).sort((a, b) => a - b)
  return {
    razem: wpisy.length,
    dobre: sam.filter((w) => w.ocena === 'dobra').length,
    zle: sam.filter((w) => w.ocena === 'zla').length,
    nieocenione: sam.filter((w) => !w.ocena).length,
    zPytaniem: wpisy.filter((w) => w.sposob === 'wybrana').length,
    nierozpoznane: wpisy.filter((w) => w.sposob === 'recznie' || w.sposob === 'brak').length,
    mediana: czasy.length ? czasy[Math.floor(czasy.length / 2)] : null,
    ponad2s: czasy.filter((x) => x > 2000).length,
  }
}

const sekundy = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(1).replace('.', ',')} s`)

export function raport(wpisy: WpisProby[], opis: string) {
  const p = podsumuj(wpisy)
  return [
    `PokeDeck, próba skanera ${new Date().toLocaleString('pl-PL')}`,
    opis,
    navigator.userAgent,
    `Kart: ${p.razem}; dobre same: ${p.dobre}; złe zapisane bez pytania: ${p.zle}; nieocenione: ${p.nieocenione}; po pytaniu: ${p.zPytaniem}; nierozpoznane: ${p.nierozpoznane}`,
    `Czas: mediana ${sekundy(p.mediana)}, ponad 2 s: ${p.ponad2s}`,
    '',
    ...wpisy.map((w, i) => `${i + 1}. ${w.karta ?? '—'} ${w.sposob} ${sekundy(w.ms)} ${w.ocena ?? ''} | ${w.odczyt}`),
  ].join('\n')
}

export function Proba(props: {
  wpisy: WpisProby[]
  ocen: (i: number, ocena: 'dobra' | 'zla') => void
  nieRozpoznal: () => void
  zakoncz: () => void
  opis: () => string
}) {
  const { baza } = useDane()
  const { wpisy } = props
  const [info, setInfo] = useState('')
  const p = podsumuj(wpisy)
  const i = wpisy.length - 1
  const ostatni = wpisy[i]
  const karta = ostatni?.karta ? baza.karta(ostatni.karta) : undefined

  const wyslij = async () => {
    const tekst = raport(wpisy, props.opis())
    try {
      if (navigator.share) return await navigator.share({ text: tekst })
      await navigator.clipboard.writeText(tekst)
      setInfo('Raport skopiowany.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setInfo('Nie udało się wysłać. Zaznacz tekst poniżej.')
    }
  }

  return (
    <>
      <div className="uwaga-box">
        <strong>
          Próba: {p.razem} z {CEL}
        </strong>
        <div>
          dobre {p.dobre} · złe {p.zle} · po pytaniu {p.zPytaniem} · nierozpoznane {p.nierozpoznane} · zwykle {sekundy(p.mediana)}
        </div>
        <div className="cichy">Pokazuj po jednej karcie i oceniaj każdą. Nic nie trafia do kolekcji.</div>
      </div>

      {ostatni && karta && (
        <div className="rozpoznana">
          <Obrazek karta={karta} />
          <div>
            <strong>{karta.nazwa}</strong>
            <div className="cichy">
              {ostatni.karta} · {sekundy(ostatni.ms)}
              {ostatni.sposob !== 'sam' && ' · po pytaniu'}
            </div>
            <div className="ilosci">
              <button className={ostatni.ocena === 'dobra' ? 'wybrany' : ''} onClick={() => props.ocen(i, 'dobra')}>
                Dobra
              </button>
              <button className={ostatni.ocena === 'zla' ? 'wybrany' : ''} onClick={() => props.ocen(i, 'zla')}>
                Zła
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="akcje">
        <button onClick={props.nieRozpoznal}>Tej karty nie rozpoznał</button>
        <button onClick={props.zakoncz}>Zakończ próbę</button>
        <button className="glowny" disabled={!wpisy.length} onClick={wyslij}>
          Wyślij raport
        </button>
      </div>
      {info && <p className="cichy">{info}</p>}
      {p.razem >= CEL && <pre>{raport(wpisy, props.opis())}</pre>}
    </>
  )
}
