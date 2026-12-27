import test from 'node:test'
import assert from 'node:assert/strict'
import {Voyage} from '../src/voyage.js'
import {Sound,seaAudioCues} from '../src/sound.js'
function fixture(){
 const voices=new Map(),calls=[],stopped=[];let serial=0
 const m={get count(){return voices.size},play(asset,options){const id=++serial;voices.set(id,{asset,...options});calls.push({id,asset,options});return id},has:id=>voices.has(id),
  stop(id){voices.delete(id);stopped.push(id)},setSource(id,position){const v=voices.get(id);if(!v)return false;v.position={...position};return true},
  setGain(id,level){voices.get(id).level=level;return true},mute(value){if(value)voices.clear()},setListener(){},dispose(){voices.clear()}}
 const sound=new Sound(),noise={duration:3},signal={duration:1.5}
 Object.assign(sound,{space:m,cues:seaAudioCues(m,{noise,signal}),noise,signal,ctx:{suspend(){},close(){}},mix:{gain:{}},motor:{frequency:{}},filter:{frequency:{}}})
 return {sound,m,voices,calls,stopped,noise,signal,cam:{position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:0,w:1}}}
}
test('actual Titanic splash, target beacon and accepted rescue bell keep original buffers/options exactly once',()=>{
 const f=fixture(),g=new Voyage(true),{sound,calls,cam,noise,signal}=f
 try{
  sound.listen(g,cam);sound.listen(g,cam)
  assert.equal(calls.length,2)
  assert.equal(calls[0].asset,noise);assert.deepEqual({...calls[0].options,position:undefined},{loop:true,cutoff:550,level:.42,position:undefined})
  assert.equal(calls[1].asset,signal);assert.equal(calls[1].options.reference,16)
  g.time+=.1;g.splash(g.boat.x,g.boat.z,1)
  sound.listen(g,cam);sound.listen(g,cam)
  assert.equal(calls.length,3)
  assert.equal(calls[2].asset,noise)
  assert.deepEqual({...calls[2].options,position:undefined},{level:.26,cutoff:2400,duration:.17,position:undefined})
  const target=g.target
  Object.assign(g.boat,{x:target.x,z:target.z+4.3,speed:0})
  let rescued=false
  for(let i=0;i<180&&!rescued;i++){
   const before=g.people;g.tick(1/60,{assist:true})
   if(g.people!==before){rescued=true;sound.bell(false,g);sound.bell(false,g)}
  }
  assert.equal(g.people,1);assert.ok(rescued)
  assert.equal(calls.length,4);assert.equal(calls[3].asset,signal)
  assert.deepEqual(calls[3].options,{rate:1,duration:1.5,level:1})
  sound.listen(g,cam) // newly selected beacon; old emitter retired
  assert.ok(f.stopped.includes(calls[1].id))
  assert.ok(sound.cues.stats().duplicate>=1)
 }finally{sound.dispose();g.physics.dispose()}
})
test('mute consumes past splash/thunder; resume restores current loop and beacon; reset/dispose clears scope',()=>{
 const f=fixture(),g=new Voyage(true),g2=new Voyage(true),{sound,calls,cam}=f
 try{
  sound.listen(g,cam)
  sound.muted=true;sound.update(0,0)
  g.time=.2;g.splash(1,2,1);g.climate.state.thunder=.8
  sound.observe(g);assert.equal(f.m.count,0)
  const old=calls.length
  sound.muted=false;sound.update(g.time,0);sound.listen(g,cam)
  assert.equal(calls.length,old+2)
  assert.equal(sound.splash,.2)
  assert.equal(sound.rolling,true)
  sound.suspend();g.time=.3;g.splash(2,3,1);sound.observe(g)
  assert.equal(calls.length,old+2)
  sound.cues.suspend(false);sound.listen(g,cam);assert.equal(calls.length,old+2)
  sound.suspend(g2);assert.equal(sound.world,g2);assert.equal(f.m.count,0) // old voices never resume in new world
  sound.cues.suspend(false);sound.listen(g2,cam);assert.equal(f.m.count,2)
  sound.dispose();assert.equal(f.m.count,0)
 }finally{g.physics.dispose();g2.physics.dispose()}
})
