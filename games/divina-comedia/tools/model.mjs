import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'

const path = '.cache/faber.onnx'
const url =
  'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx'
mkdirSync('.cache', { recursive: true })
if (!existsSync(path))
  execFileSync(process.platform === 'win32' ? 'curl.exe' : 'curl', [
    '-fsSL',
    '--retry',
    '3',
    url,
    '-o',
    path,
  ])
const model = readFileSync(path)
if (
  createHash('sha256').update(model).digest('hex') !==
  '75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc'
)
  throw Error('Modelo inválido. Remova .cache/faber.onnx e repita o build.')

// Read protobuf field offsets without reserializing the ONNX graph.
function* fields([i, end]) {
  function uint() {
    let v = 0,
      b,
      scale = 1
    do {
      b = model[i++]
      v += (b & 127) * scale
      scale *= 128
    } while (b & 128)
    return v
  }
  while (i < end) {
    const tag = uint(),
      n = tag >>> 3,
      type = tag & 7
    if (type === 0) yield [n, uint()]
    else if (type === 2) {
      const len = uint()
      yield [n, [i, i + len]]
      i += len
    } else if (type === 1 || type === 5) i += type === 1 ? 8 : 4
    else throw Error('ONNX wire type ' + type)
  }
}
// Symmetric int8 storage with separate scale for each group of 64 weights.
function pack() {
  const graph = new Map(fields([0, model.length])).get(7)
  const ranges = [],
    out = Buffer.alloc(model.length)
  let pos = 0,
    last = 0
  for (const [n, tensor] of fields(graph)) {
    if (n !== 5) continue
    const data = new Map(fields(tensor)),
      raw = data.get(9)
    if (data.get(2) !== 1 || !raw || raw[1] - raw[0] < 4096) continue
    const [start, end] = raw
    ranges.push(raw)
    pos += model.copy(out, pos, last, start)
    for (let i = start; i < end; ) {
      const stop = Math.min(i + 256, end)
      let peak = 0
      for (let j = i; j < stop; j += 4) peak = Math.max(peak, Math.abs(model.readFloatLE(j)))
      const scale = peak / 127 || 1
      pos = out.writeFloatLE(scale, pos)
      for (; i < stop; i += 4) out[pos++] = Math.round(model.readFloatLE(i) / scale)
    }
    last = end
  }
  pos += model.copy(out, pos, last)
  return { ranges, length: model.length, weights: encode(out.subarray(0, pos)) }
}
const encode = (b) => gzipSync(b, { level: 5 }).toString('base64')
const piper = (ext) =>
  encode(readFileSync('node_modules/@diffusionstudio/piper-wasm/build/piper_phonemize.' + ext))
export const payload = JSON.stringify({
  ...pack(),
  data: piper('data'),
  phon: piper('wasm'),
  ort: encode(readFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm')),
})
