import {production} from './adventure-content.js'
import { gameSpec } from '../game.js'
import { spatialAudio, footsteps, weatherAudio, createAudioCues } from '@travessia/engine'
import { recordings } from './falas.js'
import {effects,soundscape} from './procedural-audio.js'
import {neuralVoice} from '@travessia/engine/neural-voice'
import {speechTrack} from '@travessia/engine/facial'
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
    this.fxBuffer=null
    this.uiAudioSequence=0
    this.hidden=false
    this.paused=false
    this.played = { dynamic: 0, narration: 0 }
    // Diagnostic metadata contains only lifecycle state and numeric request IDs.
    this.synthesis = { worker: 'idle', requested: 0, received: 0, stale: 0, failed: 0, lastRequest: null, lastResponse: null }
    this.tracks = [0,1,2].map(soundscape)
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
      if(this.space)this.cues=createAudioCues(this.space,Object.fromEntries([
        ...Object.entries(sounds).map(([id,[offset,duration,level]])=>[id,{category:id==='step'?'movement':'effects',priority:id==='step'?1:4,asset:()=>this.fxBuffer,options:{offset,duration,level,reference:5}}]),
        ['ui-bell',{category:'effects',priority:3,anchor:'listener',asset:()=>this.fxBuffer,options:{offset:sounds.bell[0],duration:sounds.bell[1],level:sounds.bell[2],reference:5}}],
      ]),{limit:gameSpec.budgets.voices})
      this.weather = weatherAudio(this.bus)
      this.volume()
      for(const track of this.tracks)track.init(c)
      queueMicrotask(()=>{this.fxBuffer=effects(c,sounds)})
      this.meter = c.createAnalyser()
      this.meter.fftSize = 512
      this.samples = new Float32Array(512)
      this.neural ??= neuralVoice(c,{fixture:workerSource,stats:this.synthesis})
      this.worker = this.neural.worker
    }
    this.paused=false
    this.cues?.suspend(this.hidden)
    this.ctx.resume().catch(() => {})
    this.tracks[this.track].play()
  }
  listen(game, cam) {
    if (this.world !== game) this.resetScene()
    this.world = game
    if(this.field!==game.field)this.field=game.field
    this.space?.setListener(cam, [1, 3].includes(game.i) ? 0.44 : 0.035)
  }
  volume() {
    if(this.cues)this.cues.mute(!this.settings.vol)
    else this.space?.mute(!this.settings.vol)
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
    next.play()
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
    this.paused=!!pause
    this.cues?.suspend(this.paused||this.hidden)
    if (pause) {
      this.ctx.suspend()
      this.tracks.forEach((a) => a.pause())
    } else this.start()
  }
  play(buffer, offset, duration, volume, rate = 1, echo = false, start = this.ctx.currentTime) {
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
    const t = start
    gain.gain.setValueAtTime(volume, t)
    gain.gain.setValueAtTime(volume, t + Math.max(0, duration / rate - 0.07))
    gain.gain.linearRampToValueAtTime(0, t + duration / rate)
    node.start(t, offset, duration)
    return node
  }
  setHidden(value){this.hidden=!!value;this.cues?.suspend(this.hidden||this.paused)}
  resetScene(){
    this.cues?.reset()
    this.space?.clear()
    this.world=null
    this.field=null
  }
  rebase(offset){this.cues?.translate(offset.x,offset.y,offset.z)}
  stopEmitter(emitter){this.cues?.stopEmitter(emitter)}
  effect(event){
    if(!this.ctx||!sounds[event.cue]&&event.cue!=='ui-bell')return
    const [pitch,cutoff]=footsteps[event.material]??[1,16000]
    const cue={...event,...(production?{gain:(event.gain??1)*(production.mix[event.cue]??1)}:{}),rate:(event.rate??1)*pitch,cutoff}
    if(this.cues)return this.cues.emit(cue)
    // Compatibility only for browsers without the native spatial graph.
    // Keep the prior generated local effects; no deferred effects.
    if(!this.fxBuffer||!this.settings.vol||this.hidden||this.paused||this.ctx.state==='suspended')return
    const [s,d,v]=sounds[event.cue==='ui-bell'?'bell':event.cue]
    return this.play(this.fxBuffer,s,d,v*(event.gain??1)*(production?.mix[event.cue]??1),cue.rate)
  }
  uiBell(at){return this.effect({id:`ui:${++this.uiAudioSequence}`,emitter:'ui',cue:'ui-bell',at,gain:.18,rate:1.2})}
  silence() {
    ++this.token
    this.neural?.cancel()
    this.current?.stop()
    this.current = null
    this.voiceFrame = null
    this.speaking = false
    this.volume()
  }
  voice(buffer, offset, duration, dynamic, markers = []) {
    const id = this.token
    const rate = dynamic ? [0.97, 1.13, 0.92, 1.09, 1, 0.89][this.speaker] || 1 : 1
    const sample = markers.length ? speechTrack(buffer,{phonetic:true,offset,duration,markers}) : null
    const start = this.ctx.currentTime
    this.current = this.play(
      buffer,
      offset,
      duration,
      dynamic ? 0.96 : 1.5,
      rate,
      !dynamic,
      start,
    )
    this.voiceFrame = sample ? {start,rate,sample} : null
    this.current.connect(this.meter)
    // Count only a real buffer source successfully started and connected.
    this.played[dynamic ? 'dynamic' : 'narration']++
    this.speaking = true
    this.volume()
    this.current.onended = () => {
      if (id === this.token) {
        this.speaking = false
        this.voiceFrame = null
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
  speech() {
    if (!this.speaking || !this.current) return null
    const frame = this.voiceFrame
    return frame ? frame.sample((this.ctx.currentTime-frame.start)*frame.rate) : {level:this.jaw()}
  }
  async say(line, speaker) {
    this.silence()
    if (!this.ctx || !this.settings.voices || !this.settings.vol) return
    const id = this.token, clip = recordings[line]
    this.speaker = speaker
    this.speaking = true
    try {
      const result = await this.neural.request(clip ? clip[3] : line,speaker,id)
      if (!result || id !== this.token) return
      if (!this.settings.voices || !this.settings.vol) return this.silence()
      try { this.voice(result.buffer,0,result.buffer.duration,!clip,result.markers) }
      catch (error) { this.synthesis.failed++; throw error }
    } catch (error) {
      if (id !== this.token) return
      this.silence()
      console.error('Síntese · reprodução',String(error).slice(0,350))
    }
  }
}
