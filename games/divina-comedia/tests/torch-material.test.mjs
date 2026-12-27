import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {dispose,disposeSteps,ownSceneLease} from '@travessia/engine/graphics'
import {surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {selvaTorchMaterial,selvaTorchRecipe} from '../src/torch-material.js'

function countResources(m){
  const resources=[m,m.map,m.normalMap,m.roughnessMap],counts=resources.map(()=>0)
  resources.forEach((r,i)=>r.addEventListener('dispose',()=>counts[i]++))
  return {resources,counts}
}
test('Selva only: one material and three maps, exact authored recipe; low quality costs less',()=>{
  const scene=new T.Scene()
  assert.equal(selvaTorchMaterial(scene,1,1,true),null)
  assert.equal(selvaTorchMaterial(scene,0,1,false),null)
  const material=selvaTorchMaterial(scene,0,1,true),{counts}=countResources(material)
  assert.equal(material.map.image.width,256)
  assert.equal(material.normalMap.image.width,256)
  assert.equal(material.roughnessMap,material.metalnessMap)
  assert.equal(material.map.colorSpace,T.SRGBColorSpace)
  assert.equal(material.normalMap.colorSpace,T.NoColorSpace)
  assert.equal(selvaTorchRecipe.detail.meters,1.1)
  const lowScene=new T.Scene(),low=selvaTorchMaterial(lowScene,0,0,true)
  assert.equal(low.map.image.width,128)
  assert.equal(surfaceBytes(0),262140)
  scene.add(new T.Mesh(new T.CylinderGeometry(),material))
  scene.add(new T.Mesh(new T.BoxGeometry(),material))
  dispose(scene)
  assert.deepEqual(counts,[1,1,1,1])
  dispose(scene)
  assert.deepEqual(counts,[1,1,1,1])
  dispose(lowScene)
})

test('native retirement/cancellation drops an exclusive pool lease exactly once, preserves stock/other scene',()=>{
  const root=new T.Scene(),current=new T.Scene(),pool=surfacePool({budgetBytes:surfaceBytes(0)})
  const handle=pool.acquire(selvaTorchRecipe,0),m=handle.material,{resources,counts}=countResources(m)
  const stock=new T.MeshStandardMaterial(),geometry=new T.BoxGeometry()
  let stockDisposals=0;stock.addEventListener('dispose',()=>stockDisposals++)
  current.add(new T.Mesh(geometry,stock));root.add(new T.Mesh(new T.BoxGeometry(),m),new T.Mesh(geometry,stock))
  ownSceneLease(root,resources,()=>{handle.release();pool.dispose()})
  assert.throws(()=>ownSceneLease(root,resources,()=>{}),/Duplicate/)
  assert.throws(()=>dispose(root,new Set([m])),/retained elsewhere/)
  assert.equal(pool.stats.bytes,surfaceBytes(0))
  const steps=disposeSteps(root,new Set([geometry,stock]),1)
  assert.equal(steps.next().done,false)
  steps.return()
  assert.deepEqual(counts,[1,1,1,1])
  assert.equal(pool.stats.bytes,0)
  dispose(root,new Set([geometry,stock]))
  assert.deepEqual(counts,[1,1,1,1])
  assert.equal(stockDisposals,0)
  dispose(current)
  assert.equal(stockDisposals,1)
})
