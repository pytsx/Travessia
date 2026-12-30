import {openWorld} from '../src/world.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Ray,Vector3} from 'three'
function top(world,x,z){
 const ray=new Ray(new Vector3(x,8,z),new Vector3(0,-1,0)),out=new Vector3()
 let y=-Infinity
 for(const {mesh:m,lod} of world.active.values())if(!lod)
  for(let i=0;i<m.indices.length;i+=3) {
   const point=j=>new Vector3().fromArray(m.vertices,3*m.indices[i+j])
   if(ray.intersectTriangle(point(0),point(1),point(2),false,out))y=Math.max(y,out.y)
  }
 return y
}
test('the same triangles support the capsule and Rapier after deep excavation',async()=>{
 const w=await openWorld()
 await w.settle()
 try{
  for(let i=0;i<3;i++){
    w.edit({center:w.top(3,3).center,mode:'dig',revision:i,workBudget:1e7})
    const y=top(w,3,3)
    assert.ok(Math.abs(w.surface(3,3).y-y)<.015)
  }
  for(let i=0;i<150;i++)w.step(0,0)
  assert.ok(w.player.grounded)
  assert.ok(w.player.y<3.15)
  const hit=w.physics.sweepTerrainContact({x:3,y:w.player.y+.3,z:3},{x:3,y:w.player.y-.35,z:3},w.player.r)
  assert.ok(hit)
 }finally{w.dispose()}
})
