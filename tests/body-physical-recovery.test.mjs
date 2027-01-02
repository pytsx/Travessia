import assert from 'node:assert/strict'
import test from 'node:test'
import {Group} from 'three'
import {rigidWorld,rigidStep as dt} from '../engine/src/rigid-bodies.js'
import {humanoidBody} from '../engine/src/articulation/public.js'
import {humans,data} from './body-rig.mjs'
import {actors} from '../games/divina-comedia/src/procedural-pilgrim.js'
import {gameSpec} from '../games/divina-comedia/game.js'

const library=await actors()
const field={height:()=>0,resolution:32,step:.5}
const still={x:0,y:0,z:0,moving:0,grounded:true,yaw:0}

// Repeat the homologated articulated-recovery impact in both directions.
// Every case uses the same impulse, recovery budget and physical thresholds.
for(const model of ['man','woman']){
  const recipes=[
    undefined,
    ...[[1.48,-1,-1],[1.83,0,0],[2.12,1,1]].map(([height,fat,muscle])=>({model,body:{height,fat,muscle}})),
    ...[410267,518843,632149,785071].map(seed=>({model,seed})),
  ]
  const pilot=recipes.slice(1).map(r=>({...r,referenceProfile:'shoulder-v1'}))
  for(const input of [...recipes,...pilot]){
    const label=[input?.referenceProfile,input?.seed??input?.body?.height??'default'].filter(Boolean).join(' ')
    for(const sign of [-1,1])test(`physical recovery · ${model} ${label} direction ${sign}`,()=>{
      const world=rigidWorld(field)
      try{
        const rig=humans.humanCharacter(new Group(),input?library:data,gameSpec,{model,recipe:input})
        const pose=humans.groundActionMotion(rig,rig.clips,{floor:field.height,player:true})
        for(let i=0;i<24;i++)pose(dt,still,{grounded:true,heading:0})
        const recipe=humanoidBody(rig)
        recipe.recovery={strength:1,seconds:8,slope:.8}
        recipe.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
        const body=world.attachBody({recipe,rig})
        body.impact(recipe.root,{x:25,y:0,z:sign*100})
        for(let i=0;i<620&&body.frame?.state!=='resting';i++)world.step()
        assert.equal(body.frame.state,'resting')
        assert.equal(body.recover(true),true)
        let peak=0,spin=0,t=0
        for(;t<500;t++){
          world.step()
          const f=body.frame
          if(!t)assert.equal(f.state,'rising')
          for(const [k,j] of f.joints.entries()){
            assert.ok(j.effort<=recipe.segments[k+1].joint.torque+.0001)
            assert.ok(Number.isFinite(j.angle))
          }
          peak=Math.max(peak,f.penetration)
          spin=Math.max(spin,f.spin)
          if(f.state==='controlled')break
        }
        console.log({model,label,sign,peak,spin,ticks:t+1})
        assert.equal(body.frame.state,'controlled')
        assert.ok(peak<.06&&spin<36&&body.frame.contacts.some(c=>c.pad))
        assert.ok(body.handoff())
        assert.equal(world.articulatedCount,0)
      }finally{world.dispose()}
    })
  }
}
