import type { Id, Karta, SetKart } from './typy.ts'

export const idKarty = (set: string, numer: string): Id => `${set.toUpperCase()} ${normalizujNumer(numer)}`

export function normalizujNumer(numer: string): string {
  const n = numer.trim().toUpperCase()
  return /^\d+$/.test(n) ? String(Number(n)) : n
}

export const normalizujNazwe = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

const PODSTAWOWA = /^(basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal) energy$/
export const toPodstawowaEnergia = (nazwa: string) => PODSTAWOWA.test(normalizujNazwe(nazwa))

export type Rodzaj = 'Pokemon' | 'Supporter' | 'Item' | 'Tool' | 'Stadium' | 'Energia' | 'EnergiaPodstawowa'

export function rodzaj(k: Karta): Rodzaj {
  if (k.typ === 'Supporter' || k.typ === 'Item' || k.typ === 'Tool' || k.typ === 'Stadium') return k.typ
  if (k.typ === 'Basic Energy') return 'EnergiaPodstawowa'
  if (/Energy$/.test(k.typ)) return 'Energia'
  return 'Pokemon'
}

export class Baza {
  readonly karty: Karta[]
  readonly sety: SetKart[]
  private poId = new Map<Id, Karta>()
  private poGrupie = new Map<string, Karta[]>()

  constructor(karty: Karta[], sety: SetKart[] = []) {
    this.karty = karty
    this.sety = sety
    for (const k of karty) {
      this.poId.set(idKarty(k.set, k.numer), k)
      const g = this.grupa(k)
      const lista = this.poGrupie.get(g)
      if (lista) lista.push(k)
      else this.poGrupie.set(g, [k])
    }
  }

  karta(id: Id): Karta | undefined {
    return this.poId.get(id)
  }

  znajdz(set: string, numer: string): Karta | undefined {
    return this.poId.get(idKarty(set, numer))
  }

  /** Klucz grupy rownowaznych wydan. Podstawowe energie tego samego rodzaju to jedna grupa. */
  grupa(k: Karta): string {
    if (toPodstawowaEnergia(k.nazwa)) return `e:${normalizujNazwe(k.nazwa).replace(/^basic /, '')}`
    return k.r ?? `id:${idKarty(k.set, k.numer)}`
  }

  wydania(grupa: string): Karta[] {
    return this.poGrupie.get(grupa) ?? []
  }

  /** Najnizsza cena sposrod rownowaznych wydan albo null, gdy zadne nie ma ceny. */
  najnizszaCena(grupa: string): number | null {
    let min: number | null = null
    for (const k of this.wydania(grupa)) if (k.eur !== null && (min === null || k.eur < min)) min = k.eur
    return min
  }
}
