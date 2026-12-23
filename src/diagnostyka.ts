// Strona diagnostyczna aparatu (etap 0). Zbiera dane o kamerach, probki wycinkow i test silnika.
import { kamery, mozliwosci, naKlatki, otworz, ramkaNaKlatce, ustawLatarke, ustawZoom, zatrzymaj } from './skaner/aparat'
import { ostrosc } from './skaner/ostrosc'
import { obszarTekstuNaPlotnie } from './ocr/przytnij'
import { Silnik, przygotujLinie, type WersjaSilnika } from './ocr/silnik'

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const video = el<HTMLVideoElement>('video')
const kontener = el<HTMLDivElement>('kontener')
const ramka = el<HTMLDivElement>('ramka')
const wycinek = el<HTMLCanvasElement>('wycinek')
const lista = el<HTMLSelectElement>('lista')
const suwak = el<HTMLInputElement>('zoom')

const PRESETY = [
  { id: 'A', nazwa: 'A: z 6–10 cm, 1080p', zoom: 1, w: 1920, h: 1080 },
  { id: 'B', nazwa: 'B: z 6–10 cm, 4K', zoom: 1, w: 3840, h: 2160 },
  { id: 'C', nazwa: 'C: zoom 3 z 20–25 cm, 1080p', zoom: 3, w: 1920, h: 1080 },
  { id: 'D', nazwa: 'D: zoom 3 z 20–25 cm, 4K', zoom: 3, w: 3840, h: 2160 },
]

type Probka = {
  preset: string
  kamera: string
  kadr: string
  zoom: number | undefined
  wycinekPx: string
  ostrosc: number
  klatek: number
  wycinek: HTMLCanvasElement
  calosc: HTMLCanvasElement
}

let strumien: MediaStream | null = null
let zatrzymajKlatki = () => {}
let preset = PRESETY[0]
let latarka = false
const probki: Probka[] = []
const opisyKamer: unknown[] = []
const testySilnika: Record<string, unknown> = {}

const stan = (t: string) => (el('stan').textContent = t)
const blad = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e))

function nazwaKamery() {
  return strumien?.getVideoTracks()[0].label ?? ''
}

async function uruchom(deviceId?: string, zoom = preset.zoom) {
  zatrzymajKlatki()
  zatrzymaj(strumien)
  strumien = null
  strumien = await otworz({ deviceId, szerokosc: preset.w, wysokosc: preset.h })
  video.srcObject = strumien
  await video.play()
  const m = mozliwosci(strumien)
  if (m.zoom) {
    suwak.min = String(m.zoom.min)
    suwak.max = String(Math.min(m.zoom.max, 15))
    await ustawZoom(strumien, zoom)
  }
  pokazZoom()
  latarka = false
  el('latarka').hidden = !m.torch
  let ostatnia = 0
  zatrzymajKlatki = naKlatki(video, () => {
    const teraz = performance.now()
    if (teraz - ostatnia < 150) return
    ostatnia = teraz
    wytnij(wycinek)
    el('ostrosc').textContent = `ostrość: ${ostrosc(wycinek).toFixed(0)} · wycinek ${wycinek.width}×${wycinek.height} px · klatka ${video.videoWidth}×${video.videoHeight}`
  })
}

function pokazZoom() {
  const z = (strumien?.getVideoTracks()[0].getSettings() as { zoom?: number } | undefined)?.zoom
  suwak.value = String(z ?? 1)
  el('zoomv').textContent = z === undefined ? '(brak sterowania)' : `${z.toFixed(1)}×`
}

function wytnij(cel: HTMLCanvasElement) {
  const r = ramkaNaKlatce(video, kontener, ramka)
  cel.width = Math.max(1, Math.round(r.sw))
  cel.height = Math.max(1, Math.round(r.sh))
  cel.getContext('2d', { willReadFrequently: true })!.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, cel.width, cel.height)
}

async function zbadajKamery() {
  const spis = await kamery()
  opisyKamer.length = 0
  for (const [i, k] of spis.entries()) {
    stan(`Sprawdzam kamerę ${i + 1} z ${spis.length}…`)
    try {
      const s = await otworz({ deviceId: k.deviceId })
      const t = s.getVideoTracks()[0]
      const opis: Record<string, unknown> = { nazwa: t.label || k.label, mozliwosci: mozliwosci(s), ustawienia: t.getSettings() }
      const IC = (window as any).ImageCapture
      opis.imageCapture = !!IC
      if (IC) {
        try {
          const zdjecie: Blob = await Promise.race([
            new IC(t).takePhoto(),
            new Promise<never>((_, r) => setTimeout(() => r(new Error('brak odpowiedzi')), 5000)),
          ])
          const bmp = await createImageBitmap(zdjecie)
          opis.takePhoto = `${bmp.width}x${bmp.height}, ${Math.round(zdjecie.size / 1024)} kB`
        } catch (e) {
          opis.takePhoto = blad(e)
        }
      }
      delete (opis.mozliwosci as any).deviceId
      delete (opis.mozliwosci as any).groupId
      delete (opis.ustawienia as any).deviceId
      delete (opis.ustawienia as any).groupId
      zatrzymaj(s)
      opisyKamer.push({ id: k.deviceId, ...opis })
    } catch (e) {
      opisyKamer.push({ id: k.deviceId, nazwa: k.label, blad: blad(e) })
    }
  }
}

/** Tylna kamera z zoomem od 0.5 (potrojna albo podwojna szeroka), inaczej ta, ktora dala przegladarka. */
function najlepszaKamera(): string | undefined {
  const tylne = (opisyKamer as any[]).filter((k) => k.mozliwosci && !k.mozliwosci.facingMode?.includes('user'))
  const szerokie = tylne.filter((k) => k.mozliwosci.zoom?.min < 1)
  const zTele = szerokie.sort((a, b) => b.mozliwosci.zoom.max - a.mozliwosci.zoom.max)
  return zTele[0]?.id
}

el('start').addEventListener('click', async () => {
  el<HTMLButtonElement>('start').disabled = true
  try {
    stan('Proszę o dostęp do aparatu…')
    const pierwszy = await otworz()
    zatrzymaj(pierwszy)
    await zbadajKamery()
    const spis = await kamery()
    lista.replaceChildren(...spis.map((k, i) => new Option(k.label || `Kamera ${i + 1}`, k.deviceId)))
    el('kamera').hidden = false
    const id = najlepszaKamera()
    await uruchom(id)
    const aktywna = strumien!.getVideoTracks()[0].getSettings().deviceId
    if (aktywna) lista.value = aktywna
    stan(`Gotowe. Kamer: ${spis.length}. Używana: ${nazwaKamery()}`)
    el('start').hidden = true
    pokazRaport()
  } catch (e) {
    stan(`Nie udało się włączyć aparatu. ${blad(e)}`)
    el<HTMLButtonElement>('start').disabled = false
  }
})

lista.addEventListener('change', () => uruchom(lista.value).catch((e) => stan(blad(e))))
suwak.addEventListener('input', async () => {
  if (!strumien) return
  await ustawZoom(strumien, Number(suwak.value))
  pokazZoom()
})
el('latarka').addEventListener('click', async () => {
  if (!strumien) return
  latarka = !latarka
  await ustawLatarke(strumien, latarka).catch((e) => stan(blad(e)))
})

el('presety').replaceChildren(
  ...PRESETY.map((p) => {
    const b = document.createElement('button')
    b.textContent = p.nazwa
    if (p === preset) b.classList.add('wybrany')
    b.addEventListener('click', async () => {
      preset = p
      el('presety').querySelectorAll('button').forEach((x) => x.classList.toggle('wybrany', x === b))
      await uruchom(lista.value).catch((e) => stan(blad(e)))
    })
    return b
  }),
)

el('probka').addEventListener('click', async () => {
  if (!strumien) return
  const guzik = el<HTMLButtonElement>('probka')
  guzik.disabled = true
  guzik.textContent = 'Trzymaj nieruchomo…'
  const roboczy = document.createElement('canvas')
  const najlepszy = document.createElement('canvas')
  let wynik = -1
  let klatek = 0
  const stop = naKlatki(video, () => {
    wytnij(roboczy)
    klatek++
    const o = ostrosc(roboczy)
    if (o > wynik) {
      wynik = o
      najlepszy.width = roboczy.width
      najlepszy.height = roboczy.height
      najlepszy.getContext('2d')!.drawImage(roboczy, 0, 0)
    }
  })
  await new Promise((r) => setTimeout(r, 1500))
  stop()
  const calosc = document.createElement('canvas')
  calosc.width = 540
  calosc.height = Math.round((540 * video.videoHeight) / video.videoWidth)
  calosc.getContext('2d')!.drawImage(video, 0, 0, calosc.width, calosc.height)
  const z = (strumien.getVideoTracks()[0].getSettings() as { zoom?: number }).zoom
  probki.push({
    preset: preset.id,
    kamera: nazwaKamery(),
    kadr: `${video.videoWidth}x${video.videoHeight}`,
    zoom: z,
    wycinekPx: `${najlepszy.width}x${najlepszy.height}`,
    ostrosc: Math.round(wynik),
    klatek,
    wycinek: najlepszy,
    calosc,
  })
  guzik.disabled = false
  guzik.textContent = 'Zrób próbkę'
  pokazProbki()
  pokazRaport()
})

function pokazProbki() {
  el('probki').replaceChildren(
    ...probki.map((p, i) => {
      const d = document.createElement('div')
      d.className = 'probka'
      const img = new Image()
      img.src = p.wycinek.toDataURL('image/jpeg', 0.92)
      const t = document.createElement('div')
      t.textContent = `${i + 1}. ustawienie ${p.preset} · zoom ${p.zoom?.toFixed(1) ?? '—'} · ${p.kadr} · ostrość ${p.ostrosc}`
      const x = document.createElement('button')
      x.textContent = 'Usuń'
      x.addEventListener('click', () => {
        probki.splice(i, 1)
        pokazProbki()
        pokazRaport()
      })
      d.append(img, t, x)
      return d
    }),
  )
}

async function testSilnika(wersja: WersjaSilnika) {
  const pole = el('ort-wynik')
  const wpis: Record<string, unknown> = {}
  testySilnika[wersja] = wpis
  const wypisz = () => (pole.textContent = JSON.stringify(testySilnika, null, 2))
  wpis.stan = 'uruchamiam…'
  wypisz()
  let silnik: Silnik | null = null
  try {
    silnik = await Silnik.uruchom(wersja)
    wpis.startMs = Math.round(silnik.czasStartu)
    // 1) sztuczny napis, zeby sprawdzic sam silnik
    const c = document.createElement('canvas')
    c.width = 360
    c.height = 56
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#000'
    g.font = 'bold 40px Helvetica, Arial'
    g.fillText('TWM EN 128/167', 8, 42, 344)
    const s = await silnik.czytaj(przygotujLinie(c, 0, 0, c.width, c.height))
    wpis.napisProbny = { odczyt: s.tekst, pewnosc: +s.pewnosc.toFixed(3), ms: Math.round(s.ms) }
    // 2) zrobione probki: cala ramka i sam znaleziony napis
    const odczyty = []
    for (const [i, p] of probki.entries()) {
      const r = await silnik.czytaj(przygotujLinie(p.wycinek, 0, 0, p.wycinek.width, p.wycinek.height))
      const o = obszarTekstuNaPlotnie(p.wycinek)
      const t = await silnik.czytaj(przygotujLinie(p.wycinek, o.sx, o.sy, o.sw, o.sh))
      odczyty.push({
        probka: i + 1,
        preset: p.preset,
        calaRamka: r.tekst,
        napis: t.tekst,
        pewnosc: +t.pewnosc.toFixed(3),
        napisPx: `${Math.round(o.sw)}x${Math.round(o.sh)}`,
        ms: Math.round(t.ms),
      })
      wpis.probki = odczyty
      wypisz()
    }
    wpis.stan = 'działa'
  } catch (e) {
    wpis.stan = 'BŁĄD'
    wpis.blad = blad(e)
  } finally {
    silnik?.zamknij()
    wypisz()
    pokazRaport()
  }
}
el('ort-nowy').addEventListener('click', () => testSilnika('ort'))
el('ort-118').addEventListener('click', () => testSilnika('ort118'))

function tekstRaportu() {
  return JSON.stringify(
    {
      kiedy: new Date().toISOString(),
      przegladarka: navigator.userAgent,
      zEkranuPoczatkowego: matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true,
      ekran: `${screen.width}x${screen.height} @${devicePixelRatio}`,
      kamery: (opisyKamer as any[]).map(({ id, ...reszta }) => reszta),
      probki: probki.map(({ wycinek, calosc, ...reszta }) => reszta),
      silnik: testySilnika,
    },
    null,
    1,
  )
}

function pokazRaport() {
  el('raport').textContent = tekstRaportu()
}

async function obrazRaportu(): Promise<Blob> {
  const W = 1200
  const wiersze = probki.map((p) => {
    const s = Math.min(1, W / p.wycinek.width)
    const skala = p.wycinek.width < W / 2 ? 2 : s
    return { p, w: Math.round(p.wycinek.width * skala), h: Math.round(p.wycinek.height * skala) }
  })
  const miniW = 290
  const miniH = Math.max(0, ...probki.map((p) => Math.round((miniW * p.calosc.height) / p.calosc.width)))
  const c = document.createElement('canvas')
  c.width = W
  c.height = 20 + wiersze.reduce((a, w) => a + w.h + 50, 0) + Math.ceil(probki.length / 4) * (miniH + 40)
  const g = c.getContext('2d')!
  g.fillStyle = '#222'
  g.fillRect(0, 0, c.width, c.height)
  g.font = '24px sans-serif'
  let y = 10
  wiersze.forEach(({ p, w, h }, i) => {
    g.fillStyle = '#ffcc33'
    g.fillText(`${i + 1}. ${p.preset} zoom ${p.zoom ?? '-'} ${p.kadr} wycinek ${p.wycinekPx} ostrosc ${p.ostrosc}`, 10, y + 28)
    g.drawImage(p.wycinek, 0, y + 40, w, h)
    y += h + 50
  })
  probki.forEach((p, i) => {
    const x = (i % 4) * (miniW + 12)
    const yy = y + Math.floor(i / 4) * (miniH + 40)
    g.fillStyle = '#ffcc33'
    g.fillText(`${i + 1}. ${p.preset}`, x + 4, yy + 26)
    g.drawImage(p.calosc, x, yy + 34, miniW, Math.round((miniW * p.calosc.height) / p.calosc.width))
  })
  return new Promise((ok, zle) => c.toBlob((b) => (b ? ok(b) : zle(new Error('Nie udało się zapisać obrazu'))), 'image/jpeg', 0.92))
}

// Obraz przygotowujemy zawczasu, bo Safari pozwala udostepniac tylko tuz po dotknieciu.
let gotowe: File[] | null = null
let przygotowanie = 0
new MutationObserver(async () => {
  const nr = ++przygotowanie
  gotowe = null
  const tekst = new File([tekstRaportu()], 'raport.txt', { type: 'text/plain' })
  const pliki = [tekst]
  if (probki.length) pliki.unshift(new File([await obrazRaportu()], 'raport.jpg', { type: 'image/jpeg' }))
  if (nr === przygotowanie) gotowe = pliki
}).observe(el('raport'), { childList: true })

el('udostepnij').addEventListener('click', async () => {
  if (!gotowe) return stan('Chwila, przygotowuję pliki. Dotknij jeszcze raz.')
  try {
    if (navigator.canShare?.({ files: gotowe })) {
      await navigator.share({ files: gotowe })
    } else {
      for (const f of gotowe) {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(f)
        a.download = f.name
        a.click()
      }
    }
  } catch (e) {
    if ((e as Error).name !== 'AbortError') alert(blad(e))
  }
})
el('kopiuj').addEventListener('click', async () => {
  await navigator.clipboard.writeText(tekstRaportu())
  el('kopiuj').textContent = 'Skopiowano'
})

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && strumien && strumien.getVideoTracks()[0].readyState !== 'live') {
    uruchom(lista.value).catch((e) => stan(blad(e)))
  } else if (document.visibilityState === 'visible') {
    video.play().catch(() => {})
  }
})
