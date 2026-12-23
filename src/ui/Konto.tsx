import { useEffect, useState, useSyncExternalStore } from 'react'
import type { chmura as Chmura } from '../stan/chmura.ts'

export function Konto() {
  const [chmura, setChmura] = useState<typeof Chmura | null>(null)
  const [blad, setBlad] = useState('')
  useEffect(() => {
    import('../stan/chmura.ts').then((m) => setChmura(m.chmura)).catch(() => setBlad('Nie udało się wczytać logowania. Sprawdź internet.'))
  }, [])
  return (
    <>
      <h2>Konto i synchronizacja</h2>
      {blad && <p className="uwaga-box">{blad}</p>}
      {chmura && <Formularz chmura={chmura} />}
    </>
  )
}

function Formularz({ chmura }: { chmura: typeof Chmura }) {
  const s = useSyncExternalStore(chmura.subskrybuj, chmura.stan)
  const [email, setEmail] = useState('')
  const [haslo, setHaslo] = useState('')
  const [info, setInfo] = useState('')

  if (!s.gotowe) return <p className="cichy">Sprawdzam logowanie…</p>

  if (s.email) {
    return (
      <>
        <p>
          Zalogowano: <strong>{s.email}</strong>
        </p>
        <p className="cichy">
          {s.trwa ? 'Synchronizuję…' : s.ostatnio ? `Ostatnia synchronizacja: ${new Date(s.ostatnio).toLocaleString('pl-PL')}` : 'Jeszcze nie synchronizowano.'}
        </p>
        {s.blad && <p className="uwaga-box">{s.blad}</p>}
        <div className="akcje">
          <button disabled={s.trwa} onClick={() => void chmura.synchronizuj()}>
            Synchronizuj teraz
          </button>
          <button onClick={() => void chmura.wyloguj()}>Wyloguj</button>
        </div>
      </>
    )
  }

  return (
    <form
      className="import"
      onSubmit={(e) => {
        e.preventDefault()
        void chmura.zaloguj(email.trim(), haslo)
      }}
    >
      <p className="cichy">Bez konta aplikacja działa normalnie, tylko dane są wyłącznie w tym telefonie.</p>
      <input type="email" autoComplete="username" placeholder="E-mail" aria-label="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input type="password" autoComplete="current-password" placeholder="Hasło" aria-label="Hasło" value={haslo} onChange={(e) => setHaslo(e.target.value)} />
      {s.blad && <p className="uwaga-box">{s.blad}</p>}
      {info && <p className="ok-box">{info}</p>}
      <div className="akcje">
        <button type="submit" className="glowny">
          Zaloguj
        </button>
        <button type="button" onClick={() => void chmura.zaloz(email.trim(), haslo)}>
          Załóż konto
        </button>
        <button
          type="button"
          onClick={async () => {
            setInfo('')
            if (await chmura.przypomnij(email.trim())) setInfo('Jeśli to konto istnieje, przyjdzie e-mail z linkiem.')
          }}
        >
          Nie pamiętam hasła
        </button>
      </div>
    </form>
  )
}
