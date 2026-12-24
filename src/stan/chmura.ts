// Konto (e-mail i haslo) i automatyczna synchronizacja. Ladowane dopiero, gdy jest potrzebne.
import { initializeApp } from 'firebase/app'
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore/lite'
import { magazyn } from './kontekst.ts'
import { synchronizuj } from './synchronizacja.ts'

// To nie jest haslo: konfiguracja aplikacji webowej Firebase jest jawna, dostepu pilnuja reguly.
const app = initializeApp({
  apiKey: 'AIzaSyDR546qzJR45gWsf4u7nvdFgL3pqlXMrR4',
  authDomain: 'pokedeck-2dc03.firebaseapp.com',
  projectId: 'pokedeck-2dc03',
  appId: '1:218070860494:web:c1707f463824b34739c69f',
})
const auth = getAuth(app)
const db = getFirestore(app)

// Tylko w trybie deweloperskim (nie trafia do opublikowanej wersji): lokalny emulator do prob.
if (import.meta.env.DEV && localStorage.getItem('emulator')) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

export type StanChmury = { gotowe: boolean; email: string | null; trwa: boolean; ostatnio: number | null; blad: string }

const BLEDY: Record<string, string> = {
  'auth/invalid-credential': 'Zły e-mail lub hasło.',
  'auth/wrong-password': 'Zły e-mail lub hasło.',
  'auth/user-not-found': 'Zły e-mail lub hasło.',
  'auth/email-already-in-use': 'Takie konto już istnieje. Użyj „Zaloguj”.',
  'auth/weak-password': 'Hasło musi mieć co najmniej 6 znaków.',
  'auth/invalid-email': 'To nie wygląda na adres e-mail.',
  'auth/missing-password': 'Wpisz hasło.',
  'auth/network-request-failed': 'Brak internetu.',
  'auth/too-many-requests': 'Za dużo prób. Spróbuj za kilka minut.',
  'auth/admin-restricted-operation': 'Zakładanie nowych kont jest wyłączone.',
  unavailable: 'Brak połączenia z chmurą. Zmiany poczekają w telefonie.',
  'permission-denied': 'Chmura odmówiła dostępu.',
  'resource-exhausted': 'Wyczerpany dzienny limit darmowej chmury. Zmiany poczekają w telefonie.',
}
const opis = (e: unknown) => BLEDY[(e as { code?: string }).code ?? ''] ?? `Błąd: ${(e as Error).message}`

let stan: StanChmury = {
  gotowe: false,
  email: null,
  trwa: false,
  ostatnio: Number(localStorage.getItem('chmura.ostatnio')) || null,
  blad: '',
}
const sluchacze = new Set<() => void>()
const ustaw = (z: Partial<StanChmury>) => {
  stan = { ...stan, ...z }
  sluchacze.forEach((f) => f())
}

let trwa = false
let jeszczeRaz = false
async function zsynchronizuj() {
  const u = auth.currentUser
  if (!u) return
  if (trwa) {
    jeszczeRaz = true
    return
  }
  trwa = true
  ustaw({ trwa: true, blad: '' })
  try {
    await synchronizuj(db, u.uid, magazyn, localStorage)
    const teraz = Date.now()
    localStorage.setItem('chmura.ostatnio', String(teraz))
    ustaw({ ostatnio: teraz })
  } catch (e) {
    ustaw({ blad: opis(e) })
  } finally {
    trwa = false
    ustaw({ trwa: false })
    if (jeszczeRaz) {
      jeszczeRaz = false
      void zsynchronizuj()
    }
  }
}

let zegar = 0
magazyn.poZmianie = () => {
  clearTimeout(zegar)
  zegar = window.setTimeout(() => void zsynchronizuj(), 3000)
}
onAuthStateChanged(auth, (u) => {
  ustaw({ gotowe: true, email: u?.email ?? null })
  void zsynchronizuj()
})
addEventListener('online', () => void zsynchronizuj())
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void zsynchronizuj()
})

async function probuj(f: () => Promise<unknown>) {
  ustaw({ blad: '' })
  try {
    await f()
    return true
  } catch (e) {
    ustaw({ blad: opis(e) })
    return false
  }
}

export const chmura = {
  subskrybuj: (f: () => void) => {
    sluchacze.add(f)
    return () => {
      sluchacze.delete(f)
    }
  },
  stan: () => stan,
  synchronizuj: zsynchronizuj,
  zaloguj: (email: string, haslo: string) => probuj(() => signInWithEmailAndPassword(auth, email, haslo)),
  zaloz: (email: string, haslo: string) => probuj(() => createUserWithEmailAndPassword(auth, email, haslo)),
  przypomnij: (email: string) => probuj(() => sendPasswordResetEmail(auth, email)),
  wyloguj: () => probuj(() => signOut(auth)),
}
