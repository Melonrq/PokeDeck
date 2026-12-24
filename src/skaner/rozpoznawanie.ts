// Jedna klatka karty -> kandydaci. Wejscie to plotno z wycieta ramka (cala karta albo sam rog).
import { rodzaj, type Baza } from '../logika/baza.ts'
import type { Id } from '../logika/typy.ts'
import { przygotujLinie, type Silnik } from '../ocr/silnik.ts'
import { linijkiNaPlotnie, obszarTekstuNaPlotnie } from '../ocr/przytnij.ts'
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
    // Gdy stale paski nic nie daja (karta wyzej, nizej albo dalej od aparatu),
    // w tych obszarach szukamy linijek tekstu.
    dol: { x: 0, y: 0.79, w: 0.56, h: 0.21 },
    gora: { x: 0, y: 0, w: 0.84, h: 0.26 },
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

/** Linijka (w obszarze `dol`), w ktorej ostatnio udalo sie odczytac numer. */
const trafione = new WeakMap<Silnik, Obszar>()

const slowniki = new WeakMap<Baza, string[]>()
/** Wszystkie nazwy z bazy, do sprawdzania, czy do odczytu nie pasuje lepsza. */
function nazwyKart(baza: Baza) {
  let s = slowniki.get(baza)
  if (!s) slowniki.set(baza, (s = [...new Set(baza.karty.map((k) => litery(k.nazwa)))]))
  return s
}

const ocena = (l: Linia) => (l.numer ? 2 : 0) + (l.kod ? 1 : 0) + (l.suma !== null ? 1 : 0)

export type Rozpoznanie = Decyzja & { linia: Linia; tekst: string; nazwa: string }

/**
 * `szeroko`: czy szukac numeru po calym dole ramki. Gdy policzona karta jeszcze lezy (albo
 * wlasnie ja zabrano), wystarcza stale paski i ostatnie miejsce: pusty stol musi byc czytany
 * szybko, inaczej skaner nie zauwazy zabrania karty przed polozeniem nastepnej.
 */
export async function rozpoznaj(silnik: Silnik, baza: Baza, klatka: HTMLCanvasElement, tryb: Tryb, szeroko = true): Promise<Rozpoznanie> {
  const kody = baza.sety.map((s) => s.kod)
  const podstawowa = (id: Id) => rodzaj(baza.karta(id)!) === 'EnergiaPodstawowa'
  let tekst = ''
  let linia: Linia = { kod: null, numer: null, suma: null }
  let k = kandydaci(linia, baza)
  // Ile odczytow wskazalo dana karte z pelna zgodnoscia kodu, numeru i sumy.
  const zgodne = new Map<Id, number>()

  // Na podstawowej energii nie ma sumy ani nazwy do sprawdzenia: jedna zle odczytana cyfra to
  // inna energia. Dlatego drugi, inaczej wyciety odczyt musi dac to samo.
  const potwierdzone = () => k.pewne && (!podstawowa(k.karty[0]) || (zgodne.size === 1 && zgodne.get(k.karty[0])! >= 2))

  const odczytaj = async (pasek: HTMLCanvasElement, przycinaj: boolean) => {
    const proba = (await czytajObszar(silnik, pasek, przycinaj)).tekst
    const inna = czytajLinie(proba, kody)
    const inni = kandydaci(inna, baza)
    if (inni.pewne) zgodne.set(inni.karty[0], (zgodne.get(inni.karty[0]) ?? 0) + 1)
    const lepsza = inni.pewne || (inni.karty.length && !k.karty.length) || (!k.karty.length && ocena(inna) > ocena(linia))
    if (!tekst || lepsza) [tekst, linia, k] = [proba, inna, inni]
    return potwierdzone()
  }

  // Kolejne podejscia, az kod, numer i suma zgodza sie z baza. Przyciecie do napisu
  // czasem gubi koniec linii, wiec kazdy pasek czytamy tez w calosci.
  szukanie: {
    for (const obszar of OBSZARY[tryb].numery) {
      const pasek = wytnij(klatka, obszar)
      for (const przycinaj of [true, false]) if (await odczytaj(pasek, przycinaj)) break szukanie
    }
    if (tryb === 'karta') {
      const dol = wytnij(klatka, OBSZARY.karta.dol)
      // Numer to najnizsza linijka po lewej, wiec idziemy od dolu. Przedtem probujemy miejsca,
      // w ktorym byl ostatnio: ten sam czlowiek zwykle trzyma karty tak samo.
      const ostatnia = trafione.get(silnik)
      const linie = szeroko ? linijkiNaPlotnie(dol).reverse().slice(0, 4) : []
      for (const o of ostatnia ? [ostatnia, ...linie] : linie) {
        const linijka = wytnij(dol, o)
        for (const przycinaj of [true, false]) {
          if (await odczytaj(linijka, przycinaj)) {
            trafione.set(silnik, o)
            break szukanie
          }
          if (!k.karty.length) break
        }
      }
    }
  }
  if (k.pewne && !potwierdzone()) k = { karty: [...zgodne.keys()], pewne: false }
  if (tryb === 'rog' || !k.karty.length) return { karty: k.karty, pewne: k.pewne, linia, tekst, nazwa: '' }

  let nazwa = ''
  const karty = k.karty.map((id) => {
    const karta = baza.karta(id)!
    const r = rodzaj(karta)
    return { id, nazwa: karta.nazwa, podstawowa: r === 'EnergiaPodstawowa', pokemon: r === 'Pokemon' }
  })
  const sprawdz = async (wycinek: HTMLCanvasElement, dla: (odczyt: string) => typeof karty) => {
    if (!dla('').length) return null
    const odczyt = (await czytajObszar(silnik, wycinek)).tekst
    nazwa ||= odczyt
    const wynik = decyduj(k, dla(odczyt), odczyt, nazwyKart(baza))
    if (wynik) nazwa = odczyt
    return wynik
  }

  let decyzja: Decyzja | null = null
  for (const [i, obszar] of OBSZARY.karta.nazwy.entries()) {
    // Druga linijka to nazwa trenera albo energii. U Pokemonow stoi tam "Evolves from ..."
    // z nazwa innej karty, wiec Pokemonow tym wycinkiem nie potwierdzamy.
    decyzja = await sprawdz(wytnij(klatka, obszar), () => (i === 0 ? karty : karty.filter((x) => !x.pokemon)))
    if (decyzja) break
  }
  if (!decyzja) {
    const gora = wytnij(klatka, OBSZARY.karta.gora)
    for (const o of linijkiNaPlotnie(gora).slice(0, 4)) {
      // Z tego samego powodu linijka ze slowem "from" nie potwierdza Pokemona.
      decyzja = await sprawdz(wytnij(gora, o), (odczyt) => (/from/i.test(odczyt) ? karty.filter((x) => !x.pokemon) : karty))
      if (decyzja) break
    }
  }
  return { ...(decyzja ?? { karty: k.karty, pewne: false }), linia, tekst, nazwa }
}
