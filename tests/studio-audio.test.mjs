import test from 'node:test'
import assert from 'node:assert/strict'
import {validateStudioAudio,studioAudioBuffers,createStudioAudioScene} from '../studio/audio-scene.js'

const cue=(id,changes={})=>({id,asset:'noise',category:'effects',priority:2,gain:.5,rate:1,reference:2,cutoff:2000,loop:false,anchor:'world',offset:0,duration:.2,...changes})
const at={x:1,y:2,z:3}
const loop={...cue('wind',{category:'ambience',loop:true}),offset:undefined,duration:undefined}
delete loop.offset;delete loop.duration
const recipe={version:1,cues:[cue('knock'),loop,cue('notice',{asset:'bell',anchor:'listener'})],emitters:[
  {id:'crate',cue:'knock',trigger:'push',target:'box-1',position:at},
  {id:'wind',cue:'wind',trigger:'zone',radius:4,position:at},
  {id:'bell',cue:'notice',trigger:'manual',position:at}
]}
const listener=(position=at)=>({position,quaternion:{x:0,y:0,z:0,w:1}})
function graph(){
  const nodes=[],param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(v){this.value=v}})
  const node=kind=>{const n={kind,connections:[],gain:param(),frequency:param(),playbackRate:param(),positionX:param(),positionY:param(),positionZ:param(),forwardX:param(),forwardY:param(),forwardZ:param(),upX:param(),upY:param(),upZ:param(),connect(other){this.connections.push(other);return other},disconnect(){this.connections=[]},start(){},stop(){this.stopped=true}}
    nodes.push(n);return n}
  const ctx={sampleRate:8000,currentTime:0,listener:node('listener'),createGain:()=>node('gain'),createConvolver:()=>node('room'),createPanner:()=>node('pan'),createBiquadFilter:()=>node('filter'),createBufferSource:()=>node('source'),
    createBuffer(ch,length,rate){const data=new Float32Array(length);return {numberOfChannels:ch,length,sampleRate:rate,duration:length/rate,getChannelData:()=>data}}}
  const output=node('output');output.context=ctx
  return {ctx,output,nodes}
}
test('strict versioned data roundtrip and immutable copy, reject external sound or event logic',()=>{
  const source=structuredClone(recipe),valid=validateStudioAudio(source)
  source.emitters[0].position.x=99
  assert.deepEqual(validateStudioAudio(JSON.parse(JSON.stringify(valid))),recipe)
  for(const mutate of [
    v=>v.version=2,v=>v.cues[0].asset='https://server/sound.mp3',v=>v.cues[0].script='x',
    v=>v.cues[0].gain=2,v=>v.cues[0].duration=99,v=>v.emitters[0].target=undefined,
    v=>v.emitters[1].radius=Infinity,v=>v.emitters[2].trigger='frame',v=>v.emitters.push(v.emitters[0])
  ]){const v=structuredClone(recipe);mutate(v);assert.throws(()=>validateStudioAudio(v),/Studio audio/)}
})
test('bounded original nonmusical buffer formulas stable and local',()=>{
  const {ctx}=graph(),a=studioAudioBuffers(ctx),b=studioAudioBuffers(ctx)
  assert.equal(a.noise.duration,3);assert.equal(a.bell.duration,1.5)
  assert.deepEqual(a.noise.getChannelData(0),b.noise.getChannelData(0))
  for(const buffer of Object.values(a)){assert.ok(buffer.getChannelData(0).some(x=>x!==0));assert.ok(buffer.getChannelData(0).every(x=>Math.abs(x)<=.54))}
})
test('actual native graph implementation: accepted scoped facts, zones, mute/suspend/rebase/reset/dispose',()=>{
  const {ctx,output,nodes}=graph()
  let occluded=false
  const a=createStudioAudioScene(output,recipe,{blocked:()=>occluded,limit:3})
  a.update(listener(),0);assert.equal(a.stats().active,1)
  a.update(listener(),.1);assert.equal(a.stats().active,1)
  assert.deepEqual(a.accepted({id:'x',target:'wrong',trigger:'push',at:.1,position:at}),[])
  const f={id:'accepted:1',target:'box-1',trigger:'push',at:.2,position:{x:8,y:0,z:3}}
  assert.equal(a.accepted(f)[0].status,'played');assert.equal(a.accepted(f)[0].status,'duplicate')
  assert.equal(a.preview('crate',9).status,'played')
  // Preview time/emitter isolated from simulation time and contact location.
  a.update(listener({x:25,y:2,z:3}),.3)
  assert.equal(a.stats().active,2)
  assert.equal(a.accepted({...f,id:'accepted:2',at:.4})[0].status,'played')
  occluded=true;ctx.currentTime=1;a.update(listener({x:25,y:2,z:3}),.4)
  assert.ok(nodes.filter(n=>n.kind==='filter').some(n=>n.frequency.value===740))
  a.mute(true);assert.equal(a.stats().active,0)
  assert.equal(a.accepted({...f,id:'muted',at:.5})[0].status,'muted')
  a.mute(false);assert.equal(a.accepted({...f,id:'muted',at:.5})[0].status,'duplicate')
  a.update(listener(),.6);assert.equal(a.stats().active,1)
  a.suspend(true);assert.equal(a.stats().active,0)
  assert.equal(a.accepted({...f,id:'paused',at:.7})[0].status,'suspended')
  a.suspend(false);assert.equal(a.accepted({...f,id:'paused',at:.7})[0].status,'duplicate')
  a.translate(50,0,0);a.update(listener({x:51,y:2,z:3}),.8);assert.equal(a.stats().active,1)
  a.reset();assert.equal(a.stats().active,0);a.update(listener(),0)
  assert.equal(a.accepted(f)[0].status,'played')
  a.dispose();assert.equal(a.stats().active,0);assert.ok(nodes.every(n=>n.connections.length===0))
})
test('invalid local buffers/slices cannot allocate runtime graph',()=>{
  const {ctx,output,nodes}=graph(),base=nodes.length
  const buffers=studioAudioBuffers(ctx)
  const r=structuredClone(recipe);r.cues[0].offset=2.9
  assert.throws(()=>createStudioAudioScene(output,r,{buffers}),/asset slice/)
  assert.equal(nodes.length,base)
})

import {operationPresentation} from '../studio/operation-presentation.js'
test('existing cue mixer accepts only actual projected operation receipts, spatial point not authored preview, dedup and legacy contact/push',()=>{
  const {ctx,output}=graph()
  const mixed={...structuredClone(recipe),emitters:[...structuredClone(recipe.emitters),
    {id:'switch',cue:'notice',trigger:'operation',target:'target-1',position:{x:99,y:0,z:99}},
    {id:'switch-world',cue:'knock',trigger:'operation',target:'target-1',position:{x:77,y:0,z:77}}]}
  const canonical=validateStudioAudio(mixed)
  assert.deepEqual(validateStudioAudio(JSON.parse(JSON.stringify(canonical))),canonical)
  for(const target of ['1','bad_target','http://sound',undefined]){
    const invalid=structuredClone(mixed);invalid.emitters[3].target=target
    assert.throws(()=>validateStudioAudio(invalid),/Studio audio/)
  }
  const loopBound=structuredClone(mixed);loopBound.emitters[3].cue='wind'
  assert.throws(()=>validateStudioAudio(loopBound),/Studio audio/)
  const a=createStudioAudioScene(output,canonical,{limit:8})
  const p=operationPresentation({targets:[{id:'target-1',actionId:'checkpoint-switch'}]})
  const accepted={phase:'committed',sourceId:'player',targetId:'target-1',actionId:'checkpoint-switch',token:1,tick:4,position:{x:8,y:0,z:3}}
  a.update(listener({x:100,y:0,z:100}),0)
  assert.equal(a.stats().emitted,0)
  assert.equal(p.accept({...accepted,phase:'started'}),null)
  assert.equal(p.accept({...accepted,phase:'cancelled'}),null)
  const projected=p.accept(accepted)
  assert.ok(projected)
  const {trigger,target,position}=projected
  // Host supplies actual world clock + native simulation serial. No effect
  // is emitted by the projector itself; this uses the existing audio runtime.
  const fact={id:'studio:1',trigger,target,position,at:4/60}
  const result=a.accepted(fact)
  assert.deepEqual(result.map(r=>r.status),['played','played'])
  assert.equal(result[0].event.position,null) // authored listener anchor
  assert.deepEqual(result[1].event.position,accepted.position)
  assert.equal(a.stats().emitted,2)
  assert.equal(p.accept(accepted),null)
  assert.deepEqual(a.accepted(fact).map(r=>r.status),['duplicate','duplicate'])
  assert.equal(a.preview('switch',9).status,'played') // isolated explicit audition
  assert.equal(a.stats().emitted,3)
  assert.deepEqual(a.accepted({id:'studio:2',trigger:'push',target:'target-1',position,at:.2}),[])
  assert.equal(a.accepted({id:'studio:3',trigger:'push',target:'box-1',position,at:.3})[0].status,'played')
  a.mute(true)
  const muted={...fact,id:'studio:4',at:.4}
  assert.deepEqual(a.accepted(muted).map(r=>r.status),['muted','muted'])
  a.mute(false)
  assert.deepEqual(a.accepted(muted).map(r=>r.status),['duplicate','duplicate'])
  a.dispose();assert.equal(a.stats().active,0)
})
