import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {MeshBasicMaterial} from 'three'
import {actor,data,humans} from './body-rig.mjs'
import {calibrateFluidMesh} from './calibrate-fluid-mesh.mjs'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {characterWorld} from '../engine/src/character-controller.js'
import {createArticulatedContacts,createIntentBody} from '../engine/src/articulation/public.js'
const recipe=JSON.parse(readFileSync(new URL('./fixtures/impact-stance.json',import.meta.url),'utf8')).recipe,dt=1/60
const field={step:1,resolution:32,height:()=>0}
function take(create,opts){
 const {rig,parent,clips}=actor(),source=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
 const contacts=createArticulatedContacts({rig,mesh}),cal=calibrateFluidMesh({source,rig,recipe,cell:.005}),profile={version:1,scale:1,segments:Object.fromEntries(recipe.segments.map(s=>[s.id,{displacedVolume:cal.volume[s.id],dragCoefficient:0}]))}
 const physics=rigidWorld(field,{contactHz:120,bodyLimit:24,jointLimit:23,...(opts?{articulatedFluid:{sample:()=>null}}:{})})
 const character=characterWorld(field,{splitSupport:true});character.sync([])
 let probes=0,moves=0,places=0
 const nativeStep=character.step,nativeProbe=character.probeAdoption
 character.step=(...args)=>{moves++;return nativeStep(...args)}
 character.probeAdoption=(...args)=>{probes++;return nativeProbe(...args)}
 const body={x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
 const pose=humans.groundActionMotion(rig,clips,{floor:field.height})
 const model=create({id:1,rig,recipe,contacts,physics,character,body,...(opts?{fluidProfile:profile,aquaticRecovery:true}:{}),
  place:b=>{places++;parent.position.set(b.x,b.y+(b.support??0),b.z)}})
 const sample=(b,dt)=>pose(dt,b,{walking:b.moving>.025})
 try{
  const rows=[]
  for(let i=0;i<600;i++){
   model.step({recover:true,z:i>450?.5:0,...(i>=36?{impact:{serial:1,segment:'pelvis',impulse:{x:0,y:0,z:100}}}:{})},sample)
   physics.step(undefined,{time:i*dt,swell:1})
   const f=model.frame
   rows.push({state:{...model.state,velocity:{...model.state.velocity}},actor:{...body},center:f?.center?.toArray(),velocity:f?.velocity?.toArray(),spin:f?.spin,tilt:f?.tilt,gap:f?.gap,margin:f?.margin,reactions:f?.reactions,contacts:f?.contacts?.map(c=>({id:c.id,signed:c.signed,point:c.point?.toArray()})),joints:physics.articulatedJoints,returns:model.state.returns,probes,moves,places})
  }
  assert.equal(model.state.returns,1);assert.equal(probes,1)
  return rows
 }finally{model.dispose();physics.dispose();character.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
}
test('dry default and dry opted-in exact 600 fixed ticks with shore edge wiring',()=>{
 const base=take(createIntentBody,false),next=take(createIntentBody,true)
 assert.deepEqual(next,base)
 console.log('exact 600/600 native state/contacts/actors/authority, default and opt-in dry')
})
