import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {projectedAreaMarker,createAreaMarkerLayer} from '@travessia/engine/graphics'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {makeWorld,blank,simulate} from '../studio/world.js'

test('projected disc exactly matches old Divina RingGeometry on actual bank, water and terrain',()=>{
  const g=new Game({...fresh('marker',true),chapter:1,seeds:{1:234891}})
  const field=g.field,x=0,z=20,radius=5
  // Literal prior production geometry oracle, not a second runtime.
  const old=new T.RingGeometry(0,radius,64,20)
  old.rotateX(-Math.PI/2)
  let liquid=0,solid=0
  const p=old.attributes.position
  for(let k=0;k<p.count;k++){
    const wx=x+p.getX(k),wz=z+p.getZ(k)
    let y=field.height(wx,wz)
    if(field.depth(wx,wz)>0){liquid++;y=Math.max(y,field.surface(wx))}
    else solid++
    p.setY(k,y+.105)
  }
  const marker=projectedAreaMarker(field,{x,z,radius,color:0xff3916})
  try{
    assert(liquid>0&&solid>0,{liquid,solid})
    assert.deepEqual(marker.geometry.attributes.position.array,old.attributes.position.array)
    assert.deepEqual(marker.geometry.attributes.uv.array,old.attributes.uv.array)
    assert.deepEqual(marker.geometry.index.array,old.index.array)
    assert.equal(marker.material.uniforms.danger.value.getHex(),0xff3916)
    assert.deepEqual(marker.position.toArray(),[x,0,z])
    assert.equal(marker.material.depthWrite,false)
  }finally{old.dispose();marker.geometry.dispose();marker.material.dispose();g.disposeMotion()}
})
test('charge updates existing marker without geometry scale or lifetime authority; scene rebase and dispose once',()=>{
  let scene=new T.Scene()
  const layer=createAreaMarkerLayer(()=>scene)
  const a={id:1},b={id:2},field={height:()=>0}
  let creates=0,disposes=0
  const create=()=>{creates++;const marker=projectedAreaMarker(field,{x:2,z:3,radius:2,color:0x59cdd0})
    marker.geometry.addEventListener('dispose',()=>disposes++)
    marker.material.addEventListener('dispose',()=>disposes++)
    return marker}
  layer.sync([a],{create,progress:()=>.3})
  const mark=layer.get(a),before=mark.geometry.attributes.position.array.slice()
  layer.sync([a,a],{create,progress:()=>.9})
  assert.equal(creates,1);assert.equal(mark.material.uniforms.charge.value,.9)
  assert.deepEqual(mark.geometry.attributes.position.array,before)
  assert.deepEqual(mark.scale.toArray(),[1,1,1])
  const next=new T.Scene();next.add(mark);scene=next
  for(const item of layer.values())item.position.z+=2
  layer.sync([a,b],{create,progress:()=>.5})
  assert.equal(layer.get(b).parent,next);assert.equal(mark.position.z,5)
  layer.sync([b],{create,progress:()=>1})
  assert.equal(disposes,2);assert.equal(mark.parent,null);assert.equal(layer.size,1)
  layer.clear();layer.clear();assert.equal(disposes,4);assert.equal(layer.size,0)
})
test('Studio actual hills preview generates projected shape but never changes simulation or authored document',()=>{
  const doc={...blank(),relief:'hills',entities:[{id:1,kind:'ball',x:0,z:0,y:0,scale:1,yaw:0,solid:true}]}
  const world=makeWorld(doc),sim=simulate(doc,world),scene=new T.Scene(),layer=createAreaMarkerLayer(scene)
  try{
    sim.step(1/60)
    const before=structuredClone([...sim.positions()]),authored=JSON.stringify(doc),item={shape:'ring',x:0,z:0,radius:2,innerRadius:.5,color:0x59cdd0}
    layer.sync([item],{create:p=>projectedAreaMarker(world.field,p),progress:()=>.65})
    const marker=layer.get(item),p=marker.geometry.attributes.position
    for(let i=0;i<p.count;i++)assert(Math.abs(p.getY(i)-(world.field.height(p.getX(i),p.getZ(i))+.105))<1e-5)
    assert.deepEqual([...sim.positions()],before)
    assert.equal(JSON.stringify(doc),authored)
    assert.equal(sim.shots.length,0);assert.equal(sim.impacts.length,0)
    assert.throws(()=>projectedAreaMarker(world.field,{...item,radius:NaN}),/profile/)
    assert.throws(()=>projectedAreaMarker(world.field,{...item,rings:1000}),/profile/)
  }finally{layer.clear();sim.dispose()}
})
