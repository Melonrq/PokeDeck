// Zasady skanowania: kiedy karta sie liczy, kiedy zapisuje sie poprzednia, co cofa "Cofnij".
import type { Id } from '../logika/typy.ts'

export type Wpis = { nr: number; karta: Id; ile: number }

export type Klatka = {
  /** Karta rozpoznana na tej klatce (juz potwierdzona), albo null. */
  karta: Id | null
  /** Czy obraz wyraznie sie zmienil od poprzedniej klatki (ruch, zabranie karty). */
  ruch: boolean
  czas: number
}

/** Po tylu ms bez odczytu i z ruchem w kadrze ta sama karta liczy sie jako nowa sztuka. */
export const PRZERWA_MS = 800

export class Sesja {
  readonly wpisy: Wpis[] = []
  /** Karta czekajaca na ilosc. */
  czeka: Id | null = null
  private wKadrze: Id | null = null
  private ostatnioWidziana = 0
  private byl_ruch = false
  private nr = 0

  private readonly zapisz: (karta: Id, delta: number) => void

  constructor(zapisz: (karta: Id, delta: number) => void) {
    this.zapisz = zapisz
  }

  /** Zwraca true, gdy wlasnie rozpoznano nowa karte (czas na blysk i dzwiek). */
  klatka(k: Klatka): boolean {
    if (k.ruch) this.byl_ruch = true
    if (!k.karta) {
      if (this.wKadrze && this.byl_ruch && k.czas - this.ostatnioWidziana >= PRZERWA_MS) this.wKadrze = null
      return false
    }
    const taSama = k.karta === this.wKadrze
    this.ostatnioWidziana = k.czas
    this.byl_ruch = false
    if (taSama) return false
    this.wKadrze = k.karta
    this.domknij()
    this.czeka = k.karta
    return true
  }

  /** Uzytkownik podal ilosc dla karty czekajacej. */
  ilosc(ile: number) {
    if (!this.czeka || !Number.isInteger(ile) || ile < 0) return
    this.dodaj(this.czeka, ile)
    this.czeka = null
  }

  /** Karta czekajaca bez podanej ilosci zapisuje sie jako 1 sztuka. */
  domknij() {
    if (this.czeka) this.ilosc(1)
  }

  /** Dodanie reczne (wyszukiwarka) albo wybor z podpowiedzi. */
  wybierz(karta: Id) {
    this.domknij()
    this.czeka = karta
    this.wKadrze = karta
    this.byl_ruch = false
  }

  cofnij() {
    if (this.czeka) {
      this.czeka = null
      return
    }
    const w = this.wpisy.pop()
    if (w && w.ile) this.zapisz(w.karta, -w.ile)
  }

  popraw(nr: number, ile: number) {
    const w = this.wpisy.find((x) => x.nr === nr)
    if (!w || !Number.isInteger(ile) || ile < 0 || ile === w.ile) return
    this.zapisz(w.karta, ile - w.ile)
    w.ile = ile
  }

  private dodaj(karta: Id, ile: number) {
    this.wpisy.push({ nr: ++this.nr, karta, ile })
    if (ile) this.zapisz(karta, ile)
  }
}
