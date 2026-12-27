import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Group, MeshBasicMaterial } from 'three'
import { actor, humans, data } from './body-rig.mjs'
import { characterWorld } from '../engine/src/character-controller.js'
import { createBodySupport, humanoidBody, validateBody, quadrupedBody } from '../engine/src/articulation/public.js'
import { createQuadruped } from '../engine/src/creatures/quadruped.js'
import { createQuadrupedPresentation, extendedCreatureProfile } from '../engine/src/quadruped-presentation.js'
import { proportionHumanoid, creatureArmProportion } from '../engine/src/humanoid-proportion.js'
import { createArticulatedContacts, segmentDistanceSquared } from '../engine/src/articulated-contacts.js'
import anatomy from '../tools/creatures/fox.json' with {type:'json'}

const dt=1/60, at=b=>b.getWorldPosition(new Vector3())
const host=height=>{
  const w=characterWorld({resolution:64,step:.25,height})
  w.sync([])
  return w
}
const still=()=>({x:0,y:0,z:0,yaw:0,moving:0,grounded:true})
test('v1 authoring diagnostics include bad bone, inertia, topology, limit, mask, LOD and support',()=>{
  const {rig}=actor()
  const recipe=humanoidBody(rig)
  for(const mutate of [
    r=>r.version++,r=>r.segments[1].from='missing',r=>r.segments[2].parent=r.segments[3].id,
    r=>r.segments[3].inertia=[1,-1,1],r=>r.segments[4].joint.axis=[0,0,0],
    r=>r.segments[4].joint.torque=NaN,r=>r.segments[5].mass=0,r=>r.supports[1].point=[0,1],
    r=>r.ignore.push(['pelvis','missing']),r=>r.lod.near=100,r=>r.sockets[0].bone='unbound',
  ]) {
    const copy=structuredClone(recipe)
    mutate(copy)
    assert.throws(()=>validateBody(copy,rig),/Invalid articulated/)
  }
  assert.deepEqual(validateBody(JSON.parse(JSON.stringify(recipe)),rig),recipe)
})
test('same native pose: lateral knee and floating sole on slopes, shared reach, no root displacement',()=>{
  for(const [sx,sz] of [[0,0],[.18,.25],[-.48,0],[.42,.25],[0,-.32]]) {
    const floor=(x,z)=>x*sx+z*sz, w=host(floor)
    const {rig,clips,parent}=actor(), recipe=humanoidBody(rig)
    const motion=humans.groundActionMotion(rig,clips,{floor,player:true})
    const s=createBodySupport({rig,recipe,surfaces:w.surfaces})
    for(let i=0;i<12;i++)motion(dt,still(),{grounded:true,heading:0})
    const before=s.sample({inspect:true})
    const lengths=recipe.supports.map(({bones})=>bones.map(b=>rig.bones[b].position.length()))
    const after=s.sample()
    assert.equal(after.mode,'supported')
    if(sx===.42){
      assert.ok(before.contacts.some(p=>p.signed>.06))
      assert.ok(before.contacts.some(p=>p.plane>1))
      assert.ok(after.shift.y<-.03)
    }
    assert.ok(after.contacts.every(c=>c.planted && c.plane<.221 && c.bend>=.074 && c.bend<2.551 && c.error<.0001))
    assert.ok(Math.abs(after.contacts.reduce((sum,c)=>sum+c.weight,0)-1)<1e-8)
    assert.deepEqual(recipe.supports.map(({bones})=>bones.map(b=>rig.bones[b].position.length())),lengths)
    assert.ok(at(rig.bones.hand_r).distanceTo(after.sockets.hand_r)<1e-6)
    assert.equal(parent.position.length(),0)
    assert.equal(s.sample({locked:true}),null)
    w.dispose()
  }
})
test('four native paws redistribute, ride a deck, lose support and reacquire without a teleport',()=>{
  const floor=()=>0, w=host(floor)
  const q=createQuadruped({recipe:anatomy,floor}), rig=q.rig
  const recipe=quadrupedBody(rig,anatomy)
  const service=createBodySupport({rig,recipe,surfaces:w.surfaces})
  const apply=(opts={})=>{
    q.apply({actor:still(),dt})
    return service.sample(opts)
  }
  const deck={id:1,x:0,z:0,halfX:1,halfZ:1,bottom:.01,top:.06}
  w.sync([deck])
  const a=apply()
  assert.equal(a.contacts.filter(p=>p.planted).length,4)
  assert.ok(a.contacts.every(p=>p.weight>0))
  w.sync([{...deck,x:.025}])
  const b=apply({distance:100})
  assert.equal(b.volumes.length,0)
  assert.ok(Math.abs(b.contacts[0].point.x-a.contacts[0].point.x-.025)<1e-5)
  assert.equal(apply({grounded:false}),null)
  w.sync([])
  const c=apply()
  assert.ok(c.contacts.every(p=>p.planted && p.handle!==a.contacts[0].handle))
  assert.equal(c.mode,'supported')
  w.dispose()
  q.dispose()
})
test('long-arm native crouch, alert, turn and gallop consume real contact slots',()=>{
  const floor=(x,z)=>z*.08,w=host(floor)
  const parent=new Group(),source=proportionHumanoid(data.man,creatureArmProportion)
  const rig=humans.humanRig(parent,source)
  const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
  const clip=id=>humans.fixedClipPose(rig,data.clips[id],data.clips[id].duration*.25)
  const restCrouch={hipHeight:.36,hipForward:-.06,handX:.28,handZ:.48,footX:.19,footZ:.16,enterSeconds:.38,leaveSeconds:.24}
  // The final pose owner takes the shared #258 pass once, after support IK.
  const contacts=createArticulatedContacts({rig,mesh})
  const pose=createQuadrupedPresentation({rig,mesh,floor,selfContact:false,profile:{...extendedCreatureProfile,restCrouch},
    sampleCrouched:clip('crouch-idle'),sampleSeated:clip('sit-idle')})
  const service=createBodySupport({rig,recipe:humanoidBody(rig,{hands:true}),surfaces:w.surfaces,contacts,skinClearance:pose.skinClearance})
  const vertices=[]
  const {skinIndex,skinWeight,position}=mesh.geometry.attributes
  for(let i=0;i<position.count;i++)for(let k=0;k<4;k++){
    const name=mesh.skeleton.bones[skinIndex.array[i*4+k]].name
    if(skinWeight.array[i*4+k]>.75 && /arm|^hand/.test(name))vertices.push(i)
  }
  const point=new Vector3(),skinDepth=()=>{
    mesh.skeleton.update()
    const shapes=contacts.shapes.filter(s=>/thigh|calf/.test(s.id)).map(s=>{
      const a=at(rig.bones[s.from]), b=at(rig.bones[s.to])
      return {lo:a.clone().lerp(b,s.trim),hi:b.clone().lerp(a,s.trim),radius:s.radius}
    })
    let depth=0
    for(const i of vertices){
      mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld)
      for(const s of shapes)depth=Math.max(depth,s.radius-Math.sqrt(segmentDistanceSquared(point,point,s.lo,s.hi)))
    }
    return depth
  }
  let minSkin=Infinity,maxSkin=-Infinity,skinIn=0,skinOut=0, max=0, initial=0, residual=0, totalBefore=0, totalAfter=0
  for(const state of ['seated','alert','walk','gallop'])for(let i=0;i<12;i++) {
    parent.rotation.y=i*.025
    parent.updateMatrixWorld(true)
    const result=pose.apply({state,distance:i*.03,elapsed:i*dt,dt,speed:state==='gallop'?3:0})
    const loads=Object.fromEntries(Object.entries(result.slots).map(([k,v])=>[k,Number(v.planted)]))
    skinIn=Math.max(skinIn,skinDepth())
    const frame=service.sample({loads})
    skinOut=Math.max(skinOut,skinDepth())
    if(state==='seated'||state==='walk')assert.equal(frame.contacts.filter(c=>c.planted).length,4)
    for(const c of frame.contacts)if(c.planted){
      minSkin=Math.min(minSkin,c.skin)
      maxSkin=Math.max(maxSkin,c.skin)
    }
    if(state==='alert')assert.ok(frame.self)
    if(frame.self) {
      const {before,after}=frame.self
      initial=Math.max(initial,before.max)
      residual=Math.max(residual,after.max)
      totalBefore+=before.max
      totalAfter+=after.max
    }
    max=Math.max(max,frame.contacts.filter(c=>c.planted).length)
    assert.ok(frame.contacts.every(c=>Number.isFinite(c.error)))
    assert.equal(parent.position.length(),0)
  }
  assert.equal(max,4)
  console.log({initial,residual,totalBefore,totalAfter,skinIn,skinOut,minSkin,maxSkin})
  assert.ok(residual<.001 && skinOut<skinIn)
  assert.ok(minSkin>=0 && maxSkin<.002)
  assert.ok(totalBefore>0 && totalAfter<totalBefore)
  pose.dispose()
  w.dispose()
})
