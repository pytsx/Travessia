import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Quaternion, Ray, Vector3 } from 'three'
import { createNativeHandCatalog, createHandGestureSampler } from '@travessia/engine/hand-poses'
import { nativeHands } from './native-hands.mjs'

// A separating plane is sufficient for the simple contacts. For crossing
// fingers, narrow the test to overlapping triangles and test both sets of
// edges against the other triangle. Non-coplanar surface crossings only.
const ray = new Ray(), hit = new Vector3()
function pierces(a,b) {
  return a.some((p,i)=>{
    ray.origin.copy(p)
    ray.direction.subVectors(a[(i+1)%3],p)
    const length = ray.direction.lengthSq()
    ray.direction.normalize()
    return ray.intersectTriangle(...b,false,hit) && hit.distanceToSquared(p)<=length
  })
}
function verifySurfaces(faces,left,right,label) {
  const lo = Math.min(...left.map(p=>p.x)), hi = Math.max(...right.map(p=>p.x))
  if(lo>hi)return lo-hi
  const candidates = (indices,points)=>indices.flatMap(face=>{
    const tri=face.map(i=>points[i])
    if (tri.every(p=>p.x<lo)||tri.every(p=>p.x>hi))return []
    return [{tri,box:new Box3().setFromPoints(tri)}]
  })
  const a=candidates(faces.l,left), b=candidates(faces.r,right)
  for(const x of a)for(const y of b){
    if(x.box.intersectsBox(y.box))assert.ok(!pierces(x.tri,y.tri)&&!pierces(y.tri,x.tri),label)
  }
  return lo-hi
}
function closest(points, digit) {
  return points.filter(p=>p.joint.startsWith(digit)).reduce((a,b)=>
    (a.joint.endsWith('_l')?a.x<b.x:a.x>b.x)?a:b)
}
for (const model of ['man','woman']) {
  test(model+' • native paired contacts, crossings and index isolation in 1P and 3P',()=>{
    const {reset,bones,view,vertices,faces,clips}=nativeHands(model)
    const catalog=createNativeHandCatalog(model)
    for(const side of ['l','r'])assert.ok(faces[side].length>1000)
    for(const name of ['join-palms','touch-indices','cross-indices','interlace','disentangle','lift-woven-indices']){
      const prepare = b=>createHandGestureSampler(b,clips,catalog,name)
      const world=prepare(bones), first=prepare(view.bones)
      const held = [bones,view.bones].map(b=>createHandGestureSampler(b,clips,catalog,'interlace'))
      const overlay=name==='lift-woven-indices'
      let last, initial
      for(let i=0;i<=60;i++){
        reset()
        if(overlay)for(const apply of held)apply(1)
        const snap=()=>Object.entries(bones).filter(([n])=>/^(upperarm|lowerarm|hand|index|ring|middle|pinky|thumb)_/.test(n))
          .map(([n,b])=>[n,b.quaternion.clone()])
        const before=overlay&&snap()
        world(i/60);first(i/60)
        const label=model+' '+name+' at '+i
        for(const [n,r] of snap()){
          if(last)assert.ok(r.angleTo(last[n])<.06,label+' jump '+n)
          if(/^hand_/.test(n))assert.ok(r.angleTo(new Quaternion())<.951,label+' wrist')
          if(overlay&&!n.startsWith('index_'))assert.deepEqual(r,before.find(([id])=>n===id)[1])
        }
        last=Object.fromEntries(snap())
        for(const fp of [false,true]){
          const left=vertices('l',fp),right=vertices('r',fp)
          const gap=verifySurfaces(faces,left,right,label)
          if (name==='join-palms'||name==='touch-indices'){
            assert.ok(gap>0,label+' '+gap)
            const digit=name==='join-palms'?'hand':'index'
            if(i===60)assert.ok(closest(left,digit).distanceTo(closest(right,digit))<.003,label)
          }
          if(name==='cross-indices'&&i===60)assert.ok(closest(left,'index').x<closest(right,'index').x)
          if(name==='interlace'&&i===60){
            const row=['index','middle','ring'].flatMap(d=>[closest(left,d),closest(right,d)])
            for(let j=0;j<row.length;j+=2)assert.ok(row[j].x<row[j+1].x,label)
            for(let j=1;j<row.length;j++)assert.ok(row[j-1].y>row[j].y,label)
          }
          if(overlay&&!fp){
            const tips=[left,right].map(ps=>closest(ps,'index').y)
            initial??=tips
            if(i===60)assert.ok(tips.every((y,j)=>y-initial[j]>.01),label)
          }
        }
      }
    }
    view.dispose()
  })
}

function fingerRegions(faces,points) {
  const fingers=['index','middle','ring','pinky','thumb']
  const regions=fingers.map(name=>faces.filter(face=>
    face.every(i=>points[i].joint.startsWith(name))))
  return (ps,label)=>{
    const sets=regions.map(region=>{
      const tris=region.map(face=>face.map(k=>ps[k]))
      const box=new Box3().setFromPoints(tris.flat())
      return {box,tris:tris.map(tri=>({tri,box:new Box3().setFromPoints(tri)}))}
    })
    for(let j=0;j<sets.length;j++)for(let k=0;k<j;k++){
      if(!sets[j].box.intersectsBox(sets[k].box))continue
      for(const a of sets[j].tris){
        if(!a.box.intersectsBox(sets[k].box))continue
        for(const b of sets[k].tris)if(a.box.intersectsBox(b.box)){
          assert.ok(!pierces(a.tri,b.tri)&&!pierces(b.tri,a.tri),
            [label,fingers[j],fingers[k]].join(' '))
        }
      }
    }
  }
}

// Include Studio's explicit rest/support tracks when evaluating a mask.
// With arbitrary underlying mixer poses the host owns all unmasked digits.
test('native Studio poses keep separate fingers clear within each hand',async()=>{
  const {score,initial}=await import('../studio/hand-score.js')
  const {createHandPerformance}=await import('@travessia/engine/hand-poses')
  for(const model of ['man','woman']){
    const {reset,bones,view,vertices,faces,clips}=nativeHands(model)
    const catalog=createNativeHandCatalog(model)
    for(const side of ['l','r']){
      const check=fingerRegions(faces[side],vertices(side))
      for(const [primary,gesture] of Object.entries(catalog.gestures)){
        if(!gesture.hands.includes(side))continue
        const {config}=score({...initial,model,primary,duration:1})
        const plan=createHandPerformance(bones,clips,catalog,config)
        const steps=/^(open|close|grab|release|pinch)-|^lift-woven/.test(primary)?20:1
        for(let i=0;i<=steps;i++){
          reset()
          plan.sample(i/steps)
          const ps=vertices(side)
          check(ps,[model,primary,side,i].join(' '))
        }
      }
    }
    view.dispose()
  }
})

test('authored score • both mesh surfaces remain separated across cuts, fades and index overlay',async()=>{
  const {compileHandSequence}=await import('@travessia/engine/hand-poses')
  const {default:example}=await import('../engine/examples/hand-sequence.json',{with:{type:'json'}})
  for(const model of ['man','woman']){
    const {reset,bones,view,vertices,faces,clips}=nativeHands(model)
    const plan=compileHandSequence({...example,model})
    const body=plan.bind(bones,clips), arms=plan.bind(view.bones,clips)
    const left=fingerRegions(faces.l,vertices('l')),right=fingerRegions(faces.r,vertices('r'))
    for(let i=0;i<=plan.duration*60;i++){
      reset()
      body.sample(i/60)
      arms.sample(i/60)
      for(const fp of [false,true]){
        const label=[model,fp,i].join(' ')
        const l=vertices('l',fp),r=vertices('r',fp)
        verifySurfaces(faces,l,r,label)
        left(l,label+' left')
        right(r,label+' right')
      }
    }
    view.dispose()
  }
})
