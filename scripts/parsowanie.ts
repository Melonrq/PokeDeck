// Czytanie stron limitlesstcg.com. Osobno od pobierania, zeby dalo sie testowac.
import type { HTMLElement } from 'node-html-parser'

export type SetBazy = {
  kod: string
  nazwa: string
  data: string
  kartWBazie?: number
  nadrukowanaSuma?: number | null
}
export type KartaBazy = {
  set: string
  numer: string
  nazwa: string
  typ: string
  rzadkosc: string
  eur: number | null
  obraz: string
  r?: string
}
export type Tresc = { pokemon: boolean; tresc: string }

const tekst = (e: HTMLElement | null | undefined) => (e ? e.text.replace(/\s+/g, ' ').trim() : '')

const MIESIACE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "06 Nov 26" -> "2026-11-06" */
export function data(s: string): string {
  const m = s.match(/^(\d{1,2}) (\w{3}) (\d{2})$/)
  if (!m || MIESIACE.indexOf(m[2]) < 0) return ''
  return `20${m[3]}-${String(MIESIACE.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

/** Sety od Scarlet & Violet wzwyz: wszystko na liscie nad naglowkiem "Sword & Shield". */
export function parsujSety(strona: HTMLElement): SetBazy[] {
  const wynik: SetBazy[] = []
  let koniec = false
  for (const wiersz of strona.querySelectorAll('table.sets-table tr')) {
    const naglowek = wiersz.querySelector('th.sub-heading')
    if (naglowek) {
      if (/Sword\s*(&|&amp;)\s*Shield/.test(naglowek.text)) {
        koniec = true
        break
      }
      continue
    }
    const kod = tekst(wiersz.querySelector('span.code'))
    if (!kod) continue
    const komorki = wiersz.querySelectorAll('td')
    const nazwa = tekst(komorki[0]).replace(new RegExp(`\\s*${kod}$`), '')
    wynik.push({ kod, nazwa: nazwa.replace(/&amp;/g, '&'), data: data(tekst(komorki[1])) })
  }
  if (!koniec) throw new Error('Nie znalazlem naglowka "Sword & Shield" na liscie setow')
  return wynik
}

export function parsujListe(strona: HTMLElement, kod: string): KartaBazy[] {
  const wynik: KartaBazy[] = []
  for (const w of strona.querySelectorAll('table.card-list tr')) {
    const obraz = w.getAttribute('data-hover')
    if (!obraz) continue
    const k = w.querySelectorAll('td')
    const eur = tekst(w.querySelector('a.card-price.eur')).replace(/[€,\s]/g, '')
    wynik.push({
      set: kod,
      numer: tekst(k[1]),
      nazwa: tekst(k[2]),
      typ: tekst(k[3]),
      rzadkosc: tekst(k[4]),
      eur: eur && Number.isFinite(Number(eur)) ? Number(eur) : null,
      obraz,
    })
  }
  return wynik
}

/** Tresc karty do porownywania wydan: bez dopiskow przypominajacych i roznic w cudzyslowach. */
export function parsujTekst(strona: HTMLElement): Map<string, Tresc> {
  const wynik = new Map<string, Tresc>()
  for (const karta of strona.querySelectorAll('div.card')) {
    const info = tekst(karta.querySelector('.card-set-info'))
    const numer = info.split('#')[1]?.trim()
    const blok = karta.querySelector('.card-text')
    if (!numer || !blok) continue
    blok.querySelectorAll('.reminder-text').forEach((e) => e.remove())
    const rodzaj = tekst(blok.querySelector('.card-text-type'))
    const tresc = blok
      .querySelectorAll('.card-text-section')
      .map((s) => s.structuredText)
      .join(' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/\s+/g, ' ')
      .replace(/ ([.,])/g, '$1')
      .trim()
      .toLowerCase()
    wynik.set(numer, { pokemon: /^Pok[eé]mon/i.test(rodzaj), tresc })
  }
  return wynik
}

export function sprawdzWynik(kod: string, lista: KartaBazy[], teksty: Map<string, Tresc>, poprzednio: number) {
  if (!lista.length) throw new Error('pusta lista kart')
  if (lista.length < poprzednio) throw new Error(`mniej kart niz poprzednio (${lista.length} < ${poprzednio})`)
  const bezTresci = lista.filter((k) => !teksty.has(k.numer))
  if (bezTresci.length) throw new Error(`brak tresci dla ${bezTresci.length} kart, np. ${kod} ${bezTresci[0].numer}`)
  if (lista.some((k) => !k.nazwa || !k.numer)) throw new Error('karta bez nazwy albo numeru')
}
