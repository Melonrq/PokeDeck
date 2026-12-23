// Od surowego tekstu z silnika do karty z bazy. Numeru nigdy nie poprawiamy na podstawie bazy.
import { idKarty, normalizujNazwe, type Baza } from '../logika/baza.ts'
import type { Id } from '../logika/typy.ts'

/** Sety, w ktorych numer jest bez sumy po ukosniku. */
const BEZ_SUMY = ['SVP', 'MEP', 'SVE', 'MEE']

export type Linia = { kod: string | null; numer: string | null; suma: number | null }

export function czytajLinie(tekst: string, kody: string[]): Linia {
  const t = tekst.toUpperCase()
  const zwarty = t.replace(/[^A-Z0-9/]/g, '')
  // Kod setu: najpierw w polaczeniu z "EN", potem sam (bez cyfr i ukosnika).
  const poDlugosci = [...kody].sort((a, b) => b.length - a.length)
  const kod = poDlugosci.find((k) => zwarty.includes(`${k}EN`)) ?? poDlugosci.find((k) => zwarty.includes(k) && !/^\d+$/.test(k)) ?? null

  const zZerami = t.replace(/(?<=\d)O|O(?=\d)/g, '0')
  // Przed numerem silnik czesto dokleja litery z kodu ("30CE005/128"), wiec pilnujemy tylko cyfr.
  const ulamek = zZerami.match(/(?<!\d)(\d{1,3})\s*\/\s*(\d{2,3})(?!\d)/)
  if (ulamek) return { kod, numer: ulamek[1], suma: Number(ulamek[2]) }
  if (kod && BEZ_SUMY.includes(kod)) {
    const po = zZerami.slice(zZerami.indexOf(kod) + kod.length).match(/(?<!\d)(\d{3})(?!\d)/)
    if (po) return { kod, numer: po[1], suma: null }
  }
  return { kod, numer: null, suma: null }
}

export type Kandydaci = {
  karty: Id[]
  /** Kod, numer i suma zgadzaja sie ze soba i z baza. */
  pewne: boolean
}

export function kandydaci(linia: Linia, baza: Baza): Kandydaci {
  const nic = { karty: [], pewne: false }
  if (!linia.numer) return nic
  const pasujeSuma = (kod: string) => {
    const s = baza.sety.find((x) => x.kod === kod)
    return linia.suma === null ? BEZ_SUMY.includes(kod) : s?.nadrukowanaSuma === linia.suma
  }
  if (linia.kod && pasujeSuma(linia.kod)) {
    const k = baza.znajdz(linia.kod, linia.numer)
    if (!k) return nic
    const id = idKarty(k.set, k.numer)
    // Karty z 30th Celebration (CC) maja nadrukowany numer oryginalu, wiec trzeba zapytac.
    const jubileuszowe = baza
      .wydania(baza.grupa(k))
      .filter((x) => x.set === '30C' && x.numer.startsWith('CC') && k.set !== '30C')
      .map((x) => idKarty(x.set, x.numer))
    return { karty: [id, ...jubileuszowe], pewne: jubileuszowe.length === 0 }
  }
  if (linia.suma === null) return nic
  // Bez pewnego kodu: tylko podpowiedzi z setow o takiej sumie.
  const karty = baza.sety
    .filter((s) => s.nadrukowanaSuma === linia.suma)
    .flatMap((s) => {
      const k = baza.znajdz(s.kod, linia.numer!)
      return k ? [idKarty(k.set, k.numer)] : []
    })
  return { karty, pewne: false }
}

function odleglosc(a: string, b: string) {
  const w = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let poprzedni = w[0]
    w[0] = i
    for (let j = 1; j <= b.length; j++) {
      const t = w[j]
      w[j] = Math.min(w[j] + 1, w[j - 1] + 1, poprzedni + (a[i - 1] === b[j - 1] ? 0 : 1))
      poprzedni = t
    }
  }
  return w[b.length]
}

const litery = (s: string) => normalizujNazwe(s).replace(/[^a-z]/g, '')

/** Czy odczytana gorna linia karty zawiera te nazwe (z tolerancja drobnych pomylek). */
export function pasujeNazwa(odczyt: string, nazwa: string): boolean {
  const o = litery(odczyt)
  const n = litery(nazwa)
  if (!n || o.length < n.length - 2) return false
  if (o.includes(n)) return true
  const dopuszczalne = Math.floor(n.length / 5)
  for (let dl = n.length - 1; dl <= n.length + 1; dl++) {
    for (let od = 0; od + dl <= o.length; od++) if (odleglosc(o.slice(od, od + dl), n) <= dopuszczalne) return true
  }
  return odleglosc(o, n) <= dopuszczalne
}

export type Decyzja = { karty: Id[]; pewne: boolean }

/**
 * Tryb "cala karta": nazwa jest obowiazkowym potwierdzeniem. Numer i suma z nazwa wskazuja
 * zwykle jedna karte, wiec kod setu rozstrzyga tylko reszte. Zwraca null, gdy nazwa nie pasuje.
 */
export function decyduj(
  k: Kandydaci,
  karty: { id: Id; nazwa: string; podstawowa: boolean }[],
  odczytNazwy: string,
): Decyzja | null {
  // Na podstawowych energiach nazwy nie ma w naglowku; wystarczy pewny kod i numer.
  if (k.pewne && karty[0]?.podstawowa) return { karty: k.karty, pewne: true }
  const pasujace = karty.filter((x) => pasujeNazwa(odczytNazwy, x.nazwa)).map((x) => x.id)
  if (!pasujace.length) return null
  return { karty: pasujace, pewne: pasujace.length === 1 }
}

/** Zbiera glosy z kolejnych ostrych klatek. */
export class Glosowanie {
  private glosy = new Map<Id, number>()
  private ostatni = 0
  private readonly potrzeba: number

  constructor(potrzeba: number) {
    this.potrzeba = potrzeba
  }

  wyczysc() {
    this.glosy.clear()
  }

  /** Zwraca karte, gdy zebrala dosc glosow i wyraznie prowadzi. */
  dodaj(karta: Id, czas: number): Id | null {
    if (czas - this.ostatni > 2500) this.glosy.clear()
    this.ostatni = czas
    this.glosy.set(karta, (this.glosy.get(karta) ?? 0) + 1)
    const [pierwszy, drugi] = [...this.glosy.entries()].sort((a, b) => b[1] - a[1])
    if (pierwszy[1] >= this.potrzeba && pierwszy[1] >= 2 * (drugi?.[1] ?? 0)) return pierwszy[0]
    return null
  }
}
