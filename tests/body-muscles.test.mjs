import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {data,humans} from './body-rig.mjs'
import {flexionClip,muscleOverlay} from '../engine/src/body-muscle-view.js'
import {shortening} from '../engine/src/body-muscles.js'

function subject(source){
  const rig=humans.humanRig(new T.Group(),source)
  rig.source=source
  const mesh=humans.bodyMesh(rig.root,rig.skeleton,source,{fullHead:true,color:()=>({r:1,g:1,b:1})})
  const mixer=new T.AnimationMixer(rig.root)
  const action=mixer.clipAction(flexionClip(rig,mesh.units)).play()
  action.paused=true
  action.clampWhenFinished=true
  action.setLoop(T.LoopOnce,1)
  function pose(degrees){
    action.time=degrees
    mixer.update(0)
    rig.root.updateMatrixWorld(true)
    return mesh.units.map(u=>mesh.morphTargetInfluences[mesh.morphTargetDictionary[u.id]])
  }
  return {rig,mesh,pose}
}

function peak(delta){
  let max=0
  for(let i=0;i<delta.length;i+=3)max=Math.max(max,Math.hypot(delta[i],delta[i+1],delta[i+2]))
  return max
}

test('local contractions are zero at rest, continuous and invariant to root motion, scale and quaternion sign',()=>{
  for(const source of [data.man,data.woman.detail]){
    const {rig,mesh,pose}=subject(source)
    const overlay=muscleOverlay(rig,mesh)
    let previous=pose(0)
    assert.deepEqual(previous,[0,0,0,0])
    const volumes=[]
    for(let degrees=0;degrees<=120;degrees+=2){
      const weights=pose(degrees)
      assert.equal(weights[3],0)
      overlay.update()
      const parts=rig.root.getObjectByName('Flexores anatômicos').children
      for(const [i,u] of mesh.units.entries()){
        const {x,y,z}=parts[3*i].scale
        volumes[i]??=x*y*z
        assert(Math.abs(x*y*z/volumes[i]-1)<1e-6)
        assert(weights[i]>=previous[i]-1e-8&&weights[i]<=1&&weights[i]-previous[i]<.03)
        const q=rig.list[u.joint].quaternion
        assert.equal(shortening(u,q),shortening(u,new T.Quaternion(-q.x,-q.y,-q.z,-q.w)))
      }
      previous=weights
    }
    assert(previous[0]>.5&&previous[2]>.5)
    const local=mesh.morphTargetInfluences.slice()
    rig.root.position.set(100,30,-37)
    rig.root.rotation.set(.1,1,1)
    rig.root.scale.set(.9,1.1,1)
    rig.root.updateMatrixWorld(true)
    assert.deepEqual(mesh.morphTargetInfluences,local)
    rig.bones.upperarm_l.rotateZ(1)
    rig.root.updateMatrixWorld(true)
    assert.deepEqual(mesh.morphTargetInfluences.slice(0,4),previous)
    overlay.dispose()
    assert(!rig.root.getObjectByName('Flexores anatômicos'))
  }
})

test('cached skins retain independent pose coefficients and a local, finite surface basis on both LODs',()=>{
  for(const source of [data.man,data.man.detail]){
    const {mesh,pose}=subject(source)
    const other=humans.humanRig(new T.Group(),source)
    const copy=humans.bindHumanMesh(other.root,other.skeleton,mesh)
    const folded=pose(100)
    other.root.updateMatrixWorld(true)
    assert(copy.morphTargetInfluences.every(x=>x===0))
    assert.equal(copy.geometry,mesh.geometry)
    assert(folded[0]>0)
    for(const u of mesh.units){
      const n=peak(u.delta)
      assert(n>.004&&n<.02)
      assert(u.normal.every(Number.isFinite))
      let affected=0
      for(let i=0;i<u.delta.length;i+=3){
        if(!u.delta[i]&&!u.delta[i+1]&&!u.delta[i+2])continue
        affected++
        const vertex=i/3
        assert(vertex<source.bodyCount)
        assert(Math.sign(source.points[i])===Math.sign(u.start.x))
        assert(source.joints.slice(4*vertex,4*vertex+4).includes(u.parent))
      }
      assert(affected>25&&affected<source.bodyCount*.15)
    }
    assert.deepEqual(pose(0),[0,0,0,0])
  }
})

test('soft tissue damps the surface response at equal joint angle without changing rest mass or rig',()=>{
  const peaks=[]
  for(const fat of [-1,1]){
    const recipe={model:'woman',body:{height:1.56,upperArmLength:-1,forearmLength:1,fat,muscle:1}}
    const {source}=humans.humanCharacter(new T.Group(),data,{character:{model:'woman'},actions:[]},{recipe})
    const rest=structuredClone(source.physics)
    const {mesh,pose}=subject(source)
    peaks.push(pose(110)[0]*peak(mesh.units[0].delta))
    assert.deepEqual(source.physics,rest)
  }
  assert(peaks[0]>peaks[1]&&peaks[1]>.001)
})

test('jaw and limb channels compose on the same high detail skin, including normal targets',()=>{
  const rig=humans.humanCharacter(new T.Group(),data,{character:{model:'woman'},actions:[]},{closeup:true})
  const mesh=humans.bodyMesh(rig.root,rig.skeleton,rig.source,{fullHead:true,color:()=>({r:1,g:1,b:1})})
  const face=rig.face({skin:0xaa7755,mesh})
  const {position,normal}=mesh.geometry.morphAttributes
  assert.equal(position.length,5+14+10+2)
  assert.equal(position.at(-1).name,'expression_bite')
  assert.equal(normal.length,position.length)
  const mixer=new T.AnimationMixer(rig.root)
  mixer.clipAction(flexionClip(rig,mesh.units)).play()
  mixer.setTime(90)
  face.animate(.4,.63,0)
  rig.root.updateMatrixWorld(true)
  assert.equal(mesh.morphTargetInfluences[0],.63)
  assert(mesh.morphTargetInfluences[mesh.morphTargetDictionary.flex_lowerarm_l]>.25)
  assert.equal(mesh.morphTargetInfluences[mesh.morphTargetDictionary.flex_calf_r],0)
  face.animate(.6,0,0)
  rig.root.updateMatrixWorld(true)
  assert.equal(mesh.morphTargetInfluences[0],0)
  assert(mesh.morphTargetInfluences[mesh.morphTargetDictionary.flex_lowerarm_l]>.25)
})

// Compare identical poses with and without the muscular field. Evaluate the
// same radial compensation used by the render shader after linear skinning.
function volume(mesh,source){
  const point=new T.Vector3(),center=new T.Vector3(),edge=new T.Vector3()
  const {points,indices,pivots}=source
  const surface=new Float64Array(points.length)
  for(let i=0,j=0;i<points.length;i+=3,j+=4){
    mesh.getVertexPosition(i/3,point)
    if(pivots[j+3]){
      center.fromArray(pivots,j)
      const length=edge.fromArray(points,i).distanceTo(center)
      mesh.applyBoneTransform(i/3,center)
      const loss=length/Math.max(.0001,point.distanceTo(center))-1
      point.lerp(center,-pivots[j+3]*T.MathUtils.clamp(loss,0,.36))
    }
    point.toArray(surface,i)
  }
  let sum=0
  for(let i=0;i<indices.length;i+=3){
    point.fromArray(surface,3*indices[i])
    center.fromArray(surface,3*indices[i+1])
    edge.fromArray(surface,3*indices[i+2])
    sum+=point.dot(center.cross(edge))
  }
  return sum/6
}

test('isolated hinge motion keeps signed volume near rest across shape extremes',t=>{
  for(const recipe of [{model:'man'},{model:'woman'},{model:'man',body:{muscle:1,fat:-1}},
    {model:'man',body:{muscle:-1,fat:1}},
    {model:'woman',body:{height:1.56,upperArmLength:-1,muscle:1,fat:1}}]){
    const {source}=humans.humanCharacter(new T.Group(),data,{character:{model:recipe.model},actions:[]},{recipe})
    const {rig,mesh,pose}=subject(source)
    const rest=source.physics.volume
    let drift=0,change=0,peakMm=0
    for(const d of [0,60,90,120]){
      pose(d)
      // Do not include a shoulder drop in a measurement of the elbow.
      for(const u of mesh.units)rig.list[u.parent].quaternion.fromArray(source.rig[u.parent][3])
      rig.root.updateMatrixWorld(true)
      const active=volume(mesh,source)
      peakMm=Math.max(peakMm,1000*peak(mesh.units[0].delta)*mesh.morphTargetInfluences[0])
      mesh.morphTargetInfluences.fill(0)
      const control=volume(mesh,source)
      drift=Math.max(drift,Math.abs(active/rest-1))
      change=Math.max(change,Math.abs(active-control)/rest)
    }
    t.diagnostic(JSON.stringify({recipe,drift,change,peakMm}))
    assert(drift<.003)
    assert(change<.0006)
    assert(peakMm>1&&peakMm<25)
  }
})

test('regional pulls respond to their own joints at both detail levels',()=>{
  for(const source of [data.man,data.woman.detail]){
    const {rig,mesh}=subject(source)
    assert.equal(mesh.regions.length,14)
    for(const region of mesh.regions){
      const joint=rig.list[region.joint]
      joint.rotateX(.4)
      rig.root.updateMatrixWorld(true)
      const active=mesh.regions.filter(u=>mesh.morphTargetInfluences[mesh.morphTargetDictionary[u.id]]>0)
      assert.deepEqual(active.map(u=>u.id),[region.id])
      const d=peak(region.delta)
      assert(d>.0001&&d<.012,region.id+' '+d)
      joint.quaternion.copy(region.rest)
    }
  }
})

test('expression fields move the face without affecting the neck, trunk or resting jaw',()=>{
  for(const closeup of [false,true]){
    const rig=humans.humanCharacter(new T.Group(),data,{character:{model:'woman'},actions:[]},{closeup})
    const mesh=humans.bodyMesh(rig.root,rig.skeleton,rig.source,{fullHead:true,color:()=>({r:1,g:1,b:1})})
    const face=rig.face({skin:0xaa7755,mesh})
    for(const id of ['smile','brow','purse','blink','cheek','press','frown','stretch']){
      face.animate(0,0,id==='blink'?1:0,{[id]:1})
      const index=mesh.morphTargetDictionary['expression_'+id]
      assert.equal(mesh.morphTargetInfluences[index],1)
      assert.equal(mesh.morphTargetInfluences[0],0)
      const delta=mesh.geometry.morphAttributes.position[index].array
      assert(peak(delta)>.0001,id)
      for(let i=0;i<delta.length;i+=3)if(rig.source.pattern[i+1]<1.54)
        assert(!delta[i]&&!delta[i+1]&&!delta[i+2])
    }
    face.animate(0,0,0)
    assert(mesh.morphTargetInfluences.every(x=>x===0))
  }
})
