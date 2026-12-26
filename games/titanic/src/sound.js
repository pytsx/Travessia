import { gameSpec } from '../game.js'
import { obstacles } from './voyage.js'
import { spatialAudio, blocked, weatherAudio } from '@travessia/engine'
// Filtered wind, engine and signal bell. No remote files.
export class Sound {
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.mix = ctx.createGain()
      this.mix.connect(ctx.destination)
      this.space = spatialAudio(this.mix, {
        limit: gameSpec.budgets.voices,
        blocked: (a, b) => blocked(obstacles, a, b),
      })
      const bed = weatherAudio(this.mix)
      this.weather = this.space ? (state) => bed({ rain: state.rain }) : bed
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() - 0.5
      this.noise = buffer
      this.signal = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate)
      const samples = this.signal.getChannelData(0)
      for (let i = 0; i < samples.length; i++) {
        const t = i / ctx.sampleRate
        samples[i] = 0.36 * Math.exp(-4 * t) * (Math.sin(3694 * t) + 0.5 * Math.sin(7420 * t))
      }
      const wind = ctx.createBufferSource()
      wind.buffer = buffer
      wind.loop = true
      this.filter = ctx.createBiquadFilter()
      wind.connect(this.filter).connect(this.mix)
      wind.start()
      this.motor = ctx.createOscillator()
      this.volume = ctx.createGain()
      this.motor.type = 'triangle'
      this.volume.gain.value = 0.045
      this.motor.connect(this.volume).connect(this.mix)
      this.motor.start()
    }
    this.ctx.resume().catch(() => {})
  }
  listen(g, cam) {
    const space = this.space
    if (!space || this.muted) return
    if (this.world !== g) {
      space.clear()
      this.world = g
      this.target = null
      this.rolling = false
      this.splash = -Infinity
    }
    space.setListener(cam, 0.025)
    const b = g.boat,
      bow = { x: b.x + 2.7 * Math.sin(b.yaw), z: b.z - 2.7 * Math.cos(b.yaw), y: 0 }
    if (!space.setSource(this.surf, bow))
      this.surf = space.play(this.noise, { position: bow, level: 0.42, loop: true, cutoff: 550 })
    if (this.target !== g.target || g.time >= this.nextBell) {
      this.target = g.target
      this.nextBell = g.time + 5
      space.play(this.signal, { position: g.target, reference: 16 })
    }
    if (g.lastSplash > this.splash) {
      this.splash = g.lastSplash
      space.play(this.noise, {
        position: g.spray,
        level: g.lastImpact === g.lastSplash ? 0.75 : 0.26,
        cutoff: 2400,
        duration: 0.17,
      })
    }
    const thunder = g.climate.state.thunder
    if (thunder > 0.05 && !this.rolling) {
      this.rolling = true
      space.play(this.noise, {
        position: { x: b.x + 33, y: 24, z: b.z - 36 },
        level: 3,
        reference: 50,
        cutoff: 112,
      })
    }
    if (thunder < 0.01) this.rolling = false
  }
  update(t, speed) {
    this.space?.mute(!!this.muted)
    if (!this.ctx) return
    this.mix.gain.value = this.muted ? 0 : 0.32
    this.motor.frequency.value = 37 + Math.abs(speed) * 4
    this.filter.frequency.value = 300 + 90 * Math.sin(t * 1.24) + Math.abs(speed) * 42
  }
  bell(low) {
    if (!this.ctx || this.muted) return
    if (this.space) {
      this.space.play(this.signal, {
        rate: low ? 0.11 : 1,
        duration: low ? 0.2 : 1.5,
        level: low ? 1.6 : 1,
      })
      return
    }
    const ctx = this.ctx,
      now = ctx.currentTime
    for (const f of low ? [60, 71] : [588, 1181]) {
      const o = ctx.createOscillator(),
        v = ctx.createGain()
      o.frequency.value = f
      v.gain.setValueAtTime(low ? 0.6 : 0.34, now)
      v.gain.exponentialRampToValueAtTime(0.0001, now + 1.7)
      o.connect(v).connect(this.mix)
      o.start()
      o.stop(now + 1.75)
    }
  }
}
