import test from 'node:test'
import assert from 'node:assert/strict'
import {generateWorld,generateWorldSteps} from '../engine/src/world.js'
import {finishSteps} from '../engine/src/preparation.js'
import {characterController} from '@travessia/engine/character-controller'
import {spawnCharacter} from '@travessia/engine'
import {studioSpec} from '../studio/world.js'
import selva from './fixtures/selva-terrain-profile-v1.json' with {type:'json'}

const recipe=()=>({generator:'terrain',seed:234890,size:[48,48],resolution:96,margin:4,biome:'neutral',hour:10,weather:'clear',
 relief:[{amplitude:.35,frequency:.06}],paths:[{from:[-6,-6],to:[6,6],width:1}],
 structures:[{asset:'rock',x:10,z:10,radius:1}],vegetation:{asset:'oak',count:512}})
const json=x=>JSON.parse(JSON.stringify(x))
function physicsPath(field){
 const kcc=characterController(studioSpec,field,{extent:field.bounds.x+field.spec.margin,splitSupport:false})
 const p=spawnCharacter(studioSpec,{x:0,z:-6})
 const path=[]
 try{
  for(let i=0;i<250;i++){kcc.step(p,1/60,{dx:0,dz:.04});path.push([p.x,p.y,p.z,p.grounded,field.height(p.x,p.z)])}
  assert.ok(p.grounded);return path
 }finally{kcc.dispose()}
}
test('sliced terrain recipe is admitted once: edits to caller do not splice relief, structure or vegetation into one generation',()=>{
 const caller=recipe(),source=json(caller),savedBefore=JSON.stringify(source)
 const reference=generateWorld(source),task=generateWorldSteps(caller)
 assert.equal(task.next().done,false)
 caller.relief[0].amplitude=2.5
 caller.size[0]=60
 caller.structures[0].x=12
 caller.paths[0].width=4
 caller.vegetation.count=600
 const changed=json(caller),result=finishSteps(task)
 const reopened=generateWorld(JSON.parse(savedBefore))
 const count=result.heights.reduce((n,v,k)=>n+(v!==reference.heights[k]),0)
 console.log('hybrid field differing native vertices',count)
 assert.equal(count,0,'admitted height vertices remain identical')
 assert.deepEqual(result.spec,source)
 assert.deepEqual(result.structures,reopened.structures)
 assert.deepEqual(result.vegetation,reopened.vegetation)
 assert.deepEqual(result.paths,reopened.paths)
 assert.deepEqual(physicsPath(result),physicsPath(reopened))
 assert.ok(generateWorld(changed).heights.some((v,k)=>v!==reference.heights[k]),'intentional new generation uses new recipe')
 caller.relief[0].amplitude=3
 assert.deepEqual(result.spec,source,'finished field remains detached from the authoring input')
})
test('native Selva valley and water share the same admitted spatial recipe through preparation and re-open',()=>{
 const {version,...spec}=selva,caller={generator:'terrain',...json(spec)},source=json(caller)
 const reference=generateWorld(source),task=generateWorldSteps(caller)
 assert.equal(task.next().done,false)
 caller.size[0]+=16
 caller.valley.amplitude+=5
 caller.water.current[0]=.9
 caller.water.components[0][3]=.12
 const result=finishSteps(task),reopened=generateWorld(json(source))
 assert.equal(result.heights.reduce((n,v,k)=>n+(v!==reference.heights[k]),0),0,'valley samples identical')
 assert.deepEqual(result.spec,source)
 assert.deepEqual(result.current,reopened.current)
 assert.deepEqual(result.swell.coefficients(),reopened.swell.coefficients())
 for(const x of [-40,-10,0,10,40])for(const z of [-42,-8,17,42]){
  for(const key of ['bed','height','surface'])assert.equal(result[key](x,z),reopened[key](x,z))
 }
 assert.equal(result.crossing,reopened.crossing)
})
test('existing host terrain sampler and preparation callbacks are still used as live authority ports',()=>{
 const caller=recipe(),calls=[]
 const result=finishSteps(generateWorldSteps(caller,{sample:(x,z)=>.01*x+.01*z,
  *prepareField(field){calls.push(field.height(0,0));yield;calls.push(field.height(4,0))}}))
 assert.equal(calls.length,2);assert.ok(Math.abs(calls[1]-.04)<1e-7)
 assert.equal(result.height(0,0),0);assert.ok(Math.abs(result.height(4,0)-.04)<1e-7)
 const scene=generateWorld({...caller,generator:'scene'},{height:(x,z)=>x+z})
 assert.equal(scene.height(2,3),5)
})
