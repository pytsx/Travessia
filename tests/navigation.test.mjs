import test from 'node:test'
import assert from 'node:assert/strict'
import { createNavigationMesh } from '@travessia/engine/navigation'

function ground(width,depth,excluded){
  const positions=[],indices=[]
  for(let z=0;z<depth;z++)for(let x=0;x<width;x++){
    if(excluded(x,z))continue
    const base=positions.length/3
    positions.push(x,0,z,x,0,z+1,x+1,0,z,x+1,0,z+1)
    indices.push(base,base+1,base+2,base+3,base+2,base+1)
  }
  return {positions,indices}
}
const point=(x,z)=>({x,y:0,z})
const solid=(x,z)=>x>=7&&x<10&&z>=3&&z<12||x>=10&&x<14&&z>=9&&z<12

test('Detour finds a repeatable curved route around a concave static obstacle',async()=>{
  const nav=await createNavigationMesh({...ground(20,20,solid),cellSize:0.25,cellHeight:0.15})
  assert.ok(nav)
  try{
    const start=point(4,7),end=point(16,7)
    const route=nav.path(start,end)
    assert.ok(route&&route.length>2,'Blocked straight route needs actual corners')
    assert.deepEqual(nav.path(start,end),route,'Same geometry and endpoints are deterministic')
    assert.ok(Math.hypot(route.at(-1).x-end.x,route.at(-1).z-end.z)<0.3)
    for(let i=1;i<route.length;i++){
      const a=route[i-1],b=route[i],length=Math.hypot(a.x-b.x,a.z-b.z)
      for(let d=0;d<=length;d+=0.05) {
        const t=d/Math.max(length,0.001)
        assert.equal(Boolean(solid(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)),false)
      }
    }
    assert.equal(nav.path(point(8,7),end),null,'Blocked endpoint cannot become a fabricated route')
    assert.equal(nav.path(point(-100,0),end),null)
  }finally{nav.dispose()}
  assert.equal(nav.path(point(4,7),point(16,7)),null)
  nav.dispose()
})

test('Disconnected islands never expose a partial Detour route as a complete path',async()=>{
  const nav=await createNavigationMesh({...ground(20,14,(x)=>x>=8&&x<12),cellSize:0.25,cellHeight:0.15})
  assert.ok(nav)
  try{
    assert.equal(nav.path(point(4,6),point(16,6)),null)
    assert.ok(nav.path(point(4,6),point(5,9)))
  }finally{nav.dispose()}
})

test('Malformed and oversized rasters fail before native construction',async()=>{
  await assert.rejects(()=>createNavigationMesh({positions:[0,0,0,0,0,1,1,0,0],indices:[0,1,3]}),RangeError)
  await assert.rejects(()=>createNavigationMesh({positions:[0,0,0,0,0,10000,10000,0,0],indices:[0,1,2]}),RangeError)
})
