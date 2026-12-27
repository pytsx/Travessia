import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actor,humans } from './body-rig.mjs'
import { characterWorld } from '../engine/src/character-controller.js'
import { createArticulatedBody,humanoidBody } from '../engine/src/articulation/public.js'

const dt=1/60
function path(height,solids=[]) {
  const native=()=>characterWorld({height,resolution:64,step:.25},{splitSupport:true})
  const w=native(),reference=native()
  w.sync(solids)
  reference.sync(solids)
  const {rig,parent,clips}=actor()
  const pose=humans.groundActionMotion(rig,clips,{floor:height,player:true})
  const service=createArticulatedBody({rig,recipe:humanoidBody(rig),surfaces:w.surfaces})
  const body={x:0,z:-2,y:0,vy:0,r:.28,grounded:true,yaw:Math.PI,moving:0}
  const copy={...body}
  const counts={supported:0,unbalanced:0,unsupported:0,unreachable:0,air:0}
  let contacted=0, landed=false, airborne=false, maxPlane=0, slip=0, prior=null
  for(let i=0;i<205;i++){
    const speed=i<25?0:i<82?1.2:i<119?3.6:i<150?1:0
    if(i>=150&&i<172)body.yaw=copy.yaw=body.yaw+.028
    const input={dx:0,dz:speed*dt,jump:i===99}
    w.step(body,dt,input)
    reference.step(copy,dt,input)
    parent.position.set(body.x,height(body.x,body.z)+body.support+body.y,body.z)
    parent.rotation.y=Math.PI-body.yaw
    parent.updateMatrixWorld(true)
    const frame=service.sample(()=>{
      pose(dt,body,{heading:body.yaw,grounded:body.grounded,flying:!body.grounded,walking:speed>0})
      return Object.fromEntries(['foot_l','foot_r'].map((k,j)=>[k,speed?rig.root.userData.gait.contact(j):1]))
    },{grounded:body.grounded,distance:i%2?1:66,dt})
    assert.deepEqual(body,copy)
    if(!frame){counts.air++;airborne=true;prior=null;continue}
    counts[frame.mode]++
    const planted=frame.contacts.filter(p=>p.planted)
    if(planted.length){
      contacted++
      if(airborne)landed=true
      for(const p of planted){
        maxPlane=Math.max(maxPlane,p.plane)
        const old=prior?.find(o=>o.id===p.id)
        if(old && i>=175)slip=Math.max(slip,p.sole.distanceTo(old.sole))
        assert.ok(Number.isFinite(p.bend) && Math.abs(p.signed)<.012)
      }
    }
    prior=planted
  }
  service.dispose()
  w.dispose()
  reference.dispose()
  return {counts,contacted,landed,maxPlane,slip}
}

test('same KCC path during walk/run, jump, landing, pivot, rest and LOD transitions',()=>{
  const steps=[{id:1,x:0,z:-.6,halfX:1,halfZ:.42,bottom:0,top:.14}]
  for(const result of [path(()=>0),path((x,z)=>.13*x+.09*Math.sin(3*z)),path(()=>0,steps)]){
    console.log(result)
    assert.ok(result.landed && result.contacted>60)
    assert.ok(result.counts.supported>=25)
    assert.ok(result.slip<.006)
    assert.ok(result.maxPlane<.225)
  }
})
