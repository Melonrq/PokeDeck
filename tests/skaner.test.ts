// Czytanie linii z numerem i potwierdzanie nazwa (przyklady z prawdziwych odczytow silnika).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Baza } from '../src/logika/baza.ts'
import { czytajLinie, decyduj, Glosowanie, kandydaci, pasujeNazwa } from '../src/skaner/odczyt.ts'
import { miniatura, roznicaMiniatur } from '../src/skaner/ostrosc.ts'

const dane = (p: string) => JSON.parse(readFileSync(new URL(`../public/dane/${p}`, import.meta.url), 'utf8'))
const baza = new Baza(dane('karty.json'), dane('sety.json'))
const kody = baza.sety.map((s) => s.kod)
const linia = (t: string) => czytajLinie(t, kody)

describe('odczyt linii', () => {
  it('kod, numer i suma', () => {
    expect(linia('H TWMEN 128/167')).toEqual({ kod: 'TWM', numer: '128', suma: 167 })
    expect(linia('30CE005/128')).toEqual({ kod: '30C', numer: '005', suma: 128 })
    expect(linia('MEE EN 002')).toEqual({ kod: 'MEE', numer: '002', suma: null })
    expect(linia(' BKEN 001/086').kod).toBeNull()
  })

  it('karta musi byc w bazie i miec te sama sume', () => {
    expect(kandydaci(linia('TWMEN 128/167'), baza)).toMatchObject({ karty: ['TWM 128'], pewne: true })
    expect(kandydaci(linia('TWMEN 228/199'), baza).karty).toEqual([])
    expect(kandydaci(linia('TWMEN 128/193'), baza).pewne).toBe(false)
  })

  it('karta jubileuszowa z numerem oryginalu wymaga pytania', () => {
    const k = kandydaci(linia('PALEN 203/193'), baza)
    expect(k.pewne).toBe(false)
    expect(k.karty).toEqual(['PAL 203', '30C CC30'])
  })

  it('nazwa potwierdza, a zla nazwa blokuje', () => {
    expect(pasujeNazwa('BASIGDreepy', 'Dreepy')).toBe(true)
    expect(pasujeNazwa('STAGEZDragapult ex', 'Dragapult ex')).toBe(true)
    expect(pasujeNazwa('STAGE1 Drakloak', 'Dreepy')).toBe(false)
    const k = kandydaci(linia('HWME 130/167'), baza)
    const karty = k.karty.map((id) => ({ id, nazwa: baza.karta(id)!.nazwa, podstawowa: false }))
    expect(decyduj(k, karty, 'STAGE2 Dragapult ex')).toEqual({ karty: ['TWM 130'], pewne: true })
    expect(decyduj(k, karty, 'Pikachu')).toBeNull()
  })

  it('drzenie obrazu to nie ruch, a inna karta to ruch', () => {
    // Drobne paski przesuniete o 2 piksele: probkowanie pojedynczych pikseli uznaloby to za zmiane.
    const obraz = (przesuniecie: number, tlo = 0) => Float32Array.from({ length: 312 * 312 }, (_, i) => (((i % 312) + przesuniecie) % 6 < 3 ? 30 : 220) + tlo)
    const a = miniatura(obraz(0), 312, 312)
    expect(roznicaMiniatur(a, miniatura(obraz(2), 312, 312))).toBeLessThan(14)
    expect(roznicaMiniatur(a, miniatura(obraz(0, 35), 312, 312))).toBeGreaterThan(14)
  })

  it('glosowanie wymaga zgodnych klatek', () => {
    const g = new Glosowanie(3)
    expect(g.dodaj('A', 0)).toBeNull()
    expect(g.dodaj('B', 100)).toBeNull()
    expect(g.dodaj('A', 200)).toBeNull()
    expect(g.dodaj('A', 300)).toBe('A')
    expect(g.dodaj('C', 5000)).toBeNull()
  })
})
