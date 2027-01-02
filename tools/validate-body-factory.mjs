import assert from 'node:assert/strict'
import {Matrix4,Vector3,Quaternion} from 'three'
import {compileHumanBody,recipeAttributes,proportionLimits} from '@travessia/engine/body-factory'
import {actors} from '../games/divina-comedia/src/procedural-pilgrim.js'

const referenceProfile=process.argv[3]
const library=await actors(), count=Number(process.argv[2]??2000)
assert(Number.isSafeInteger(count)&&count>0)
assert.deepEqual(library.man.indices,library.woman.indices)
const motion=['idle','walk','run','attack','jump','crouch-idle','sit-enter','guard']
const one=new Vector3(1,1,1)
const limits=Object.fromEntries(Object.keys(proportionLimits).map(k=>[k,[Infinity,-Infinity]]))
let corrected=0,poses=0,min=Infinity,max=0
function verifyPose(body,clip,k,samples){
  const frames=[],pos={},tracks=new Map(clip.tracks.map(t=>[t.name,t.values]))
  const {segments}=body.physics
  for(const [id,parent,offset,rot] of body.rig){
    const v=new Vector3(...offset),q=new Quaternion(...rot)
    const t=tracks.get(id+'.quaternion')
    if(t)q.fromArray(t,k*4)
    assert(Math.abs(q.length()-1)<1e-4)
    if(id==='pelvis')v.fromArray(tracks.get('pelvis.position'),3*k).add(new Vector3(...body.pelvisDelta))
    const frame=new Matrix4().compose(v,q,one)
    if(parent>=0)frame.premultiply(frames[parent])
    frames.push(frame)
    pos[id]=new Vector3().setFromMatrixPosition(frame)
  }
  for(const side of ['l','r'])for(const [a,b] of [
    ['upperarm','lowerarm'],['lowerarm','hand'],['thigh','calf'],['calf','foot']
  ]){
    const id=a+'_'+side
    assert(Math.abs(pos[id].distanceTo(pos[b+'_'+side])-segments[id].length)<1e-5,id)
  }
  // Opposing knees, ankles, elbows and wrists in non-crossing actions.
  for(const id of ['calf','foot','lowerarm','hand']){
    const a=id+'_l',b=id+'_r',distance=pos[a].distanceTo(pos[b])
    assert(distance>.72*(segments[a].radius+segments[b].radius),clip.name+' '+id)
  }
  // Sample skinned vertices at the hinges in the posed reference frames.
  const delta=frames.map((m,i)=>m.clone().multiply(samples.inverse[i]))
  for(const {a,b,f,rest,pivot,influence} of samples.skin){
    const blend=p=>p.clone().applyMatrix4(delta[a]).lerp(p.clone().applyMatrix4(delta[b]),f)
    const r=rest.distanceTo(pivot), deformed=blend(rest).distanceTo(blend(pivot))
    const corrected=deformed*(1+Math.max(0,Math.min(.36,r/Math.max(.0001,deformed)-1))*influence)
    assert(corrected>=deformed-1e-6 && corrected>.55*r && corrected<=1.12*r,clip.name+' hinge collapse')
  }
  for(const id of ['thigh','calf']){
    const next=id==='thigh'?'calf':'foot'
    const clearance=.70*(segments[id+'_l'].radius+segments[id+'_r'].radius)
    const left=new Vector3(),right=new Vector3()
    for(let i=0;i<=4;i++)for(let j=0;j<=4;j++){
      left.lerpVectors(pos[id+'_l'],pos[next+'_l'],i/4)
      right.lerpVectors(pos[id+'_r'],pos[next+'_r'],j/4)
      assert(left.distanceTo(right)>clearance,clip.name+' leg overlap')
    }
  }
  poses++
}
for(let seed=0;seed<count;seed++){
  const model=seed%2?'woman':'man'
  const body=compileHumanBody(library,{seed,model,referenceProfile})
  if(body.correction)corrected++
  const {mass,segments,proportions}=body.physics
  for(const [key,[lo,hi]] of Object.entries(proportionLimits)){
    const v=proportions[key]
    assert(v>=lo&&v<=hi,seed+' '+key+' '+v)
    limits[key][0]=Math.min(limits[key][0],v)
    limits[key][1]=Math.max(limits[key][1],v)
  }
  min=Math.min(min,mass);max=Math.max(max,mass)
  assert(Math.abs(Object.values(segments).reduce((a,b)=>a+b.mass,0)-mass)<1e-6)
  assert.equal(body.indices,library[model].indices)
  const bind=[],skin=[],seen=new Map()
  for(const [,parent,p,q] of body.rig){
    const frame=new Matrix4().compose(new Vector3(...p),new Quaternion(...q),one)
    bind.push(parent<0?frame:frame.premultiply(bind[parent]))
  }
  for(let i=0;i<body.points.length;i+=3){
    assert(Number.isFinite(body.points[i]+body.points[i+1]+body.points[i+2]))
    const j=i/3*4,w=body.weights
    if(body.pivots[j+3]>.45){
      const a=body.joints[j],b=body.joints[j+1],key=a+':'+b
      const n=seen.get(key)??0
      if(n%20===0)skin.push({a,b,f:w[j+1],rest:new Vector3().fromArray(body.points,i),
        pivot:new Vector3().fromArray(body.pivots,j),influence:body.pivots[j+3]})
      seen.set(key,n+1)
    }
    assert(Math.abs(w[j]+w[j+1]+w[j+2]+w[j+3]-1)<1e-5)
  }
  assert.equal(seen.size,6)
  const samples={skin,inverse:bind.map(m=>m.invert())}
  for(const id of motion)verifyPose(body,library.clips[id],seed%25,samples)
  if(seed%250===249)console.log(seed+1,poses)
}
console.table(limits)
console.log({referenceProfile,count,poses,controls:recipeAttributes.length,corrected,min,max})
