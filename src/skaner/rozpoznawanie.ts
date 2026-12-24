// Jedna klatka karty -> kandydaci. Wejscie to plotno z wycieta ramka (cala karta albo sam rog).
import { rodzaj, type Baza } from '../logika/baza.ts'
import { przygotujLinie, type Silnik } from '../ocr/silnik.ts'
import { obszarTekstuNaPlotnie } from '../ocr/przytnij.ts'
import { czytajLinie, decyduj, kandydaci, litery, type Decyzja, type Linia } from './odczyt.ts'

export type Tryb = 'karta' | 'rog'
type Obszar = { x: number; y: number; w: number; h: number }

/** Polozenie napisow na karcie jako ulamki szerokosci i wysokosci ramki. */
export const OBSZARY = {
  karta: {
    // Najpierw sam pasek z kodem i numerem, potem szerzej, gdy karta lezy krzywo w ramce.
    numery: [
      { x: 0.05, y: 0.937, w: 0.31, h: 0.037 },
      { x: 0.03, y: 0.925, w: 0.45, h: 0.06 },
    ],
    // Pokemony maja nazwe na samej gorze, trenerzy i energie linijke nizej.
    nazwy: [
      { x: 0.04, y: 0.03, w: 0.72, h: 0.075 },
      { x: 0.04, y: 0.085, w: 0.72, h: 0.07 },
    ],
  },
  rog: { numery: [{ x: 0, y: 0, w: 1, h: 1 }] },
}

function wytnij(zrodlo: HTMLCanvasElement, o: Obszar) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(zrodlo.width * o.w))
  c.height = Math.max(1, Math.round(zrodlo.height * o.h))
  c.getContext('2d')!.drawImage(zrodlo, zrodlo.width * o.x, zrodlo.height * o.y, c.width, c.height, 0, 0, c.width, c.height)
  return c
}

async function czytajObszar(silnik: Silnik, plotno: HTMLCanvasElement, przycinaj = true) {
  const o = przycinaj ? obszarTekstuNaPlotnie(plotno) : { sx: 0, sy: 0, sw: plotno.width, sh: plotno.height }
  return silnik.czytaj(przygotujLinie(plotno, o.sx, o.sy, o.sw, o.sh))
}

const slowniki = new WeakMap<Baza, string[]>()
/** Wszystkie nazwy z bazy, do sprawdzania, czy do odczytu nie pasuje lepsza. */
function nazwyKart(baza: Baza) {
  let s = slowniki.get(baza)
  if (!s) slowniki.set(baza, (s = [...new Set(baza.karty.map((k) => litery(k.nazwa)))]))
  return s
}

const ocena = (l: Linia) => (l.numer ? 2 : 0) + (l.kod ? 1 : 0) + (l.suma !== null ? 1 : 0)

export type Rozpoznanie = Decyzja & { linia: Linia; tekst: string; nazwa: string }

export async function rozpoznaj(silnik: Silnik, baza: Baza, klatka: HTMLCanvasElement, tryb: Tryb): Promise<Rozpoznanie> {
  const kody = baza.sety.map((s) => s.kod)
  let tekst = ''
  let linia: Linia = { kod: null, numer: null, suma: null }
  let k = kandydaci(linia, baza)
  // Kolejne podejscia, az kod, numer i suma zgodza sie z baza. Przyciecie do napisu
  // czasem gubi koniec linii, wiec kazdy pasek czytamy tez w calosci.
  szukanie: for (const obszar of OBSZARY[tryb].numery) {
    const pasek = wytnij(klatka, obszar)
    for (const przycinaj of [true, false]) {
      const proba = (await czytajObszar(silnik, pasek, przycinaj)).tekst
      const inna = czytajLinie(proba, kody)
      const inni = kandydaci(inna, baza)
      const lepsza = inni.pewne || (inni.karty.length && !k.karty.length) || (!k.karty.length && ocena(inna) > ocena(linia))
      if (!tekst || lepsza) [tekst, linia, k] = [proba, inna, inni]
      if (k.pewne) break szukanie
    }
  }
  if (tryb === 'rog' || !k.karty.length) return { karty: k.karty, pewne: k.pewne, linia, tekst, nazwa: '' }

  let nazwa = ''
  let decyzja: Decyzja = { karty: k.karty, pewne: false }
  const karty = k.karty.map((id) => {
    const karta = baza.karta(id)!
    const r = rodzaj(karta)
    return { id, nazwa: karta.nazwa, podstawowa: r === 'EnergiaPodstawowa', pokemon: r === 'Pokemon' }
  })
  for (const [i, obszar] of OBSZARY.karta.nazwy.entries()) {
    // Druga linijka to nazwa trenera albo energii. U Pokemonow stoi tam "Evolves from ..."
    // z nazwa innej karty, wiec Pokemonow tym wycinkiem nie potwierdzamy.
    const dla = i === 0 ? karty : karty.filter((x) => !x.pokemon)
    if (!dla.length) continue
    const odczyt = (await czytajObszar(silnik, wytnij(klatka, obszar))).tekst
    nazwa ||= odczyt
    const wynik = decyduj(k, dla, odczyt, nazwyKart(baza))
    if (wynik) {
      decyzja = wynik
      nazwa = odczyt
      break
    }
  }
  return { ...decyzja, linia, tekst, nazwa }
}
