// Neutral Studio audio authoring over the existing effects mixer. Only host-
// accepted fixed events trigger gameplay cues; configuration contains no assets,
// URLs, code or gameplay commands. All coordinates are in the host's world frame.
import { createAudioCues, spatialAudio } from '@travessia/engine'
import {operationPresentationId} from './operation-presentation.js'

const finite=Number.isFinite
const bounded=(v,min,max)=>finite(v)&&v>=min&&v<=max
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(v)
const strict=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
  (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)&&Object.keys(v).every(k=>keys.includes(k))
const vec=v=>strict(v,['x','y','z'])&&['x','y','z'].every(k=>bounded(v[k],-100000,100000))
const point=v=>({x:v.x,y:v.y,z:v.z})
const categories=['effects','ambience','signal']
const acceptedTriggers=['push','contact','operation']
const triggers=['manual',...acceptedTriggers]
const factKey=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,64}$/.test(v)
const require=(condition,description)=>{if(!condition)throw RangeError('Studio audio: '+description)}
export const studioAudioAssetIds=Object.freeze(['noise','bell'])
export const emptyStudioAudio=Object.freeze({version:1,cues:Object.freeze([]),emitters:Object.freeze([])})

// Existing Titanic nonmusical local buffer formulas (games/titanic/src/sound.js):
// white noise and exponentially decaying signal bell. Fixed noise seed makes
// the neutral preview reproducible; no recording, remote content or music.
export function studioAudioBuffers(context){
  require(Number.isInteger(context?.sampleRate)&&bounded(context.sampleRate,8000,192000),'sample rate')
  const rate=context.sampleRate
  const noise=context.createBuffer(1,rate*3,rate),bell=context.createBuffer(1,Math.ceil(rate*1.5),rate)
  let seed=731
  const samples=noise.getChannelData(0)
  for(let i=0;i<samples.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    samples[i]=seed/4294967296-.5
  }
  const signal=bell.getChannelData(0)
  for(let i=0;i<signal.length;i++){const t=i/rate;signal[i]=.36*Math.exp(-4*t)*(Math.sin(3694*t)+.5*Math.sin(7420*t))}
  return Object.freeze({noise,bell})
}

// This function returns fresh data: never retain browser/user object references.
export function validateStudioAudio(input=emptyStudioAudio,assetIds=studioAudioAssetIds){
  require(strict(input,['version','cues','emitters'])&&input.version===1,'version/schema')
  require(Array.isArray(input.cues)&&input.cues.length<=24&&Array.isArray(input.emitters)&&input.emitters.length<=48,'budget')
  const assetSet=new Set(assetIds),cues=new Map(),emitters=new Set()
  const cs=input.cues.map(c=>{
    require(strict(c,['id','asset','category','priority','gain','rate','duration','offset','reference','cutoff','loop','anchor']),'cue fields')
    require(id(c.id)&&!cues.has(c.id)&&assetSet.has(c.asset)&&categories.includes(c.category)&&
      Number.isInteger(c.priority)&&bounded(c.priority,0,9)&&bounded(c.gain,0,1)&&bounded(c.rate,.25,2)&&
      typeof c.loop==='boolean'&&['world','listener'].includes(c.anchor)&&!(c.loop&&c.anchor==='listener')&&
      bounded(c.reference,.5,32)&&bounded(c.cutoff,100,16000),'cue values')
    require(c.loop?(c.offset===undefined&&c.duration===undefined):
      bounded(c.offset,0,8)&&bounded(c.duration,.03,8)&&c.offset+c.duration<=8,'cue slice')
    const item={id:c.id,asset:c.asset,category:c.category,priority:c.priority,gain:c.gain,rate:c.rate,
      reference:c.reference,cutoff:c.cutoff,loop:c.loop,anchor:c.anchor,...(c.loop?{}:{offset:c.offset,duration:c.duration})}
    cues.set(c.id,item);return item
  })
  const es=input.emitters.map(e=>{
    require(strict(e,['id','cue','trigger','position','radius','target']),'emitter fields')
    require(id(e.id)&&!emitters.has(e.id)&&cues.has(e.cue)&&vec(e.position),'emitter values')
    const cue=cues.get(e.cue)
    require(cue.loop?(e.trigger==='zone'&&bounded(e.radius,.5,64)):(triggers.includes(e.trigger)&&e.radius===undefined),'trigger')
    require(e.trigger==='operation'?operationPresentationId(e.target):acceptedTriggers.includes(e.trigger)?factKey(e.target):e.target===undefined,'accepted event target')
    emitters.add(e.id)
    return {id:e.id,cue:e.cue,trigger:e.trigger,position:point(e.position),...(cue.loop?{radius:e.radius}:{}),...(e.target!==undefined?{target:e.target}:{})}
  })
  return {version:1,cues:cs,emitters:es}
}

export function createStudioAudioScene(output,recipe,{buffers,blocked=()=>false,limit=8}={}){
  require(Number.isInteger(limit)&&bounded(limit,1,16),'voice budget')
  const assets=buffers??studioAudioBuffers(output?.context)
  const names=Object.keys(assets)
  require(names.length<=24&&names.every(id),'asset registry')
  let bytes=0
  for(const name of names){
    const b=assets[name]
    require(b&&bounded(b.duration,.03,8)&&Number.isInteger(b.length)&&bounded(b.length,1,1536000)&&
      Number.isInteger(b.numberOfChannels)&&bounded(b.numberOfChannels,1,2)&&bounded(b.sampleRate,8000,192000),'bounded local buffer')
    bytes+=4*b.length*b.numberOfChannels
  }
  require(bytes<=16*1024*1024,'decoded buffer budget')
  const canonical=validateStudioAudio(recipe,names)
  const definitions=Object.fromEntries(canonical.cues.map(c=>{
    const b=assets[c.asset]
    require(c.loop||c.offset+c.duration<=b.duration+1e-6,'asset slice beyond buffer')
    return [c.id,{asset:()=>b,category:c.category,priority:c.priority,anchor:c.anchor,
      options:{level:c.gain,rate:c.rate,reference:c.reference,cutoff:c.cutoff,loop:c.loop,
        ...(c.loop?{}:{offset:c.offset,duration:c.duration})}}]
  }))
  const mixer=spatialAudio(output,{blocked,limit})
  require(mixer,'native spatial audio unavailable')
  const audio=createAudioCues(mixer,definitions,{limit,seenLimit:512})
  const emitters=new Map(canonical.emitters.map(e=>[e.id,{...e,position:point(e.position)}]))
  let disposed=false,suspended=false,muted=false,serial=0,last=-Infinity
  function stopAll(){for(const e of emitters.values()){audio.stopEmitter(e.id);audio.stopEmitter('preview:'+e.id)}}
  function update(listener,at){
    if(disposed)return
    require(vec(listener?.position)&&strict(listener?.quaternion,['x','y','z','w'])&&
      ['x','y','z','w'].every(k=>finite(listener.quaternion[k]))&&
      Math.abs(Math.hypot(...['x','y','z','w'].map(k=>listener.quaternion[k]))-1)<.001&&
      finite(at)&&at>=last,'listener/time')
    last=at;mixer.setListener(listener)
    if(suspended||muted)return
    for(const e of emitters.values())if(e.trigger==='zone'){
      const p=listener.position,q=e.position
      if(Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<=e.radius)
        audio.loop({cue:e.cue,emitter:e.id,at,position:q})
      else audio.stopEmitter(e.id)
    }
  }
  function accepted({id:factId,trigger,target,at,position}={}){
    if(disposed)return []
    require(factKey(factId)&&factKey(target)&&
      acceptedTriggers.includes(trigger)&&finite(at)&&vec(position)&&
      (trigger!=='operation'||operationPresentationId(target)&&at>=0),'accepted fact')
    // Host supplies the actual accepted event point; emitter's authored position is
    // only used for manual preview/zone. No event or target is invented here.
    return [...emitters.values()].filter(e=>e.trigger===trigger&&e.target===target).map(e=>
      audio.emit({id:'fact:'+factId+':'+e.id,cue:e.cue,emitter:e.id,at,position}))
  }
  function preview(emitter,at){
    if(disposed)return {status:'disposed'}
    const e=emitters.get(emitter)
    require(e&&e.trigger!=='zone'&&finite(at),'preview emitter/time')
    // A preview is always explicit and never related to accepted game events.
    return audio.emit({id:'preview:'+ ++serial,cue:e.cue,emitter:'preview:'+e.id,at,position:e.position})
  }
  return {recipe:()=>validateStudioAudio(canonical,names),update,accepted,preview,
    category(name,gain){require(categories.includes(name)&&bounded(gain,0,1),'category gain')
      if(canonical.cues.some(c=>c.category===name))audio.category(name,gain)},
    mute(value){if(!disposed){muted=!!value;audio.mute(muted)}},
    suspend(value){if(!disposed){suspended=!!value;if(suspended)stopAll();audio.suspend(suspended)}},
    reset(){if(!disposed){audio.reset();last=-Infinity;serial=0
      for(const e of canonical.emitters)emitters.get(e.id).position=point(e.position)}},
    translate(x,y,z){if(disposed)return
      require([x,y,z].every(finite),'rebase')
      for(const e of emitters.values())require(vec({x:e.position.x+x,y:e.position.y+y,z:e.position.z+z}),'rebase bounds')
      for(const e of emitters.values())e.position={x:e.position.x+x,y:e.position.y+y,z:e.position.z+z}
      audio.translate(x,y,z)},
    stats:()=>audio.stats(),
    dispose(){if(!disposed){disposed=true;audio.dispose();mixer.dispose()}}}
}
