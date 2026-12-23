export type Karta = {
  set: string
  numer: string
  nazwa: string
  typ: string
  rzadkosc: string
  eur: number | null
  obraz: string
  /** Grupa rownowaznych wydan. */
  r?: string
}

export type SetKart = {
  kod: string
  nazwa: string
  data: string
  kartWBazie: number
  nadrukowanaSuma: number | null
}

/** Identyfikator wydania, np. "TWM 128". */
export type Id = string

/** Ile sztuk kazdego wydania mam. */
export type Stany = Record<Id, number>

export type Pozycja = {
  ile: number
  nazwa: string
  set?: string
  numer?: string
  /** Linia, ktorej nie udalo sie rozpoznac. Liczy sie jako brak. */
  nieznana?: string
}

export type Deck = {
  id: string
  nazwa: string
  pozycje: Pozycja[]
  zlozony: boolean
  /** Karty z mojej kolekcji zajete przez ten deck. */
  rezerwacje: Stany
  zmieniony: number
  usuniety?: boolean
}
