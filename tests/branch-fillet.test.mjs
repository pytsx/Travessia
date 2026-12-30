import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {vegetationPartGeometry,vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {vegetationVertexArrays,createVegetationWindClock,defineVegetationWind} from '../engine/src/vegetation.js'
import {campaignBarkMaterial} from '../games/divina-comedia/src/tree-bark-material.js'
import {dispose,splitInstances} from '../engine/src/graphics.js'
import {vegetationPoseSnapshot} from '../engine/src/vegetation-pose.js'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
const opts={directional:true,woodStyle:'weathered',articulated:true,barkUV:'metric'},p=(d,i)=>new T.Vector3().fromArray(d,i*5),vkey=(d,i)=>p(d,i).toArray().map(x=>Math.round(x*1e7)).join(','),q=(a,n)=>a.slice().sort((a,b)=>a-b)[Math.floor(n*(a.length-1))]
function edgeAngles(w){const [d,ix,pr]=w,map=new Map(),rows=[]
 for(let k=0;k<pr.bark.substrateTriangles*3;k+=3){const ids=ix.slice(k,k+3),v=ids.map(i=>p(d,i)),n=v[1].sub(v[0]).cross(v[2].sub(v[0])).normalize();for(let j=0;j<3;j++){const key=[vkey(d,ids[j]),vkey(d,ids[(j+1)%3])].sort().join('|');if(!map.has(key))map.set(key,[]);map.get(key).push(n)}}
 for(const g of pr.grafts.rows){const row={id:g.child};for(const [label,r] of [['H',g.boundary],['C',g.ring]]){const a=[];for(let i=0;i<8;i++){const ns=map.get([vkey(d,r[i]),vkey(d,r[(i+1)%8])].sort().join('|'));assert.equal(ns?.length,2,'closed welded collar edge');a.push(ns[0].angleTo(ns[1])*180/Math.PI)}row[label]=a}rows.push(row)}
 return rows
}
for(const [id,recipe] of Object.entries(proceduralTreeVariants))test(id+' bounded adaptive fillets keep all native grafts and continuous ring tangent',()=>{
 const A=generateProceduralTree(recipe,opts),B=generateProceduralTree(recipe,{...opts,barkJunction:'fillet'}),a=A.wood[0],b=B.wood[0],ap=a[2],bp=b[2]
 for(const [old,next] of [[A.leaf,B.leaf],[A.sectors,B.sectors]])for(let i=0;i<old.length;i++){assert(JSON.stringify(old[i][0])===JSON.stringify(next[i][0]),'leaf vertex geometry unchanged');assert(JSON.stringify(old[i][1])===JSON.stringify(next[i][1]),'leaf indices unchanged');assert(JSON.stringify(old[i][2]?.limbGroups)===JSON.stringify(next[i][2]?.limbGroups),'leaf owner identity unchanged')}
 assert.deepEqual(ap.grafts.rows.map(r=>r.child),bp.grafts.rows.map(r=>r.child));assert.equal(bp.grafts.failed.length,0)
 assert(bp.grafts.rows.every(r=>r.fillet&&r.collarRings.length===4&&r.maxEdge<r.r*4.5))
 const anglesA=edgeAngles(a),anglesB=edgeAngles(b),stats=k=>[q(anglesA.flatMap(r=>r[k]),.9),q(anglesB.flatMap(r=>r[k]),.9)],H=stats('H'),C=stats('C')
 assert(H[1]<H[0]*.65);assert(C[1]<C[0]*.45)
 assert(b[1].length/3<a[1].length/3*1.08)
 // No ordinary trunk or root geometry is globally smoothed or sunk;
 // the fillet only changes the selected attachment rings and their cut.
 const stemRing=ap.seams.slice(0,2),[lo,hi]=stemRing;assert.deepEqual(a[0].slice(lo*5,(hi+1)*5),b[0].slice(lo*5,(hi+1)*5))
 for(const g of bp.grafts.rows){for(const index of g.collarRings.slice(0,-1).flat())assert.equal(bp.limbFlex[index*4+3],0);for(const index of g.ring)assert.equal(bp.limbFlex[index*4+3],0)}
 const blend=bp.graftBlendEntries;assert(blend.length>bp.grafts.rows.length*24);assert(blend.every(([i,u,v,w])=>Number.isInteger(i)&&i<b[0].length/5&&[u,v,w].every(Number.isFinite)&&w>=0&&w<=1))
 for(const lod of B.wood){const geometry=vegetationPartGeometry('wood',lod),attr=geometry.getAttribute('barkGraft');assert.equal(attr.count,geometry.attributes.position.count);geometry.dispose()}
 assert(JSON.stringify(B)===JSON.stringify(generateProceduralTree(recipe,{...opts,barkJunction:'fillet'})),'deterministic fillet')
 console.log('Junction geometry',JSON.stringify({id,H,C,grafts:bp.grafts.rows.length,expansions:bp.grafts.rows.map(r=>r.expansion),tris:[a[1].length/3,b[1].length/3]}))
})
test('shared bark maps, independent grain tangent frame and bounded collar shader',()=>{
 const scene=new T.Scene(),clock=createVegetationWindClock(),wind=defineVegetationWind({amplitude:.09,flutter:false,space:'batch'}),a=campaignBarkMaterial(scene,clock,wind,{},true,false),b=campaignBarkMaterial(scene,clock,wind,{},true,true)
 for(const k of ['map','normalMap','roughnessMap'])assert.equal(a[k],b[k])
 assert.match(b.customProgramCacheKey(),/graft-grain-v1/)
 const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}};b.onBeforeCompile(shader)
 assert.match(shader.vertexShader,/vBarkGraft=barkGraft/);assert.match(shader.fragmentShader,/textureGrad\(map,guv,gdx,gdy\)/);assert.match(shader.fragmentShader,/getTangentFrame\(-vViewPosition,nonPerturbedNormal,guv\)/)
 assert.match(shader.fragmentShader,/mix\(normal,normalize\(graftFrame\*pn\),graftWeight\)/)
 dispose(scene)
})

const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
test('new curved collar and branch shell retain authoritative native subset/full contacts',()=>{
 const profile={...vegetationParts.wood,space:'batch',limbAmplitude:.045,limbResponseMax:.65}
 let hits=0,collar=0,precise=0,max=0
 for(const id of ['forest_oak_young','forest_oak_mature']){
  const w=generateProceduralTree(proceduralTreeVariants[id],{...opts,barkJunction:'fillet'}).wood[0],a=vegetationVertexArrays(w,vegetationParts.wood),surface=createPosedVegetationSurface({...a,profile,faceMaterial:Array.from({length:a.indices.length/3},(_,i)=>{const q=barkPlateAtTriangle(w,i);return q?'bark:'+q.id:'wood'}),consensusArticulation:true}),weights=new Map(w[2].graftBlendEntries.map(([id,u,v,k])=>[id,k])),faces=[]
  for(let k=w[2].grafts.bridgeStart;k<w[2].grafts.bridgeStart+w[2].grafts.bridgeTriangles;k++){const ids=w[1].slice(k*3,k*3+3);if(ids.filter(i=>(weights.get(i)??0)>.05).length>=2)faces.push(k)}
  const targets=faces.filter((_,i)=>i%Math.max(1,Math.floor(faces.length/36))===0).slice(0,36)
  for(const panel of w[2].bark.panels.filter(p=>p.branch>=6))targets.push(panel.firstTriangle)
  for(const [i,k] of targets.entries()){
   const ids=w[1].slice(k*3,k*3+3),va=p(w[0],ids[0]),vb=p(w[0],ids[1]),vc=p(w[0],ids[2]),mid=va.clone().add(vb).add(vc).multiplyScalar(1/3),normal=vb.clone().sub(va).cross(vc.clone().sub(va)).normalize(),from=mid.clone().addScaledVector(normal,.12),to=mid.clone().addScaledVector(normal,-.06),radius=i%3===0?.01:0,snapshot=vegetationPoseSnapshot({tick:i,time:i*.23,strength:0})
   const cast=full=>sweepSolidContact(from,to,['tree'],radius,(_,q)=>surface.describe({snapshot,instanceMatrix:I,modelMatrix:I,...q,full}))
   const A=cast(false),B=cast(true);assert.equal(!!A,!!B,JSON.stringify({id,k,i,radius}))
   if(B){hits++;const error=Math.abs(A.fraction-B.fraction);max=Math.max(max,error);assert(error<2e-6,JSON.stringify({id,k,i,radius,error,from,to,A:A.fraction,B:B.fraction}));if(k<w[2].bark.substrateTriangles)collar++;if(A.surface.status==='surface')precise++}
  }
 }
 assert(hits>50&&collar>40&&precise>15,JSON.stringify({hits,collar,precise,max}));console.log('Native curved collar',JSON.stringify({hits,collar,precise,max}))
})
