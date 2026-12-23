// Synchronizacja i reguly na lokalnym emulatorze Firebase (narzedzia\test-chmury.ps1).
// Bez emulatora test jest pomijany; konta i dane istnieja tylko na tym komputerze.
import 'fake-indexeddb/auto'
import { deleteApp, initializeApp } from 'firebase/app'
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signOut } from 'firebase/auth'
import { collection, connectFirestoreEmulator, getDocs, getFirestore } from 'firebase/firestore/lite'
import { afterAll, describe, expect, it } from 'vitest'
import { Magazyn } from '../src/stan/magazyn.ts'
import { synchronizuj, type Pamiec } from '../src/stan/synchronizacja.ts'

const jest = !!process.env.FIRESTORE_EMULATOR_HOST

const pamiec = (): Pamiec => {
  const m = new Map<string, string>()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) }
}

describe.skipIf(!jest)('synchronizacja przez chmure', () => {
  const app = initializeApp({ projectId: 'demo-pokedeck', apiKey: 'klucz-testowy' })
  const auth = getAuth(app)
  const db = getFirestore(app)
  if (jest) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  afterAll(() => deleteApp(app))

  const konto = async (nazwa: string) => (await createUserWithEmailAndPassword(auth, `${nazwa}${Date.now()}@example.com`, 'haslo-testowe')).user.uid

  it('dwa telefony dochodza do tego samego stanu, a zmiany nie licza sie podwojnie', async () => {
    const uid = await konto('wlasciciel')
    const a = new Magazyn()
    const b = new Magazyn()
    await a.wczytaj('telefon-a')
    await b.wczytaj('telefon-b')
    const [pa, pb] = [pamiec(), pamiec()]
    const sync = (m: Magazyn, p: Pamiec) => synchronizuj(db, uid, m, p)

    a.zmien('TWM 128', 2)
    a.zapiszDeck({ id: 'd1', nazwa: 'Dragapult', pozycje: [{ ile: 4, nazwa: 'Dreepy', set: 'TWM', numer: '128' }], zlozony: false, rezerwacje: {}, zmieniony: 0 })
    await sync(a, pa)
    await sync(b, pb)
    expect(b.stan().stany['TWM 128']).toBe(2)
    expect(b.stan().decki.map((d) => d.nazwa)).toEqual(['Dragapult'])

    // Obie strony zmieniaja cos bez internetu.
    a.zmien('TWM 128', -1)
    b.zmien('TWM 128', 1)
    b.zapiszDeck({ ...b.stan().decki[0], nazwa: 'Dragapult 2' })
    await sync(b, pb)
    await sync(a, pa)
    await sync(b, pb)
    await sync(a, pa)
    expect(a.stan().stany['TWM 128']).toBe(2)
    expect(b.stan().stany['TWM 128']).toBe(2)
    expect(a.stan().decki[0].nazwa).toBe('Dragapult 2')

    b.usunDeck('d1')
    await sync(b, pb)
    await sync(a, pa)
    expect(a.stan().decki).toEqual([])
    expect((await sync(a, pa)).wyslano).toEqual({ operacje: 0, decki: 0 })
  }, 30_000)

  it('reguly nie wpuszczaja obcego ani niezalogowanego', async () => {
    const uid = await konto('pierwszy')
    const m = new Magazyn()
    await m.wczytaj('telefon-c')
    m.zmien('SVI 1', 1)
    await synchronizuj(db, uid, m, pamiec())
    const cudze = () => getDocs(collection(db, 'uzytkownicy', uid, 'operacje'))
    expect((await cudze()).size).toBe(1)
    await konto('obcy')
    await expect(cudze()).rejects.toMatchObject({ code: 'permission-denied' })
    await signOut(auth)
    await expect(cudze()).rejects.toMatchObject({ code: 'permission-denied' })
  }, 30_000)
})
