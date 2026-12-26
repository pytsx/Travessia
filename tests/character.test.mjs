import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { stepCharacter, humanoidBody } from '@travessia/engine'
import { Gait } from '../engine/src/locomotion.js'

const bounds = { x: 32, z: 32 }
const dt = 1 / 60
test('Aterrissagem no topo, saída pela borda e bloqueio do salto no ar', () => {
  const b = humanoidBody({ y: 1.4 })
  const surface = { height: () => 0 }
  const objects = [{ x: 0, z: 0, r: 1, bottom: 0, top: 1, walkable: true }]
  const tick = (jump = false) => stepCharacter(b, surface, objects, bounds, dt, jump)
  for (let i = 0; i < 40; i++) tick()
  assert.equal(b.y, 1)
  assert.equal(b.grounded, true)
  b.vx = 3
  for (let i = 0; i < 29; i++) tick()
  assert.equal(b.grounded, false)
  tick(true)
  assert.ok(b.vy < 0)
  for (let i = 0; i < 40; i++) tick()
  assert.equal(b.y, 0)
  assert.equal(b.grounded, true)
  assert.equal(b.travel, Math.PI / 2)
})
test('A passada usa deslocamento real e para durante o salto', () => {
  const b = humanoidBody(),
    gait = new Gait()
  const step = (jump = false) => {
    stepCharacter(b, { height: () => 0 }, [], bounds, dt, jump)
    gait.update(dt, b)
  }
  b.vz = 3
  step()
  step()
  assert.equal(gait.direction, -1)
  const phase = gait.phase
  step(true)
  for (let i = 0; i < 25; i++) step()
  assert.equal(gait.phase, phase)
  assert.ok(b.y > 1)
})
test('Rig real em rampa e em voo conserva os ossos e não inverte o joelho', async () => {
  const {
    outputFiles: [out],
  } = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import * as T from 'three'
 import {actors,humanRig,landMotion} from '@travessia/engine/humans'
 const data=await actors()
 const v=()=>new T.Vector3()
 export const results=[]
 for(const slope of [0,.4,-.4]){
 const group=new T.Group(),rig=humanRig(group,data.man), floor=(x,z)=>slope*z
 const motion=landMotion(rig,data.clips,floor,true)
 const body={x:0,z:0,yaw:Math.PI,travel:Math.PI,moving:6,y:0,grounded:true}
 let min=Infinity,error=0,previous=0,maxChange=0
 for(let i=0;i<241;i++){
 body.z=i*.1
 body.grounded=i<181
 body.vy=5-(i-181)/6
 group.position.set(0,floor(0,body.z)+(body.grounded?0:1),body.z)
 motion.pose(1/60,i/60,body,body.grounded)
 for(const side of ['l','r']){
 const [h,k,f]=['thigh','calf','foot'].map(id=>rig.bones[id+'_'+side].getWorldPosition(v()))
 const axis=f.clone().sub(h).normalize(),pole=k.clone().sub(h).projectOnPlane(axis)
 if(side==='l'&&body.grounded){
 const angle=180-k.clone().sub(h).angleTo(k.clone().sub(f))*180/Math.PI
 if(i>20)maxChange=Math.max(maxChange,Math.abs(angle-previous))
 previous=angle
 }
 min=Math.min(min,pole.z)
 error=Math.max(error,Math.abs(h.distanceTo(k)-.4288),Math.abs(f.distanceTo(k)-.45879))
 }
 }
 results.push({slope,min,error,maxChange})
 }`,
    },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    loader: { '.gz': 'binary', '.webp': 'dataurl' },
  })
  const { results } = await import(
    'data:text/javascript;base64,' + Buffer.from(out.contents).toString('base64')
  )
  for (const r of results) {
    assert.ok(r.maxChange < 30, JSON.stringify(r))
    assert.ok(r.min >= -0.015, JSON.stringify(r))
    assert.ok(r.error < 0.001, JSON.stringify(r))
  }
})
