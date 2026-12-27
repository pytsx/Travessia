import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { createArmCarry } from '../engine/src/arm-carry.js'

const dt=1/60
const passive={l:{occupancy:'free'},r:{occupancy:'ready'}}
const response={stride:-.8,move:1,sprint:0,pitch:.04,yaw:.02}

test('arm carry composes only real supplied signals, masks active hands and settles without a new clock',()=>{
  const neutral=createArmCarry(),layered=createArmCarry()
  const inputs={surface:{r:{pitch:.05,yaw:-.04}},body:{r:{pitch:-.02,yaw:.02}}}
  let a,b
  for(let i=0;i<120;i++){
    a=neutral.update(dt,response,passive)
    b=layered.update(dt,response,passive,inputs)
  }
  assert.ok(Math.abs(b.lag.r.pitch-a.lag.r.pitch-.03)<1e-8)
  assert.ok(Math.abs(b.lag.r.yaw-a.lag.r.yaw+.02)<1e-8)
  assert.deepEqual(a.lag.l,b.lag.l)
  const active={l:{occupancy:'free'},r:{...passive.r,acting:true}}
  for(let i=0;i<120;i++)b=layered.update(dt,response,active,inputs)
  assert.ok(b.r>0.99999 && Math.abs(b.lag.r.pitch)<1e-8 && Math.abs(b.lag.r.yaw)<1e-8)
  const stop={...response,stride:0,move:0,pitch:0,yaw:0}
  for(let i=0;i<120;i++)b=layered.update(dt,stop,passive)
  assert.ok(Math.abs(b.lag.r.pitch)<1e-8 && Math.abs(b.lag.r.yaw)<1e-8)
  assert.ok(Math.abs(b.r-.76)<1e-8)
  assert.deepEqual(new Array(60).fill(0).map(()=>{const d=layered.update(dt,stop,passive);return d.r.toFixed(6)}),new Array(60).fill('0.760000'))
})

test('native 1P ready-hand walks out of view between strides, returns for accepted action and never mutates world pose',async()=>{
  const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
    import * as T from 'three'
    import {actors,humanRig,bodyMesh,groundActionMotion,firstPersonViewmodel} from './engine/src/humans.js'
    import {spellPresentations} from './games/divina-comedia/src/spell-presentation.js'
    const data=await actors(),rows=[],dt=1/60
    for(const sex of ['man','woman']){
      const actor=new T.Group(),rig=humanRig(actor,data[sex])
      bodyMesh(rig.root,rig.skeleton,data[sex],{color:()=>new T.Color(0x997766)})
      const view=firstPersonViewmodel(rig,data.clips);view.resize(16/9)
      const pose=groundActionMotion(rig,data.clips,{floor:()=>0,player:true})
      const ready={magic:true,actionHands:{weapon:'r',magic:'r'},pitch:0,yaw:0}
      const vertices=[]
      view.root.traverse(m=>{
        if(!m.isSkinnedMesh||!m.visible)return
        const {index,drawRange,attributes:{skinIndex,skinWeight}}=m.geometry
        for(const idx of new Set(index.array.slice(drawRange.start,drawRange.start+drawRange.count))){
          let weight=0
          for(let j=0;j<4;j++){
            for(let b=m.skeleton.bones[skinIndex.getComponent(idx,j)];b;b=b.parent){
              if(b.name==='hand_r'){weight+=skinWeight.getComponent(idx,j);break}
            }
          }
          if(weight>.5)vertices.push([m,idx])
        }
      })
      const v=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3()
      const visible=()=>vertices.some(([m,i])=>{m.getVertexPosition(i,v);v.applyMatrix4(m.matrixWorld).project(view.camera);return Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&v.z>=-1&&v.z<=1})
      const before=()=>Object.values(rig.bones).map(b=>b.quaternion.toArray().join(',')).join(';')
      let intact=true,y=0,z=0,maxStep=0,previous=null,lengthMin=1e9,lengthMax=0
      const simulate=(speed,gesture,key)=>{
        z-=speed*dt
        const body=Object.freeze({x:0,z,y,grounded:true,moving:speed,yaw:0,travel:0})
        actor.position.set(0,y,z);actor.updateMatrixWorld(true)
        pose(dt,body,{action:key,progress:gesture.castPhase??0,walking:speed>0,grounded:true,upperOverlay:key==='cast',gesture,grip:false,presentPose:(...args)=>{const original=before();view.capture(...args);intact&&=original===before()}})
        const hand=view.bones.hand_r.getWorldPosition(a),elbow=view.bones.lowerarm_r.getWorldPosition(b)
        const length=hand.distanceTo(elbow);lengthMin=Math.min(lengthMin,length);lengthMax=Math.max(lengthMax,length)
        if(previous)maxStep=Math.max(maxStep,hand.distanceTo(previous));previous=hand.clone()
      }
      let observed=0
      for(let i=0;i<240;i++){simulate(4.75,ready,'walk');if(i>=60&&visible())observed++}
      let act=0
      for(let i=0;i<32;i++){
        simulate(4.75,{...ready,casting:true,castPhase:.05+i*.9/32,handInteraction:spellPresentations.fire},'cast')
        if(i>=8&&visible())act++
      }
      let run=0
      for(let i=0;i<240;i++){simulate(7.35,ready,'run');if(i>=60&&visible())run++}
      rows.push({sex,handCount:vertices.length,observed,run,act,intact,lengthDelta:lengthMax-lengthMin,maxStep})
      view.dispose()
    }
    export {rows}
  `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
  const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
  for(const row of rows){
    assert.ok(row.handCount>500,JSON.stringify(row))
    assert.ok(row.observed>45&&row.observed<150,JSON.stringify(row))
    assert.ok(row.run<120,JSON.stringify(row))
    assert.ok(row.act>=19,JSON.stringify(row))
    assert.ok(row.intact&&row.lengthDelta<1e-4&&row.maxStep<.135,JSON.stringify(row))
  }
})
