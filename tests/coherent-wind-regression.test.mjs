import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {campaignTreeModel,campaignTreeVariants,campaignTreeWindProfile,campaignLimbAmplitude} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {campaignBarkMaterial} from '../games/divina-comedia/src/tree-bark-material.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {vegetationVertexArrays,vegetationPoseSnapshot,createVegetationWindClock,dispose} from '../engine/src/graphics.js'
import {prepareVegetationPoseFrame} from '../engine/src/vegetation-pose.js'

const I=Array.from(new T.Matrix4().elements,Math.fround)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const center=points=>[0,1,2].map(k=>points.reduce((sum,v)=>sum+v[k],0)/points.length)
function ringsOf(wood){
 const rings=[],seams=wood[2].seams
 // Rounded LOD0 primary trunk has 14-sided rings; stop before branch rings.
 for(let i=0;i<seams.length;i+=2){
  const start=seams[i],end=seams[i+1]
  if(end-start!==14||start!==rings.length*15)break
  rings.push(Array.from({length:14},(_,j)=>start+j))
 }
 assert(rings.length>=5)
 return rings
}

test('rooted wood wind anchors the base, preserves trunk sections and bends thin trees more than thick ones',()=>{
 const bytes=new Uint8Array(32*32*4).fill(220),field={size:32,bytes,bounds:[-80,1/160,1/64],blend:.5,revision:1}
 for(const variant of campaignTreeVariants){
  const model=campaignTreeModel(variant,'directional','weathered',true),wood=model.wood[0],arrays=vegetationVertexArrays(wood,vegetationParts.wood),rings=ringsOf(wood)
  const profile=campaignTreeWindProfile({...vegetationParts.wood,space:'batch',limbAmplitude:campaignLimbAmplitude},model)
  assert(profile.coherentTree)
  const results=[]
  for(const radius of [.30,.75]){
   const scale=radius/model.baseRadius,m=Array.from(new T.Matrix4().compose(new T.Vector3(6,1,9),new T.Quaternion().setFromEuler(new T.Euler(0,.7,0)),new T.Vector3(scale,8/4.5,scale)).elements,Math.fround),matrix=new T.Matrix4().fromArray(m),rest=rings.map(ring=>ring.map(id=>new T.Vector3(...arrays.positions.subarray(id*3,id*3+3)).applyMatrix4(matrix).toArray()))
   let peak=0,widthError=0,rootError=0,limbPeak=0
   // Both calm and storm, identical phase/site for radius comparison.
   for(const strength of [1,2.6])for(let i=0;i<48;i++){
    const snap=vegetationPoseSnapshot({tick:i,time:i*.29,strength,field}),pose=prepareVegetationPoseFrame(snap,{...profile,instanceMatrix:m,modelMatrix:I}),basePose=prepareVegetationPoseFrame(snap,{...profile,limbAmplitude:0,instanceMatrix:m,modelMatrix:I}),sample=(e,id)=>{const p=[0,0,0];e(arrays.positions,id*3,arrays.bend[id],arrays.limbFlex,id*4,null,0,p,0);return p}
    for(let r=0;r<rings.length;r++){
     const posed=rings[r].map(id=>sample(pose,id)),shift=distance(center(posed),center(rest[r]));peak=Math.max(peak,shift)
     if(r===0)rootError=Math.max(rootError,shift)
     for(let k=0;k<7;k++){const d0=distance(rest[r][k],rest[r][k+7]),d1=distance(posed[k],posed[k+7]);widthError=Math.max(widthError,Math.abs(d1-d0)/d0)}
    }
    // Flexible distal branches retain independent local motion under load.
    for(let id=0;id<arrays.bend.length;id+=37)if(arrays.limbGroups[id]&&arrays.limbFlex[4*id+3]>.3)limbPeak=Math.max(limbPeak,distance(sample(pose,id),sample(basePose,id)))
   }
   assert(rootError<1e-6,JSON.stringify({variant,radius,rootError}))
   assert(widthError<.01,JSON.stringify({variant,radius,widthError}))
   assert(peak>.01&&limbPeak>.005,JSON.stringify({variant,radius,peak,limbPeak}))
   results.push(peak)
  }
  assert(results[0]>results[1]*1.25,JSON.stringify({variant,results}))
 }
 // Non-procedural and unarticulated assets stay on the established policy.
 const grass={...vegetationParts.grass,space:'batch'}
 assert.equal(campaignTreeWindProfile(grass,undefined),grass)
 const legacy=campaignTreeModel(campaignTreeVariants[0],'directional','weathered',false)
 assert.equal(campaignTreeWindProfile(grass,legacy),grass)
})

test('coherent woody uniforms share one PBR map lease per recipe and release once',()=>{
 const scene=new T.Scene(),clock=createVegetationWindClock({spatial:true})
 const materials=campaignTreeVariants.map(variant=>{
  const model=campaignTreeModel(variant,'directional','weathered',true),wind=campaignTreeWindProfile({amplitude:.09,flutter:false,space:'batch'},model)
  const mat=campaignBarkMaterial(scene,clock,wind,{},true)
  assert.equal(campaignBarkMaterial(scene,clock,wind,{},true),mat)
  scene.add(new T.Mesh(new T.BoxGeometry(1,1,1),mat));return mat
 })
 const [a,b]=materials
 assert.notEqual(a,b);for(const map of ['map','normalMap','roughnessMap','metalnessMap'])assert.equal(a[map],b[map])
 assert.equal(a.customProgramCacheKey(),b.customProgramCacheKey())
 const shader=mat=>{const s={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};mat.onBeforeCompile(s);return s}
 const x=shader(a),y=shader(b);assert.notDeepEqual(x.uniforms.coherentTreeGeometry.value.toArray(),y.uniforms.coherentTreeGeometry.value.toArray())
 for(const map of ['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness'])assert.equal(x.uniforms[map].value,y.uniforms[map].value)
 const objects=[a,b,a.map,a.normalMap,a.roughnessMap,...['exposedWoodMap','exposedWoodNormal','exposedWoodRoughness'].map(k=>x.uniforms[k].value)],counts=new Map()
 for(const value of objects){counts.set(value,0);value.addEventListener('dispose',()=>counts.set(value,counts.get(value)+1))}
 dispose(scene);for(const count of counts.values())assert.equal(count,1)
 clock.field.texture.value.dispose()
})
