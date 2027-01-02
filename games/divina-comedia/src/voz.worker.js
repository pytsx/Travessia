import { faberMarkers, faberPhrasing } from './faber-timing.js'
import createPiper from '@diffusionstudio/piper-wasm/build/piper_phonemize.js'
import * as ort from 'onnxruntime-web/wasm'

async function unpack(str) {
  const raw = atob(str),
    bytes = new Uint8Array(raw.length)
  for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i)
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
}
async function restore({ weights, ranges, length }) {
  const src = new Uint8Array(await unpack(weights)),
    view = new DataView(src.buffer)
  const bytes = new Uint8Array(length),
    dest = new DataView(bytes.buffer)
  let p = 0,
    last = 0
  for (const [start, end] of ranges) {
    bytes.set(src.subarray(p, p + start - last), last)
    p += start - last
    for (let i = start; i < end; ) {
      const scale = view.getFloat32(p, true),
        stop = Math.min(i + 256, end)
      p += 4
      for (; i < stop; i += 4) dest.setFloat32(i, view.getInt8(p++) * scale, true)
    }
    last = end
  }
  bytes.set(src.subarray(p), last)
  return bytes
}
let ids = []
async function init(pack) {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = await unpack(pack.ort)
  const data = await unpack(pack.data)
  const engine = await createPiper({
    wasmBinary: await unpack(pack.phon),
    getPreloadedPackage: () => data,
    print: (l) => ids.push(...JSON.parse(l).phoneme_ids),
    printErr: console.warn,
  })
  const session = await ort.InferenceSession.create(await restore(pack), {
    executionProviders: ['wasm'],
  })
  return { engine, session }
}
// Map the bundled phonemizer's older Portuguese inventory to Faber 1.5.
// r → ɾ, æ → ɐ, final y → ɪ. Collapse diphthongs before padding.
function adapt(input) {
  const tokens = input.filter((v) => v !== 0)
  const result = [1, 0]
  const clusters = new Map([
    ['14,74', 161],
    ['14,100', 162],
    ['54,74', 163],
    ['18,74', 164],
    ['27,100', 165],
    ['27,35', 165],
  ])
  for (let i = 0; i < tokens.length; i++) {
    const v = tokens[i],
      next = tokens[i + 1]
    // The older eSpeak adds a schwa in coda /r/ clusters (Virgílio,
    // esquerda, porque). Faber otherwise pronounces an extra syllable.
    if (v === 59 && [30,92].includes(tokens[i-1])) continue
    if (v === 2 && next === 1) result.push(3,0)
    if (v === 1 || v === 2) continue
    const cluster = clusters.get(v + ',' + next)
    if (cluster) {
      result.push(cluster, 0)
      i++
      continue
    }
    if (v === 25 && next === 15 && tokens[i - 1] === 27) {
      result.push(141, 0)
      continue
    }
    result.push({ 30: 92, 39: 50, 37: 74, 128: 74, 154: 66 }[v] ?? v, 0)
  }
  return [...result, 2]
}
let active, ready,
  pending,
  busy = false
async function processQueue() {
  if (busy) return
  busy = true
  while (pending) {
    const { id, text, speaker } = pending
    active = id
    pending = null
    try {
      const { engine, session } = await ready
      if (pending || active !== id) continue
      ids = []
      engine.callMain([
        '-l',
        'pt-br',
        '--input',
        JSON.stringify([{ text:faberPhrasing(text) }]),
        '--espeak_data',
        '/espeak-ng-data',
      ])
      ids = adapt(ids)
      if (ids.length <= 3) throw Error('Sem fonemas')
      const result = await session.run({
        input: new ort.Tensor('int64', ids, [1, ids.length]),
        input_lengths: new ort.Tensor('int64', [ids.length]),
        scales: new ort.Tensor('float32', [0.5, speaker === 1 || speaker === 3 ? 1.38 : 1.26, 0.333]),
      })
      const pcm = result.output.data
      const markers = faberMarkers(ids,result['/Ceil_output_0'].data,pcm.length)
      self.postMessage({ id, pcm, markers }, [pcm.buffer])
    } catch (error) {
      self.postMessage({ id, error: String(error) + ' ' + error.stack?.slice(0, 350) })
    }
  }
  busy = false
}
self.onmessage = ({ data }) => {
  if (data.init) {
    ready = Promise.resolve().then(() => init(JSON.parse(data.init)))
    ready.then(
      () => self.postMessage({ type: 'ready' }),
      (error) => self.postMessage({ type: 'init-error', error: String(error).slice(0, 350) }),
    )
    return
  }
  if (data.cancel != null) {
    if (active === data.cancel) active = null
    if (pending?.id === data.cancel) pending = null
    return
  }
  pending = data
  processQueue()
}
