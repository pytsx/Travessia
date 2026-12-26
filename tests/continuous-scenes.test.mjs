import test from 'node:test'
import assert from 'node:assert/strict'
import { continuousScenes } from '../engine/src/scene-transition.js'
import { ribbonSurface } from '../engine/src/ribbon-surface.js'
import { prepareCharacters,characterWorld } from '../engine/src/character-controller.js'

test('continuous scenes preload next zone, keep current until active and release old',async()=>{
  const zones=[{id:'a',start:0,end:20},{id:'b',start:20,end:40},{id:'c',start:40,end:60}]
  const events=[],resolve={}
  const stream=continuousScenes(zones,{
    ahead:8,behind:4,
    prepare:z=>new Promise(r=>resolve[z.id]=r),
    activate:(z,v)=>events.push(['activate',z.id,v]),
    release:(z,v)=>events.push(['release',z.id,v]),
  })
  stream.update(5);await Promise.resolve();resolve.a('A');await stream.settle()
  assert.deepEqual(stream.active,['a'])
  stream.update(14);await Promise.resolve()
  assert.ok(stream.loading.includes('b'));assert.equal(stream.ready(20),false)
  assert.equal(stream.ready(19),true)
  resolve.b('B');await stream.settle()
  assert.equal(stream.ready(20),true)
  stream.update(26)
  assert.deepEqual(stream.active,['b']);assert.ok(events.some(e=>e[0]==='release'&&e[1]==='a'))
  stream.update(34);await Promise.resolve();resolve.c('C');await stream.settle()
  stream.update(46);assert.deepEqual(stream.active,['c'])
  stream.dispose()
  assert.equal(stream.active.length,0)
})

test('native Rapier traverses streamed curved surface with identical seam vertices and no actor reset',async()=>{
  await prepareCharacters()
  const route=ribbonSurface([[0,1,0],[0,1,-10],[3,2,-20],[8,2,-30],[8,1.8,-42]],{step:.5,width:()=>6})
  const cuts=[0,Math.floor(route.count/3),Math.floor(route.count*2/3),route.count]
  const zones=cuts.slice(0,-1).map((a,j)=>({id:String(j),first:a,last:cuts[j+1],start:route.stations[a].s,end:route.stations[cuts[j+1]].s}))
  const a=route.section(zones[0].first,zones[0].last),b=route.section(zones[1].first,zones[1].last)
  assert.deepEqual([...a.vertices.slice(-6)],[...b.vertices.slice(0,6)])
  const field={height:(x,z)=>route.height(x,z)??-12}
  const world=characterWorld(field,{streamedTerrain:true,extent:64,bounds:{x:64,z:64},height:1.8,splitSupport:true})
  const released=[]
  const stream=continuousScenes(zones,{ahead:9,behind:4,
    prepare:z=>route.section(z.first,z.last),
    activate:(z,m)=>world.addTerrain(z.id,m.vertices,m.indices),
    release:z=>{world.removeTerrain(z.id);released.push(z.id)},
  })
  try{
    const start=route.stationAt(1).point
    const p={x:start.x,z:start.z,y:0,vy:0,vx:0,vz:0,r:.36,grounded:true}
    stream.update(1);await stream.settle()
    let previous=1, largest=0,movingFrames=0
    for(let i=0;i<1100;i++){
      const s=route.project(p.x,p.z).s
      if(s>route.length-2)break
      stream.update(s);await stream.settle()
      const target=route.stationAt(Math.min(route.length,s+1.5)).point
      const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
      world.step(p,1/60,{dx:dx/d*4.2/60,dz:dz/d*4.2/60})
      const next=route.project(p.x,p.z).s
      largest=Math.max(largest,Math.abs(next-previous))
      previous=next
      if(p.moving>2)movingFrames++
      assert.ok(Number.isFinite(p.y)&&p.y<.1&&p.y>-.1,'walkable seam support')
    }
    assert.ok(previous>route.length-2&&movingFrames>400)
    assert.ok(largest<.14,'no coordinate jump')
    assert.ok(released.includes('0')&&released.includes('1'))
    assert.equal(world.terrainCount,1)
  }finally{stream.dispose();world.dispose()}
})
