// Osiem testow z ZADANIE.md, na prawdziwej bazie kart.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Baza } from '../src/logika/baza.ts'
import { brakiZlozonego, eksportBrakow, nadmiarRezerwacji, odepnij, policz, zloz } from '../src/logika/deck.ts'
import { formatujListe, kartyZListy, liczbaKart, parsujListe } from '../src/logika/lista.ts'
import type { Deck, Stany } from '../src/logika/typy.ts'
import { Sesja } from '../src/skaner/sesja.ts'

const karty = JSON.parse(readFileSync(new URL('../public/dane/karty.json', import.meta.url), 'utf8'))
const baza = new Baza(karty)

const deck = (id: string, lista: string, dodatki: Partial<Deck> = {}): Deck => ({
  id,
  nazwa: id,
  pozycje: parsujListe(lista, baza),
  zlozony: false,
  rezerwacje: {},
  zmieniony: 0,
  ...dodatki,
})

const mam: Stany = { 'TWM 128': 2, 'PRE 71': 1 }
const chce = deck('D', '4 Dreepy TWM 128')

describe('liczenie kart', () => {
  it('1. rownowazne wydanie sie liczy', () => {
    const w = policz(chce, mam, [], baza)
    expect(w.wiersze[0]).toMatchObject({ wolne: 3, zajete: 0, brak: 1 })
    expect(w.rodzaj).toBe('brakuje')
    expect(eksportBrakow(w)).toBe('1 Dreepy TWM 128')
  })

  it('2. karty w zlozonym decku sa zajete', () => {
    const a = deck('A', '2 Dreepy TWM 128', { zlozony: true, rezerwacje: { 'TWM 128': 2 } })
    const w = policz(chce, mam, [a], baza)
    expect(w.wiersze[0]).toMatchObject({ wolne: 1, zajete: 2, brak: 1 })
    expect(eksportBrakow(w)).toBe('1 Dreepy TWM 128')
    expect(eksportBrakow(w, true)).toBe('3 Dreepy TWM 128')
    expect(w.wiersze[0].wDeckach).toEqual([{ id: 'A', nazwa: 'A', ile: 2 }])
    expect(policz(chce, mam, [a], baza, true).brakuje).toBe(3)
  })

  it('3. ta sama nazwa i inne ataki to nie ta sama karta', () => {
    const pary = new Map<string, typeof karty>()
    for (const k of karty.filter((k: any) => k.typ.endsWith('Basic') && k.nazwa === 'Magikarp')) pary.set(k.r, k)
    const [a, b] = [...pary.values()] as any[]
    expect(a.r).not.toBe(b.r)
    const w = policz(deck('D', `1 Magikarp ${a.set} ${a.numer}`), { [`${b.set} ${b.numer}`]: 4 }, [], baza)
    expect(w.wiersze[0].brak).toBe(1)
  })

  it('4. same podstawowe energie nie sa brakiem', () => {
    const d = deck('D', 'Pokémon: 1\n1 Dreepy TWM 128\n\nEnergy: 7\n4 Fire Energy MEE 2\n3 Basic {P} Energy SVE 5')
    const w = policz(d, { 'TWM 128': 1 }, [], baza)
    expect(w.rodzaj).toBe('mozna')
    expect(eksportBrakow(policz(d, {}, [], baza))).toBe('1 Dreepy TWM 128')
  })

  it('5. nieznana karta to brak i niepelny koszt', () => {
    const d = deck('D', '4 Dreepy TWM 128\n2 Zmyslony Pokemon XYZ 999\ncos dziwnego')
    const w = policz(d, { 'TWM 128': 4 }, [], baza)
    expect(w.brakuje).toBe(3)
    expect(w.kosztNiepelny).toBe(true)
    expect(d.pozycje.filter((p) => p.nieznana)).toHaveLength(2)
  })

  it('dodawanie z listy bierze tylko pewne karty i sumuje powtorki', () => {
    const p = parsujListe('2 Dreepy TWM 128\n1 Dreepy TWM 128\n3 Fire Energy MEE 2\n2 Zmyslony Pokemon XYZ 999\n1 Drakloak TWM 128\ncos dziwnego', baza)
    expect(kartyZListy(p, baza)).toEqual([
      ['TWM 128', 3],
      ['MEE 2', 3],
    ])
  })

  it('zla nazwa przy numerze nie jest po cichu przyjmowana', () => {
    expect(deck('D', '1 Drakloak TWM 128').pozycje[0].nieznana).toBeTruthy()
  })

  it('cena liczy sie po najtanszym wydaniu', () => {
    const w = policz(chce, {}, [], baza)
    const min = Math.min(...baza.wydania(w.wiersze[0].grupa!).flatMap((k) => (k.eur === null ? [] : [k.eur])))
    expect(w.koszt).toBeCloseTo(4 * min, 2)
  })

  it('zlozenie, odpiecie i niekompletny deck', () => {
    const a = zloz(deck('A', '3 Dreepy TWM 128'), mam, [], baza)
    expect(a.rezerwacje).toEqual({ 'TWM 128': 2, 'PRE 71': 1 })
    expect(brakiZlozonego(a, baza)).toBe(0)
    const po = odepnij(a, policz(chce, mam, [a], baza).wiersze[0].grupa!, 1, baza)
    expect(brakiZlozonego(po, baza)).toBe(1)
    expect(policz(chce, mam, [po], baza).wiersze[0]).toMatchObject({ wolne: 1, zajete: 2 })
    expect(nadmiarRezerwacji('TWM 128', 1, [a])).toMatchObject({ nadmiar: 1 })
  })

  it('8. eksport wklejony z powrotem daje te same karty', () => {
    const lista = 'Pokémon: 8\n4 Dreepy TWM 128\n4 Drakloak TWM 129\n\nTrainer: 3\n3 Boss\'s Orders MEG 114\n\nEnergy: 3\n3 Fire Energy MEE 2'
    const p = parsujListe(lista, baza)
    expect(p.filter((x) => x.nieznana)).toEqual([])
    expect(liczbaKart(p)).toBe(14)
    const braki = eksportBrakow(policz({ id: 'D', pozycje: p }, {}, [], baza))
    expect(parsujListe(braki, baza)).toEqual(p.filter((x) => !x.nazwa.endsWith('Energy')))
    expect(parsujListe(formatujListe(p), baza)).toEqual(p)
  })
})

describe('skaner', () => {
  const nowa = () => {
    const stany: Stany = {}
    const sesja = new Sesja((k, d) => (stany[k] = (stany[k] ?? 0) + d))
    return { sesja, stany }
  }

  it('6. karta trzymana 10 sekund liczy sie raz', () => {
    const { sesja, stany } = nowa()
    for (let t = 0; t <= 10_000; t += 200) {
      // co jakis czas odblask: brak odczytu i drobny ruch, ale krocej niz przerwa
      const odblask = t % 2000 === 1000
      sesja.klatka({ karta: odblask ? null : 'TWM 128', ruch: odblask, czas: t })
    }
    sesja.domknij()
    expect(stany).toEqual({ 'TWM 128': 1 })
  })

  it('dlugi brak odczytu bez ruchu nie liczy karty drugi raz', () => {
    const { sesja, stany } = nowa()
    sesja.klatka({ karta: 'TWM 128', ruch: true, czas: 0 })
    for (let t = 200; t < 5000; t += 200) sesja.klatka({ karta: null, ruch: false, czas: t })
    sesja.klatka({ karta: 'TWM 128', ruch: false, czas: 5000 })
    sesja.domknij()
    expect(stany).toEqual({ 'TWM 128': 1 })
  })

  it('ta sama karta zabrana i pokazana ponownie to druga sztuka', () => {
    const { sesja, stany } = nowa()
    sesja.klatka({ karta: 'TWM 128', ruch: true, czas: 0 })
    sesja.klatka({ karta: null, ruch: true, czas: 500 })
    sesja.klatka({ karta: null, ruch: false, czas: 1500 })
    sesja.klatka({ karta: 'TWM 128', ruch: true, czas: 2000 })
    sesja.domknij()
    expect(stany).toEqual({ 'TWM 128': 2 })
  })

  it('7. karta A bez ilosci, potem B: A ma o 1 wiecej, B czeka', () => {
    const { sesja, stany } = nowa()
    expect(sesja.klatka({ karta: 'TWM 128', ruch: true, czas: 0 })).toBe(true)
    expect(sesja.klatka({ karta: 'TWM 129', ruch: true, czas: 900 })).toBe(true)
    expect(stany).toEqual({ 'TWM 128': 1 })
    expect(sesja.czeka).toBe('TWM 129')
    sesja.ilosc(3)
    expect(stany['TWM 129']).toBe(3)
    sesja.popraw(sesja.wpisy[1].nr, 2)
    expect(stany['TWM 129']).toBe(2)
    sesja.cofnij()
    expect(stany['TWM 129']).toBe(0)
  })
})
