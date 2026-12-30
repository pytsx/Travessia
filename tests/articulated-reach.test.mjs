import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial} from 'three'
import {actor,humans,data} from './body-rig.mjs'
import {rigidWorld} from '@travessia/engine/rigid-bodies'
import {humanoidBody,prepareHumanoidIntentProfile,createArticulatedContacts} from '@travessia/engine/articulated-body'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {bodyClips,createBodyActions} from '@travessia/engine/body-actions'
import {fitNpcProfile,npcDocument,compileNpc,driveNpc} from '../studio/body-npc.js'
import {previewHost} from '../studio/body-preview.js'
import {observer} from '../tools/body-campaign/observer.mjs'

await prepareCharacters()

function shoot(enabled,{angle=-45,force=48,walking=false,slope=false,site='pelvis'}={}){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain:slope?'slope':'flat',recover:true})
  if(enabled!==undefined)doc.npc.adaptiveReach=enabled
  doc.commands=[...(walking?[{tick:1,move:1,turn:0,speed:1.55}]:[]),{tick:40,force,angle,site,move:0,turn:0}]
  const spec=compileNpc(JSON.parse(JSON.stringify(doc))),sim=previewHost(spec,{slopeDegrees:19.615133305549055})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const rows=[],attach=sim.physics.attachBody
  sim.physics.attachBody=o=>attach({...o,observeBody:observer(row=>rows.push(row))})
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,time,resolve,dt){pose(dt,b,spec.recipe,time,{resolve})}})
  try{
    for(let t=0;t<1000&&!model.state.returns;t++){
      const n=rows.length
      sim.advance(1/60,apply)
      assert.ok(rows.length<=n+1)
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
    }
    assert.equal(model.state.impacts,1)
    assert.equal(model.state.returns,1)
    const impulses=rows.flatMap(r=>r.impulses)
    assert.equal(impulses.filter(e=>e.origin==='impact').length,1)
    for(const r of rows)if(r.active){
      assert.equal(r.stage,'protect')
      assert.ok(r.axes.some(m=>m.share>0))
      for(const m of r.axes)if(m.share>0)assert.equal(m.role,'shoulder')
    }
    return {legMm:Math.max(...rows.map(r=>r.legMm)),count:rows.filter(r=>r.active).length,ticks:rows.length,
      anchor:Math.max(...rows.map(r=>r.gap)),depth:Math.max(...rows.map(r=>r.pen)),
      assist:impulses.reduce((a,r)=>a+Math.hypot(...r.direct),0)}
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedCount,0)
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}

test('paired oblique protection drives shoulders only before support and lowers accumulated assistance',()=>{
  const a=shoot(),b=shoot(true)
  assert.equal(a.count,0)
  assert.ok(b.count>0&&b.anchor<a.anchor&&b.assist<a.assist&&b.depth<=a.depth)
})

test('a forward shoulder blow and a reversed uphill stride retain the established physical response',()=>{
  for(const input of [{angle:0,walking:true,site:'shoulder_r'},{angle:-150,force:110.56,walking:true,slope:true}])
    assert.deepEqual(shoot(true,input),shoot(false,input))
})

test('excessive blow, missing ground, vertical wall and low grip cannot synthesize a supporting hand or a handoff',()=>{
  for(const floor of ['void','wall','slick']){
    const {rig,clips,parent}=actor(),s=data.man
    const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
    const contacts=createArticulatedContacts({rig,mesh})
    const recipe=prepareHumanoidIntentProfile(fitNpcProfile(humanoidBody(rig),rig,s),rig,mesh,{rocker:true,contacts})
    const pose=humans.groundActionMotion(rig,clips,{floor:()=>0})
    for(let i=0;i<20;i++)pose(1/60,{x:0,z:0,moving:0,grounded:true,yaw:0},{grounded:true,heading:0})
    parent.updateMatrixWorld(true)
    const w=rigidWorld({height:()=>-5,resolution:32,step:.5})
    try{
      if(floor==='wall')w.add({id:8,shape:'box',x:0,y:-3,z:.8,halfX:3,halfZ:.1,height:6})
      if(floor==='slick'){
        w.add({id:8,shape:'box',x:0,y:-.1,z:0,halfX:4,halfZ:4,height:.1,friction:0})
        for(const p of recipe.segments)p.friction=0
      }
      w.step()
      const rows=[]
      const body=w.attachBody({id:1,rig,recipe,adaptiveReach:true,observeBody:observer(r=>rows.push(r))})
      body.impact(recipe.root,{x:0,y:0,z:220})
      for(let i=0;i<38;i++){
        if(i===12)body.impact(recipe.root,{x:20,y:0,z:0})
        w.step()
      }
      assert.equal(rows.flatMap(r=>r.impulses).filter(r=>r.origin==='impact').length,2)
      assert.ok(rows.every(r=>Number.isFinite(r.kinetic)&&r.state!=='controlled'))
      if(floor==='wall')assert.ok(rows.some(r=>r.patches.some(p=>Math.abs(p.normal.y)<.01)))
      if(floor==='slick')assert.ok(rows.some(r=>r.patches.some(p=>p.mu<.5&&p.slip>0)))
      else assert.ok(rows.every(r=>!r.active&&!r.support))
      assert.ok(rows.some(r=>r.state==='falling'))
      body.dispose()
      assert.equal(w.articulatedJoints,0)
    }finally{w.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
  }
})

test('a rear oblique reach on one leg releases the adducted thigh during physical recovery',()=>{
  const b=shoot(true,{angle:-118,force:79})
  assert.ok(b.count>0)
  // Previous adaptive run reached 4.20 mm during final extension.
  // The original control envelope for all twelve directions was 2.863 mm.
  assert.ok(b.legMm>0&&b.legMm<2.863)
  assert.ok(b.ticks<667&&b.assist<1294)
})
