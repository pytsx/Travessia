import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Group } from 'three'
import { actor, data, humans } from './body-rig.mjs'
import { characterWorld } from '@travessia/engine/character-controller'
import { farm } from '../games/veredas/src/farming.js'
import { generate } from '../games/veredas/src/world.js'
import { gameSpec as farmSpec } from '../games/veredas/game.js'
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { gameSpec as campaignSpec } from '../games/divina-comedia/game.js'

const dt=1/60
function place(root,b,y,scale,propagate=true){
  root.position.set(b.x,y,b.z)
  root.rotation.y=Math.PI-b.yaw
  root.scale.setScalar(scale)
  if(propagate)root.updateMatrixWorld(true)
}

test('model-space sole and ankle survive a propagated or partially refreshed spawn transform',()=>{
  let worst=0
  for(const model of ['man','woman']){
    const bind=(offset,refresh)=>{
      const {parent,rig,clips}=actor(model)
      if(offset){
        parent.position.set(7,2.45,-7)
        parent.rotation.y=.42
        parent.scale.setScalar(1.2)
        if(refresh)parent.updateMatrixWorld(true)
      }
      const {feet}=humans.humanMotion(rig,clips,{ground:true,floor:()=>0})
      return feet.legs.flatMap(l=>[l.heel,l.toe,l.rest])
    }
    const expected=bind(false,false)
    for(const refresh of [true,false]){
      const actual=bind(true,refresh)
      for(const [i,v] of actual.entries())worst=Math.max(worst,v.distanceTo(expected[i]))
    }
  }
  console.log('local error m',worst)
  assert.ok(worst<1e-10)
})

// A pose constructed at the origin and another constructed on the same
// resolved spawn must query the same terrain and produce the same skeleton.
function pair(spec,b,y,floor,{scale=1,model=spec.character.model,propagate=true,shoe=false}={}){
  let queries=0,maxRadius=0,peak=0,flight=0,land=0,lengthError=0
  const out=[]
  for(const atSpawn of [false,true]){
    const root=new Group(),rig=humans.humanCharacter(root,data,spec,{model})
    if(atSpawn)place(root,b,y,scale,propagate)
    const sample=(x,z)=>{
      queries++
      maxRadius=Math.max(maxRadius,Math.hypot(b.x-x,b.z-z))
      return floor(x,z)
    }
    // External footwear can use the public, bone-relative sole contract.
    // Capture independently of the placement implementation under test.
    const sole=[]
    if(shoe)for(const [side,x] of [['l',.11],['r',-.11]]){
      for(const [part,z] of [['foot_',-.119],['ball_',.097]]){
        const bone=rig.bones[part+side]
        const inverse=rig.skeleton.boneInverses[rig.skeleton.bones.indexOf(bone)]
        sole.push([bone,new Vector3(x,0,z).applyMatrix4(inverse)])
      }
    }
    const pose=rig.motion({floor:sample,scale,...(shoe?{sole}:{})})
    const joints=['thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r'].map(k=>rig.bones[k])
    const lengths=joints.map(bone=>bone.position.length()*scale)
    out.push((body,base,t)=>{
      place(root,body,base,scale)
      if(spec.character.motion==='ground')pose.pose(dt,t*dt,body,true)
      else pose(dt,body,{action:'walk',walking:true,grounded:body.grounded,flying:!body.grounded})
      const pts=joints.map(j=>j.getWorldPosition(new Vector3()))
      for(let i=1;i<pts.length;i++)if(i%4)
        lengthError=Math.max(lengthError,Math.abs(pts[i].distanceTo(pts[i-1])-lengths[i]))
      return pts
    })
  }
  return {
    step(t,base){
      const before=queries,body=Object.freeze({...b})
      const [ref,live]=out.map(sample=>sample(body,base,t))
      for(const [i,v] of ref.entries())peak=Math.max(peak,v.distanceTo(live[i]))
      if(!body.grounded){flight++;assert.equal(queries,before)}
      else land++
    },
    result(){return {peakMm:peak*1000,lengthError,maxRadius,flight,land,queries}},
  }
}
const check=r=>{
  console.log('soles',JSON.stringify(r))
  assert.ok(r.flight>5&&r.land>25&&r.queries>100)
  assert.ok(r.lengthError<.0001)
  assert.ok(r.maxRadius<1.6)
  assert.ok(r.peakMm<.01)
}

test('Veredas uses the same native support after loading at a nonzero position',async()=>{
  const initial=await farm(generate(4175,{climatologyKey:'regional-v1'}))
  let saved
  try{
    await initial.settle()
    for(let i=0;i<60;i++)initial.world.step(0,0)
    saved=initial.world.snapshot()
  }finally{initial.world.dispose()}
  const g=await farm(saved),w=g.world,b=w.player
  try{
    await g.settle()
    assert.deepEqual(w.snapshot().player,saved.player)
    b.yaw=.42
    const q=pair(farmSpec,b,b.y,(x,z)=>w.surface(x,z)?.y??b.y)
    for(let t=0;t<132;t++){
      assert(w.step(t<75?.014:0,0,t===33))
      q.step(t,b.y)
    }
    check(q.result())
  }finally{w.dispose()}
})

for(const [propagate,shoe] of [[false,false],[true,false],[true,true]])
test('Divina Selva: campaign KCC trajectory with '+(shoe?'explicit':'default')+' footwear '+(propagate?'after':'before')+' propagation',async()=>{
  const game=new Game({...fresh('Solas',true),chapter:0,seeds:{0:234890}})
  await game.prepareMotion()
  try{
    game.mode='play';game.mobs=[];game.friends=[]
    const b=game.p
    const floor=(x,z)=>game.field.height(x,z)+(b.support||0)
    const q=pair(campaignSpec,b,floor(b.x,b.z)+b.y,floor,{propagate,shoe})
    for(let t=0;t<132;t++){
      if(t===46)game.action('jump')
      game.tick(dt,t<96?{z:1}:{})
      q.step(t,floor(b.x,b.z)+b.y)
    }
    check(q.result())
  }finally{game.disposeMotion()}
})

test('Rapier native tread and slope: no displacement or mid-air floor sampling at different sizes',()=>{
  for(const scale of [.82,1.2]){
    const field={height:(x,z)=>.08*x}
    const world=characterWorld(field,{extent:16,resolution:16,maxStep:.32,walkableGrounded:true})
    const b={x:4,z:4,y:0,r:.27,vy:0,yaw:0,grounded:true}
    try{
      world.sync([{id:'step',x:4,z:2.9,halfX:.75,halfZ:.46,bottom:0,top:.52}])
      world.step(b,dt,{dx:0,dz:0})
      const base=()=>field.height(b.x,b.z)+b.y
      let top=false
      const floor=(x,z)=>{
        const hit=world.surfaces.sample({x,y:base(),z},.65,.45)
        if(hit&&Math.abs(hit.point.y-.52)<.001)top=true
        return hit?.point.y??base()
      }
      const q=pair(farmSpec,b,base(),floor,{model:'man',scale})
      for(let t=0;t<165;t++){
        world.step(b,dt,{dx:0,dz:-.024,jump:t===82})
        q.step(t,base())
      }
      check(q.result())
      assert.ok(top)
    }finally{world.dispose()}
  }
})
