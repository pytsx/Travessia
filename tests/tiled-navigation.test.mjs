import test from 'node:test'
import assert from 'node:assert/strict'
import {createTiledNavigationMesh,navigationTileGeometry} from '@travessia/engine/navigation'
const opts={originX:-128,originZ:-128,minY:-2,maxY:4,columns:4,rows:4,tileSize:64}
const field={height:()=>0},point=(x,z)=>({x,y:0,z})
test('real Detour tile portals connect arbitrary cross-tile routes and disconnect on unloaded tile',async()=>{
 const nav=await createTiledNavigationMesh(opts)
 const solids=[{x:-64,z:-32,halfX:2,halfZ:6,r:6.5},{x:32,z:0,halfX:8,halfZ:2,r:8.3}]
 const build=(x,z)=>navigationTileGeometry(field,solids,{...opts,tileX:x,tileZ:z,spacing:.5,border:2})
 try{
  assert.ok(nav.add(0,1,build(0,1)))
  assert.equal(nav.path(point(-112,-32),point(110,100)),null)
  for(const [x,z] of [[1,1],[2,1],[3,1],[3,2],[3,3]])assert.ok(nav.add(x,z,build(x,z)))
  let route=nav.path(point(-112,-32),point(110,100))
  assert.ok(route?.length>2,'native Detour discovers cross-tile portal route without authored itinerary')
  const last=route.at(-1);assert.ok(Math.hypot(last.x-110,last.z-100)<.15)
  const distance=route.slice(1).reduce((d,p,i)=>d+Math.hypot(p.x-route[i].x,p.z-route[i].z),0)
  assert.ok(distance>Math.hypot(222,132))
  assert.deepEqual(nav.path(point(-112,-32),point(110,100)),route)
  assert.equal(nav.nativeCount,6)
  assert.equal(nav.remove(2,1),true)
  assert.equal(nav.path(point(-112,-32),point(110,100)),null)
  assert.ok(nav.add(2,1,build(2,1)))
  route=nav.path(point(-112,-32),point(110,100));assert.ok(route)
  for(const reverse of [[point(110,100),point(-112,-32)],[point(-90,-25),point(80,85)]])assert.ok(nav.path(...reverse))
  console.log('Native tiled global path',JSON.stringify({distance,points:route.length,tiles:nav.nativeCount}))
 }finally{nav.dispose()}
 assert.equal(nav.path(point(-112,-32),point(110,100)),null)
})
