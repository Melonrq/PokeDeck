import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Baza } from '../logika/baza.ts'
import { Magazyn } from './magazyn.ts'

export const magazyn = new Magazyn()

export type Meta = { karty: number; ceny?: string }
export const Dane = createContext<{ baza: Baza; meta: Meta } | null>(null)
export const useDane = () => useContext(Dane)!
export const useStan = () => useSyncExternalStore(magazyn.subskrybuj, magazyn.stan)
