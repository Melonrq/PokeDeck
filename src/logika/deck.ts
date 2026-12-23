// Liczenie kart w decku: rownowazne wydania, rezerwacje, werdykt, koszt i eksport brakow.
import { idKarty, rodzaj, toPodstawowaEnergia, type Baza } from './baza.ts'
import { formatujListe } from './lista.ts'
import type { Deck, Id, Pozycja, Stany } from './typy.ts'

export type Dzial = 'Pokemon' | 'Trainer' | 'Energy'

export type Wiersz = {
  pozycja: Pozycja
  dzial: Dzial
  /** Grupa rownowaznych wydan; brak dla nierozpoznanych. */
  grupa?: string
  potrzeba: number
  /** Ile mam wolnych (albo juz zarezerwowanych przez ten deck). */
  wolne: number
  /** Ile mam, ale siedzi w innych deckach. */
  zajete: number
  /** Ile nie mam wcale. */
  brak: number
  wDeckach: { id: string; nazwa: string; ile: number }[]
  cena: number | null
}

export type Werdykt = {
  rodzaj: 'mozna' | 'po-odpieciu' | 'brakuje'
  brakuje: number
  koszt: number
  kosztNiepelny: boolean
  deckiDoOdpiecia: string[]
  wiersze: Wiersz[]
}

export function zarezerwowane(decki: Deck[], pominDeck?: string): Stany {
  const r: Stany = {}
  for (const d of decki) {
    if (d.usuniety || !d.zlozony || d.id === pominDeck) continue
    for (const [id, ile] of Object.entries(d.rezerwacje)) r[id] = (r[id] ?? 0) + ile
  }
  return r
}

function grupaPozycji(p: Pozycja, baza: Baza): { grupa?: string; podstawowa: boolean; dzial: Dzial } {
  const karta = !p.nieznana && p.set && p.numer ? baza.znajdz(p.set, p.numer) : undefined
  if (toPodstawowaEnergia(p.nazwa)) return { podstawowa: true, dzial: 'Energy' }
  if (!karta) return { podstawowa: false, dzial: 'Pokemon' }
  const r = rodzaj(karta)
  return {
    grupa: baza.grupa(karta),
    podstawowa: false,
    dzial: r === 'Pokemon' ? 'Pokemon' : r === 'Energia' || r === 'EnergiaPodstawowa' ? 'Energy' : 'Trainer',
  }
}

const sumaGrupy = (stany: Stany, grupa: string, baza: Baza) =>
  baza.wydania(grupa).reduce((a, k) => a + (stany[idKarty(k.set, k.numer)] ?? 0), 0)

export function policz(deck: Pick<Deck, 'id' | 'pozycje'>, stany: Stany, decki: Deck[], baza: Baza, tylkoWolne = false): Werdykt {
  const inne = zarezerwowane(decki, deck.id)
  // Ile z kazdej grupy zostalo jeszcze do rozdania miedzy pozycje tego decku.
  const pula = new Map<string, { wolne: number; zajete: number }>()
  const wiersze: Wiersz[] = []
  let koszt = 0
  let kosztNiepelny = false

  for (const pozycja of deck.pozycje) {
    const { grupa, podstawowa, dzial } = grupaPozycji(pozycja, baza)
    const w: Wiersz = { pozycja, dzial, grupa, potrzeba: pozycja.ile, wolne: 0, zajete: 0, brak: 0, wDeckach: [], cena: null }
    if (podstawowa) {
      w.wolne = pozycja.ile
    } else if (!grupa) {
      w.brak = pozycja.ile
      kosztNiepelny = true
    } else {
      let p = pula.get(grupa)
      if (!p) {
        let wolne = 0
        let zajete = 0
        for (const k of baza.wydania(grupa)) {
          const id = idKarty(k.set, k.numer)
          const mam = stany[id] ?? 0
          const w_innych = Math.min(mam, inne[id] ?? 0)
          wolne += mam - w_innych
          zajete += w_innych
        }
        p = { wolne, zajete }
        pula.set(grupa, p)
      }
      w.wolne = Math.min(pozycja.ile, p.wolne)
      p.wolne -= w.wolne
      w.zajete = Math.min(pozycja.ile - w.wolne, p.zajete)
      p.zajete -= w.zajete
      w.brak = pozycja.ile - w.wolne - w.zajete
      w.cena = baza.najnizszaCena(grupa)
      if (w.zajete > 0) {
        w.wDeckach = decki
          .filter((d) => !d.usuniety && d.zlozony && d.id !== deck.id)
          .map((d) => ({ id: d.id, nazwa: d.nazwa, ile: sumaGrupy(d.rezerwacje, grupa, baza) }))
          .filter((d) => d.ile > 0)
      }
    }
    const doKupienia = w.brak + (tylkoWolne ? w.zajete : 0)
    if (doKupienia > 0) {
      if (w.cena === null) kosztNiepelny = true
      else koszt += doKupienia * w.cena
    }
    wiersze.push(w)
  }

  const brak = wiersze.reduce((a, w) => a + w.brak, 0)
  const zajete = wiersze.reduce((a, w) => a + w.zajete, 0)
  const brakuje = brak + (tylkoWolne ? zajete : 0)
  return {
    rodzaj: brakuje > 0 ? 'brakuje' : zajete > 0 ? 'po-odpieciu' : 'mozna',
    brakuje,
    koszt: Math.round(koszt * 100) / 100,
    kosztNiepelny,
    deckiDoOdpiecia: [...new Set(wiersze.flatMap((w) => (w.zajete > 0 ? w.wDeckach.map((d) => d.nazwa) : [])))],
    wiersze,
  }
}

/** Braki w formacie Limitless, z kodem i numerem z decklisty. Bez podstawowych energii. */
export function eksportBrakow(w: Werdykt, zZajetymi = false): string {
  return formatujListe(w.wiersze.map((x) => ({ ...x.pozycja, ile: x.brak + (zZajetymi ? x.zajete : 0) })))
}

/** Rezerwuje dla decku tyle wolnych kart, ile sie da. Najpierw wydanie z listy, potem rownowazne. */
export function zloz(deck: Deck, stany: Stany, decki: Deck[], baza: Baza, teraz = Date.now()): Deck {
  const inne = zarezerwowane(decki, deck.id)
  const rezerwacje: Stany = {}
  const wolne = (id: Id) => (stany[id] ?? 0) - (inne[id] ?? 0) - (rezerwacje[id] ?? 0)
  for (const p of deck.pozycje) {
    const { grupa, podstawowa } = grupaPozycji(p, baza)
    if (podstawowa || !grupa) continue
    let zostalo = p.ile
    const zListy = idKarty(p.set!, p.numer!)
    const kolejnosc = [zListy, ...baza.wydania(grupa).map((k) => idKarty(k.set, k.numer)).filter((id) => id !== zListy)]
    for (const id of kolejnosc) {
      const biore = Math.min(zostalo, Math.max(0, wolne(id)))
      if (biore > 0) {
        rezerwacje[id] = (rezerwacje[id] ?? 0) + biore
        zostalo -= biore
      }
    }
  }
  return { ...deck, zlozony: true, rezerwacje, zmieniony: teraz }
}

export const rozloz = (deck: Deck, teraz = Date.now()): Deck => ({ ...deck, zlozony: false, rezerwacje: {}, zmieniony: teraz })

/** Odpina z decku do `ile` sztuk kart z danej grupy. */
export function odepnij(deck: Deck, grupa: string, ile: number, baza: Baza, teraz = Date.now()): Deck {
  const rezerwacje = { ...deck.rezerwacje }
  let zostalo = ile
  for (const k of baza.wydania(grupa)) {
    const id = idKarty(k.set, k.numer)
    const biore = Math.min(zostalo, rezerwacje[id] ?? 0)
    if (biore <= 0) continue
    rezerwacje[id] -= biore
    if (!rezerwacje[id]) delete rezerwacje[id]
    zostalo -= biore
  }
  return { ...deck, rezerwacje, zmieniony: teraz }
}

/** Ile sztuk brakuje zlozonemu deckowi (np. po odpieciu karty). Podstawowych energii nie liczy. */
export function brakiZlozonego(deck: Deck, baza: Baza): number {
  if (!deck.zlozony) return 0
  const potrzeby = new Map<string, number>()
  let nieznane = 0
  for (const p of deck.pozycje) {
    const { grupa, podstawowa } = grupaPozycji(p, baza)
    if (podstawowa) continue
    if (!grupa) nieznane += p.ile
    else potrzeby.set(grupa, (potrzeby.get(grupa) ?? 0) + p.ile)
  }
  let brak = nieznane
  for (const [grupa, n] of potrzeby) brak += Math.max(0, n - sumaGrupy(deck.rezerwacje, grupa, baza))
  return brak
}

/**
 * Czy po zmianie stanu karty na `nowyStan` rezerwacje przekraczaja posiadanie.
 * Zwraca, ile sztuk trzeba odpiac i z ktorych deckow mozna.
 */
export function nadmiarRezerwacji(id: Id, nowyStan: number, decki: Deck[]) {
  const zajete = decki
    .filter((d) => !d.usuniety && d.zlozony && (d.rezerwacje[id] ?? 0) > 0)
    .map((d) => ({ id: d.id, nazwa: d.nazwa, ile: d.rezerwacje[id] }))
  const nadmiar = zajete.reduce((a, d) => a + d.ile, 0) - nowyStan
  return { nadmiar: Math.max(0, nadmiar), decki: zajete }
}

export function odepnijKarte(deck: Deck, id: Id, ile: number, teraz = Date.now()): Deck {
  const rezerwacje = { ...deck.rezerwacje }
  rezerwacje[id] = Math.max(0, (rezerwacje[id] ?? 0) - ile)
  if (!rezerwacje[id]) delete rezerwacje[id]
  return { ...deck, rezerwacje, zmieniony: teraz }
}
