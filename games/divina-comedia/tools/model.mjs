import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'

// Regenerate only with tools/pack-faber.mjs. Ordinary builds are offline.
const meta=JSON.parse(readFileSync(new URL('../assets/faber.json',import.meta.url)))
const weights=readFileSync(new URL('../assets/faber.int8.gz',import.meta.url))
if(createHash('sha256').update(weights).digest('hex')!==meta.sha256) throw Error('Faber inválido')
const encode = (b) => gzipSync(b, { level: 5 }).toString('base64')
const piper = (ext) =>
  encode(readFileSync('node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.' + ext))
export const payload = JSON.stringify({
  ...meta, weights: weights.toString('base64'),
  data: piper('data'),
  phon: piper('wasm'),
  ort: encode(readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')),
})
