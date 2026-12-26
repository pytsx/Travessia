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

import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { terrainGrid } from '@travessia/engine'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

test('Rapier: cápsula passa degrau, respeita teto, perde apoio e não salta no ar', async () => {
  await prepareCharacters()
  const field = terrainGrid(8, 32, () => 0)
  const world = characterWorld(field)
  try {
    world.sync([
      { id: 'step', x: 0, z: -2, r: 1, halfX: 1, halfZ: 1, bottom: 0, top: 0.2 },
    ])
    const body = humanoidBody({ z: 0 })
    body.vz = -2
    for (let i = 0; i < 60; i++) world.step(body, dt)
    assert.ok(body.grounded && Math.abs(body.y - 0.2) < 0.02, JSON.stringify(body))
    world.sync([
      { id: 'step', x: 0, z: -2, r: 1, halfX: 1, halfZ: 1, bottom: 0, top: 0.2 },
      { id: 'ceiling', x: 0, z: -2, r: 1, halfX: 1, halfZ: 1, bottom: 2.15, top: 2.5 },
    ])
    body.vz = 0
    world.step(body, dt, { jump: true })
    for (let i = 0; i < 8; i++) world.step(body, dt, { jump: true })
    assert.ok(body.y < 0.36 && body.vy <= 0, JSON.stringify(body))
    for (let i = 0; i < 40; i++) world.step(body, dt)
    assert.ok(body.grounded)
    // Elevated platform: leave a drop higher than snap-to-ground.
    world.sync([{ id: 'ledge', x: 0, z: -2, r: 1, halfX: 1, halfZ: 1, bottom: 0, top: 1 }])
    Object.assign(body, { x: 0, z: -2, y: 1, vy: 0, vz: -3, grounded: true })
    let airborne = false
    for (let i = 0; i < 60; i++) {
      world.step(body, dt, { jump: airborne })
      if (!body.grounded) {
        airborne = true
        assert.ok(body.vy < 0)
      } else if (airborne) {
        for (let j = 0; j < 20; j++) world.step(body, dt)
        break
      }
    }
    assert.ok(airborne && body.grounded && Math.abs(body.y) < 0.02)
  } finally { world.dispose() }
})

test('Rapier: colisão em cubo rotacionado informa contato, não atravessa e libera ao remover', async () => {
  await prepareCharacters()
  const field = terrainGrid(8, 32, () => 0)
  const world = characterWorld(field)
  try {
    world.sync([{ id:'wall', x:0, z:-2, halfX:1, halfZ:1, yaw:Math.PI/4, bottom:0,top:2 }])
    const body = humanoidBody({ z: 0, r: 0.36 })
    body.vz = -4
    let hits=0
    for (let i=0;i<30;i++) world.step(body,dt,{onContact(id){assert.equal(id,'wall');hits++}})
    assert.ok(hits > 0)
    assert.ok(body.z > -1.4, JSON.stringify(body))
    world.sync([])
    for (let i=0;i<40;i++) world.step(body,dt)
    assert.ok(body.z < -2.4)
  } finally {world.dispose()}
})

test('Rapier: terreno inclinado conserva apoio e não transporta jogador para o ar', async () => {
  await prepareCharacters()
  const field = terrainGrid(16,64,(x,z)=>0.35*z+0.03*x)
  const world = characterWorld(field)
  try {
    world.sync([])
    const body=humanoidBody({z:0})
    body.vz=4
    let grounded=0,max=0
    for(let i=0;i<150;i++){
      world.step(body,dt)
      grounded+=Number(body.grounded)
      max=Math.max(max, Math.abs(body.y))
    }
    assert.ok(grounded>145,JSON.stringify({grounded,max}))
    assert.ok(max<0.09, JSON.stringify({grounded,max}))
    assert.ok(body.z>8)
  } finally {world.dispose()}
})

test('Malha MakeHuman completa e compacta, com pesos válidos e solo comum', () => {
  for (const name of ['humano-m','humano-f']) {
    const source=JSON.parse(gunzipSync(readFileSync('engine/assets/'+name+'.gz')))
    const {points,weights,joints,indices,rig,eyes}=source
    assert.ok(points.length/3<8500)
    assert.ok(Math.max(...points.filter((_,i)=>i%3===1))>1.68)
    assert.ok(Math.abs(Math.min(...points.filter((_,i)=>i%3===1)))<0.012)
    assert.equal(eyes.length,2)
    assert.ok(indices.every(i=>i>=0&&i<points.length/3))
    assert.ok(joints.every(j=>j>=0&&j<rig.length))
    for(let i=0;i<weights.length;i+=4)
      assert.ok(Math.abs(weights.slice(i,i+4).reduce((sum,w)=>sum+w,0)-1)<0.0001)
  }
})

test('Mocap CMU: marcha e corrida fecham ciclo; salto e pouso são tomadas diferentes', () => {
  const clips=JSON.parse(gunzipSync(readFileSync('engine/assets/mocap.gz')))
  assert.deepEqual(Object.keys(clips),['walk','run','jump','land'])
  for(const [name,[duration,tracks]] of Object.entries(clips)){
    assert.ok(duration>0.4)
    for(const [bone,times,values] of tracks){
      assert.ok(times.every((t,i)=>i===0||t>times[i-1]))
      assert.ok(values.every(Number.isFinite))
      if(bone.endsWith('.quaternion')) {
        for(let i=0;i<values.length;i+=4)
          assert.ok(Math.abs(Math.hypot(...values.slice(i,i+4))-1)<0.0001)
        if(name==='walk'||name==='run') {
          const a=values.slice(0,4), b=values.slice(-4)
          assert.ok(Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))>0.999)
        }
      }
    }
  }
  assert.notDeepEqual(clips.jump,clips.land)
})
