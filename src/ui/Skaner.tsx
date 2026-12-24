import { useCallback, useEffect, useRef, useState } from 'react'
import { Silnik } from '../ocr/silnik.ts'
import { kamery, mozliwosci, naKlatki, otworz, ramkaNaKlatce, ustawLatarke, ustawZoom, zatrzymaj } from '../skaner/aparat.ts'
import { Glosowanie } from '../skaner/odczyt.ts'
import { miniatura, ostroscSzarych, roznicaMiniatur, szareZWycinka } from '../skaner/ostrosc.ts'
import { rozpoznaj, type Tryb } from '../skaner/rozpoznawanie.ts'
import { Sesja } from '../skaner/sesja.ts'
import { magazyn, useDane, useStan } from '../stan/kontekst.ts'
import { Proba, type WpisProby } from './Proba.tsx'
import { SzukajKarty } from './SzukajKarty.tsx'
import { Naglowek, Obrazek, Panel } from './wspolne.tsx'

const pamietaj = (k: string, v?: string) => (v === undefined ? localStorage.getItem(`skaner.${k}`) : (localStorage.setItem(`skaner.${k}`, v), v))

let dzwiek: AudioContext | null = null
function sygnal() {
  if (!dzwiek) return
  const o = dzwiek.createOscillator()
  const g = dzwiek.createGain()
  o.frequency.value = 1100
  g.gain.value = 0.25
  o.connect(g).connect(dzwiek.destination)
  o.start()
  o.stop(dzwiek.currentTime + 0.09)
}

export function Skaner() {
  const { baza } = useDane()
  const { stany } = useStan()
  const sesjaRef = useRef<Sesja | null>(null)
  sesjaRef.current ??= new Sesja((karta, delta) => magazyn.zmien(karta, delta))
  const [proba, setProba] = useState<WpisProby[] | null>(null)
  const probna = useRef<Sesja | null>(null)
  // W probie ta sama logika skanera, tylko bez zapisu do kolekcji.
  const sesja = proba ? (probna.current ??= new Sesja(() => {})) : sesjaRef.current
  const poczatek = useRef<number | null>(null)
  const ostatniOdczyt = useRef('')

  const video = useRef<HTMLVideoElement>(null)
  const kontener = useRef<HTMLDivElement>(null)
  const ramka = useRef<HTMLDivElement>(null)
  const strumien = useRef<MediaStream | null>(null)
  const silnik = useRef<Silnik | null>(null)
  const [wlaczony, setWlaczony] = useState(false)
  const [komunikat, setKomunikat] = useState('')
  const [tryb, setTryb] = useState<Tryb>((pamietaj('tryb') as Tryb) || 'karta')
  const [zoom, setZoom] = useState<{ min: number; max: number; v: number } | null>(null)
  const [latarka, setLatarka] = useState<boolean | null>(null)
  const [listaKamer, setListaKamer] = useState<MediaDeviceInfo[]>([])
  const [podpowiedzi, setPodpowiedzi] = useState<string[]>([])
  const [blysk, setBlysk] = useState(0)
  const [, setWersja] = useState(0)
  const [reczne, setReczne] = useState(false)
  const [inna, setInna] = useState('')
  const [ukryta, setUkryta] = useState(false)
  const zamontowany = useRef(true)
  // Od kiedy trwa niepewnosc i ktore pytanie uzytkownik juz odrzucil przyciskiem "Zadna".
  const niepewneOd = useRef(0)
  const pytanie = useRef('')
  const odrzucone = useRef({ klucz: '', czas: 0 })
  const odswiez = useCallback(() => setWersja((v) => v + 1), [])

  const nowaKarta = useCallback((sposob: WpisProby['sposob'] = 'sam') => {
    const ms = sposob === 'sam' && poczatek.current !== null ? Math.round(performance.now() - poczatek.current) : null
    poczatek.current = null
    const karta = sesja.czeka
    setProba((p) => p && [...p, { karta, ms, sposob, odczyt: ostatniOdczyt.current }])
    setBlysk((b) => b + 1)
    setPodpowiedzi([])
    setInna('')
    setKomunikat('')
    sygnal()
    odswiez()
  }, [odswiez, sesja])

  const stop = useCallback(() => {
    zatrzymaj(strumien.current)
    strumien.current = null
  }, [])

  const uruchomKamere = useCallback(
    async (deviceId?: string) => {
      stop()
      let s: MediaStream
      try {
        s = await otworz({ deviceId })
      } catch (e) {
        if (!deviceId) throw e
        s = await otworz()
      }
      if (!zamontowany.current) return zatrzymaj(s)
      strumien.current = s
      const v = video.current!
      v.srcObject = s
      await v.play()
      const m = mozliwosci(s)
      if (m.zoom) {
        // Bez makro aparat nie ostrzy z bliska, wiec domyslnie przyblizamy.
        const domyslny = tryb === 'rog' && (m.focusDistance?.min ?? 1) < 0.05 ? 1 : 2.5
        const z = (await ustawZoom(s, Number(pamietaj('zoom') ?? domyslny))) ?? 1
        setZoom({ min: m.zoom.min, max: Math.min(m.zoom.max, 10), v: z })
      } else setZoom(null)
      setLatarka(m.torch ? false : null)
      setListaKamer(await kamery())
    },
    [stop, tryb],
  )

  const start = async () => {
    setKomunikat('Włączam aparat…')
    try {
      // Dzwiek i aparat musza ruszyc prosto z dotkniecia.
      const sesjaAudio = (navigator as unknown as { audioSession?: { type: string } }).audioSession
      if (sesjaAudio) sesjaAudio.type = 'playback'
      dzwiek ??= new AudioContext()
      void dzwiek.resume()
      setWlaczony(true)
      await uruchomKamere(pamietaj('kamera') ?? undefined)
      ;(navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<unknown> } }).wakeLock?.request('screen').catch(() => {})
      if (!silnik.current) {
        setKomunikat('Uruchamiam rozpoznawanie (pierwszy raz pobiera kilkanaście MB)…')
        const nowy = await Silnik.uruchom('ort').catch(() => Silnik.uruchom('ort118'))
        // Uzytkownik mogl w tym czasie wyjsc ze skanera.
        if (!zamontowany.current) return nowy.zamknij()
        silnik.current = nowy
      }
      setKomunikat('')
    } catch (e) {
      nieDziala(`Nie udało się uruchomić skanera: ${(e as Error).message}. Przy pierwszym uruchomieniu potrzebny jest internet. Możesz też dodawać karty ręcznie.`)
    }
  }

  const nieDziala = useCallback(
    (tekst: string) => {
      setKomunikat(tekst)
      stop()
      setWlaczony(false)
    },
    [stop],
  )

  // "Zadna": nie pytaj o to samo, dopoki ten sam odczyt trwa przed aparatem.
  const odrzuc = () => {
    odrzucone.current = { klucz: pytanie.current, czas: performance.now() }
    niepewneOd.current = 0
    setPodpowiedzi([])
  }

  // Petla rozpoznawania. Stoi, gdy otwarta jest wyszukiwarka albo aplikacja jest w tle.
  useEffect(() => {
    if (!wlaczony || reczne || ukryta) return
    const v = video.current!
    const klatka = document.createElement('canvas')
    const glosy = new Glosowanie(3)
    let zajete = false
    let poprzednia: Float32Array | null = null
    let ruchOdOstatniej = false
    let maksOstrosc = 0
    let przerwane = false
    niepewneOd.current = 0
    sesja.wznow(performance.now())

    const zapytaj = (karty: string[], teraz: number) => {
      const klucz = karty.join()
      const o = odrzucone.current
      if (o.klucz === klucz && teraz - o.czas < 3000) {
        o.czas = teraz
        return
      }
      pytanie.current = klucz
      setPodpowiedzi(karty.slice(0, 4))
    }

    const koniec = naKlatki(v, () => {
      if (!silnik.current || !strumien.current || zajete || przerwane) return
      const r = ramkaNaKlatce(v, kontener.current!, ramka.current!)
      klatka.width = Math.round(r.sw)
      klatka.height = Math.round(r.sh)
      klatka.getContext('2d', { willReadFrequently: true })!.drawImage(v, r.sx, r.sy, r.sw, r.sh, 0, 0, klatka.width, klatka.height)

      const srednie = szareZWycinka(klatka, 320)

      // Ruch: porownanie usrednionych, bardzo malych kopii kolejnych klatek.
      const mala = miniatura(srednie.szare, srednie.w, srednie.h)
      const roznica = poprzednia ? roznicaMiniatur(mala, poprzednia) : 0
      poprzednia = mala
      if (roznica > 14) {
        ruchOdOstatniej = true
        poczatek.current = null
        maksOstrosc = 0
        niepewneOd.current = 0
        glosy.wyczysc()
      }

      // Nieostre i rozmazane w ruchu klatki odrzucamy przed rozpoznawaniem.
      const o = ostroscSzarych(srednie.szare, srednie.w, srednie.h)
      maksOstrosc = Math.max(o, maksOstrosc * 0.995)
      const czas = performance.now()
      if (o < Math.max(15, maksOstrosc * 0.35) || roznica > 30) {
        sesja.klatka({ karta: null, ruch: ruchOdOstatniej, czas })
        return
      }

      poczatek.current ??= czas
      zajete = true
      rozpoznaj(silnik.current, baza, klatka, tryb, !sesja.lezy)
        .then((wynik) => {
          if (przerwane) return
          const teraz = performance.now()
          ostatniOdczyt.current = `${wynik.tekst.trim()} / ${wynik.nazwa.trim()}`

          // Karta, ktora juz policzylismy, wciaz lezy: nic nie pytamy i nic nie liczymy.
          const lezy = sesja.lezy
          if (lezy && (wynik.pewne ? wynik.karty[0] === lezy : wynik.karty.includes(lezy))) {
            sesja.widzi(lezy, teraz)
            ruchOdOstatniej = false
            niepewneOd.current = 0
            setPodpowiedzi([])
            return
          }

          if (wynik.pewne) {
            niepewneOd.current = 0
            const karta = glosy.dodaj(wynik.karty[0], teraz)
            if (!karta) return
            // Bez kontroli nazwy ("sam rog") niczego nie zapisujemy bez potwierdzenia.
            if (tryb === 'rog') return zapytaj([karta], teraz)
            if (sesja.klatka({ karta, ruch: ruchOdOstatniej, czas: teraz })) nowaKarta()
            ruchOdOstatniej = false
            setPodpowiedzi([])
            return
          }
          sesja.klatka({ karta: null, ruch: ruchOdOstatniej, czas: teraz })
          if (wynik.karty.length) {
            niepewneOd.current ||= teraz
            if (teraz - niepewneOd.current > 1200) zapytaj(wynik.karty, teraz)
          } else if (wynik.linia.numer && wynik.linia.kod) {
            setKomunikat(`Odczytałem ${wynik.linia.kod} ${wynik.linia.numer}, ale nie mam takiej karty w bazie. Dodaj ręcznie.`)
          }
        })
        .catch((e) => setKomunikat(`Błąd rozpoznawania: ${e.message}`))
        .finally(() => (zajete = false))
    })
    return () => {
      przerwane = true
      koniec()
    }
  }, [wlaczony, reczne, ukryta, tryb, baza, sesja, nowaKarta])
  // Wyjscie ze skanera zapisuje karte czekajaca jako 1 sztuke.
  useEffect(() => {
    const schowana = () => {
      const w_tle = document.visibilityState === 'hidden'
      setUkryta(w_tle)
      if (w_tle) {
        sesja.domknij()
        odswiez()
      } else if (strumien.current) {
        if (strumien.current.getVideoTracks()[0].readyState !== 'live') {
          uruchomKamere(pamietaj('kamera') ?? undefined).catch(() => nieDziala('Aparat się wyłączył. Włącz skaner jeszcze raz.'))
        } else void video.current?.play().catch(() => {})
      }
    }
    document.addEventListener('visibilitychange', schowana)
    return () => document.removeEventListener('visibilitychange', schowana)
  }, [sesja, odswiez, uruchomKamere, nieDziala])

  // Tylko przy wyjsciu ze skanera (nie przy wlaczaniu proby).
  useEffect(() => {
    zamontowany.current = true
    return () => {
      zamontowany.current = false
      sesjaRef.current?.domknij()
      stop()
      silnik.current?.zamknij()
      silnik.current = null
    }
  }, [stop])

  const czeka = sesja.czeka ? baza.karta(sesja.czeka) : undefined
  const mam = sesja.czeka ? (stany[sesja.czeka] ?? 0) : 0
  const podaj = (n: number) => {
    sesja.ilosc(n)
    odswiez()
  }
  const wybierz = (id: string) => {
    niepewneOd.current = 0
    sesja.wybierz(id, performance.now())
    nowaKarta('wybrana')
  }
  const dodajRecznie = (id: string) => {
    sesja.dodajRecznie(id)
    nowaKarta('recznie')
  }

  return (
    <section>
      {!wlaczony && (
        <>
          <Naglowek tytul="Skaner" opis="Pokazuj karty po jednej, bez naciskania czegokolwiek" />
          <button className="glowny" onClick={start}>
            Włącz skaner
          </button>
        </>
      )}
      <div className="podglad" ref={kontener} hidden={!wlaczony}>
        <video ref={video} playsInline muted autoPlay />
        <div className={`ramka ${tryb}`} ref={ramka}>
          {tryb === 'karta' && <span className="linia-numeru" />}
        </div>
        {blysk > 0 && <div key={blysk} className="blysk" />}
      </div>

      {komunikat && <p className="uwaga-box">{komunikat}</p>}

      {podpowiedzi.length > 0 && (
        <div className="uwaga-box">
          {podpowiedzi.length === 1 ? 'Czy to ta karta? Dotknij obrazka, żeby potwierdzić.' : 'Nie jestem pewien. Która to karta?'}
          <div className="siatka">
            {podpowiedzi.map((id) => (
              <button key={id} className="kafel" onClick={() => wybierz(id)}>
                <Obrazek karta={baza.karta(id)} />
                <span className="podpis">{id}</span>
              </button>
            ))}
          </div>
          <button onClick={odrzuc}>{podpowiedzi.length === 1 ? 'Nie' : 'Żadna'}</button>
        </div>
      )}

      {proba && (
        <Proba
          wpisy={proba}
          ocen={(i, ocena) => setProba((p) => p && p.map((w, j) => (j === i ? { ...w, ocena } : w)))}
          nieRozpoznal={() => {
            poczatek.current = null
            odrzuc()
            setProba((p) => p && [...p, { karta: null, ms: null, sposob: 'brak', odczyt: ostatniOdczyt.current }])
          }}
          zakoncz={() => {
            probna.current = null
            setProba(null)
          }}
          opis={() => {
            const v = video.current
            return `Tryb: ${tryb}, obraz ${v?.videoWidth}x${v?.videoHeight}, zoom ${zoom?.v ?? '–'}`
          }}
        />
      )}

      {czeka && !proba && (
        <div className="rozpoznana">
          <Obrazek karta={czeka} />
          <div>
            <strong>{czeka.nazwa}</strong>{' '}
            <span className="cichy">
              {czeka.set} {czeka.numer}
            </span>
            <div>
              masz {mam}, będzie {mam + 1}
            </div>
          </div>
          <div className="ilosci">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} onClick={() => podaj(n)}>
                  {n}
                </button>
              ))}
              <input
                inputMode="numeric"
                placeholder="inna"
                aria-label="Inna ilość"
                value={inna}
                onChange={(e) => setInna(e.target.value.replace(/\D/g, '').slice(0, 3))}
                onKeyDown={(e) => e.key === 'Enter' && inna && podaj(Number(inna))}
              />
              {inna && <button onClick={() => podaj(Number(inna))}>OK</button>}
          </div>
        </div>
      )}

      <div className="akcje" hidden={!!proba}>
        <button
          disabled={!sesja.czeka && !sesja.wpisy.length}
          onClick={() => {
            sesja.cofnij()
            odswiez()
          }}
        >
          Cofnij
        </button>
        <button onClick={() => setReczne(true)}>Dodaj ręcznie</button>
        <button
          onClick={() => {
            sesja.domknij()
            poczatek.current = null
            setProba([])
          }}
        >
          Próba 30 kart
        </button>
      </div>

      {wlaczony && (
        <>
          <p className="cichy">
            {tryb === 'karta' ? 'Dopasuj całą kartę do ramki.' : 'Dopasuj napis z lewego dolnego rogu (np. TWM EN 128/167) do ramki.'}
          </p>
          <div className="przelacznik">
            {(['karta', 'rog'] as const).map((t) => (
              <button
                key={t}
                className={tryb === t ? 'wybrany' : ''}
                onClick={() => {
                  pamietaj('tryb', t)
                  setTryb(t)
                }}
              >
                {t === 'karta' ? 'Cała karta (z nazwą)' : 'Sam róg (pyta o potwierdzenie)'}
              </button>
            ))}
          </div>
          <div className="ustawienia-aparatu">
            {zoom && (
              <label>
                Zoom {zoom.v.toFixed(1)}×
                <input
                  type="range"
                  min={zoom.min}
                  max={zoom.max}
                  step={0.1}
                  value={zoom.v}
                  onChange={async (e) => {
                    const v = Number(e.target.value)
                    pamietaj('zoom', String(v))
                    setZoom({ ...zoom, v })
                    if (strumien.current) await ustawZoom(strumien.current, v)
                  }}
                />
              </label>
            )}
            {listaKamer.length > 1 && (
              <select
                aria-label="Kamera"
                value={pamietaj('kamera') ?? ''}
                onChange={(e) => {
                  pamietaj('kamera', e.target.value)
                  void uruchomKamere(e.target.value || undefined)
                }}
              >
                <option value="">Kamera domyślna</option>
                {listaKamer.map((k, i) => (
                  <option key={k.deviceId} value={k.deviceId}>
                    {k.label || `Kamera ${i + 1}`}
                  </option>
                ))}
              </select>
            )}
            {latarka !== null && (
              <button
                onClick={async () => {
                  setLatarka(!latarka)
                  await ustawLatarke(strumien.current!, !latarka).catch(() => {})
                }}
              >
                Latarka {latarka ? 'wył.' : 'wł.'}
              </button>
            )}
          </div>
        </>
      )}

      {!proba && sesja.wpisy.length > 0 && (
        <>
          <h3>Ta sesja</h3>
          {[...sesja.wpisy].reverse().map((w) => {
            const k = baza.karta(w.karta)
            return (
              <div key={w.nr} className="rzad-glowny">
                <span>
                  {k?.nazwa} <span className="cichy">{w.karta}</span>
                </span>
                <span className="licznik">
                  <button
                    aria-label="Mniej"
                    onClick={() => {
                      sesja.popraw(w.nr, w.ile - 1)
                      odswiez()
                    }}
                  >
                    −
                  </button>
                  <strong>{w.ile}</strong>
                  <button
                    aria-label="Więcej"
                    onClick={() => {
                      sesja.popraw(w.nr, w.ile + 1)
                      odswiez()
                    }}
                  >
                    +
                  </button>
                </span>
              </div>
            )
          })}
        </>
      )}

      {reczne && (
        <Panel tytul="Dodaj ręcznie" zamknij={() => setReczne(false)}>
          <SzukajKarty
            wybierz={(id) => {
              dodajRecznie(id)
              setReczne(false)
            }}
          />
        </Panel>
      )}
    </section>
  )
}
