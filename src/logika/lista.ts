// Import i eksport list w formacie Limitless: "4 Dreepy TWM 128".
import { idKarty, normalizujNazwe, normalizujNumer, toPodstawowaEnergia, type Baza } from './baza.ts'
import type { Pozycja } from './typy.ts'

const NAGLOWEK = /^(pok[eé]mon|trainer|energy)\s*(:\s*\d*|\(\d+\)|\d*)$|^total cards\s*:?\s*\d+$/i
const SYMBOLE: Record<string, string> = { G: 'Grass', R: 'Fire', W: 'Water', L: 'Lightning', P: 'Psychic', F: 'Fighting', D: 'Darkness', M: 'Metal' }
const INNE_KODY: Record<string, string> = { 'PR-SV': 'SVP', 'PR-ME': 'MEP' }

export function parsujListe(tekst: string, baza: Baza): Pozycja[] {
  const wynik: Pozycja[] = []
  for (const surowa of tekst.split(/\r?\n/)) {
    const linia = surowa.trim().replace(/\s+/g, ' ')
    if (!linia || NAGLOWEK.test(linia)) continue
    wynik.push(parsujLinie(linia, baza))
  }
  return wynik
}

export function parsujLinie(linia: string, baza: Baza): Pozycja {
  const czysta = linia.replace(/\{([GRWLPFDM])\}/g, (_, s) => SYMBOLE[s]).replace(/ (PH|\*)$/i, '')
  const licznik = czysta.match(/^(\d{1,2})x? (.+)$/i)
  const ile = licznik ? Number(licznik[1]) : 1
  const reszta = licznik ? licznik[2] : czysta
  const m = reszta.match(/^(.+?) ([A-Za-z0-9-]{2,5}) ([A-Za-z]{0,3}\d{1,3}[a-z]?|[RGB])$/)
  const nieznana: Pozycja = { ile, nazwa: reszta, nieznana: linia }
  if (!m) return licznik && toPodstawowaEnergia(reszta) ? { ile, nazwa: reszta } : nieznana
  const [, nazwa, kod, numer] = m
  const set = INNE_KODY[kod.toUpperCase()] ?? kod.toUpperCase()
  const karta = baza.znajdz(set, numer)
  if (karta && normalizujNazwe(karta.nazwa) === normalizujNazwe(nazwa.replace(/^basic (?=.* energy$)/i, ''))) {
    return { ile, nazwa: karta.nazwa, set: karta.set, numer: karta.numer }
  }
  if (toPodstawowaEnergia(nazwa)) return { ile, nazwa, set, numer: normalizujNumer(numer) }
  return { ile, nazwa, set, numer: normalizujNumer(numer), nieznana: linia }
}

export const liczbaKart = (pozycje: Pozycja[]) => pozycje.reduce((a, p) => a + p.ile, 0)

/** Co z listy da sie dodac do kolekcji: rozpoznane wydania z iloscia. Powtorzone linie sie sumuja. */
export function kartyZListy(pozycje: Pozycja[], baza: Baza): [string, number][] {
  const ile = new Map<string, number>()
  for (const p of pozycje) {
    if (p.nieznana || !p.set || !p.numer || !p.ile || !baza.znajdz(p.set, p.numer)) continue
    const id = idKarty(p.set, p.numer)
    ile.set(id, (ile.get(id) ?? 0) + p.ile)
  }
  return [...ile]
}

export function formatujListe(pozycje: Pozycja[]): string {
  return pozycje
    .filter((p) => p.ile > 0)
    .map((p) => (p.set && p.numer ? `${p.ile} ${p.nazwa} ${p.set} ${p.numer}` : `${p.ile} ${p.nazwa}`))
    .join('\n')
}
