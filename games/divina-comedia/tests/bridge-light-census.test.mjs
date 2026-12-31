import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {WebGLLights} from 'three/src/renderers/webgl/WebGLLights.js'
import {WebGLPrograms} from 'three/src/renderers/webgl/WebGLPrograms.js'
import {acquireCampaignBridgeLights,reserveCampaignBridgeLights,reserveCampaignIncomingPadding} from '../src/campaign-bridge-lights.js'
const camera=new T.PerspectiveCamera(80,1,.1,320)
camera.position.set(3,4,5);camera.lookAt(0,2,-40);camera.updateMatrixWorld()
const textureTargets=[new T.WebGLRenderTarget(32,32,{type:T.HalfFloatType}),new T.WebGLRenderTarget(32,32,{type:T.UnsignedByteType})]
const programs=textureTargets.map(target=>WebGLPrograms({
 getRenderTarget:()=>target,outputColorSpace:T.SRGBColorSpace,state:{buffers:{depth:{getReversed:()=>false}}},
 toneMapping:T.NoToneMapping,shadowMap:{enabled:true,type:T.PCFShadowMap}
},{get:()=>null},{has:()=>false},{logarithmicDepthBuffer:false,precision:'highp',getMaxPrecision:p=>p},null,{numPlanes:0,numIntersection:0}))
// Real Three cache-key function, no driver compile or drawing claimed.
const geometry=new T.BoxGeometry(1,1,1),mat=[new T.MeshPhongMaterial(),new T.MeshStandardMaterial(),new T.MeshLambertMaterial()]
const representatives=[...mat.map(m=>new T.Mesh(geometry,m)),new T.InstancedMesh(geometry,mat[1],2),new T.SkinnedMesh(geometry,mat[0])]
function point(color,intensity,distance,decay,x,y,z){
 const light=new T.PointLight(color,intensity,distance,decay);light.position.set(x,y,z);return light
}
function regional(scene,count,outgoing){scene.fog=new T.FogExp2(0x332211,.02)
 for(let i=0;i<count;i++)scene.add(point(0xffa755,13,14,1.7,i,2,-43))
 const sun=new T.DirectionalLight(0xffffff,1);sun.castShadow=true;scene.add(sun)
 if(outgoing)reserveCampaignBridgeLights(scene)
}
function view(scene,authority=WebGLLights({})){
 scene.updateMatrixWorld(true)
 const selected=[];scene.traverseVisible(o=>{if(o.isLight&&o.layers.test(camera.layers))selected.push(o)})
 authority.setup(selected);authority.setupView(selected,camera)
 const state=authority.state,points=state.point.map(p=>({color:p.color.toArray(),position:p.position.toArray(),distance:p.distance,decay:p.decay}))
 const keys=programs.flatMap(program=>representatives.map(o=>program.getProgramCacheKey(program.getParameters(o.material,state,selected.filter(l=>l.castShadow),scene,o,[]))))
 return {version:state.version,keys,count:points.length,active:points.filter(p=>p.color.some(v=>v!==0)),shadowCounts:[state.pointShadow.length,state.directionalShadow.length]}
}
function fullRoute(candidate,count){
 const source=new T.Scene(),target=new T.Scene();regional(source,count,true);regional(target,count,true)
 const pad=candidate?reserveCampaignIncomingPadding(source):null
 if(pad)assert.equal(reserveCampaignIncomingPadding(source),pad,'same scene-owned padding')
 const magic=new T.Group();magic.add(point(0xffffff,3,5,2,0,2,-40),point(0xffa34c,2,4.5,2,1,2,-41));source.add(magic)
 const S=WebGLLights({}),D=WebGLLights({}),initial=view(source,S)
 const lease=acquireCampaignBridgeLights(source),root=new T.Group(),fixed=new Set(source.children);fixed.delete(magic)
 assert(!pad||fixed.has(pad.root))
 lease.mount(root);source.add(root)
 lease.lights.forEach((l,i)=>{l.intensity=11+Math.sin(1.3*5+i);l.position.set(i-1,3.24,-82-i*8)})
 const entry=view(source,S)
 // Match campaign moveScene: only bridge root and portable actors/lights
 // travel. Static scene-owned source padding DOES NOT cross the rebase.
 for(const child of [...source.children])if(!fixed.has(child))target.add(child)
 root.position.z=260
 const seam=view(target,D);assert(!pad||pad.root.parent===source)
 // Same reversible mirror crossing. Return source retains the warmed
 // census; staged destination's own outgoing pair is still fixed there.
 source.add(magic,root);root.position.z=0
 const returned=view(source,S);target.add(magic,root);root.position.z=260
 const arrived=view(target,D)
 const next=acquireCampaignBridgeLights(target),nextRoot=new T.Group()
 next.mount(nextRoot);target.add(nextRoot)
 next.lights.forEach((l,i)=>{l.intensity=11+Math.sin(2.1*5+i);l.position.set(i-1,3.24,-71-i*8)})
 const nextEntry=view(target,D)
 return {initial,entry,seam,returned,arrived,nextEntry,pad,lease}
}
test('actual Three shader key census: B rebase adds a point-light variant; C stable source prime/rebase/arrival/next entry at q1 and q2',()=>{
 for(const count of [4,6]){
  const b=fullRoute(false,count),c=fullRoute(true,count)
  assert.equal(b.initial.count,count+4);assert.equal(b.entry.count,count+4);assert.equal(b.seam.count,count+6)
  assert.notDeepEqual(b.entry.keys,b.seam.keys,'B mismatches warmed source count at seam')
  for(const phase of ['initial','entry','seam','returned','arrived','nextEntry']){
   assert.equal(c[phase].count,count+6,phase)
   assert.deepEqual(c[phase].keys,c.initial.keys,phase+' representative material key unchanged across HDR/mirror contexts')
   assert.deepEqual(c[phase].active,b[phase].active,phase+' original light uniforms unchanged')
   assert.deepEqual(c[phase].shadowCounts,b[phase].shadowCounts)
  }
  assert.equal(c.entry.version,c.initial.version);assert.equal(c.returned.version,c.initial.version);assert.equal(c.nextEntry.version,c.arrived.version)
  assert(c.pad.lights.every(l=>l.intensity===0&&!l.castShadow&&!c.lease.lights.includes(l)))
  console.log('real shader census',JSON.stringify({torch:count,B:[b.initial.count,b.entry.count,b.seam.count,b.arrived.count],C:[c.initial.count,c.entry.count,c.seam.count,c.arrived.count],keys:representatives.length*textureTargets.length,exactActive:true}))
 }
})
test('source without outgoing reserve cannot pad: final/free scene never receives anonymous lights',()=>{
 const scene=new T.Scene();regional(scene,4,false)
 assert.throws(()=>reserveCampaignIncomingPadding(scene),/requires a real outgoing reserve/)
 assert.equal(view(scene).count,4)
})
