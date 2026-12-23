// Wymiana wpisow miedzy telefonem a chmura. Telefon dziala bez internetu; chmura tylko
// przenosi zmiany miedzy urzadzeniami. Najpierw pobieramy, potem wysylamy.
import { collection, doc, getDocs, orderBy, query, serverTimestamp, Timestamp, where, writeBatch, type Firestore } from 'firebase/firestore/lite'
import type { DeckZapisany, Magazyn, Operacja } from './magazyn.ts'

/** Zapas na zapisy, ktore doszly do serwera z opoznieniem. Powtorki odpadaja po identyfikatorze. */
const ZAKLADKA_MS = 5 * 60_000
const PACZKA = 400

export type Pamiec = { getItem(k: string): string | null; setItem(k: string, v: string): void }

const porcje = <T>(x: T[]) => Array.from({ length: Math.ceil(x.length / PACZKA) }, (_, i) => x.slice(i * PACZKA, (i + 1) * PACZKA))

export async function synchronizuj(db: Firestore, uid: string, magazyn: Magazyn, pamiec: Pamiec) {
  // Inne konto niz ostatnio: wszystko z telefonu trzeba wyslac od nowa.
  if (pamiec.getItem('chmura.konto') !== uid) {
    magazyn.oznaczNiewyslane()
    pamiec.setItem('chmura.konto', uid)
  }
  const klucz = `chmura.od.${uid}`
  const od = Number(pamiec.getItem(klucz) ?? 0)
  const zbior = (nazwa: string) => collection(db, 'uzytkownicy', uid, nazwa)
  const pobierz = (nazwa: string) =>
    getDocs(query(zbior(nazwa), where('zapisano', '>', Timestamp.fromMillis(Math.max(0, od - ZAKLADKA_MS))), orderBy('zapisano')))

  const [o, d] = await Promise.all([pobierz('operacje'), pobierz('decki')])
  let najnowszy = od
  const czytaj = (x: (typeof o.docs)[number]) => {
    const v = x.data()
    najnowszy = Math.max(najnowszy, v.zapisano?.toMillis() ?? 0)
    return v
  }
  const operacje: Operacja[] = o.docs.map((x) => {
    const v = czytaj(x)
    return { id: x.id, karta: v.karta, delta: v.delta, czas: v.czas }
  })
  const decki: DeckZapisany[] = d.docs.map((x) => JSON.parse(czytaj(x).dane))
  const pobrano = magazyn.scal(operacje, decki, true)

  const czekaja = magazyn.doWyslania()
  for (const czesc of porcje(czekaja.operacje)) {
    const b = writeBatch(db)
    for (const op of czesc) b.set(doc(zbior('operacje'), op.id), { karta: op.karta, delta: op.delta, czas: op.czas, zapisano: serverTimestamp() })
    await b.commit()
    magazyn.oznaczWyslane(czesc, [])
  }
  for (const czesc of porcje(czekaja.decki)) {
    const b = writeBatch(db)
    for (const { wyslana, ...deck } of czesc) b.set(doc(zbior('decki'), deck.id), { dane: JSON.stringify(deck), zapisano: serverTimestamp() })
    await b.commit()
    magazyn.oznaczWyslane([], czesc)
  }

  pamiec.setItem(klucz, String(najnowszy))
  return { pobrano, wyslano: { operacje: czekaja.operacje.length, decki: czekaja.decki.length } }
}
