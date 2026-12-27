import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import { navigationOverlay } from '../studio/navigation-overlay.js'
test('owned diagnostic geometry uses exact native route points, clears and disposes only its own scene resources',()=>{
 const scene=new T.Scene(),other=new T.Group();scene.add(other)
 const overlay=navigationOverlay(scene),points=[{x:-2,y:0,z:1},{x:0,y:.2,z:3},{x:2,y:0,z:1}]
 overlay.show({points})
 const group=scene.getObjectByName('StudioNavigationDiagnostic')
 assert.equal(group.children.length,4)
 const data=group.children[0].geometry.attributes.position
 for(let i=0;i<points.length;i++){
  assert.equal(data.getX(i),points[i].x)
  assert.equal(data.getZ(i),points[i].z)
  assert.ok(Math.abs(data.getY(i)-points[i].y-.08)<1e-6)
 }
 let disposals=0
 for(const n of group.children){n.geometry.addEventListener('dispose',()=>disposals++);n.material.addEventListener('dispose',()=>disposals++)}
 overlay.show({points:null})
 assert.equal(disposals,8);assert.equal(group.children.length,0)
 overlay.dispose();overlay.dispose()
 assert.equal(scene.children.length,1);assert.equal(scene.children[0],other)
})
