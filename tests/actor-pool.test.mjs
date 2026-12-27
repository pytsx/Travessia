import assert from 'node:assert/strict'
import test from 'node:test'
import { ActorPool, actorPoseInterval, retainedPresentationResources, releasePresentationResources } from '../engine/src/actor-pool.js'
import * as T from 'three'

test('actor registry stable id, explicit prepare/rebind/release and bounded reuse at 20/100/500',()=>{
  for(const n of [20,100,500]){
    const disposed=new Set(),p=new ActorPool({identity:a=>a.id,archetype:a=>a.kind,bind:(s,a)=>{s.pose=a.pose},detach:s=>{s.attached=false}})
    const ids=Array.from({length:n},(_,id)=>({id,kind:id%2?'woman':'man',pose:0}))
    for(const a of ids)p.reserve(a,()=>({attached:false}))
    assert.equal([...p.prewarmCandidates()].length,2)
    assert.throws(()=>p.acquire({id:-1,kind:'missing'}),/Unreserved actor/)
    const slots=ids.map(a=>p.acquire(a));assert.equal(new Set(slots).size,n);assert.equal([...p.prewarmCandidates()].length,0)
    for(let cycle=0;cycle<10;cycle++){
      for(const [i,a] of ids.entries()){
        const s=p.acquire({...a,pose:cycle+1});assert.equal(s,slots[i]);assert.equal(s.pose,cycle+1);s.attached=true
      }
      for(const s of slots){assert.equal(p.release(s),true);assert.equal(p.release(s),false);assert.equal(s.attached,false)}
      for(const [i,a] of ids.entries())assert.equal(p.acquire({...a,pose:cycle}),slots[i])
    }
    assert.equal(p.stats().creates,n)
    assert.equal(p.stats().acquisitions,n*11)
    assert.equal(p.stats().reuses,n*10)
    assert.throws(()=>p.rebind(slots[0],{id:ids[1].id,kind:'man'}),/Duplicate/)
    assert.throws(()=>p.rebind(slots[0],{id:1234,kind:'woman'}),/Incompatible/)
    for(const s of slots){if(p.retire(s))disposed.add(s);assert.equal(p.retire(s),false)}
    assert.deepEqual([p.stats().capacity,p.stats().active,p.stats().retires,p.free.size], [0,0,n,0]);assert.equal(disposed.size,n)
  }
})

test('pose tiers preserve near, idle, active and dialogue priority',()=>{
  assert.equal(actorPoseInterval(225,true),0)
  assert.equal(actorPoseInterval(226,true),.08)
  assert.equal(actorPoseInterval(226,false),.055)
  assert.equal(actorPoseInterval(901,true),.2)
  assert.equal(actorPoseInterval(901,false),.125)
  assert.equal(actorPoseInterval(901,true,true),0)
  assert.equal(actorPoseInterval(901,true,false,[{until:Infinity,idle:.4,active:.3}]),.4)
})

test('retention across detached rigs preserves shared geometry/material and disposes owned resources once',()=>{
  const root=new T.Group(),detached=new T.Group()
  const geometry=new T.BoxGeometry(),material=new T.MeshBasicMaterial()
  const tex=new T.Texture();material.map=tex
  root.add(new T.Mesh(geometry,material));detached.add(new T.Mesh(geometry,material))
  const fresh=new T.BoxGeometry();let n=0
  for(const x of [geometry,material,tex,fresh])x.addEventListener('dispose',()=>n++)
  const retained=retainedPresentationResources([detached])
  const released=releasePresentationResources([geometry,material,tex,fresh,fresh],retained)
  releasePresentationResources([fresh],retained,released)
  assert.equal(n,1)
  releasePresentationResources([geometry,material,tex],new Set(),released)
  assert.equal(n,4)
})

test('reissued ground motion clears previous actor gaze/action on actual male and female rigs',async()=>{
  const {build}=await import('esbuild')
  const {outputFiles:[o]}=await build({
    stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three'
      import {actors,humanRig,groundActionMotion} from './engine/src/humans.js'
      const data=await actors(),body={x:0,z:0,y:0,moving:0,grounded:true,yaw:0},result=[]
      for(const type of ['man','woman']){
        const a=humanRig(new T.Group(),data[type]),b=humanRig(new T.Group(),data[type])
        const x=groundActionMotion(a,data.clips,{floor:()=>0}),y=groundActionMotion(b,data.clips,{floor:()=>0})
        for(let i=0;i<40;i++)x(1/60,body,{action:'attack',progress:.8,gaze:{yaw:1.2,pitch:.6}})
        x.reset(2);y.reset(2)
        for(let i=0;i<5;i++){
          x(1/60,body,{gaze:{yaw:0,pitch:0}});y(1/60,body,{gaze:{yaw:0,pitch:0}})
          result.push(Math.max(...Object.keys(a.bones).map(k=>a.bones[k].quaternion.clone().normalize().angleTo(b.bones[k].quaternion.clone().normalize()))))
        }
      }
      export {result}
    `},bundle:true,write:false,platform:'node',format:'esm',loader:{'.gz':'binary','.webp':'empty'}
  })
  const {result}=await import('data:text/javascript;base64,'+Buffer.from(o.contents).toString('base64'))
  assert.ok(result.every(n=>n<.002),JSON.stringify(result))
})
