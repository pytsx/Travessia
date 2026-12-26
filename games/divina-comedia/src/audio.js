import { gameSpec } from '../game.js'
import { spatialAudio, footsteps, weatherAudio } from '@travessia/engine'
import { recordings } from './falas.js'
import combat from '../assets/eco.mp3'
import sky from '../assets/estrelas.mp3'
import theme from '../assets/tema.mp3'
import virgil from '../assets/virgilio.mp3'
import beatrice from '../assets/beatriz.mp3'
import fx from '../assets/efeitos.mp3'
import workerSource from 'voz-local'

const sounds = {
  slash: [0.61, 0.82, 0.56],
  clash: [1.96, 0.64, 0.5],
  dash: [3.91, 0.5, 0.4],
  hit: [4.46, 0.34, 0.52],
  cast: [4.81, 0.83, 0.52],
  ice: [5.67, 1.43, 0.5],
  roar: [8, 2.17, 0.36],
  hurt: [10.26, 0.56, 0.8],
  gate: [11.9, 1.9, 0.54],
  step: [13.95, 0.36, 0.48],
  burst: [18.5, 2.92, 0.56],
  bell: [22.01, 1.93, 0.58],
}

export class AudioDirector {
  constructor(settings) {
    this.settings = settings
    this.token = 0
    this.clips = {}
    this.played = { dynamic: 0, recorded: 0 }
    // Diagnostic metadata contains only lifecycle state and numeric request IDs.
    this.synthesis = { worker: 'idle', requested: 0, received: 0, stale: 0, failed: 0, lastRequest: null, lastResponse: null }
    this.tracks = [theme, combat, sky].map((src) => {
      const audio = new Audio(src)
      audio.loop = true
      return audio
    })
    this.gains = [1, 0, 0]
    this.track = 0
    this.volume()
  }
  start() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      this.bus = c.createGain()
      this.bus.connect(c.destination)
      this.space = spatialAudio(this.bus, {
        limit: gameSpec.budgets.voices,
        blocked: (a, b) => this.world?.obstructed(a, b, 0.03) ?? false,
      })
      this.weather = weatherAudio(this.bus)
      this.volume()
      for (const [id, data] of Object.entries({ fx, v: virgil, b: beatrice })) {
        const raw = Uint8Array.from(atob(data.split(',')[1]), (v) => v.charCodeAt(0))
        this.clips[id] = c.decodeAudioData(raw.buffer)
      }
      const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
      this.synthesis.worker = 'initializing'
      let objectURL = url
      const releaseURL = () => {
        if (objectURL) URL.revokeObjectURL(objectURL)
        objectURL = null
      }
      const workerFailure = (stage, error) => {
        releaseURL()
        this.synthesis.worker = stage
        this.synthesis.failed++
        // An unavailable synthesizer must not stop an unrelated recording.
        if (this.synthesis.lastRequest === this.token && !this.current) this.silence()
        console.error('Síntese · ' + stage, String(error ?? '').slice(0, 350))
      }
      this.meter = c.createAnalyser()
      this.meter.fftSize = 512
      this.samples = new Float32Array(512)
      try {
        this.worker = new Worker(url)
        this.worker.onerror = (event) => workerFailure('worker-error', event.message)
        this.worker.onmessageerror = () => workerFailure('message-error')
        this.worker.onmessage = ({ data }) => {
          releaseURL()
          if (data.type === 'ready') {
            this.synthesis.worker = 'ready'
            return
          }
          if (data.type === 'init-error') {
            workerFailure('init-error', data.error)
            return
          }
          if (!Number.isInteger(data.id)) return
          this.synthesis.received++
          this.synthesis.lastResponse = data.id
          if (data.id !== this.token) {
            this.synthesis.stale++
            return
          }
          try {
            if (data.error) throw Error(data.error)
            if (!(data.pcm instanceof Float32Array) || !data.pcm.length) throw Error('PCM inválido')
            const buffer = c.createBuffer(1, data.pcm.length, 22050)
            buffer.copyToChannel(data.pcm, 0)
            this.voice(buffer, 0, buffer.duration, true)
          } catch (error) {
            this.synthesis.failed++
            this.silence()
            console.error('Síntese · reprodução', String(error).slice(0, 350))
          }
        }
        // Register listeners before init; a ready/error message can arrive
        // independently of the first requested utterance.
        this.worker.postMessage({ init: document.querySelector('#neural').textContent })
      } catch (error) {
        workerFailure('worker-error', error)
      }
    }
    this.ctx.resume().catch(() => {})
    this.tracks[this.track].play().catch(() => {})
  }
  listen(game, cam) {
    if (this.field !== game.field) {
      this.space?.clear()
      this.field = game.field
    }
    this.world = game
    this.space?.setListener(cam, [1, 3].includes(game.i) ? 0.44 : 0.035)
  }
  volume() {
    this.space?.mute(!this.settings.vol)
    if (this.bus) this.bus.gain.value = this.settings.vol
    const master = this.settings.vol * this.settings.music * (this.speaking ? 0.58 : 1)
    this.tracks.forEach((clip, i) => {
      clip.volume = this.gains[i] * master * [0.67, 0.34, 0.7][i]
    })
  }
  soundtrack(index) {
    if (index === this.track) return
    this.track = index
    const next = this.tracks[index]
    if (index === 1) next.currentTime = 0
    next.play().catch(() => {})
    clearInterval(this.fade)
    this.fade = setInterval(() => {
      let active = false
      for (let i = 0; i < this.gains.length; i++) {
        const delta = (i === index ? 1 : 0) - this.gains[i]
        if (delta) {
          this.gains[i] += Math.sign(delta) * Math.min(Math.abs(delta), 0.04)
          active = true
        }
        if (!this.gains[i]) this.tracks[i].pause()
      }
      this.volume()
      if (!active) clearInterval(this.fade)
    }, 45)
  }
  suspend(pause) {
    if (!this.ctx) return
    if (pause) {
      this.ctx.suspend()
      this.tracks.forEach((a) => a.pause())
    } else this.start()
  }
  play(buffer, offset, duration, volume, rate = 1, echo = false) {
    const c = this.ctx,
      node = c.createBufferSource(),
      gain = c.createGain()
    node.buffer = buffer
    node.playbackRate.value = rate
    node.connect(gain).connect(this.bus)
    if (echo) {
      const delay = c.createDelay(),
        reverb = c.createGain()
      delay.delayTime.value = 0.086
      reverb.gain.value = 0.13
      gain.connect(delay).connect(reverb).connect(this.bus)
    }
    const t = c.currentTime
    gain.gain.setValueAtTime(volume, t)
    gain.gain.setValueAtTime(volume, t + Math.max(0, duration / rate - 0.07))
    gain.gain.linearRampToValueAtTime(0, t + duration / rate)
    node.start(t, offset, duration)
    return node
  }
  effect(id, scale = 1, rate = 1, position, material) {
    if (!this.ctx || !sounds[id] || !this.settings.vol) return
    const [s, d, v] = sounds[id]
    const field = this.field
    this.clips.fx.then((buf) => {
      if (!buf || !this.settings.vol || field !== this.field) return
      const [pitch, cutoff] = footsteps[material] ?? [1, 16000]
      if (this.space)
        this.space.play(buf, {
          position,
          offset: s,
          duration: d,
          level: v * scale,
          rate: rate * pitch,
          cutoff,
          reference: 5,
        })
      else this.play(buf, s, d, v * scale, rate * pitch)
    })
  }
  silence() {
    ++this.token
    this.current?.stop()
    this.current = null
    this.speaking = false
    this.volume()
  }
  voice(buffer, offset, duration, dynamic) {
    const id = this.token
    this.current = this.play(
      buffer,
      offset,
      duration,
      dynamic ? 0.96 : 1.5,
      dynamic ? [0.97, 1.13, 0.92, 1.09, 1, 0.89][this.speaker] || 1 : 1,
      !dynamic,
    )
    this.current.connect(this.meter)
    // Count only a real buffer source successfully started and connected.
    this.played[dynamic ? 'dynamic' : 'recorded']++
    this.speaking = true
    this.volume()
    this.current.onended = () => {
      if (id === this.token) {
        this.speaking = false
        this.volume()
      }
    }
  }
  jaw() {
    if (!this.speaking || !this.current) return 0
    this.meter.getFloatTimeDomainData(this.samples)
    let power = 0
    for (const v of this.samples) power += v * v
    return Math.min(1, Math.sqrt(power / this.samples.length) * 9)
  }
  say(line, speaker) {
    this.silence()
    if (!this.ctx || !this.settings.voices || !this.settings.vol) return
    const id = this.token,
      clip = recordings[line]
    this.speaker = speaker
    if (clip) {
      const [who, offset, duration] = clip
      this.clips[who].then((buf) => {
        if (id === this.token) this.voice(buf, offset, duration, false)
      })
    } else {
      this.speaking = true
      this.synthesis.requested++
      this.synthesis.lastRequest = id
      try {
        if (!this.worker || ['worker-error', 'message-error', 'init-error'].includes(this.synthesis.worker))
          throw Error('Sintetizador indisponível')
        this.worker.postMessage({ id, text: line, speaker })
      } catch (error) {
        this.synthesis.failed++
        this.silence()
        console.error('Síntese · solicitação', String(error).slice(0, 350))
      }
    }
  }
}
