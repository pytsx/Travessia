import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blank,validate,makeWorld,simulate,studioSpec,worldExtent} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {history} from '../studio/history.js'
import {constructionPlan} from '../studio/authoring/construction.js'
import {territory} from '@travessia/engine/living-environment'
import {genesisRecipe} from '@travessia/engine/world-genesis'
import {characterController} from '../engine/src/character-controller.js'
import {spawnCharacter} from '../engine/src/game.js'

const house=JSON.parse(readFileSync(new URL('../tools/architecture/recipes/casa.json',import.meta.url)))
const json=x=>JSON.parse(JSON.stringify(x))
const near=(a,b,e=1e-5)=>assert(Math.abs(a-b)<e,JSON.stringify({a,b,e}))
const stroke=kind=>({kind,points:[[16,12]],radius:10,strength:1,softness:.4,erase:false})
function doc(erosion,age=100000){
 return {...blank(),relief:'flat',building:{recipe:json(house),materials:{}},
  // Existing native platform footing; no bespoke terrain or building mesh.
  entities:[{kind:'platform',x:10,z:0,y:0,id:1,scale:2,solid:true,yaw:0}],
  environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},
  ecology:{...territory(42),genesis:genesisRecipe({...genesisRecipe(),erosion,age}),
    biome:'humid',strokes:[stroke('raise'),stroke('forest')]}}
}
function compare(a,b){
 let changed=0,protectedCount=0,max=0,peak
 for(let x=-28;x<=28;x+=.5)for(let z=-28;z<=28;z+=.5){
  const A=a.field.height(x,z),B=b.field.height(x,z),delta=Math.abs(A-B)
  assert.equal(a.field.ecology.protectedAt(x,z),b.field.ecology.protectedAt(x,z))
  if(b.field.ecology.protectedAt(x,z)){protectedCount++;assert.equal(A,B,'protected native surface changed')}
  else if(delta>1e-4){changed++;if(delta>max){max=delta;peak=[x,z]}}
 }
 assert(protectedCount>300&&changed>1000&&max>.01)
 return {protected:protectedCount,changed,max,peak}
}
function physical(d,t,peak){
 const plan=constructionPlan(d,worldExtent(d)),sim=simulate(d,t),kcc=characterController(studioSpec,t.field,{splitSupport:false})
 try{
  assert.equal(plan.colliders.length,110)
  const colliders=sim.colliders()
  assert.equal(colliders.length,111)
  // Registered native ground is the same edited field, not the visual terrain.
  kcc.sync([])
  const [px,pz]=peak,actual=t.field.height(px,pz)
  const native=kcc.surfaces.sample({x:px,y:actual+.5,z:pz},1,.5)
  assert(native);near(native.point.y,actual,.002)
  const base=plan.colliders.filter(c=>c.element==='base')
  assert.equal(base.length,7)
  for(const slab of base)for(let x=slab.x-slab.halfX;x<=slab.x+slab.halfX;x+=.25)for(let z=slab.z-slab.halfZ;z<=slab.z+slab.halfZ;z+=.25){
   assert.equal(t.field.height(x,z),slab.bottom,'physical foundation must touch native ground')
   assert(t.field.ecology.protectedAt(x,z),'whole structural footprint reserved')
  }
  assert(t.field.ecology.points.every(p=>!t.field.ecology.protectedAt(p.x,p.z)),'no regenerated collider inside reserved footprint')
  // Same live collider source as Studio Play. Nearby procedural nature is
  // not removed from the test; actual structural path must remain usable.
  const sync=(x,z)=>kcc.sync(colliders.concat(t.field.ecology.colliders(x,z)))
  sync(10,0)
  const platform=colliders.find(c=>c.id===1),foundation=t.foundations.get(1)
  assert(platform&&foundation)
  assert.equal(platform.bottom,-.08);assert.equal(platform.top,.36)
  for(const x of [8.1,10,11.9])for(const z of [-1.9,0,1.9]){
   assert.equal(t.field.height(x,z),foundation.level)
   const hit=kcc.surfaces.sample({x,y:1,z},2,1);assert(hit)
   near(hit.point.y,platform.top,.002)
  }
  // Native capsule actually climbs the existing house's two stairs.
  const body={...spawnCharacter(studioSpec,{x:1.41,z:4.65,y:t.field.height(1.41,4.65),yaw:0}),grounded:true},stairs=[]
  for(let i=0;i<60;i++){
   sync(body.x,body.z);kcc.step(body,1/60,{dx:0,dz:-.04})
   if(i%10===9)stairs.push([body.x,body.y,body.z,body.grounded])
  }
  assert(body.grounded&&body.z<2.5);near(body.y,.36,.001)
  assert(stairs.every(p=>p[3]))
  const inside={...spawnCharacter(studioSpec,{x:0,z:0,y:.36,yaw:0}),grounded:true}
  for(let i=0;i<90;i++){sync(inside.x,inside.z);kcc.step(inside,1/60,{dx:0,dz:-.05})}
  assert(inside.grounded&&inside.z<-1&&inside.z>-1.8)
  near(inside.y,.36,.001)
  assert.equal(sim.clearSegment({x:0,y:1,z:0},{x:0,y:1,z:-4}),false,'actual structural wall blocks')
  return {foundation,platform,colliders,stairs,inside:{x:inside.x,y:inside.y,z:inside.z,grounded:inside.grounded},ground:native.point.y}
 }finally{kcc.dispose();sim.dispose()}
}
test('actual modular house and native footing remain supported under historical erosion, edited age and JSON reopen',()=>{
 const A=validate(doc(0)),B=validate(doc(1)),a=makeWorld(A),b=makeWorld(B)
 assert.deepEqual(A.ecology.genesis,{...B.ecology.genesis,erosion:0})
 assert.deepEqual(a.field.ecology.climate.recipe,b.field.ecology.climate.recipe)
 const initial=compare(a,b)
 const before=physical(A,a,initial.peak),after=physical(B,b,initial.peak)
 for(const key of ['foundation','platform','colliders','stairs','inside'])assert.deepEqual(before[key],after[key],key)
 assert(Math.abs(before.ground-after.ground)>.01)
 // Real document authoring edit of the existing public Genesis age input.
 const edits=history(B,{load:validate,validate})
 edits.edit(d=>{d.ecology.genesis=genesisRecipe({...d.ecology.genesis,age:120000})})
 const edited=json(edits.document)
 edits.undo();assert.deepEqual(edits.document,B)
 edits.redo();assert.deepEqual(edits.document,edited)
 const c=makeWorld(edited),changed=compare(b,c)
 const updated=physical(edited,c,changed.peak)
 for(const key of ['foundation','platform','colliders','stairs','inside'])assert.deepEqual(after[key],updated[key],key)
 // Live weather evolution may not re-form mature ground.
 const heights=c.field.heights.slice();c.field.ecology.advanceDays(2,'rain')
 assert.deepEqual(c.field.heights,heights)
 const cp=c.field.ecology.checkpoint(),reopened=makeWorld(validate(json(edited)),json(cp))
 assert.deepEqual(reopened.field.heights,c.field.heights)
 assert.deepEqual(reopened.field.ecology.checkpoint(),cp)
 assert.deepEqual(reopened.field.ecology.points,c.field.ecology.points)
 assert.deepEqual(reopened.foundations,c.foundations)
 const resumed=physical(json(edited),reopened,changed.peak)
 assert.deepEqual(resumed,updated)
 assert.throws(()=>makeWorld(edited,b.field.ecology.checkpoint()),/incompatível/i,'foreign age checkpoint must reject')
 console.log('GE54_EROSION_BUILD_NATIVE',JSON.stringify({initial,changed,houseParts:110,platform:after.platform,foundation:after.foundation,stairs:after.stairs,inside:after.inside,nativeExterior:[before.ground,after.ground],reopenExact:true}))
})
