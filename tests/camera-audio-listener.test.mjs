import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from '@travessia/engine/three'
import {spatialAudio,createAudioCues} from '../engine/src/acoustics.js'
import {createStudioAudioScene} from '../studio/audio-scene.js'
import {Sound,seaAudioCues} from '../games/titanic/src/sound.js'
import {Voyage} from '../games/titanic/src/voyage.js'
import {gameSpec as titanicSpec} from '../games/titanic/game.js'

function graph(){
 const nodes=[],param=()=>({value:0,setValueAtTime(v){this.value=v},linearRampToValueAtTime(){},setTargetAtTime(v){this.value=v}})
 const node=kind=>{const n={kind,links:[],gain:param(),frequency:param(),playbackRate:param(),
  positionX:param(),positionY:param(),positionZ:param(),forwardX:param(),forwardY:param(),forwardZ:param(),upX:param(),upY:param(),upZ:param(),
  connect(other){this.links.push(other);return other},disconnect(){this.links=[]},start(){},stop(){this.stopped=true}};nodes.push(n);return n}
 const ctx={sampleRate:8000,currentTime:0,listener:node('listener'),createGain:()=>node('gain'),createConvolver:()=>node('room'),createPanner:()=>node('pan'),createBiquadFilter:()=>node('filter'),createBufferSource:()=>node('source'),
  createBuffer(ch,length,rate){const data=new Float32Array(length);return {numberOfChannels:ch,length,sampleRate:rate,duration:length/rate,getChannelData:()=>data}}}
 const output=node('output');output.context=ctx
 return {ctx,output,nodes,pans:()=>nodes.filter(n=>n.kind==='pan'),filter:()=>nodes.filter(n=>n.kind==='filter')}
}
const vec=(x=0,y=0,z=0)=>({x,y,z})
const pos=n=>[n.positionX.value,n.positionY.value,n.positionZ.value]
const camera=(x=0,y=0,z=0)=>{const c=new PerspectiveCamera(60);c.position.set(x,y,z);return c}
const soundBuffer={duration:1.5}
const defs={notice:{category:'signal',priority:3,asset:()=>soundBuffer,anchor:'listener',options:{duration:1.5,cutoff:5000}},
 world:{category:'signal',priority:1,asset:()=>soundBuffer,options:{duration:1.5,cutoff:5000}}}

test('listener notification follows the moving real camera; world audio keeps its own position and obstruction',()=>{
 const f=graph(),checks=[],m=spatialAudio(f.output,{limit:3,blocked(a,b){checks.push([a.x,b.x]);return Math.abs(a.x-b.x)>3}})
 const cues=createAudioCues(m,defs,{limit:3}),cam=camera()
 try{
  m.setListener(cam)
  const a=cues.emit({id:'notice:1',cue:'notice',emitter:'hud',at:0})
  const b=cues.emit({id:'world:1',cue:'world',emitter:'beacon',at:0,position:vec(5,2,-3)})
  assert.equal(a.status,'played');assert.equal(b.status,'played')
  const [notice,world]=f.pans()
  assert.deepEqual(pos(notice),[0,0,0]);assert.deepEqual(pos(world),[5,2,-3])
  // Listener movement must follow every frame, not the 100 ms occlusion cadence.
  cam.position.set(20,3,-4);cam.rotation.y=.6;f.ctx.currentTime=.01;m.setListener(cam)
  const after={listener:pos(f.ctx.listener),notice:pos(notice),world:pos(world)}
  console.log('Camera audio movement witness',JSON.stringify(after))
  assert.deepEqual(after.listener,[20,3,-4]);assert.deepEqual(after.notice,after.listener)
  assert.deepEqual(after.world,[5,2,-3])
  f.ctx.currentTime=.2;m.setListener(cam)
  assert.equal(f.filter()[0].frequency.value,5000,'listener cue is not a blocked world point')
  assert.equal(f.filter()[1].frequency.value,740)
  assert.ok(checks.every(([,b])=>b===5),'listener cue never probes terrain occlusion')
  cues.translate(100,0,0);cam.position.x+=100;m.setListener(cam)
  assert.deepEqual(pos(notice),[120,3,-4]);assert.deepEqual(pos(world),[105,2,-3])
  assert.equal(cues.stats().active,2)
  cues.mute(true);assert.equal(m.count,0)
  cues.mute(false);assert.equal(cues.emit({id:'notice:1',cue:'notice',emitter:'hud',at:0}).status,'duplicate')
 }finally{cues.dispose();m.dispose()}
})

test('explicit setSource still converts default ear placement to a world source; expiry/dispose release all voices',()=>{
 const f=graph(),m=spatialAudio(f.output,{limit:2}),cam=camera()
 try{
  m.setListener(cam)
  const id=m.play(soundBuffer,{duration:1})
  const [pan]=f.pans()
  cam.position.set(4,1,2);m.setListener(cam)
  assert.deepEqual(pos(pan),[4,1,2])
  assert.equal(m.setSource(id,vec(8,2,3)),true)
  cam.position.set(12,0,0);m.setListener(cam)
  assert.deepEqual(pos(pan),[8,2,3],'explicit source moves remain world anchored')
  f.nodes.find(n=>n.kind==='source').onended()
  assert.equal(m.count,0);assert.equal(m.setSource(id,vec()),false)
 }finally{m.dispose()}
 assert(f.nodes.every(n=>n.links.length===0))
})

test('Studio accepted listener/world cues maintain distinct actual graph ownership across camera movement and rebase',()=>{
 const f=graph(),cue=(id,anchor)=>({id,asset:'bell',category:'signal',priority:2,gain:.5,rate:1,reference:2,cutoff:5000,loop:false,anchor,offset:0,duration:1}),
 recipe={version:1,cues:[cue('notice','listener'),cue('point','world')],emitters:[
  {id:'notice',cue:'notice',trigger:'push',target:'box-1',position:vec()},
  {id:'point',cue:'point',trigger:'push',target:'box-1',position:vec()}
 ]}
 const a=createStudioAudioScene(f.output,recipe,{blocked:(p,q)=>Math.abs(p.x-q.x)>3}),cam=camera()
 const listener=()=>({position:{...cam.position},quaternion:{x:cam.quaternion.x,y:cam.quaternion.y,z:cam.quaternion.z,w:cam.quaternion.w}})
 try{
  a.update(listener(),0)
  const fact={id:'push:1',trigger:'push',target:'box-1',position:vec(3,0,2),at:0}
  const results=a.accepted(fact)
  assert.deepEqual(results.map(r=>r.status),['played','played'])
  assert.equal(results[0].event.position,null)
  assert.deepEqual(results[1].event.position,fact.position)
  const [notice,world]=f.pans()
  cam.position.set(12,1,-2);f.ctx.currentTime=.2;a.update(listener(),.2)
  assert.deepEqual(pos(notice),[12,1,-2]);assert.deepEqual(pos(world),[3,0,2])
  assert.deepEqual(a.recipe(),recipe)
  a.translate(-8,0,0);cam.position.x-=8;a.update(listener(),.3)
  assert.deepEqual(pos(notice),[4,1,-2]);assert.deepEqual(pos(world),[-5,0,2])
  assert.deepEqual(a.accepted(fact).map(r=>r.status),['duplicate','duplicate'])
  a.reset();assert.equal(a.stats().active,0)
 }finally{a.dispose()}
})

test('Titanic actual rescue bell stays at current camera while next survivor beacon remains a world point',()=>{
 const f=graph(),m=spatialAudio(f.output,{limit:titanicSpec.budgets.voices}),sound=new Sound(),noise={duration:3},signal={duration:1.5},cam=camera(),g=new Voyage(true)
 Object.assign(sound,{space:m,cues:seaAudioCues(m,{noise,signal}),noise,signal,ctx:{suspend(){},close(){}},mix:{gain:{}},motor:{frequency:{}},filter:{frequency:{}}})
 try{
  sound.listen(g,cam)
  const target=g.target
  Object.assign(g.boat,{x:target.x,z:target.z+4.3,speed:0})
  for(let tick=0;tick<180&&!g.people;tick++)g.tick(1/60,{assist:true})
  assert.equal(g.people,1)
  sound.bell(false,g)
  const bell=f.pans().at(-1)
  assert.deepEqual(pos(bell),[0,0,0])
  cam.position.set(30,2,8);f.ctx.currentTime=.2;sound.listen(g,cam)
  assert.deepEqual(pos(bell),[30,2,8])
  const next=g.target
  assert(f.pans().some(p=>Math.hypot(...pos(p).map((x,i)=>x-[next.x,next.y??0,next.z][i]))<1e-6))
  assert.equal(g.people,1)
 }finally{sound.dispose();g.physics.dispose()}
})

test('explicit listener-to-world conversion immediately resolves occlusion without changing the world refresh cadence',()=>{
 const f=graph(),checks=[],m=spatialAudio(f.output,{limit:2,blocked(a,b){checks.push([a.x,b.x]);return b.x>3}}),cam=camera()
 try{
  m.setListener(cam)
  const id=m.play(soundBuffer,{duration:1,level:.8,cutoff:5000}),filter=f.filter()[0],gain=filter.links[0]
  assert.deepEqual(checks,[]);assert.equal(filter.frequency.value,5000);assert.equal(gain.gain.value,.8)
  assert.equal(m.setSource(id,vec(8)),true)
  assert.deepEqual(checks,[[0,8]],'conversion must resolve the new world point before rendering')
  assert.equal(filter.frequency.value,740);assert.equal(gain.gain.value,.8*.35)
  // Subsequent world movement retains the original bounded 100 ms checks.
  assert.equal(m.setSource(id,vec(1)),true)
  f.ctx.currentTime=.01;m.setListener(cam)
  assert.deepEqual(checks,[[0,8]]);assert.equal(filter.frequency.value,740)
  f.ctx.currentTime=.11;m.setListener(cam)
  assert.deepEqual(checks,[[0,8],[0,1]])
  assert.equal(filter.frequency.value,5000);assert.equal(gain.gain.value,.8)
 }finally{m.dispose()}
})
