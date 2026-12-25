import { weatherAudio } from '@travessia/engine'
// Filtered wind, engine and signal bell. No remote files.
export class Sound {
  start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext())
      this.mix = ctx.createGain()
      this.mix.connect(ctx.destination)
      this.weather = weatherAudio(this.mix)
      const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() - 0.5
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
  update(t, speed) {
    if (!this.ctx) return
    this.mix.gain.value = this.muted ? 0 : 0.32
    this.motor.frequency.value = 37 + Math.abs(speed) * 4
    this.filter.frequency.value = 300 + 90 * Math.sin(t * 1.24) + Math.abs(speed) * 42
  }
  bell(low) {
    if (!this.ctx || this.muted) return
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
