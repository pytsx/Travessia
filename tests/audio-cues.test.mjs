import test from 'node:test'
import assert from 'node:assert/strict'
import {createAudioCues,spatialAudio} from '@travessia/engine'
const buffer={duration:3},at={x:1,y:2,z:3}
function fakeMixer(){
 let next=0,muted=false
 const voices=new Map(),calls=[],stops=[]
 return {voices,calls,stops,get count(){return voices.size},
  play(asset,options){if(muted)return;const id=++next;voices.set(id,{asset,...options});calls.push({asset,options,id});return id},
  has:id=>voices.has(id),stop(id){if(voices.delete(id))stops.push(id)},
  setSource(id,position){const v=voices.get(id);if(!v)return false;v.position={...position};return true},
  setGain(id,level){const v=voices.get(id);if(!v)return false;v.level=level;return true},
  mute(value){muted=value;if(value)voices.clear()}
 }
}
const registry={
 low:{category:'effects',priority:1,asset:()=>buffer,options:{level:.8,duration:.2}},
 high:{category:'effects',priority:3,asset:()=>buffer,options:{level:1.2,rate:1.1}},
 ocean:{category:'ambience',priority:0,asset:()=>buffer,options:{loop:true,level:.4}},
 signal:{category:'signal',priority:3,asset:()=>buffer,anchor:'listener'},
 absent:{category:'effects',priority:1,asset:()=>null},
 decode:{category:'effects',priority:1,asset(){throw Error('decode')}}
}
test('accepted immutable events dedup, loop continuity, priority cap and coordinates without new mixer',()=>{
 const m=fakeMixer(),c=createAudioCues(m,registry,{limit:2})
 const loop=c.loop({cue:'ocean',emitter:'sea',at:0,position:at})
 assert.equal(loop.status,'played')
 const low=c.emit({id:'1',cue:'low',emitter:'target',at:0,position:at,material:'water'})
 assert.equal(low.status,'played')
 assert.ok(Object.isFrozen(low.event)&&Object.isFrozen(low.event.position))
 const mutable={x:3,z:4}
 assert.equal(c.emit({id:'1',cue:'low',emitter:'target',at:0,position:mutable}).status,'duplicate')
 assert.equal(c.loop({cue:'ocean',emitter:'sea',at:.1,position:mutable}).id,loop.id)
 mutable.x=99
 assert.equal(m.voices.get(loop.id).position.x,3)
 const high=c.emit({id:'2',cue:'high',emitter:'other',at:.2,position:at})
 assert.equal(high.status,'played');assert.equal(m.has(low.id),false)
 assert.equal(c.emit({id:'3',cue:'low',emitter:'target',at:.2,position:at}).status,'budget')
 assert.equal(m.count,2)
 c.translate(5,0,-2)
 assert.deepEqual(m.voices.get(loop.id).position,{x:8,y:0,z:2})
 assert.deepEqual(m.voices.get(high.id).position,{x:6,y:2,z:1})
 c.category('effects',.5);assert.equal(m.voices.get(high.id).level,.6)
 c.stopEmitter('other');assert.equal(m.count,1)
 c.dispose();assert.equal(m.count,0)
 assert.equal(c.emit({}).status,'disposed')
})
test('decode/missing, muted/suspended and stale events are consumed; reset permits new world IDs',()=>{
 const m=fakeMixer(),c=createAudioCues(m,registry,{limit:2,seenLimit:3})
 const event=(id,cue,at)=>({id,cue,at,emitter:'target',position:{x:0,z:1}})
 assert.equal(c.emit(event('missing','absent',0)).status,'missing')
 assert.equal(c.emit(event('decode','decode',0)).status,'failed')
 assert.equal(m.count,0)
 c.suspend(true);assert.equal(c.emit(event('paused','low',1)).status,'suspended')
 c.suspend(false);assert.equal(c.emit(event('paused','low',1)).status,'duplicate')
 c.mute(true);assert.equal(c.emit(event('muted','high',2)).status,'muted')
 c.mute(false);assert.equal(c.emit(event('muted','high',2)).status,'duplicate')
 assert.equal(c.emit(event('late','low',1)).status,'stale')
 const delayed=c.emit({id:'different',cue:'low',emitter:'boat',at:1.5,position:at})
 assert.equal(delayed.status,'played','other emitter does not rewrite accepted event time')
 assert.equal(delayed.event.at,1.5);c.stopEmitter('boat')
 const signal=c.emit({id:'current',cue:'signal',emitter:'listener',at:3})
 assert.equal(signal.status,'played');assert.equal(m.voices.get(signal.id).position,undefined)
 c.translate(100,0,100);assert.equal(m.voices.get(signal.id).position,undefined)
 c.category('signal',0);assert.equal(m.count,0)
 assert.equal(c.stats().seen,3)
 c.reset();c.category('signal',1)
 assert.equal(c.emit(event('missing','low',0)).status,'played')
 c.dispose();assert.equal(m.count,0)
})
test('actual spatial mixer disconnects envelope and all voice nodes on completion and failed start',()=>{
 const nodes=[],param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){}})
 const node=(kind)=>{const n={kind,connections:[],gain:param(),frequency:param(),playbackRate:param(),
   positionX:param(),positionY:param(),positionZ:param(),
   connect(to){this.connections.push(to);return to},disconnect(){this.connections=[]},stop(){},
   start(){if(fail&&kind==='source')throw Error('cannot start')}};nodes.push(n);return n}
 let fail=false
 const ctx={listener:node('listener'),sampleRate:1000,currentTime:0,
  createGain:()=>node('gain'),createConvolver:()=>node('room'),createPanner:()=>node('pan'),createBiquadFilter:()=>node('filter'),createBufferSource:()=>node('source'),
  createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length),duration:length/1000})}
 const output=node('output');output.context=ctx
 const mixer=spatialAudio(output,{limit:2}),base=nodes.length
 const id=mixer.play(buffer,{duration:.2,position:at})
 assert.equal(mixer.has(id),true)
 assert.equal(nodes.length-base,5)
 nodes.find(n=>n.kind==='source').onended()
 assert.equal(mixer.count,0)
 assert.ok(nodes.slice(base).every(n=>n.connections.length===0))
 fail=true
 assert.throws(()=>mixer.play(buffer,{duration:.2,position:at}),/cannot start/)
 assert.equal(mixer.count,0)
 assert.ok(nodes.slice(base).every(n=>n.connections.length===0))
 mixer.dispose();assert.ok(nodes.every(n=>n.connections.length===0))
})

test('bounded accepted event gain/pitch/cutoff preserve authored variants and category updates',()=>{
 const m=fakeMixer(),c=createAudioCues(m,registry,{limit:3})
 const e={id:'variant',cue:'low',emitter:'player',at:0,position:at,material:'stone',gain:.5,rate:1.2,cutoff:6800}
 const r=c.emit(e);assert.equal(r.status,'played');assert.equal(m.calls[0].options.level,.4)
 assert.equal(m.calls[0].options.rate,1.2);assert.equal(m.calls[0].options.cutoff,6800)
 assert.equal(r.event.gain,.5);assert.equal(r.event.material,'stone')
 c.category('effects',.5);assert.equal(m.voices.get(r.id).level,.2)
 c.category('effects',1);assert.equal(m.voices.get(r.id).level,.4)
 assert.throws(()=>c.emit({...e,id:'invalid',gain:99}),RangeError)
 assert.throws(()=>c.emit({...e,id:'invalid',rate:0}),RangeError)
 assert.throws(()=>c.emit({...e,id:'invalid',cutoff:Infinity}),RangeError)
 c.stopEmitter('player');assert.equal(m.count,0)
})
