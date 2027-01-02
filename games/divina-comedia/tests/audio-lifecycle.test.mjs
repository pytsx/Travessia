import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

// Bundle the actual production AudioDirector, replacing only browser media
// and worker transport with controlled platform doubles. The E2E still
// requires real embedded speech, AudioContext, duration and sample rate.
const bundled = await build({
  entryPoints: [fileURLToPath(new URL('../src/audio.js', import.meta.url))],
  bundle: true, write: false, format: 'esm', platform: 'node',
  plugins: [{ name: 'test-platform-assets', setup(b) {
    b.onResolve({ filter: /^voz-local$/ }, () => ({ path: 'worker', namespace: 'test-media' }))
    b.onLoad({ filter: /.*/, namespace: 'test-media' }, () => ({ contents: 'export default ""' }))
  } }],
})
const { AudioDirector } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text + '\n//# sourceURL=audio-lifecycle-bundle.mjs').toString('base64'))
const gain = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} })
function platform() {
  const old = { Audio: globalThis.Audio, AudioContext: globalThis.AudioContext, Worker: globalThis.Worker, document: globalThis.document }
  class WorkerDouble {
    constructor() { this.messages = []; this.onmessage = null }
    terminate() {}
    postMessage(message) { this.messages.push(message) }
    emit(data) { this.onmessage({ data }) }
  }
  class ContextDouble {
    constructor() { this.currentTime = 0; this.sampleRate = 22050; this.state = 'running'; this.destination = {}; this.failStart = false }
    node() { return { context: this, connect(other) { return other }, gain: gain(), frequency: gain(), delayTime: gain(), playbackRate: gain(), stop() {} } }
    createGain() { return this.node() }
    createBiquadFilter() { return this.node() }
    createDelay() { return this.node() }
    createAnalyser() { return this.node() }
    createBuffer(channels, length, sampleRate) { const pcm = new Float32Array(length); return { sampleRate, duration: length / sampleRate, getChannelData: () => pcm, copyToChannel(data) { pcm.set(data) } } }
    createBufferSource() { const node = this.node(); node.start = () => { if (this.failStart) throw Error('fixture start failure') }; return node }
    decodeAudioData() { return Promise.resolve(this.createBuffer(1, 22050 * 30, 22050)) }
    resume() { return Promise.resolve() }
  }
  globalThis.Audio = class { play() { return Promise.resolve() } pause() {} }
  globalThis.AudioContext = ContextDouble
  globalThis.Worker = WorkerDouble
  globalThis.document = { querySelector: () => ({ textContent: '{}' }) }
  const audio = new AudioDirector({ vol: 1, music: 0, voices: true })
  audio.start()
  return { audio, restore() { Object.assign(globalThis, old) } }
}

test('worker ready handshake, real started-source counter, and stale token handling', async () => {
  const { audio, restore } = platform()
  try {
    assert.equal(audio.synthesis.worker, 'initializing')
    const narration=audio.say('v0', 0)
    audio.worker.emit({id:audio.token,pcm:new Float32Array(22050)})
    await narration
    assert.equal(audio.played.narration, 1)
    audio.worker.emit({ type: 'ready' })
    assert.equal(audio.synthesis.worker, 'ready')
    audio.say('Lívia, siga o farol.', 0)
    const id = audio.synthesis.lastRequest
    assert.equal(audio.synthesis.requested, 2)
    const latest=audio.say('Lívia, outra fala.', 0)
    assert.ok(audio.worker.messages.some(m=>m.cancel===id))
    audio.worker.emit({ id, pcm: new Float32Array(22050) })
    assert.equal(audio.played.dynamic, 0)
    assert.equal(audio.synthesis.stale, 1)
    audio.worker.emit({ id: audio.synthesis.lastRequest, pcm: new Float32Array(22050) })
    await latest
    assert.equal(audio.played.dynamic, 1)
    assert.equal(audio.current.buffer.sampleRate, 22050)
    assert.equal(audio.current.buffer.duration, 1)
  } finally { restore() }
})

test('worker failure leaves started audio and cached narration available', async () => {
  const { audio, restore } = platform()
  try {
    const narration=audio.say('v0', 0)
    audio.worker.emit({id:audio.token,pcm:new Float32Array(22050)})
    await narration
    const recording = audio.current
    audio.worker.emit({ type: 'init-error', error: 'fixture init failed' })
    assert.equal(audio.current, recording)
    assert.equal(audio.synthesis.worker, 'init-error')
    assert.equal(audio.played.dynamic, 0)
    await audio.say('v0',0)
    assert.equal(audio.synthesis.hits,1)
    assert.equal(audio.current.buffer,recording.buffer)
    await audio.say('Lívia', 0)
    assert.equal(audio.speaking, false)
    assert.equal(audio.played.dynamic, 0)
  } finally { restore() }
})

test('buffer playback failure cannot increment dynamic playback counter', async () => {
  const { audio, restore } = platform()
  try {
    audio.worker.emit({ type: 'ready' })
    const playback=audio.say('Lívia, siga o farol.', 0)
    audio.ctx.failStart = true
    audio.worker.emit({ id: audio.synthesis.lastRequest, pcm: new Float32Array(22050) })
    await playback
    assert.equal(audio.synthesis.failed, 1)
    assert.equal(audio.speaking, false)
    assert.equal(audio.played.dynamic, 0)
  } finally { restore() }
})

test('local nonspatial fallback consumes unavailable effects without replay; existing voice stays independent',async()=>{
 const {audio,restore}=platform()
 try{
  const event={id:'first',emitter:'player',cue:'step',at:0,position:{x:0,y:0,z:0},gain:.49,rate:1,material:'stone'}
  assert.equal(audio.effect(event),undefined,'atlas has not decoded yet')
  await Promise.resolve()
  const node=audio.effect({...event,id:'next',at:1});assert.ok(node)
  assert.equal(node.playbackRate.value,1.16)
  audio.setHidden(true);assert.equal(audio.effect({...event,id:'hidden',at:2}),undefined)
  audio.setHidden(false)
  audio.settings.vol=0;audio.volume();assert.equal(audio.effect({...event,id:'muted',at:3}),undefined)
  audio.settings.vol=1;audio.volume();const pending=audio.say('v0',0);audio.worker.emit({id:audio.token,pcm:new Float32Array(22050)});await pending
  assert.equal(audio.played.narration,1)
 }finally{restore()}
})
