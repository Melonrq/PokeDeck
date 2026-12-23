// Kopiuje pliki silnika rozpoznawania z node_modules do public/, zeby strona serwowala je sama.
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const plik = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url))

const zestawy = {
  ort: ['onnxruntime-web', ['ort.wasm.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']],
  ort118: ['ort118', ['ort.wasm.min.js', 'ort-wasm-simd.wasm', 'ort-wasm.wasm']],
}

for (const [cel, [paczka, pliki]] of Object.entries(zestawy)) {
  mkdirSync(plik(`public/${cel}`), { recursive: true })
  for (const p of pliki) copyFileSync(plik(`node_modules/${paczka}/dist/${p}`), plik(`public/${cel}/${p}`))
}
