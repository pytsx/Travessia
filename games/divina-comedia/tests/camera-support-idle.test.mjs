import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {createCameraSlope} from '@travessia/engine/graphics'
test('real Selva: stationary KCC edge support survives invalid overlapping shape-cast normal without movement changes',async()=>{
  const make=async observe=>{
    const g=new Game({...fresh('Idle contact',true),chapter:0,seeds:{0:234890}})
    await g.prepareMotion()
    g.mode='play';g.mobs=[];g.friends=[];g.cameraSlopeEnabled=observe
    Object.assign(g.p,{x:-14.25,z:-1.5,y:0,support:0,vx:0,vz:0,vy:0,grounded:true,yaw:-1.4480098675657491,pitch:-.08,dash:0,push:null,energy:100,mana:100})
    return g
  }
  const a=await make(false),b=await make(true),profile=createCameraSlope()
  try{
    let pose
    for(let i=0;i<120;i++){
      a.tick(1/60,{});b.tick(1/60,{})
      assert.deepEqual(b.p,a.p)
      assert.equal(a.p.grounded,true)
      assert.ok(b.cameraSupport,'real grounded idle support at overlapping native edge')
      assert.ok(b.cameraSupport.y>=Math.SQRT1_2-1e-4)
      assert.ok(b.p.moving<.01)
      pose=profile.update(1/60,b.p,{support:b.cameraSupport})
    }
    assert.ok(pose.pitch>.14&&pose.pitch<.2,JSON.stringify(pose))
  }finally{a.disposeMotion();b.disposeMotion()}
})
