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
    if (linia.suma === null) return BEZ_SUMY.includes(kod)
    const s = baza.sety.find((x) => x.kod === kod)
    if (!s || BEZ_SUMY.includes(kod)) return false
    // Nowy set bez znanej sumy: wystarczy odczytany kod, bo nazwa i tak musi sie zgadzac.
    return s.nadrukowanaSuma === linia.suma || s.nadrukowanaSuma === null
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

/** Z iloma pomylkami `n` wystepuje gdzies w `o` (algorytm Sellersa). */
function odlegloscW(o: string, n: string) {
  const kol = Array.from({ length: n.length + 1 }, (_, i) => i)
  let min = n.length
  for (const znak of o) {
    let poprzedni = 0
    for (let i = 1; i <= n.length; i++) {
      const t = kol[i]
      kol[i] = Math.min(t + 1, kol[i - 1] + 1, poprzedni + (n[i - 1] === znak ? 0 : 1))
      poprzedni = t
    }
    min = Math.min(min, kol[n.length])
  }
  return min
}

export const litery = (s: string) => normalizujNazwe(s).replace(/[^a-z0-9]/g, '')
const tolerancja = (n: string) => Math.floor(n.length / 5)

/**
 * Czy odczytana gorna linia karty zawiera te nazwe (z tolerancja drobnych pomylek).
 * `wszystkie` to nazwy z bazy po `litery`: gdy do odczytu pasuje pelniejsza albo blizsza
 * nazwa ("Pikachu ex" zamiast "Pikachu", "Kadabra" zamiast "Abra"), ta odpada.
 */
export function pasujeNazwa(odczyt: string, nazwa: string, wszystkie: string[] = []): boolean {
  // "Evolves from Dreepy" to nazwa poprzedniej karty, nie tej.
  const o = litery(odczyt).split('evolves')[0]
  const n = litery(nazwa)
  if (!n) return false
  const d = odlegloscW(o, n)
  if (d > tolerancja(n)) return false
  return !wszystkie.some((m) => {
    if (n.includes(m)) return false
    if (m.includes(n)) {
      // Dluzsza nazwa wygrywa, gdy widac (prawie cale) to, o co jest dluzsza. Jedna pomylka
      // na "ex" czy "Mega" wystarczy, ale "STAGE" to jeszcze nie "Mega".
      const dm = odlegloscW(o, m)
      const nadmiar = m.length - n.length
      return dm <= tolerancja(m) && dm < nadmiar && dm - d <= Math.max(1, Math.floor(nadmiar / 4))
    }
    return d > 0 && m.length >= n.length - 1 && odlegloscW(o, m) < d
  })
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
  wszystkie: string[] = [],
): Decyzja | null {
  // Na podstawowych energiach nazwy nie ma w naglowku; wystarczy pewny kod i numer.
  if (k.pewne && karty[0]?.podstawowa) return { karty: k.karty, pewne: true }
  const pasujace = karty.filter((x) => pasujeNazwa(odczytNazwy, x.nazwa, wszystkie)).map((x) => x.id)
  if (!pasujace.length) return null
  return { karty: pasujace, pewne: pasujace.length === 1 }
}

/** Zbiera glosy z ostatnich ostrych klatek. */
export class Glosowanie {
  private okno: Id[] = []
  private ostatni = 0
  private readonly potrzeba: number

  constructor(potrzeba: number) {
    this.potrzeba = potrzeba
  }

  wyczysc() {
    this.okno = []
  }

  /** Zwraca karte z tej klatki, gdy w ostatnich klatkach ma dosc glosow i wyraznie prowadzi. */
  dodaj(karta: Id, czas: number): Id | null {
    if (czas - this.ostatni > 2500) this.okno = []
    this.ostatni = czas
    this.okno = [...this.okno, karta].slice(-(this.potrzeba + 2))
    const swoje = this.okno.filter((x) => x === karta).length
    const inne = this.okno.filter((x) => x !== karta)
    const rywal = Math.max(0, ...inne.map((x) => inne.filter((y) => y === x).length))
    return swoje >= this.potrzeba && swoje >= 2 * rywal ? karta : null
  }
}
