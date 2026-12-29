import test from 'node:test'
import assert from 'node:assert/strict'
import {generateProceduralTree,proceduralTreeVariants,barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {branchFlexibility} from '../engine/src/procedural-articulation.js'
import {vegetationVertexArrays,vegetationGeometry,vegetationWindPadding,applyVegetationWind,createVegetationWindClock} from '../engine/src/vegetation.js'
import {vegetationPoseSnapshot,evaluateVegetationPose} from '../engine/src/vegetation-pose.js'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
import {campaignTreeModel,campaignTreeVariants} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {MeshLambertMaterial,Matrix4,Vector3,Quaternion,Euler} from 'three'
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],p=(x,y,z)=>({x,y,z}),amplitude=.045
const profile={amplitude:.09,flutter:false,space:'batch',limbAmplitude:amplitude}
test('branch structural EI/L3 response: thicker and stiffer material bend less',()=>{assert.ok(branchFlexibility(1,.04)>branchFlexibility(1,.08));assert.ok(branchFlexibility(1,.04)>branchFlexibility(1,.04,2));assert.ok(branchFlexibility(2,.04)>branchFlexibility(1,.04))})
test('four true variants preserve all topology, keep graft collar fixed, bark coefficients follow substrate, canopy owners stable',()=>{
 for(const recipe of Object.values(proceduralTreeVariants)){
 const a=generateProceduralTree(recipe,{woodStyle:'weathered',directional:true}),b=generateProceduralTree(recipe,{woodStyle:'weathered',directional:true,articulated:true}),parts=[...b.wood,...b.leaf,...b.sectors],old=[...a.wood,...a.leaf,...a.sectors];
 for(let k=0;k<parts.length;k++){const [d,ix,m]=parts[k];assert.deepEqual(d,old[k][0]);assert.deepEqual(ix,old[k][1]);assert.equal(m.limbFlex.length,d.length/5*4);assert.equal(m.limbGroups.length,d.length/5);assert.ok(m.limbFlex.every(Number.isFinite));for(let i=3;i<m.limbFlex.length;i+=4)assert.ok(m.limbFlex[i]>=0&&m.limbFlex[i]<=1)}
 const m=b.wood[0][2];for(const row of m.grafts.rows)for(const id of [...row.ring,...row.boundary])assert.equal(m.limbFlex[id*4+3],0);
 for(const panel of m.bark.panels){for(let k=0;k<panel.topVertexCount;k++){const s=panel.substrate[k],i=panel.firstVertex+k,expected=s.vertices.reduce((n,id,j)=>n+m.limbFlex[id*4+3]*s.weights[j],0);assert.ok(Math.abs(expected-m.limbFlex[i*4+3])<1e-7)}for(const {top,bottom} of panel.rim)assert.equal(m.limbFlex[top*4+3],m.limbFlex[bottom*4+3])}
 for(let k=0;k<m.graftUVSeams.length;k+=2)for(let c=0;c<4;c++)assert.equal(m.limbFlex[m.graftUVSeams[k]*4+c],m.limbFlex[m.graftUVSeams[k+1]*4+c]);const arrays=vegetationVertexArrays(b.wood[0],vegetationParts.wood),g=vegetationGeometry(b.wood[0],vegetationParts.wood);assert.deepEqual(g.attributes.limbFlex.array,arrays.limbFlex);g.dispose()
 }
})
test('same shader hook uses limb attr only opt-in; CPU zero and bound/stiffness order',()=>{
 const mat=new MeshLambertMaterial(),clock=createVegetationWindClock({spatial:true});applyVegetationWind(mat,profile,clock);const shader={uniforms:{},vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>'};mat.onBeforeCompile(shader);assert.match(shader.vertexShader,/attribute vec4 limbFlex/);assert.match(shader.vertexShader,/determinant\(bm\)/);assert.equal(shader.uniforms.seasonTime,clock.time);mat.dispose()
 const old={...profile,limbAmplitude:0},M=[2,0,0,0,.1,1.5,.2,0,0,0,2,0,23,1,16,1];for(let i=0;i<1000;i++){const s=vegetationPoseSnapshot({tick:i,time:i/11,strength:(i%27)/10}),opts={position:[Math.sin(i),1+i%4,Math.cos(i)],bend:(i%7)/4,instanceMatrix:M},a=evaluateVegetationPose(s,{...opts,...old}),zero=evaluateVegetationPose(s,{...opts,...profile,limbFlex:[0,0,0,0]}),stiff=evaluateVegetationPose(s,{...opts,...profile,limbFlex:[.12,.12,0,1]}),soft=evaluateVegetationPose(s,{...opts,...profile,limbFlex:[12,12,0,1]});assert.deepEqual(zero,a);const d=x=>Math.hypot(...x.map((v,j)=>v-a[j]));assert.ok(d(stiff)<=d(soft)+1e-10);assert.ok(d(soft)<=vegetationWindPadding(0,profile)+1e-10);if(!s.strength)assert.equal(d(soft),0)}
})
test('real articulated canonical wood subset agrees with full native under field wind/aniso',()=>{
 const bytes=new Uint8Array(32*32*4);for(let i=0;i<bytes.length;i+=4){bytes[i]=160+i%13;bytes[i+1]=110;bytes[i+2]=220;bytes[i+3]=150}let rnd=734929,random=()=>((rnd=Math.imul(rnd,1664525)+1013904223>>>0)/4294967296),hits=0;
 for(const variant of campaignTreeVariants){const wood=campaignTreeModel(variant,'directional','weathered',true).wood[0],a=vegetationVertexArrays(wood,vegetationParts.wood),s=createPosedVegetationSurface({...a,profile,faceMaterial:Array.from({length:a.indices.length/3},(_,i)=>{const plate=barkPlateAtTriangle(wood,i);return plate?'bark:'+plate.id:'wood'})});for(let i=0;i<80;i++){
 const snapshot=vegetationPoseSnapshot({tick:i,time:i*.35,strength:[0,.83,2.6][i%3],field:{size:32,bytes,bounds:[-155,1/320,1/64],blend:(i%17)/16,revision:1}}),matrix=new Matrix4().compose(new Vector3(7,1.2,-6),new Quaternion().setFromEuler(new Euler(.025*(i%4),i*.23,.014*(i%5))),new Vector3(1.7,2.9,1.7)).elements.map(Math.fround),y=1.2+random()*13,t=random()*6.283,r=i%2?.08:0,from=p(7+Math.cos(t)*9,y,-6+Math.sin(t)*9),to=p(7-Math.cos(t)*9,y,-6-Math.sin(t)*9),cast=full=>sweepSolidContact(from,to,['tree'],r,(_,q)=>s.describe({...q,snapshot,instanceMatrix:matrix,modelMatrix:I,full}));const x=cast(false),z=cast(true);assert.equal(x?.body,z?.body);if(z){hits++;assert.ok(Math.abs(z.fraction-x.fraction)<2e-6)}}}assert.ok(hits>20)
})
