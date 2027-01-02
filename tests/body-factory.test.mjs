import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {bodyAttributes,createHumanBody,humanAnatomy,humanSurface} from '@travessia/engine/body-factory'
import {data,humans} from './body-rig.mjs'
import {defineGame} from '@travessia/engine'
import {gameSpec} from '../games/veredas/game.js'

const bones=humanAnatomy()
const source=humanSurface(bones)
test('body controls preserve skeleton, joint weights, soles and triangle identity',()=>{
  for(const base of [source,humanSurface(bones,true),data.man,data.woman]){
    const original=base.points.slice()
    for(const value of [-1,1]){
      const variant=createHumanBody(base,Object.fromEntries(bodyAttributes.map(key=>[key,value])))
      for(const key of ['rig','indices','weights','joints'])assert.equal(variant[key],base[key])
      for(const key of ['points','normals','lipTint','occlusion'])assert.ok(variant[key].every(Number.isFinite))
      assert.ok(variant.indices.every(i=>i>=0 && i<variant.points.length/3))
      for(let i=0;i<variant.points.length;i+=3){
        if(original[i+1]<.09)assert.deepEqual(variant.points.slice(i,i+3),original.slice(i,i+3))
        const j=i/3*4
        assert.ok(Math.abs(variant.weights.slice(j,j+4).reduce((a,b)=>a+b,0)-1)<.001)
      }
    }
    assert.deepEqual(base.points,original)
  }
})

test('each control deforms the surface independently and cached edits never accumulate',()=>{
  const neutral=createHumanBody(source)
  for(const key of bodyAttributes){
    const body=createHumanBody(source,{[key]:.8})
    assert.ok(body.points.some((x,i)=>Math.abs(x-neutral.points[i])>.0004),key)
    assert.equal(createHumanBody(body,{[key]:.8}),body)
    assert.deepEqual(createHumanBody(body).points,neutral.points)
  }
  assert.equal(createHumanBody(source,{muscle:.4,mass:.1}),createHumanBody(source,{mass:.1,muscle:.4}))
})

test('game configuration and per-actor overrides produce independent animated rigs',()=>{
  const spec=defineGame({...gameSpec,character:{...gameSpec.character,body:{muscle:.6}}})
  const parent=new Group()
  const a=humans.humanCharacter(parent,data,spec)
  const b=humans.humanCharacter(parent,data,spec,{body:{belly:.4}})
  assert.equal(a.source.body.muscle,.6)
  assert.equal(b.source.body.belly,.4)
  assert.equal(b.source.body.muscle,0)
  assert.notEqual(a.skeleton,b.skeleton)
  assert.deepEqual(a.skeleton.boneInverses,b.skeleton.boneInverses)
  for(const body of [null,[],{unknown:0},{mass:NaN},{hips:-1.01},{jaw:'1'}]){
    assert.throws(()=>defineGame({...gameSpec,character:{...gameSpec.character,body}}))
    assert.throws(()=>humans.humanCharacter(parent,data,spec,{body}))
  }
  assert.equal(parent.children.length,2)
})

test('procedural skin has closed seams, consistent winding and ten independently weighted fingers',()=>{
  for(const skin of [source,humanSurface(bones,true)]){
    const {points,indices,weights,joints,rig,beds,bodyCount}=skin
    assert.ok(points.length/3 < 65536)
    assert.equal(skin.pigment.length,points.length)
    assert.equal(beds.length,bodyCount*3)
    const edges=new Map(),distal=new Set()
    for(let i=0;i<indices.length;i+=3){
      for(let k=0;k<3;k++){
        const a=indices[i+k],b=indices[i+(k+1)%3]
        const key=Math.min(a,b)*65536+Math.max(a,b)
        const order=a<b?1:-1
        if(edges.has(key)){
          assert.equal(edges.get(key),-order)
          edges.set(key,0)
        }else edges.set(key,order)
      }
    }
    for(const edge of edges.values())assert.equal(edge,0)
    for(let i=0;i<joints.length;i++){
      if(weights[i]>.9 && /^(thumb|index|middle|ring|pinky)_03_[lr]$/.test(rig[joints[i]][0]))distal.add(joints[i])
    }
    assert.equal(distal.size,10)
    // Each mirrored forefoot has five nail beds over distinct toe tips.
    assert.equal(skin.toeBeds.length,15)
    for(const sign of [-1,1])for(let k=0;k<15;k+=3){
      const x=skin.toeBeds[k], z=skin.toeBeds[k+1]
      let nearest=Infinity
      for(let i=0;i<beds.length;i+=3){
        if(points[i+1]<.05 && points[i+1]>.01)
          nearest=Math.min(nearest,Math.hypot(sign*points[i]*1000-x,points[i+2]*1000-z))
      }
      assert.ok(nearest<4.8)
    }
  }
})

test('speaking face uses a compact skin and preserves the neck seam under motion',()=>{
  const rig=humans.humanCharacter(new Group(),{man:createHumanBody(source),clips:{}},
    {character:{model:'man'},actions:[]})
  const body=humans.bodyMesh(rig.root,rig.skeleton,rig.source,{color:()=>({r:.8,g:.5,b:.4})})
  const {jaw,animate}=rig.face({skin:0xcc9875,hair:0x422114})
  assert.equal(body.geometry.index.count+jaw.geometry.index.count,source.indices.length)
  assert.equal(body.geometry.attributes.position.count,source.bodyCount)
  assert.ok(jaw.geometry.attributes.position.count<source.bodyCount)
  animate(.2,.7,.1)
  assert.equal(jaw.morphTargetInfluences[0],.7)
  for(const mesh of [body,jaw]){
    assert.equal(mesh.skeleton,rig.skeleton)
    const {index,attributes}=mesh.geometry
    assert.ok(index.array.every(i=>i<attributes.position.count))
    for(const attribute of Object.values(attributes)){
      assert.equal(attribute.count,attributes.position.count)
      assert.ok(attribute.array.every(Number.isFinite))
    }
  }
})

test('procedural close-up preserves the original bind pose and normalized influences',()=>{
  for(const model of ['man','woman']){
    const rig=humans.humanCharacter(new Group(),data,{character:{model},actions:[]},{closeup:true})
    const {indices,points,weights,rig:bind}=rig.source
    assert.equal(indices.length,source.indices.length)
    assert.ok(indices.length>=4*data[model].indices.length)
    assert.equal(bind,data[model].rig)
    assert.ok(points.every(Number.isFinite))
    assert.ok(indices.every(i=>i<points.length/3))
    for(let i=0;i<weights.length;i+=4)assert.ok(Math.abs(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]-1)<.001)
  }
})
