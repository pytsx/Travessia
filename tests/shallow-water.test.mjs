import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {terrainGrid,shallowBasin,spawnCharacter} from '@travessia/engine'
import {atmosphereDome,volume,waveTexture,shallowWaterSurface} from '@travessia/engine/graphics'
import {characterController,prepareCharacters} from '@travessia/engine/character-controller'
import {blank,makeWorld,validate,studioSpec,movementProfile,defaultBasin,simulate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {studioMotion} from '../studio/player-motion.js'
import {history} from '../studio/history.js'

await prepareCharacters()
const dt=1/60
const outdoor={...environmentDefaults,mode:'outdoor',weather:'storm'}
const base=()=>({...blank(),environment:outdoor,movementProfile:'explore'})
const doc=()=>({...base(),water:{...defaultBasin}})
const components=[[.38,.21,1.8,.015],[.54,-.3,1.34,.009]]
test('authored basin carves closed authoritative bed, one wave sampler, dry/air/support and rim limits',()=>{
 const field=terrainGrid(32,128,()=>0),before=field.heights.slice()
 const basin=shallowBasin(field,{x:0,z:2,width:8,depth:.32,current:[.4,0],components,sharpness:.12})
 assert.equal(basin.level,-.08);assert.ok(Math.abs(basin.depth(0,2)-.32)<1e-6)
 assert.equal(basin.depth(4,2),0);assert.equal(basin.depth(4.5,2),0);assert.equal(field.height(4,2),0)
 assert.equal(field.heights[0],before[0])
 const body={x:0,z:2,y:0,grounded:true}
 const depth=basin.submerged(body,1,1.23)
 assert.ok(depth>.28&&depth<.36)
 assert.ok(basin.pace(body,1,1.23)<1)
 assert.ok(basin.drift(body,1,dt,1.23).dx>0)
 for(const dry of [{...body,x:5},{...body,grounded:false},{...body,vy:2},{...body,support:.6},{...body,y:.6,support:.6}]){
   assert.equal(basin.submerged(dry,1,1.23),0)
   assert.deepEqual(basin.drift(dry,1,dt,1.23),{dx:0,dz:0})
 }
 const i=Math.round((4+32)/field.step),j=Math.round((2+32)/field.step)
 field.heights[j*129+i]=-.2
 assert.throws(()=>basin.seal(),/rim breached/)
 const deep=terrainGrid(32,128,(x,z)=>Math.hypot(x,z-2)<1?-2:0),copy=deep.heights.slice()
 assert.throws(()=>shallowBasin(deep,{x:0,z:2,width:8,depth:.3}),/too deep/)
 assert.deepEqual(deep.heights,copy)
 assert.throws(()=>shallowBasin(terrainGrid(32,128,()=>0),{x:0,z:2,width:8,depth:.55,components:[[1,0,1,.2]]}),/budget/)
})
test('native water render geometry samples exact bed and reuses the real sky, waves, reflection and disposal',()=>{
 const {field,water}=makeWorld(doc()),scene=new T.Scene(),clouds=volume(),ripples=waveTexture()
 scene.fog=new T.FogExp2(0xa1bdce,.016)
 const sky=atmosphereDome(scene,{clouds,pole:0x386fb4,horizon:0xc2e2ee,glow:0xffefc1,cloudDark:0x61789b,cloudLight:0xfff9ee,starDir:[.4,.8,-.44]})
 const surface=shallowWaterSurface(scene,water,{sky:sky.uniforms,ripples})
 const m=surface.mesh,p=m.geometry.attributes.position,d=m.geometry.attributes.depth
 assert.ok(m.material.userData.water)
 assert.equal(p.count,(water.columns+1)*(water.rows+1))
 for(let i=0;i<p.count;i++){assert.ok(Math.abs(p.getY(i)-water.level)<1e-6);assert.ok(Math.abs(d.getX(i)-water.depth(p.getX(i),p.getZ(i)))<1e-6)}
 assert.deepEqual(m.material.uniforms.spectrum.value,water.wave.coefficients())
 assert.equal(m.material.uniforms.swell,sky.uniforms.swell)
 assert.ok(m.material.uniforms.mirrorMap.value?.isTexture)
 sky.uniforms.swell.value=1.23;surface.update(.5,null,[{x:0,z:2,strength:.8}])
 assert.equal(m.material.uniforms.clock.value,.5);assert.equal(m.material.uniforms.count.value,1)
 surface.update(0,null,[]);assert.equal(m.material.uniforms.count.value,0)
 let disposed=0;m.geometry.addEventListener('dispose',()=>disposed++)
 surface.dispose();assert.equal(disposed,1);assert.equal(m.parent,null)
 sky.dispose();ripples.dispose();clouds.dispose()
 assert.equal(scene.children.length,0)
})
test('Studio history validates optional basin before edit, one resettable simulation clock',()=>{
 const legacy=base(),authored=doc(),h=history(legacy,{load:validate,validate})
 h.edit(d=>{d.water=authored.water});assert.deepEqual(h.document,authored)
 h.undo();assert.deepEqual(h.document,legacy);h.redo();assert.deepEqual(h.document,authored)
 assert.throws(()=>h.edit(d=>{d.water.depth=.8}),/Água inválida/)
 assert.deepEqual(h.document,authored)
 assert.throws(()=>validate({...authored,environment:{...outdoor,mode:'lab'}}),/Água inválida/)
 const a=makeWorld(authored),b=makeWorld(authored)
 assert.deepEqual(a.field.heights,b.field.heights);assert.deepEqual({...a.climate.state},{...b.climate.state})
 for(let i=1;i<=60;i++){a.climate.advance(i*dt);b.climate.advance(i*dt)}
 assert.deepEqual({...a.climate.state},{...b.climate.state})
 assert.ok(a.climate.state.swell>1.36)
})
function fixture(authored,position={x:0,z:2}){
 const terrain=makeWorld(authored),sim=simulate(authored,terrain,new Map()),physics=characterController(studioSpec,terrain.field,{splitSupport:false}),motion=studioMotion(movementProfile('explore'))
 const body=spawnCharacter(studioSpec,position);let time=0
 return {body,terrain,step(input={}){time+=dt;terrain.climate.advance(time);physics.sync(sim.colliders());motion.step(body,dt,input,terrain.field,physics,sim.push,terrain.water?{time,swell:terrain.climate.state.swell}:undefined);sim.step(dt)},dispose(){physics.dispose();sim.dispose()}}
}
test('native Studio capsule wades/drifts at actual fixed dt, slower than dry, wall blocks, document untouched',()=>{
 const wetDoc=doc(),snapshot=structuredClone(wetDoc),wet=fixture(wetDoc),dry=fixture(base())
 const wall=fixture({...doc(),entities:[{id:1,kind:'block',x:.95,z:2,y:0,yaw:0,scale:1,solid:true}]})
 try{
  for(let i=0;i<120;i++){wet.step();dry.step();wall.step()}
  assert.ok(wet.body.x>0&&dry.body.x===0)
  assert.ok(wall.body.x<.14,'native capsule blocks drift against wall')
  assert.ok(wet.body.x>wall.body.x+.05)
  console.log({dryCurrent:dry.body.x,wetCurrent:wet.body.x,blockedCurrent:wall.body.x})
  const west=wet.body.z,previous=dry.body.z
  for(let i=0;i<45;i++){wet.step({z:1});dry.step({z:1})}
  assert.ok(previous-dry.body.z>west-wet.body.z+.12,'actual shallows reduce forward travel')
  console.log({wetWalk:west-wet.body.z,dryWalk:previous-dry.body.z})
  assert.deepEqual(wetDoc,snapshot)
 }finally{wet.dispose();dry.dispose();wall.dispose()}
})

test('native raised platform above the basin remains a dry supporting collider',()=>{
 const elevated={...doc(),entities:[{id:1,kind:'platform',x:0,z:2,y:.65,yaw:0,scale:1,solid:true}]}
 const f=fixture(elevated,{x:0,z:2,y:.83})
 try{
  for(let i=0;i<90;i++)f.step()
  assert.ok(f.body.grounded)
  assert.ok(f.body.y>.6,'actual capsule stands above water')
  assert.equal(f.terrain.water.submerged(f.body,1,f.terrain.climate.state.swell),0)
  assert.ok(Math.abs(f.body.x)<1e-4,'no current above actual platform')
 }finally{f.dispose()}
})
