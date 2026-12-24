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
/** Tyle kolejnych klatek bez karty musi byc w tej przerwie (jedna z odblaskiem to za malo). */
export const PUSTE_KLATKI = 2

export class Sesja {
  readonly wpisy: Wpis[] = []
  /** Karta czekajaca na ilosc. */
  czeka: Id | null = null
  private wKadrze: Id | null = null
  private reczna: Id | null = null
  private ostatnioWidziana = 0
  private byl_ruch = false
  private puste = 0
  private nr = 0

  private readonly zapisz: (karta: Id, delta: number) => void

  constructor(zapisz: (karta: Id, delta: number) => void) {
    this.zapisz = zapisz
  }

  /** Karta, ktora juz zostala policzona i nadal lezy przed aparatem. */
  get lezy() {
    return this.wKadrze
  }

  /** Zwraca true, gdy wlasnie rozpoznano nowa karte (czas na blysk i dzwiek). */
  klatka(k: Klatka): boolean {
    if (k.ruch) this.byl_ruch = true
    if (!k.karta) {
      this.puste++
      const zabrana = this.byl_ruch && this.puste >= PUSTE_KLATKI && k.czas - this.ostatnioWidziana >= PRZERWA_MS
      if (zabrana) this.wKadrze = this.reczna = null
      return false
    }
    // Karta dodana recznie, a potem odczytana bez zadnego ruchu w kadrze, lezala tam caly
    // czas: jest juz policzona.
    const taSama = k.karta === this.wKadrze || (k.karta === this.reczna && !this.byl_ruch)
    this.wznow(k.czas)
    this.reczna = null
    this.wKadrze = k.karta
    if (taSama) return false
    this.domknij()
    this.czeka = k.karta
    return true
  }

  /**
   * Odczyt, ktory nie wystarcza do zapisania, ale wskazuje karte lezaca w kadrze,
   * wystarcza, zeby nie uznac jej za zabrana. Zwraca true, gdy to byla ta karta.
   */
  widzi(karta: Id, czas: number): boolean {
    if (karta !== this.wKadrze) return false
    this.wznow(czas)
    return true
  }

  /** Po przerwie w rozpoznawaniu (panel, inna aplikacja) karta w kadrze liczy sie jako nadal lezaca. */
  wznow(czas: number) {
    this.ostatnioWidziana = czas
    this.byl_ruch = false
    this.puste = 0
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

  /** Wybor z podpowiedzi: wlasnie ta karta lezy przed aparatem. */
  wybierz(karta: Id, czas: number) {
    this.domknij()
    this.czeka = karta
    this.wKadrze = karta
    this.wznow(czas)
  }

  /** Dodanie z wyszukiwarki: nie zmienia tego, co lezy przed aparatem. */
  dodajRecznie(karta: Id) {
    this.domknij()
    this.czeka = karta
    this.reczna = karta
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
