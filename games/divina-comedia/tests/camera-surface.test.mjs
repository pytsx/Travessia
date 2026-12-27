import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {createCameraGait} from '@travessia/engine/graphics'
import {surfaceCameraProfiles} from '../src/surface-camera.js'

test('real Divina terrain and weather contacts drive approved gait without changing body or phase',()=>{
  const results={}
  for(const [material,chapter,weather] of [['stone',6,'clear'],['soil',0,'clear'],['mud',0,'storm']]){
    const g=new Game({...fresh('Camera surface fixture',true),chapter,seeds:{[chapter]:234890+chapter}})
    try{
      g.mobs=[];g.friends=[];g.shots=[];g.warnings=[]
      g.climate.set(weather)
      for(let i=0;i<480;i++)g.tick(1/60,{})
      const p=g.p
      Object.assign(p,{yaw:0,pitch:-.08,vx:0,vz:0})
      const baseline=createCameraGait(),profile=createCameraGait({surfaceProfiles:surfaceCameraProfiles})
      const movement=[],materials=new Set()
      let maxA=0,maxB=0
      for(let i=0;i<96;i++){
        g.tick(1/60,i<72?{z:1}:{})
        const options={phase:g.footfall.phase,material:g.footMaterial}
        if(g.footMaterial)materials.add(g.footMaterial)
        const body=JSON.stringify(p),phase=g.footfall.phase
        maxA=Math.max(maxA,Math.abs(baseline.update(1/60,p,options).y))
        maxB=Math.max(maxB,Math.abs(profile.update(1/60,p,options).y))
        assert.equal(JSON.stringify(p),body);assert.equal(g.footfall.phase,phase)
        movement.push([p.x,p.y,p.z,p.yaw,p.pitch,phase])
      }
      assert.deepEqual([...materials],[material])
      assert.equal(g.environment.wet>.55,material==='mud')
      assert.deepEqual(profile.update(1/60,p,{enabled:false}),{x:0,y:0,z:0,pitch:0,roll:0})
      if(material==='stone')assert(maxB>1.2*maxA)
      if(material==='soil')assert.equal(maxB,maxA)
      if(material==='mud')assert(maxB<.9*maxA)
      results[material]={movement,maxA,maxB}
    }finally{g.disposeMotion()}
  }
  // Same actual Selva path and contact phase, only the accepted wet material
  // and presentation differ. No synthetic surface callback or fake clock.
  assert.deepEqual(results.soil.movement,results.mud.movement)
})

test('unshown materials stay neutral, profile cannot alter game aim or invent a contact',()=>{
  assert.deepEqual(Object.keys(surfaceCameraProfiles),['soil','stone','mud'])
  const body={x:0,z:0,travel:.2,yaw:.1,y:0,moving:4.75,grounded:true}
  for(const material of [undefined,'ice','water','unknown']){
    const baseline=createCameraGait(),profile=createCameraGait({surfaceProfiles:surfaceCameraProfiles})
    for(let i=0;i<90;i++){
      const options={phase:i*.19,material}
      assert.deepEqual(profile.update(1/60,body,options),baseline.update(1/60,body,options))
    }
  }
})
