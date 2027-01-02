import test from 'node:test'
import assert from 'node:assert/strict'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
import {Group} from 'three'
import {humans,data} from './body-rig.mjs'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {gameSpec} from '../games/divina-comedia/game.js'

await prepareCharacters()
function traverse(anatomy){
  const world=characterWorld({height:()=>0},{extent:12,resolution:48,bounds:{x:12,z:12},
    height:1.66,maxStep:.32,jumpSpeed:4.85,walkableGrounded:true})
  const actor={x:0,y:0,z:0,vy:0,grounded:true,r:anatomy.radius,bodyPhysics:anatomy}
  try{
    world.sync([{id:'step',x:0,z:1.5,halfX:1,halfZ:.5,bottom:0,top:.25}])
    let supported=false
    for(let i=0;i<120;i++){
      let witness
      world.step(actor,1/60,{dx:0,dz:3.3/60,onSupport:(_,w)=>{witness=w}})
      assert.equal(!!witness,actor.grounded)
      if(witness&&actor.y>.24&&actor.z>=1&&actor.z<=2)supported=true
    }
    assert(supported&&actor.z>6&&actor.grounded,JSON.stringify(actor.z))
  }finally{world.dispose()}
}

for(const model of ['man','woman']){
  test(model+' · implicit and explicit base actors both derive from the procedural reference',()=>{
    const rig=humans.humanCharacter(new Group(),data,gameSpec,{model})
    assert.equal(rig.source,data[model])
    assert.equal(rig.source.recipe.model,model)
    assert.equal(rig.source.detail.reference,rig.source.reference)
    assert.equal(rig.clips,data.clips)
    assert.equal(humanoidBody(rig).segments[0].mass,rig.source.physics.segments.pelvis.mass)
  })
  for(const referenceProfile of [undefined,'shoulder-v1'])
  for(const [height,fat,muscle] of [[1.48,-1,-1],[1.83,0,0],[2.12,1,1]]){
    test(model+(referenceProfile?' '+referenceProfile:'')+' · measured contact and full immersion at '+height+' m',()=>{
      const recipe={model,referenceProfile,body:{height,fat,muscle}}
      const rig=humans.humanCharacter(new Group(),data,gameSpec,{recipe})
      const anatomy=rig.source.physics
      const body=humanoidBody(rig)
      assert(Math.abs(anatomy.height-height)<.01)
      for(const support of body.supports){
        const sole=anatomy.soles[support.bones[2].at(-1)]
        assert.equal(support.radius,sole.radius)
        assert.equal(support.halfLength,(sole.toe-sole.heel)/2)
      }
      traverse(anatomy)
      const segments={}
      for(const s of body.segments){
        assert.equal(s.mass,anatomy.segments[s.from].mass)
        assert.equal(s.radius,anatomy.segments[s.from].radius)
        segments[s.id]={displacedVolume:s.mass/1000,dragCoefficient:1}
      }
      const field={height:()=>-4,resolution:32,step:1}
      const sample=()=>({surface:4,density:1000,velocity:{x:0,y:0,z:0}})
      const world=rigidWorld(field,{extent:16,bodyLimit:24,jointLimit:23,articulatedFluid:{sample,audit:true}})
      try{
        world.step()
        world.attachBody({rig,id:1,recipe:body,fluidProfile:{version:1,scale:1,segments}})
        world.step(undefined,{time:0,swell:0})
        const receipts=world.articulatedFluidReceipt
        assert.equal(receipts.length,body.segments.length)
        const volume=receipts.reduce((sum,r)=>sum+r.wetVolume,0)
        assert(Math.abs(volume-anatomy.volume)<1e-7)
        console.log({model,height,mass:anatomy.mass,volume})
      }finally{world.dispose()}
    })
  }
}
