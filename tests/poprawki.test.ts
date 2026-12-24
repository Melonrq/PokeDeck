// Bledy znalezione w przegladzie kodu: kazdy ma tu swoj przypadek.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Baza } from '../src/logika/baza.ts'
import { decyduj, Glosowanie, kandydaci, czytajLinie, litery, pasujeNazwa } from '../src/skaner/odczyt.ts'
import { Sesja } from '../src/skaner/sesja.ts'
import { Magazyn } from '../src/stan/magazyn.ts'

const dane = (p: string) => JSON.parse(readFileSync(new URL(`../public/dane/${p}`, import.meta.url), 'utf8'))
const baza = new Baza(dane('karty.json'), dane('sety.json'))
const nazwy = [...new Set(baza.karty.map((k) => litery(k.nazwa)))]

const sesja = () => {
  const stany: Record<string, number> = {}
  return { stany, s: new Sesja((k, d) => (stany[k] = (stany[k] ?? 0) + d)) }
}

describe('kontrola nazwy', () => {
  it('krotsza nazwa nie przechodzi, gdy na karcie widac pelniejsza', () => {
    expect(pasujeNazwa('BASICPikachuexHP200', 'Pikachu', nazwy)).toBe(false)
    expect(pasujeNazwa('BASICPikachuexHP200', 'Pikachu ex', nazwy)).toBe(true)
    expect(pasujeNazwa('STAGE1Kadabra', 'Abra', nazwy)).toBe(false)
    expect(pasujeNazwa('BASICMewtwo', 'Mew', nazwy)).toBe(false)
    expect(pasujeNazwa('STAGE1Nidorino', 'Nidorina', nazwy)).toBe(false)
  })

  it('zwykle nazwy nadal przechodza', () => {
    for (const [odczyt, nazwa] of [
      ['BASICPikachuHP60', 'Pikachu'],
      ['BASIGDreepy', 'Dreepy'],
      ['STAGE2Dragapult ex', 'Dragapult ex'],
      ["Boss's Orders", "Boss's Orders"],
      ['Mewtwo', 'Mewtwo'],
    ]) {
      expect(pasujeNazwa(odczyt, nazwa, nazwy), odczyt).toBe(true)
    }
  })

  it('naglowki "BASIC" i "STAGE" nie udaja dluzszej nazwy', () => {
    const pokemony = [...new Set(baza.karty.filter((k) => / (Basic|Stage \d)$/.test(k.typ)).map((k) => k.nazwa))]
    const odrzucone = pokemony.flatMap((n) =>
      ['BASIC', 'BASIG', 'STAGE1', 'STAGEZ'].filter((p) => !pasujeNazwa(`${p}${n}HP120`, n, nazwy)).map((p) => `${p} ${n}`),
    )
    expect(odrzucone).toEqual([])
  })

  it('"Evolves from" nie potwierdza karty', () => {
    expect(pasujeNazwa('Evolves from Dreepy', 'Dreepy', nazwy)).toBe(false)
  })

  it('kazda nazwa z bazy przechodzi sama dla siebie', () => {
    const odrzucone = [...new Set(baza.karty.map((k) => k.nazwa))].filter((n) => !pasujeNazwa(n, n, nazwy))
    expect(odrzucone).toEqual([])
  })

  it('nowy set bez znanej sumy da sie rozpoznac po kodzie', () => {
    const bezSumy = new Baza(baza.karty, baza.sety.map((s) => (s.kod === 'TWM' ? { ...s, nadrukowanaSuma: null } : s)))
    const k = kandydaci(czytajLinie('TWMEN 128/167', ['TWM']), bezSumy)
    expect(k).toEqual({ karty: ['TWM 128'], pewne: true })
    expect(decyduj(k, [{ id: 'TWM 128', nazwa: 'Dreepy', podstawowa: false }], 'Dreepy', nazwy)?.pewne).toBe(true)
  })
})

describe('glosowanie', () => {
  it('dluga poprzednia karta nie blokuje nastepnej', () => {
    const g = new Glosowanie(3)
    for (let i = 0; i < 20; i++) g.dodaj('A', i * 100)
    const wyniki = [2000, 2100, 2200, 2300].map((t) => g.dodaj('B', t))
    expect(wyniki).toEqual([null, null, null, 'B'])
  })
})

describe('sesja', () => {
  it('wybor z podpowiedzi liczy karte raz', () => {
    const { s, stany } = sesja()
    s.wybierz('PAL 203', 0)
    for (let t = 100; t < 3000; t += 100) expect(s.widzi('PAL 203', t)).toBe(true)
    s.klatka({ karta: null, ruch: true, czas: 3100 })
    s.klatka({ karta: 'PAL 203', ruch: true, czas: 3200 })
    s.domknij()
    expect(stany).toEqual({ 'PAL 203': 1 })
  })

  it('jedna klatka z odblaskiem po ruchu nie liczy karty drugi raz', () => {
    const { s, stany } = sesja()
    s.klatka({ karta: 'TWM 128', ruch: false, czas: 0 })
    s.ilosc(3)
    s.klatka({ karta: null, ruch: true, czas: 900 })
    expect(s.klatka({ karta: 'TWM 128', ruch: true, czas: 1000 })).toBe(false)
    s.domknij()
    expect(stany).toEqual({ 'TWM 128': 3 })
  })

  it('dodanie reczne nie kaze liczyc od nowa karty lezacej przed aparatem', () => {
    const { s, stany } = sesja()
    s.klatka({ karta: 'TWM 128', ruch: false, czas: 0 })
    s.dodajRecznie('MEG 114')
    s.wznow(10_000)
    expect(s.klatka({ karta: 'TWM 128', ruch: false, czas: 10_100 })).toBe(false)
    s.domknij()
    expect(stany).toEqual({ 'TWM 128': 1, 'MEG 114': 1 })
  })

  it('karta dodana recznie, gdy lezala przed aparatem, nie liczy sie drugi raz', () => {
    const { s, stany } = sesja()
    s.dodajRecznie('MEG 114')
    s.wznow(0)
    expect(s.klatka({ karta: 'MEG 114', ruch: false, czas: 500 })).toBe(false)
    s.domknij()
    expect(stany).toEqual({ 'MEG 114': 1 })
  })

  it('karta polozona dopiero po dodaniu recznym liczy sie normalnie', () => {
    const { s, stany } = sesja()
    s.dodajRecznie('MEG 114')
    s.wznow(0)
    expect(s.klatka({ karta: 'MEG 114', ruch: true, czas: 2000 })).toBe(true)
    s.domknij()
    expect(stany).toEqual({ 'MEG 114': 2 })
  })
})

describe('kolekcja', () => {
  it('usuniecie na dwoch urzadzeniach nie polyka nastepnego skanu', async () => {
    const m = new Magazyn()
    await m.wczytaj(`test-${Math.random()}`)
    m.scal(
      [
        { id: 'a', karta: 'TWM 128', delta: 1, czas: 1 },
        { id: 'b', karta: 'TWM 128', delta: -1, czas: 2 },
        { id: 'c', karta: 'TWM 128', delta: -1, czas: 3 },
      ],
      [],
      true,
    )
    expect(m.stan().stany).toEqual({})
    m.zmien('TWM 128', 1)
    expect(m.stan().stany).toEqual({ 'TWM 128': 1 })
  })

  it('usuniecie z urzadzenia ze spozniajacym sie zegarem nie ginie', async () => {
    const m = new Magazyn()
    await m.wczytaj(`test-${Math.random()}`)
    m.scal([{ id: 'a', karta: 'TWM 128', delta: 1, czas: Date.now() + 3_600_000 }], [], true)
    m.zmien('TWM 128', -1)
    expect(m.stan().stany).toEqual({})
  })
})
