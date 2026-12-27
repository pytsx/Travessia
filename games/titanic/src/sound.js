import { gameSpec } from '../game.js'
import { obstacles } from './voyage.js'
import { spatialAudio, createAudioCues, blocked, weatherAudio } from '@travessia/engine'
// The existing game-owned buffers and settings: no new music, sound
// source, synthesis or mix change. Semantic names are the host contract.
export function seaAudioCues(space,{noise,signal}){
  const cue=(asset,category,priority,options,anchor='world')=>({asset,category,priority,options,anchor})
  return createAudioCues(space,{
    surf:cue(()=>noise,'ambience',0,{level:.42,loop:true,cutoff:550}),
    signal:cue(()=>signal,'signal',2,{reference:16}),
    splash:cue(()=>noise,'effects',1,{level:.26,cutoff:2400,duration:.17}),
    impactSplash:cue(()=>noise,'effects',2,{level:.75,cutoff:2400,duration:.17}),
    thunder:cue(()=>noise,'ambience',1,{level:3,reference:50,cutoff:112}),
    rescueBell:cue(()=>signal,'signal',3,{rate:1,duration:1.5,level:1},'listener'),
    impactBell:cue(()=>signal,'signal',3,{rate:.11,duration:.2,level:1.6},'listener')
  },{limit:gameSpec.budgets.voices})
}
// Filtered wind, engine and signal bell. No remote files.
export class Sound {
  start(g) {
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
      if(this.space)this.cues=seaAudioCues(this.space,{noise:this.noise,signal:this.signal})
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
    if(g)this.bindWorld(g)
    this.cues?.suspend(false)
    this.ctx.resume().catch(() => {})
  }
  bindWorld(g) {
    if (!this.cues || this.world === g) return
    this.cues.reset()
    this.world=g
    this.target=null
    this.rolling=false
    this.splash=-Infinity
    this.serial=0
  }
  listen(g,cam) {
    const space=this.space,cues=this.cues
    if(!space||!cues)return
    this.bindWorld(g)
    cues.mute(!!this.muted)
    space.setListener(cam,.025)
    const b=g.boat,bow={x:b.x+2.7*Math.sin(b.yaw),z:b.z-2.7*Math.cos(b.yaw),y:0}
    const surf=cues.loop({cue:'surf',emitter:'boat',at:g.time,position:bow})
    if(surf.id!==undefined)this.surf=surf.id
    if(this.target!==g.target||g.time>=this.nextBell){
      const targetId=t=>'target:'+String(t.id??'support')
      if(this.target&&this.target!==g.target)cues.stopEmitter(targetId(this.target))
      this.target=g.target;this.nextBell=g.time+5
      cues.emit({id:'signal:'+ ++this.serial,cue:'signal',emitter:targetId(g.target),at:g.time,position:g.target})
    }
    this.observe(g)
  }
  observe(g){
    const cues=this.cues;if(!cues)return
    this.bindWorld(g);cues.mute(!!this.muted)
    const b=g.boat
    // A real physics event uses the simulation timestamp, never render count.
    // Muted events are consumed as well, so no stale splash on unmute.
    if(g.lastSplash>this.splash){
      this.splash=g.lastSplash
      cues.emit({id:'splash:'+g.lastSplash,cue:g.lastImpact===g.lastSplash?'impactSplash':'splash',
        emitter:'boat',at:g.lastSplash,position:g.spray,material:'water'})
    }
    const thunder=g.climate.state.thunder
    if(thunder>.05&&!this.rolling){
      this.rolling=true
      cues.emit({id:'thunder:'+ ++this.serial,cue:'thunder',emitter:'storm',at:g.time,
        position:{x:b.x+33,y:24,z:b.z-36}})
    }
    if(thunder<.01)this.rolling=false
  }
  update(t, speed) {
    if(this.cues){
      if(this.wasMuted&&!this.muted)this.target=null // current signal, not a stale event
      this.wasMuted=!!this.muted
      this.cues.mute(this.wasMuted)
    }else this.space?.mute(!!this.muted)
    if (!this.ctx) return
    this.mix.gain.value = this.muted ? 0 : 0.32
    this.motor.frequency.value = 37 + Math.abs(speed) * 4
    this.filter.frequency.value = 300 + 90 * Math.sin(t * 1.24) + Math.abs(speed) * 42
  }
  bell(low,g=this.world) {
    if(!this.ctx)return
    if(this.cues&&g){
      this.bindWorld(g)
      this.cues.emit({id:'bell:'+Number(low)+':'+g.time+':'+g.people+':'+g.integrity,
        cue:low?'impactBell':'rescueBell',emitter:'rescue',at:g.time})
      return
    }
    if(this.muted)return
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
  suspend(g){if(g)this.bindWorld(g);this.cues?.suspend(true);this.ctx?.suspend()}
  dispose(){this.cues?.dispose();this.space?.dispose();this.ctx?.close();this.world=this.target=null}
}
