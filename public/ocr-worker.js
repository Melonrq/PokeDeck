// Klasyczny worker z silnikiem rozpoznawania (onnxruntime-web, zwykly WASM, jeden watek).
// Wejscie: {type:'init', id, ortBase, modelUrl, chars} oraz {type:'run', id, data: Float32Array CHW, width}.
let session = null
let chars = []

function dekoduj(wyjscie) {
  const [, kroki, klasy] = wyjscie.dims
  const d = wyjscie.data
  let tekst = ''
  let suma = 0
  let ile = 0
  let min = 1
  let poprzedni = 0
  for (let t = 0; t < kroki; t++) {
    let najlepszy = 0
    let p = -Infinity
    for (let c = 0; c < klasy; c++) {
      const v = d[t * klasy + c]
      if (v > p) {
        p = v
        najlepszy = c
      }
    }
    if (najlepszy !== 0 && najlepszy !== poprzedni) {
      tekst += najlepszy - 1 < chars.length ? chars[najlepszy - 1] : ' '
      suma += p
      ile++
      if (p < min) min = p
    }
    poprzedni = najlepszy
  }
  return { tekst, pewnosc: ile ? suma / ile : 0, minimalna: ile ? min : 0 }
}

self.onmessage = async (e) => {
  const m = e.data
  try {
    if (m.type === 'init') {
      const t0 = performance.now()
      importScripts(m.ortBase + 'ort.wasm.min.js')
      const ort = self.ort
      ort.env.logLevel = 'error'
      ort.env.wasm.numThreads = 1
      ort.env.wasm.proxy = false
      ort.env.wasm.wasmPaths = m.ortBase
      chars = m.chars
      session = await ort.InferenceSession.create(m.modelUrl, { executionProviders: ['wasm'] })
      self.postMessage({ type: 'ready', id: m.id, ms: performance.now() - t0 })
    } else if (m.type === 'run') {
      const ort = self.ort
      const t0 = performance.now()
      const wejscie = new ort.Tensor('float32', m.data, [1, 3, 48, m.width])
      const out = await session.run({ [session.inputNames[0]]: wejscie })
      const wynik = dekoduj(out[session.outputNames[0]])
      self.postMessage({ type: 'result', id: m.id, ms: performance.now() - t0, ...wynik })
    }
  } catch (err) {
    self.postMessage({ type: 'error', id: m.id, message: String((err && err.message) || err) })
  }
}
