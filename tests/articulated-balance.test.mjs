import test from 'node:test'
import assert from 'node:assert/strict'
import { Quaternion, Vector3, MeshBasicMaterial } from 'three'
import { loadedPatch, momentum, supportDemand } from '../engine/src/articulation/centroidal.js'
import { humanoidBody, createArticulatedContacts } from '@travessia/engine/articulated-body'
import { createBodyActions, bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { actor, humans, data } from './body-rig.mjs'
import { previewHost } from '../studio/body-preview.js'
import { compileNpc, npcDocument, driveNpc, fitNpcProfile } from '../studio/body-npc.js'

const V=(...args)=>new Vector3(...args),dt=1/60
await prepareCharacters()

test('centroidal momentum includes orbital and rotated principal spin, independent of origin',()=>{
  for(const offset of [0,51]){
    const parts=[1,-1].map(s=>({body:{
      worldCom:()=>V(offset+s,1,0),linvel:()=>V(3,s,0),mass:()=>2,
      angvel:()=>V(2,0,0),rotation:()=>new Quaternion(),
      principalInertia:()=>V(1,3,5),principalInertiaLocalFrame:()=>new Quaternion().setFromAxisAngle(V(0,0,1),Math.PI/2),
    }}))
    const state=momentum(parts,V(offset,1,0),V(3,0,0),10)
    assert.ok(state.angular.distanceTo(V(12,0,4))<1e-10)
    assert.equal(state.kinetic,32)
    assert.equal(state.potential,40)
    assert.deepEqual(state.linear.toArray(),[12,0,0])
  }
})

test('only a geometric normal impulse at contact can carry load, even on a flipped manifold',()=>{
  const out=[]
  const p={role:'palm',s:{id:'tip'},body:{velocityAtPoint:()=>V(1,2,0)},
    collider:{rotation:()=>new Quaternion(),translation:()=>V(2,1,0)}}
  loadedPatch(out,p,{numSolverContacts:()=>1,solverContactFriction:()=>.25,
    numContacts:()=>3,contactDist:i=>[0,.003,.001][i],contactImpulse:i=>[0,10,2][i],
    localContactPoint2:i=>V(i,0,0)},true,V(0,1,0),dt)
  assert.equal(out.length,1)
  assert.equal(out[0].normalN,120)
  assert.equal(out[0].slip,1)
  assert.deepEqual(out[0].point.toArray(),[4,1,0])
})

test('separate noncoplanar loads, Coulomb cones and a shared chain moment budget',()=>{
  const center=V(0,1,0),omega=V(0,0,1)
  const parts=[{s:{id:'tip',joint:{torque:3}},joint:{},axis:V(0,0,1),local:V(),
    body:{rotation:()=>new Quaternion(),translation:()=>V(-1,1,0)},parent:{body:{rotation:()=>new Quaternion()}}}]
  const a={role:'palm',id:'tip',point:V(.25,.4,0),normal:V(0,1,0),normalN:200,mu:.15}
  const b={...a,point:V(-.25,0,0),normal:V(.6,.8,0),mu:.35}
  const r=supportDemand(parts,[a,b],center,V(2,0,0),omega,70,9.81,1,1)
  assert.ok(Math.abs(r.pressure.y-.4*200/360)<1e-8)
  assert.ok(r.scale>0&&r.scale<1)
  let moment=0
  for(const p of [a,b]){
    const n=p.request.dot(p.normal)
    assert.ok(n>=0)
    assert.ok(p.request.clone().projectOnPlane(p.normal).length()<=n*p.mu+1e-6)
    moment+=p.point.clone().sub(V(-1,1,0)).cross(p.request).z
  }
  assert.ok(Math.abs(moment)<=3.000001)
  assert.equal(supportDemand(parts,[],center,V(),omega,70,9.81,1,1).pressure,null)
})

function exercise({angle=0,force=48,terrain='flat',pull=false,shoeGrip,enabled=true,ticks=180,commands},inspect){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{terrain,action:'free'})
  doc.commands=commands??(pull?[]:[{tick:40,move:0,turn:0,angle,force}])
  if(enabled)doc.preventive=true
  if(shoeGrip!=null)for(const segment of doc.articulation.segments)segment.friction=shoeGrip
  assert.throws(()=>compileNpc({...doc,preventive:'true'}))
  const spec=compileNpc(JSON.parse(JSON.stringify(doc)))
  const sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {model,apply}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve})}})
  const observer=createArticulatedContacts({rig,mesh})
  let fell=false,start,high=0,air=false
  try{
    for(let t=0;t<ticks;t++){
      if(pull&&t===40){
        const part=model.frame.volumes.find(v=>v.id==='upperarm_l')
        start=part.a.clone().lerp(part.b,.5)
        const grab={segment:part.id,point:start,target:start,limit:160}
        assert.throws(()=>model.pull({...grab,limit:301}))
        assert.equal(sim.physics.articulatedCount,0)
        assert.ok(model.pull(grab))
      }
      if(pull&&t>=40&&t<64)model.pull({segment:'upperarm_l',limit:160,target:start.clone().addScaledVector(V(1,0,0),(t-39)/24)})
      if(pull&&t===64)model.pull(null)
      sim.advance(dt,apply)
      const f=model.frame
      if(f.state==='falling')fell=true
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      if(t>40&&model.state.correction?.id&&!f.contacts.some(c=>c.planted&&c.id===model.state.correction.id))air=true
      if(t>=40&&!model.dynamic)for(const {a,b,depth} of observer.measure().contacts)
        if([a,b].every(id=>/^(thigh|calf)_/.test(id)))assert.ok(depth<.00001,'leg contact at '+t)
      if(pull){
        high=Math.max(high,f.balance?.pullN??0)
        if(t>=64)assert.equal(f.balance?.pullN??0,0)
      }
      inspect?.(f,t)
    }
    if(pull)assert.ok(high>159&&high<160.0001)
    assert.equal(model.state.impacts,pull?0:1)
    return {fell,air,...model.state}
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedJoints+sim.physics.articulatedCount,0)
    sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}

test('opt-in catch uses a released and replanted foot and spends a single impulse',()=>{
  const base=exercise({enabled:false},f=>assert.equal(f.balance,undefined))
  assert.ok(base.fell)
  for(const angle of [0,90,180,-45]){
    const b=exercise({angle})
    assert.equal(b.owner,'kcc')
    assert.ok(!b.fell&&b.air&&b.correction.landed)
    assert.equal(b.returns,0)
  }
  assert.ok(exercise({force:95}).fell)
})

test('the cursor cannot duplicate an impact or drag the released chain through its partner',()=>{
  const result=exercise({pull:true})
  assert.equal(result.returns,1)
  assert.equal(result.owner,'kcc')
  assert.equal(result.fell,false)
})

test('recovery at a stair edge needs two loaded feet before extension and real host adoption',()=>{
  let last,extension
  const commands=[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0},{tick:97,move:0,turn:0,force:48,angle:0}]
  const result=exercise({terrain:'steps',ticks:800,commands},(f,t)=>{
    if(!extension&&f.control?.stage==='extend'){
      extension=t
      assert.equal(new Set(last.balance.patches.filter(c=>c.role==='sole'&&c.normal.y>.55).map(p=>p.id)).size,2)
    }
    last=f
  })
  assert.ok(extension&&result.fell)
  assert.equal(result.returns,1)
  assert.equal(result.owner,'kcc')
})

test('low grip rejects a nominal catch and never invents lateral contact forces',()=>{
  let peak=0
  const result=exercise({shoeGrip:.15},f=>{
    for(const c of f.balance?.patches??[])if(c.role==='sole'){
      peak=Math.max(peak,c.mu)
      assert.ok(c.ns>0&&c.signed<=.002)
      assert.ok(c.request.clone().projectOnPlane(c.normal).length()<=c.mu*c.request.dot(c.normal)+1e-6)
    }
  })
  assert.ok(result.fell)
  assert.equal(result.correction,null)
  assert.ok(Math.abs(peak-.4)<1e-6) // 0.15 shoe, 0.65 heightfield, Rapier Average
})
