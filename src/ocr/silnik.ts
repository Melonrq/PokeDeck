// Obsluga workera z rozpoznawaniem tekstu (metoda 1: PP-OCR, sam model linii).

export type Odczyt = { tekst: string; pewnosc: number; minimalna: number; ms: number }
export type WersjaSilnika = 'ort' | 'ort118'

/** Wycinek z jedna linia tekstu -> tensor 1x3x48xW w kolejnosci BGR, znormalizowany do -1..1. */
export function przygotujLinie(zrodlo: CanvasImageSource, sx: number, sy: number, sw: number, sh: number) {
  const width = Math.max(48, Math.min(960, Math.round((48 * sw) / sh)))
  const c = document.createElement('canvas')
  c.width = width
  c.height = 48
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(zrodlo, sx, sy, sw, sh, 0, 0, width, 48)
  const px = g.getImageData(0, 0, width, 48).data
  const n = width * 48
  const data = new Float32Array(3 * n)
  for (let i = 0; i < n; i++) {
    data[i] = px[i * 4 + 2] / 127.5 - 1
    data[n + i] = px[i * 4 + 1] / 127.5 - 1
    data[2 * n + i] = px[i * 4] / 127.5 - 1
  }
  return { data, width }
}

export class Silnik {
  private worker: Worker
  private czekaja = new Map<number, { ok: (v: any) => void; blad: (e: Error) => void }>()
  private nastepny = 1
  czasStartu = 0

  private constructor() {
    this.worker = new Worker(`${import.meta.env.BASE_URL}ocr-worker.js`)
    this.worker.onmessage = (e) => {
      const p = this.czekaja.get(e.data.id)
      if (!p) return
      this.czekaja.delete(e.data.id)
      if (e.data.type === 'error') p.blad(new Error(e.data.message))
      else p.ok(e.data)
    }
    this.worker.onerror = (e) => {
      for (const p of this.czekaja.values()) p.blad(new Error(e.message || 'Blad workera'))
      this.czekaja.clear()
    }
  }

  private wyslij(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<any> {
    const id = this.nastepny++
    return new Promise((ok, blad) => {
      this.czekaja.set(id, { ok, blad })
      this.worker.postMessage({ ...msg, id }, transfer)
    })
  }

  static async uruchom(wersja: WersjaSilnika = 'ort', limitMs = 60000): Promise<Silnik> {
    const s = new Silnik()
    const baza = new URL(import.meta.env.BASE_URL, location.href).href
    const chars = await (await fetch(`${baza}modele/en-rec.znaki.json`)).json()
    let zegar = 0
    try {
      const odp = await Promise.race([
        s.wyslij({ type: 'init', ortBase: `${baza}${wersja}/`, modelUrl: `${baza}modele/en-rec.onnx`, chars }),
        new Promise<never>((_, blad) => {
          zegar = window.setTimeout(() => blad(new Error('Silnik nie wystartował w 60 s')), limitMs)
        }),
      ])
      s.czasStartu = odp.ms
      return s
    } catch (e) {
      s.zamknij()
      throw e
    } finally {
      clearTimeout(zegar)
    }
  }

  async czytaj(linia: { data: Float32Array; width: number }): Promise<Odczyt> {
    return this.wyslij({ type: 'run', data: linia.data, width: linia.width }, [linia.data.buffer])
  }

  zamknij() {
    this.worker.terminate()
  }
}
