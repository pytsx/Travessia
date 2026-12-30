import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {solveRootGrounding,rootGroundOffset,scaleRootGroundAnchors} from '../engine/src/root-grounding.js'
import {vegetationVertexArrays,vegetationGeometry,createVegetationWindClock,createVegetationBranchView,createVegetationRootView,applyVegetationWind,applyVegetationRootGrounding} from '../engine/src/vegetation.js'
import {createVegetationBranchTable} from '../engine/src/vegetation-branch-response.js'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {vegetationPoseSnapshot,evaluateVegetationPose} from '../engine/src/vegetation-pose.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {campaignTreeVariant} from '../games/divina-comedia/src/campaign-tree-visual.js'
const opts={directional:true,woodStyle:'weathered',articulated:true,barkUV:'metric',rootGrounding:true}
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],p=(a,i)=>new T.Vector3().fromArray(a,i*3)
const models=new Map(['forest_oak_young','forest_oak_mature'].map(id=>[id,generateProceduralTree(proceduralTreeVariants[id],opts)]))
const matrix=(o,m)=>new T.Matrix4().compose(new T.Vector3(o.x,o.y,o.z),new T.Quaternion().setFromEuler(new T.Euler(0,o.spin,0)),new T.Vector3(o.r/m.radius,o.h/m.height,o.r/m.radius)).elements.map(Math.fround)
const transformed=(p,m)=>new T.Vector3(...p).applyMatrix4(new T.Matrix4().fromArray(m))
test('canonical root attributes across LODs, exact trunk upper geometry and shared real bark',()=>{
 for(const [id,m] of models){const old=generateProceduralTree(proceduralTreeVariants[id],{...opts,rootGrounding:false});assert.equal(JSON.stringify(m.leaf),JSON.stringify(old.leaf));assert.equal(JSON.stringify(m.sectors),JSON.stringify(old.sectors))
  for(let lod=0;lod<3;lod++){const w=m.wood[lod],a=vegetationVertexArrays(w,vegetationParts.wood),g=vegetationGeometry(w,vegetationParts.wood)
   assert.equal(JSON.stringify(w[0]),JSON.stringify(old.wood[lod][0]));assert.deepEqual(w[1],old.wood[lod][1]);assert.equal(g.attributes.rootGround.count,a.positions.length/3)
   for(let i=0;i<a.bend.length;i++){const x=a.rootGround[i*3],y=a.rootGround[i*3+1];if(x!==21||y!==21)assert.equal(a.bend[i],0)}
   for(const plate of w[2].bark?.panels??[]){for(const {top,bottom} of plate.rim)assert.deepEqual(a.rootGround.slice(top*3,top*3+3),a.rootGround.slice(bottom*3,bottom*3+3))}
   g.dispose()
  }
 }
})
test('actual four Selva seeds, grounded terminal rings and intermediate support, unchanged owner stem orientation',()=>{
 let total=0,floats=0,max=0,visible=0,mid=0
 for(const seed of [234890,41,7129,16547]){
  const g=new Game({...fresh('root'),chapter:0,origin:'fire',seeds:{0:seed}})
  try{for(const o of g.scenery.filter(x=>x.kind==='tree'||x.kind==='cypress')){
   const m=models.get(campaignTreeVariant(seed,o)),M=matrix(o,m),anchors=m.wood[0][2].rootGroundAnchors,ground=(x,z)=>g.field.height(x,z),s=solveRootGrounding(anchors,M,ground)
   assert(s,'all actual root owners within bounded range');assert(M[4]===0&&M[6]===0,'stem remains upright')
   total++;max=Math.max(max,s.maxAbs);assert(s.baseOffset<=0);assert(s.offsets.slice(21).every(x=>x===0))
   for(const r of s.samples){if(r.knot===3){floats+=r.position[1]-r.ground>.05;assert(r.position[1]+r.offset<r.ground)}if(r.knot===1||r.knot===2){mid++;visible+=r.position[1]+r.offset+r.radius>r.ground}}
   for(const root of anchors.roots){const end=root.sites[3],offset=s.offsets[1+(root.id-1)*4+3];for(const v of end.ring){const p=transformed(v,M);assert(p.y+offset<=ground(p.x,p.z)-.0399)}}
   for(let i=0;i<anchors.stem.length;i++){const a=anchors.stem[i],b=anchors.stem[(i+1)%anchors.stem.length];for(const t of [0,.25,.5,.75]){const p=transformed(a.map((v,k)=>v+(b[k]-v)*t),M);assert(p.y+s.baseOffset<=ground(p.x,p.z)-.0399)}}
  }}finally{g.disposeMotion();g.disposeForestVisit()}
 }
 assert(total>700&&floats>800&&visible/mid>.95&&max<8,JSON.stringify({total,floats,max,visible,mid}));console.log('Actual root ground owners',JSON.stringify({total,floats,max,visible,mid}))
})
test('same grounded root pose supplies native swept contact and conservative bounds',()=>{
 const model=models.get('forest_oak_mature'),wood=model.wood[0],a=vegetationVertexArrays(wood,vegetationParts.wood),M=matrix({x:3,y:1,z:-4,r:.75,h:8,spin:.34},model),ground=(x,z)=>1+.85*(x-3)-.6*(z+4),solution=solveRootGrounding(wood[2].rootGroundAnchors,M,ground),snapshot=vegetationPoseSnapshot({tick:0,time:0,strength:0}),profile={...vegetationParts.wood,space:'batch'}
 assert(solution&&solution.maxAbs>.5)
 const surface=createPosedVegetationSurface({...a,profile,faceMaterial:Array.from({length:a.indices.length/3},(_,i)=>{const q=barkPlateAtTriangle(wood,i);return q?'bark:'+q.id:'wood'})}),world=i=>{const v=p(a.positions,i),groundY=rootGroundOffset(a.rootGround,i*3,solution.offsets),q=evaluateVegetationPose(snapshot,{position:v.toArray(),bend:a.bend[i],...profile,instanceMatrix:M,modelMatrix:I,groundY});return new T.Vector3(...q)}
 let hits=0,changed=0,max=0
 const faces=[];for(let k=0;k<a.indices.length/3;k++){const ids=Array.from(a.indices.slice(k*3,k*3+3));if(ids.every(i=>a.rootGround[i*3]>0&&a.rootGround[i*3]<21)&&ids.some(i=>Math.abs(rootGroundOffset(a.rootGround,i*3,solution.offsets))>.1))faces.push(k)}
 for(const [i,k] of faces.filter((_,i)=>i%Math.max(1,Math.floor(faces.length/48))===0).slice(0,48).entries()){
  const ids=Array.from(a.indices.slice(k*3,k*3+3)),[u,v,w]=ids.map(world),mid=u.clone().add(v).add(w).multiplyScalar(1/3),n=v.clone().sub(u).cross(w.clone().sub(u)).normalize(),from=mid.clone().addScaledVector(n,.12),to=mid.clone().addScaledVector(n,-.06),radius=i%3===0?.01:0
  const cast=(full,rootOffsets)=>sweepSolidContact(from,to,['tree'],radius,(_,q)=>surface.describe({snapshot,instanceMatrix:M,modelMatrix:I,rootOffsets,...q,full}))
  const A=cast(false,solution.offsets),B=cast(true,solution.offsets),old=cast(true,null);assert.equal(!!A,!!B)
  if(B){hits++;const d=Math.abs(A.fraction-B.fraction);max=Math.max(max,d);assert(d<2e-6,JSON.stringify({k,i,radius,d}));if(!old||Math.abs(old.fraction-B.fraction)>.05)changed++}
 }
 assert(hits>25&&changed>15);console.log('Native root terrain',JSON.stringify({hits,changed,max}))
})
test('root texture uses existing owner slots; visible and depth shader share packed terrain data',()=>{
 const table=createVegetationBranchTable([{id:'tree',x:2,z:3,groups:[]}]),branch=createVegetationBranchView(table),values=new Float32Array(table.rows*24),ground=createVegetationRootView({rows:table.rows,values},branch),clock=createVegetationWindClock({branches:branch,grounding:ground})
 assert.equal(ground.uniforms.rootGroundKeys.value,branch.uniforms.limbOwnerKeys.value);assert.equal(ground.texture.image.width,6)
 const material=new T.MeshStandardMaterial();applyVegetationWind(material,{amplitude:.1,flutter:false,space:'batch',attribute:'bend'},clock);applyVegetationRootGrounding(material,ground)
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};material.onBeforeCompile(shader)
 assert.match(shader.vertexShader,/groundPair=rootGroundPair/);assert.match(shader.vertexShader,/mvPosition.y\+=groundY/);assert.match(shader.vertexShader,/groundY=mix\(groundPair.x,groundPair.y,rootGround.z\)/);assert.match(shader.vertexShader,/groundGradient/);assert.equal(shader.uniforms.rootGroundValues.value,ground.texture)
 const depth=new T.MeshDepthMaterial();applyVegetationRootGrounding(depth,ground,{wind:false});const d={vertexShader:T.ShaderLib.depth.vertexShader,fragmentShader:T.ShaderLib.depth.fragmentShader,uniforms:{}};depth.onBeforeCompile(d)
 assert.match(d.vertexShader,/mvPosition.y\+=rootGroundY/);assert.equal(d.uniforms.rootGroundValues.value,ground.texture);material.dispose();depth.dispose();ground.dispose();branch.dispose()
})
