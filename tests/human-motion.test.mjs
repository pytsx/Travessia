import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

test('O catálogo do controlador cobre exatamente os clipes licenciados empacotados', async () => {
  const {outputFiles:[out]}=await build({
    stdin:{resolveDir:process.cwd(),contents:"export {humanMotionCatalog} from './engine/src/humans.js'"},
    loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
  })
  const {humanMotionCatalog:catalog}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
  const clips=name=>Object.keys(JSON.parse(gunzipSync(readFileSync(new URL('../engine/assets/'+name+'.gz',import.meta.url))))).sort()
  assert.deepEqual([...catalog.locomotion].sort(),clips('mocap'))
  assert.deepEqual([...catalog.contextual].sort(),clips('movimentos'))
  assert.deepEqual([...catalog.aquatic].sort(),clips('water-motion'))
  assert.ok(Object.isFrozen(catalog)&&Object.values(catalog).every(Object.isFrozen))
})

test('O controlador comum conserva a simulação, contatos e clipes independentes em terra e água', async ()=>{
  const {outputFiles:[out]}=await build({
    stdin:{resolveDir:process.cwd(),contents:`
      import * as T from 'three'
      import {actors,aquaticActors,humanRig,humanMotion,landMotion,groundActionMotion,aquaticMotion} from './engine/src/humans.js'
      const data=await actors(),water=await aquaticActors()
      const floor=()=>0, dt=1/60
      const rig=()=>humanRig(new T.Group(),data.man)
      const a=rig(), b=rig(), c=rig(), d=humanRig(new T.Group(),water.woman)
      const common=humanMotion(a,data.clips,{ground:true,floor}), ordinary=landMotion(b,data.clips,floor),
        action=groundActionMotion(c,data.clips,{floor}), sea=aquaticMotion(d,water.clips,()=>0.48)
      let grounded=true, flightPhase, airborneFrozen=true, independent=true, finite=true, immutability=true, landing=false
      function check(r){r.root.updateWorldMatrix(true,true);return Object.values(r.bones).every(b=>b.matrixWorld.elements.every(Number.isFinite))}
      for(let i=0;i<180;i++){
        grounded=i<60||i>=110
        const body=Object.freeze({x:0,z:-i*0.04,moving:2.4,y:grounded?0:0.5,grounded,vy:grounded?0:2-(i-60)/10,yaw:0,travel:0})
        for(const r of [a,b,c]) r.root.parent.position.set(body.x,body.y,body.z)
        const before=common.gait.phase
        const {air}=common.advance(dt,body)
        if(i===60) flightPhase=before
        if(!grounded) airborneFrozen&&=common.gait.phase===flightPhase
        if(i>=110&&i<120)landing||=air.land>0
        const weights={idle:1-air.blend,jump:air.jump,land:air.land}
        common.sample(weights,i*dt,common.gait.phase,{jump:air.phase*data.clips.jump.duration,land:air.elapsed})
        ordinary.pose(dt,i*dt,body,true)
        action(dt,body,{action:grounded?'guard':'attack',progress:0.5,grounded,flying:!grounded,walking:false})
        const lift=i>130?Math.min(1,(i-130)/30):0,swim=i>60&&i<130?0.5:0
        sea.sample({tread:1-lift-swim,swim,sit:lift},i*dt,lift?'sit':swim?'swim':'tread')
        sea.compose(dt,{near:true,lift,response:0.15,frame:new T.Matrix4(),roll:0.03,pitch:0.02,slope:0.1,gaze:{yaw:0.1,pitch:0.2}})
        finite&&=[a,b,c,d].every(check)
        independent&&=c.root.userData.gait!==common.gait
        immutability&&=Object.isFrozen(body)&&body.z===-i*0.04&&body.grounded===grounded
      }
      const pre=common.gait
      common.reset()
      export const result={airborneFrozen,landing,finite,independent,immutability,reset:pre!==common.gait&&common.gait.phase===0,
        action:c.root.userData.action}
    `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
  })
  const {result}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
  assert.deepEqual(result,{airborneFrozen:true,landing:true,finite:true,independent:true,immutability:true,reset:true,action:'guard'})
})
