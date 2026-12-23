// Aparat w Safari: uruchamianie strumienia, wybor kamery, zoom i wycinanie ramki z klatki.

export type Mozliwosci = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number }
  focusDistance?: { min: number; max: number }
  torch?: boolean
}

export async function otworz(opcje: { deviceId?: string; szerokosc?: number; wysokosc?: number } = {}) {
  const video: MediaTrackConstraints = {
    width: { ideal: opcje.szerokosc ?? 3840 },
    height: { ideal: opcje.wysokosc ?? 2160 },
    frameRate: { ideal: 30 },
  }
  if (opcje.deviceId) video.deviceId = { exact: opcje.deviceId }
  else video.facingMode = { ideal: 'environment' }
  return navigator.mediaDevices.getUserMedia({ video, audio: false })
}

export function zatrzymaj(strumien: MediaStream | null) {
  strumien?.getTracks().forEach((t) => t.stop())
}

export function mozliwosci(strumien: MediaStream): Mozliwosci {
  const t = strumien.getVideoTracks()[0]
  return (t.getCapabilities?.() ?? {}) as Mozliwosci
}

export async function ustawZoom(strumien: MediaStream, zoom: number): Promise<number | undefined> {
  const t = strumien.getVideoTracks()[0]
  const m = mozliwosci(strumien)
  if (!m.zoom) return undefined
  const z = Math.min(m.zoom.max, Math.max(m.zoom.min, zoom))
  try {
    await t.applyConstraints({ zoom: z } as MediaTrackConstraints)
  } catch {
    await t.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] })
  }
  return (t.getSettings() as { zoom?: number }).zoom
}

export async function ustawLatarke(strumien: MediaStream, wlacz: boolean) {
  await strumien.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: wlacz } as MediaTrackConstraintSet] })
}

export async function kamery() {
  const d = await navigator.mediaDevices.enumerateDevices()
  return d.filter((x) => x.kind === 'videoinput')
}

/** Ramka na ekranie (wzgledem kontenera z object-fit: cover) -> prostokat w pikselach klatki. */
export function ramkaNaKlatce(video: HTMLVideoElement, kontener: HTMLElement, ramka: HTMLElement) {
  const k = kontener.getBoundingClientRect()
  const r = ramka.getBoundingClientRect()
  const vw = video.videoWidth
  const vh = video.videoHeight
  const skala = Math.max(k.width / vw, k.height / vh)
  const ox = (k.width - vw * skala) / 2
  const oy = (k.height - vh * skala) / 2
  const sx = Math.max(0, (r.left - k.left - ox) / skala)
  const sy = Math.max(0, (r.top - k.top - oy) / skala)
  return { sx, sy, sw: Math.min(vw - sx, r.width / skala), sh: Math.min(vh - sy, r.height / skala) }
}

/** Wola fn przy kazdej nowej klatce. Zwraca funkcje zatrzymujaca. */
export function naKlatki(video: HTMLVideoElement, fn: () => void): () => void {
  let stop = false
  const v = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
  const krok = () => {
    if (stop) return
    if (video.readyState >= 2 && video.videoWidth) fn()
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(krok)
    else requestAnimationFrame(krok)
  }
  krok()
  return () => {
    stop = true
  }
}
