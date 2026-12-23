// Miara ostrosci: wariancja laplasjanu na wycinku zmniejszonym do ustalonej szerokosci.

const roboczy = () => document.createElement('canvas')
let plotno: HTMLCanvasElement | null = null

export function szareZWycinka(zrodlo: HTMLCanvasElement, szerokosc = 320) {
  const w = Math.min(szerokosc, zrodlo.width)
  const h = Math.max(3, Math.round((zrodlo.height * w) / zrodlo.width))
  plotno ??= roboczy()
  plotno.width = w
  plotno.height = h
  const g = plotno.getContext('2d', { willReadFrequently: true })!
  g.drawImage(zrodlo, 0, 0, w, h)
  const px = g.getImageData(0, 0, w, h).data
  const szare = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) szare[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
  return { szare, w, h }
}

/**
 * Srednie jasnosci w siatce blokow, do wykrywania ruchu. Trzeba usredniac caly blok:
 * zwykle zmniejszenie plotna probkuje pojedyncze piksele i drzenie reki wyglada jak ruch.
 */
export function miniatura(szare: Float32Array, w: number, h: number, bok = Math.max(1, Math.round(w / 24))): Float32Array {
  const mw = Math.floor(w / bok)
  const mh = Math.floor(h / bok)
  const m = new Float32Array(mw * mh)
  for (let y = 0; y < mh * bok; y++) {
    for (let x = 0; x < mw * bok; x++) m[Math.floor(y / bok) * mw + Math.floor(x / bok)] += szare[y * w + x]
  }
  for (let i = 0; i < m.length; i++) m[i] /= bok * bok
  return m
}

/** Srednia bezwzgledna roznica dwoch miniatur tej samej wielkosci. */
export function roznicaMiniatur(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || !a.length) return 0
  let s = 0
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i])
  return s / a.length
}

export function ostroscSzarych(szare: Float32Array, w: number, h: number): number {
  let suma = 0
  let kwadraty = 0
  let n = 0
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const l = 4 * szare[i] - szare[i - 1] - szare[i + 1] - szare[i - w] - szare[i + w]
      suma += l
      kwadraty += l * l
      n++
    }
  }
  if (!n) return 0
  const srednia = suma / n
  return kwadraty / n - srednia * srednia
}

export function ostrosc(zrodlo: HTMLCanvasElement): number {
  const { szare, w, h } = szareZWycinka(zrodlo)
  return ostroscSzarych(szare, w, h)
}
