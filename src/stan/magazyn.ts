// Kolekcja i decki w telefonie (IndexedDB). Kazda zmiana ilosci to osobny wpis z wlasnym
// identyfikatorem, a stan jest ich suma, wiec synchronizacja nie policzy niczego dwa razy.
import type { Deck, Id, Stany } from '../logika/typy.ts'

export type Operacja = { id: string; karta: Id; delta: number; czas: number; wyslana?: boolean }
export type DeckZapisany = Deck & { wyslana?: boolean }
export type Migawka = { stany: Stany; decki: Deck[] }
export type Kopia = { aplikacja: 'PokeDeck'; wersja: 1; operacje: Operacja[]; decki: Deck[] }

const zadanie = <T>(r: IDBRequest<T>) =>
  new Promise<T>((ok, zle) => {
    r.onsuccess = () => ok(r.result)
    r.onerror = () => zle(r.error)
  })

function otworzBaze(nazwa: string) {
  const r = indexedDB.open(nazwa, 1)
  r.onupgradeneeded = () => {
    r.result.createObjectStore('operacje', { keyPath: 'id' })
    r.result.createObjectStore('decki', { keyPath: 'id' })
  }
  return zadanie(r)
}

export const nowyId = () => crypto.randomUUID()

export class Magazyn {
  private db!: IDBDatabase
  private operacje = new Map<string, Operacja>()
  private decki = new Map<string, DeckZapisany>()
  private sluchacze = new Set<() => void>()
  private najnowszy = 0
  private migawka: Migawka = { stany: {}, decki: [] }
  /** Wywolywane po lokalnej zmianie (synchronizacja). */
  poZmianie: () => void = () => {}
  bladZapisu: (e: unknown) => void = (e) => console.error(e)

  async wczytaj(nazwa = 'pokedeck') {
    this.db = await otworzBaze(nazwa)
    const t = this.db.transaction(['operacje', 'decki'])
    const [o, d] = await Promise.all([
      zadanie(t.objectStore('operacje').getAll() as IDBRequest<Operacja[]>),
      zadanie(t.objectStore('decki').getAll() as IDBRequest<DeckZapisany[]>),
    ])
    for (const x of o) this.operacje.set(x.id, x)
    for (const x of d) this.decki.set(x.id, x)
    this.odswiez()
    navigator.storage?.persist?.().catch(() => {})
  }

  subskrybuj = (fn: () => void) => {
    this.sluchacze.add(fn)
    return () => {
      this.sluchacze.delete(fn)
    }
  }

  stan = () => this.migawka

  private odswiez() {
    const stany: Stany = {}
    // Po kolei wedlug czasu i nigdy ponizej zera: gdy dwa urzadzenia usuna te sama karte,
    // nie powstaje "dlug", ktory polknalby nastepny skan.
    const po = [...this.operacje.values()].sort((a, b) => a.czas - b.czas || (a.id < b.id ? -1 : 1))
    for (const o of po) stany[o.karta] = Math.max(0, (stany[o.karta] ?? 0) + o.delta)
    for (const k of Object.keys(stany)) if (!stany[k]) delete stany[k]
    this.najnowszy = po.at(-1)?.czas ?? 0
    const decki = [...this.decki.values()].filter((d) => !d.usuniety).sort((a, b) => b.zmieniony - a.zmieniony)
    this.migawka = { stany, decki }
    this.sluchacze.forEach((f) => f())
  }

  private zapisz(magazyn: 'operacje' | 'decki', wartosci: unknown[]) {
    if (!wartosci.length) return
    const t = this.db.transaction(magazyn, 'readwrite')
    for (const w of wartosci) t.objectStore(magazyn).put(w)
    t.onerror = () => this.bladZapisu(t.error)
    t.onabort = () => this.bladZapisu(t.error)
  }

  zmien(karta: Id, delta: number) {
    // Nie pozwalamy zejsc ponizej zera.
    const jest = this.migawka.stany[karta] ?? 0
    const d = Math.max(-jest, delta)
    if (!d) return
    // Czas zawsze pozniejszy niz wszystko, co juz znamy, tez z urzadzenia ze spieszacym sie zegarem.
    const o: Operacja = { id: nowyId(), karta, delta: d, czas: Math.max(Date.now(), this.najnowszy + 1) }
    this.operacje.set(o.id, o)
    this.zapisz('operacje', [o])
    this.odswiez()
    this.poZmianie()
  }

  zapiszDeck(deck: Deck) {
    const d: DeckZapisany = { ...deck, zmieniony: Date.now(), wyslana: false }
    this.decki.set(d.id, d)
    this.zapisz('decki', [d])
    this.odswiez()
    this.poZmianie()
  }

  usunDeck(id: string) {
    const d = this.decki.get(id)
    if (d) this.zapiszDeck({ ...d, usuniety: true, zlozony: false, rezerwacje: {} })
  }

  doWyslania() {
    return {
      operacje: [...this.operacje.values()].filter((o) => !o.wyslana),
      decki: [...this.decki.values()].filter((d) => !d.wyslana),
    }
  }

  oznaczWyslane(operacje: Operacja[], decki: DeckZapisany[]) {
    const o = operacje.map((x) => ({ ...x, wyslana: true }))
    o.forEach((x) => this.operacje.set(x.id, x))
    this.zapisz('operacje', o)
    const d = decki.filter((x) => this.decki.get(x.id)?.zmieniony === x.zmieniony).map((x) => ({ ...x, wyslana: true }))
    d.forEach((x) => this.decki.set(x.id, x))
    this.zapisz('decki', d)
  }

  oznaczNiewyslane() {
    const o = [...this.operacje.values()].map((x) => ({ ...x, wyslana: false }))
    o.forEach((x) => this.operacje.set(x.id, x))
    this.zapisz('operacje', o)
    const d = [...this.decki.values()].map((x) => ({ ...x, wyslana: false }))
    d.forEach((x) => this.decki.set(x.id, x))
    this.zapisz('decki', d)
  }

  /** Scala wpisy z chmury albo z pliku. Operacje po identyfikatorze, decki: wygrywa nowszy. */
  scal(operacje: Operacja[], decki: DeckZapisany[], zChmury: boolean) {
    const o = operacje.filter((x) => !this.operacje.has(x.id)).map((x) => ({ ...x, wyslana: zChmury }))
    o.forEach((x) => this.operacje.set(x.id, x))
    const d = decki
      .filter((x) => (this.decki.get(x.id)?.zmieniony ?? -1) < x.zmieniony)
      .map((x) => ({ ...x, wyslana: zChmury }))
    d.forEach((x) => this.decki.set(x.id, x))
    this.zapisz('operacje', o)
    this.zapisz('decki', d)
    if (o.length || d.length) {
      this.odswiez()
      if (!zChmury) this.poZmianie()
    }
    return { operacje: o.length, decki: d.length }
  }

  eksport(): Kopia {
    const bez = <T extends { wyslana?: boolean }>({ wyslana, ...x }: T) => x
    return {
      aplikacja: 'PokeDeck',
      wersja: 1,
      operacje: [...this.operacje.values()].map(bez) as Operacja[],
      decki: [...this.decki.values()].map(bez) as Deck[],
    }
  }

  importuj(tekst: string) {
    const k = JSON.parse(tekst) as Kopia
    if (k?.aplikacja !== 'PokeDeck' || !Array.isArray(k.operacje) || !Array.isArray(k.decki)) {
      throw new Error('To nie jest plik kopii PokeDeck')
    }
    const ops = k.operacje.filter((o) => o && typeof o.id === 'string' && typeof o.karta === 'string' && Number.isInteger(o.delta) && Number.isFinite(o.czas))
    const decki = k.decki.filter((d) => d && typeof d.id === 'string' && Array.isArray(d.pozycje))
    return this.scal(ops, decki, false)
  }
}
