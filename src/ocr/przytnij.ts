// Znajduje w wycinku pas z napisem. Silnik czyta duzo gorzej, gdy wokol tekstu jest pusty margines.

export type Prostokat = { sx: number; sy: number; sw: number; sh: number }

/** Najmocniejszy ciagly odcinek profilu powyzej progu (z tolerancja krotkich przerw). */
export function pasmo(profil: ArrayLike<number>, prog: number, przerwa: number): [number, number] | null {
  let najlepsze: [number, number] | null = null
  let najlepszaSuma = 0
  let od = -1
  let doo = -1
  let suma = 0
  const zamknij = () => {
    if (od >= 0 && suma > najlepszaSuma) {
      najlepsze = [od, doo]
      najlepszaSuma = suma
    }
    od = -1
    suma = 0
  }
  for (let i = 0; i < profil.length; i++) {
    if (profil[i] > prog) {
      if (od < 0) od = i
      else if (i - doo > przerwa) {
        zamknij()
        od = i
      }
      doo = i
      suma += profil[i]
    }
  }
  zamknij()
  return najlepsze
}

/** Prostokat z napisem w szarym obrazie w x h. */
export function obszarTekstu(szare: ArrayLike<number>, w: number, h: number): Prostokat {
  const calosc = { sx: 0, sy: 0, sw: w, sh: h }
  const wiersze = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    let s = 0
    for (let x = 1; x < w; x++) {
      const d = Math.abs(szare[y * w + x] - szare[y * w + x - 1])
      if (d > 24) s += d
    }
    wiersze[y] = s
  }
  const maxW = Math.max(...wiersze)
  if (maxW <= 0) return calosc
  const pion = pasmo(wiersze, maxW * 0.25, Math.max(1, Math.round(h * 0.04)))
  if (!pion) return calosc
  const [y0, y1] = pion
  const wys = y1 - y0 + 1
  if (wys < 4) return calosc
  const kolumny = new Float32Array(w)
  for (let x = 1; x < w; x++) {
    let s = 0
    for (let y = y0; y <= y1; y++) {
      const d = Math.abs(szare[y * w + x] - szare[y * w + x - 1])
      if (d > 24) s += d
    }
    kolumny[x] = s
  }
  const maxK = Math.max(...kolumny)
  // Przerwy miedzy wyrazami sa mniej wiecej tak szerokie jak wysokosc liter.
  const poziom = pasmo(kolumny, maxK * 0.08, Math.round(wys * 1.2))
  if (!poziom) return calosc
  const [x0, x1] = poziom
  const m = Math.round(wys * 0.3)
  const sx = Math.max(0, x0 - m)
  const sy = Math.max(0, y0 - m)
  return { sx, sy, sw: Math.min(w, x1 + m + 1) - sx, sh: Math.min(h, y1 + m + 1) - sy }
}

/**
 * Poziome linijki napisow w szarym obrazie: pasy [od, do] w pikselach, od gory.
 * Sluzy do znalezienia numeru i nazwy, gdy karta nie lezy rowno w ramce.
 */
export function linijki(szare: ArrayLike<number>, w: number, h: number): [number, number][] {
  const wiersze = new Float32Array(h)
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w; x++) {
      const d = Math.abs(szare[y * w + x] - szare[y * w + x - 1])
      if (d > 24) wiersze[y] += d
    }
  }
  const prog = Math.max(...wiersze) * 0.18
  const wynik: [number, number][] = []
  let od = -1
  for (let y = 0; y <= h; y++) {
    const jest = y < h && prog > 0 && wiersze[y] > prog
    if (jest && od < 0) od = y
    if (!jest && od >= 0) {
      const wys = y - od
      // Za niskie to kreski i krawedzie, za wysokie to obrazek.
      if (wys >= 4 && wys <= h * 0.4) {
        const m = Math.round(wys * 0.35)
        wynik.push([Math.max(0, od - m), Math.min(h, y + m)])
      }
      od = -1
    }
  }
  return wynik
}

function szarePlotna(zrodlo: HTMLCanvasElement) {
  const w = Math.min(640, zrodlo.width)
  const h = Math.max(1, Math.round((zrodlo.height * w) / zrodlo.width))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(zrodlo, 0, 0, w, h)
  const px = g.getImageData(0, 0, w, h).data
  const szare = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) szare[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]
  return { szare, w, h, s: zrodlo.width / w }
}

/** Obszar z napisem na plotnie, w jego pikselach. */
export function obszarTekstuNaPlotnie(zrodlo: HTMLCanvasElement): Prostokat {
  const { szare, w, h, s } = szarePlotna(zrodlo)
  const r = obszarTekstu(szare, w, h)
  return { sx: r.sx * s, sy: r.sy * s, sw: r.sw * s, sh: r.sh * s }
}

/** Linijki napisow na plotnie jako ulamki jego wysokosci. */
export function linijkiNaPlotnie(zrodlo: HTMLCanvasElement) {
  const { szare, w, h } = szarePlotna(zrodlo)
  return linijki(szare, w, h).map(([od, doo]) => ({ x: 0, y: od / h, w: 1, h: (doo - od) / h }))
}
