import { recordings } from './falas.js'
import theme from '../assets/tema.mp3'
import virgil from '../assets/virgilio.mp3'
import beatrice from '../assets/beatriz.mp3'
import fx from '../assets/efeitos.mp3'
import workerSource from 'voz-local'

const sounds = {
  slash:[.61,.82,.56], clash:[1.96,.64,.5], dash:[3.91,.50,.4],
  hit:[4.46,.34,.52], cast:[4.81,.83,.52], ice:[5.67,1.43,.5],
  roar:[8,2.17,.36], hurt:[10.26,.56,.8], gate:[11.9,1.9,.54],
  step:[13.95,.36,.48], burst:[18.5,2.92,.56], bell:[22.01,1.93,.58]
}

export class AudioDirector {
  constructor(settings) {
    this.settings=settings
    this.token=0
    this.clips={}
    this.played={dynamic:0,recorded:0}
    this.music=new Audio(theme)
    this.music.loop=true
    this.volume()
  }
  start() {
    if (!this.ctx) {
      const c=this.ctx=new AudioContext()
      this.bus=c.createGain()
      this.bus.connect(c.destination)
      this.volume()
      for(const [id, data] of Object.entries({fx,v:virgil,b:beatrice})){
        const raw=Uint8Array.from(atob(data.split(',')[1]),v=>v.charCodeAt(0))
        this.clips[id]=c.decodeAudioData(raw.buffer)
      }
      const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
      this.worker=new Worker(url)
      URL.revokeObjectURL(url)
      this.worker.onmessage=async ({data})=>{
        if(data.id!==this.token)return
        if(data.error){console.error('Síntese', data.error);return}
        const buffer=await c.decodeAudioData(data.buffer)
        if(data.id===this.token) this.voice(buffer,0,buffer.duration,true)
      }
    }
    this.ctx.resume().catch(()=>{})
    this.music.play().catch(()=>{})
  }
  volume(){
    if(this.bus)this.bus.gain.value=this.settings.vol
    this.music.volume=this.settings.vol*this.settings.music*.40
  }
  suspend(pause){
    if(!this.ctx)return
    if(pause){this.ctx.suspend();this.music.pause()}
    else this.start()
  }
  play(buffer, offset, duration, volume, rate=1, echo=false){
    const c=this.ctx, node=c.createBufferSource(), gain=c.createGain()
    node.buffer=buffer
    node.playbackRate.value=rate
    node.connect(gain).connect(this.bus)
    if(echo){
      const delay=c.createDelay(), reverb=c.createGain()
      delay.delayTime.value=.086
      reverb.gain.value=.13
      gain.connect(delay).connect(reverb).connect(this.bus)
    }
    const t=c.currentTime
    gain.gain.setValueAtTime(volume,t)
    gain.gain.setValueAtTime(volume,t+Math.max(0,duration/rate-.07))
    gain.gain.linearRampToValueAtTime(0,t+duration/rate)
    node.start(t,offset,duration)
    return node
  }
  effect(id,scale=1,rate=1){
    if(!this.ctx || !sounds[id] || !this.settings.vol)return
    const [s,d,v]=sounds[id]
    this.clips.fx.then(buf=>this.play(buf,s,d,v*scale,rate))
  }
  silence(){
    ++this.token
    this.current?.stop()
    this.current=null
    this.speaking=false
  }
  voice(buffer,offset,duration,dynamic){
    const id=this.token
    this.played[dynamic?'dynamic':'recorded']++
    this.current=this.play(buffer,offset,duration,dynamic?.72:1.25,1,true)
    this.speaking=true
    this.current.onended=()=>{if(id===this.token)this.speaking=false}
  }
  say(line,speaker){
    this.silence()
    if(!this.ctx || !this.settings.voices || !this.settings.vol)return
    const id=this.token, clip=recordings[line]
    if(clip){
      const [who,offset,duration]=clip
      this.clips[who].then(buf=>{if(id===this.token)this.voice(buf,offset,duration,false)})
    }else{
      this.worker.postMessage({id,text:line,speaker})
    }
  }
}
