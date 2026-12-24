import { useRef, useState } from 'react'
import { magazyn, useDane } from '../stan/kontekst.ts'
import { Konto } from './Konto.tsx'
import { dzien, Naglowek } from './wspolne.tsx'

export function Wiecej() {
  const { baza, meta } = useDane()
  const plik = useRef<HTMLInputElement>(null)
  const [komunikat, setKomunikat] = useState('')

  const eksportuj = async () => {
    const f = new File([JSON.stringify(magazyn.eksport())], `pokedeck-${new Date().toISOString().slice(0, 10)}.kolekcja.json`, {
      type: 'application/json',
    })
    try {
      if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f)
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }

  const importuj = async (f: File) => {
    try {
      const w = magazyn.importuj(await f.text())
      setKomunikat(`Wczytano: zmian w kolekcji ${w.operacje}, decków ${w.decki}.`)
    } catch (e) {
      setKomunikat((e as Error).message)
    }
  }

  return (
    <section>
      <Naglowek tytul="Więcej" />
      <Konto />

      <h2>Kopia zapasowa</h2>
      <p className="cichy">Zapisz kolekcję i decki do pliku albo wczytaj je z wcześniejszej kopii. Wczytanie dodaje to, czego brakuje. Niczego nie kasuje i nie cofa usunięć.</p>
      <div className="akcje">
        <button onClick={eksportuj}>Zapisz do pliku</button>
        <button onClick={() => plik.current?.click()}>Wczytaj z pliku</button>
      </div>
      <input
        ref={plik}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importuj(f)
          e.target.value = ''
        }}
      />
      {komunikat && <p className="uwaga-box">{komunikat}</p>}

      <h2>Dane</h2>
      <p className="cichy">
        {baza.karty.length} kart z {baza.sety.length} setów. Ceny Cardmarket z {dzien(meta.ceny ?? '2026-12-23')}. Źródło: Limitless TCG.
      </p>
      <p>
        <a href={`${import.meta.env.BASE_URL}diagnostyka.html`}>Diagnostyka aparatu</a>
      </p>
    </section>
  )
}
