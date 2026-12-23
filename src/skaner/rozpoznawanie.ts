// Jedna klatka karty -> kandydaci. Wejscie to plotno z wycieta ramka (cala karta albo sam rog).
import type { Baza } from '../logika/baza.ts'
import { przygotujLinie, type Silnik } from '../ocr/silnik.ts'
import { obszarTekstuNaPlotnie } from '../ocr/przytnij.ts'
import { czytajLinie, kandydaci, pasujeNazwa, type Kandydaci, type Linia } from './odczyt.ts'

export type Tryb = 'karta' | 'rog'

/** Polozenie napisow na karcie jako ulamki szerokosci i wysokosci ramki. */
export const OBSZARY = {
  karta: { numer: { x: 0.03, y: 0.925, w: 0.45, h: 0.06 }, nazwa: { x: 0.04, y: 0.03, w: 0.72, h: 0.075 } },
  rog: { numer: { x: 0, y: 0, w: 1, h: 1 } },
}

function wytnij(zrodlo: HTMLCanvasElement, o: { x: number; y: number; w: number; h: number }) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(zrodlo.width * o.w))
  c.height = Math.max(1, Math.round(zrodlo.height * o.h))
  c.getContext('2d')!.drawImage(zrodlo, zrodlo.width * o.x, zrodlo.height * o.y, c.width, c.height, 0, 0, c.width, c.height)
  return c
}

async function czytajObszar(silnik: Silnik, plotno: HTMLCanvasElement) {
  const o = obszarTekstuNaPlotnie(plotno)
  return silnik.czytaj(przygotujLinie(plotno, o.sx, o.sy, o.sw, o.sh))
}

export type Rozpoznanie = Kandydaci & { linia: Linia; tekst: string; nazwa: string; nazwaPasuje: boolean }

export async function rozpoznaj(silnik: Silnik, baza: Baza, klatka: HTMLCanvasElement, tryb: Tryb): Promise<Rozpoznanie> {
  const kody = baza.sety.map((s) => s.kod)
  const dol = await czytajObszar(silnik, wytnij(klatka, OBSZARY[tryb].numer))
  const linia = czytajLinie(dol.tekst, kody)
  const k = kandydaci(linia, baza)
  let nazwa = ''
  let nazwaPasuje = false
  if (tryb === 'karta' && k.karty.length) {
    nazwa = (await czytajObszar(silnik, wytnij(klatka, OBSZARY.karta.nazwa))).tekst
    const pasujace = k.karty.filter((id) => pasujeNazwa(nazwa, baza.karta(id)!.nazwa))
    nazwaPasuje = pasujace.length > 0
    // Niepasujaca nazwa: nic nie przyjmujemy po cichu, najwyzej podpowiadamy.
    if (!nazwaPasuje) return { ...k, pewne: false, linia, tekst: dol.tekst, nazwa, nazwaPasuje }
    if (pasujace.length === 1 && !k.pewne && k.karty.length > 1 && linia.kod === null) {
      return { karty: pasujace, pewne: true, linia, tekst: dol.tekst, nazwa, nazwaPasuje }
    }
  }
  return { ...k, linia, tekst: dol.tekst, nazwa, nazwaPasuje }
}
