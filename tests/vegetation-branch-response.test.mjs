import test from 'node:test'
import assert from 'node:assert/strict'
import {createVegetationBranchTable,vegetationBranchProfiles,branchResponseProfile,projectedBranchImpact,branchResponseMax} from '../engine/src/vegetation-branch-response.js'
import {createVegetationReaction} from '../engine/src/vegetation-reaction.js'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {vegetationPoseSnapshot} from '../engine/src/vegetation-pose.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
import {createVegetationBranchView,createVegetationWindClock,applyVegetationWind} from '../engine/src/vegetation.js'
import {MeshLambertMaterial} from 'three'
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],p=(x,y,z)=>({x,y,z})
test('bounded owner table stable lookup, failed duplicate, sparse commits and zero grass-only updates',()=>{
 let peak=0;for(let seed=0;seed<100;seed++){let r=seed+1,random=()=>((r=Math.imul(r,1664525)+1013904223>>>0)/4294967296),rows=Array.from({length:220},(_,i)=>({id:'t:'+i,x:random()*120-60,z:random()*120-60,groups:[{id:3,reactionId:'t:'+i+':l:3',profile:'limb-0-4'}]})),table=createVegetationBranchTable(rows);assert.ok(table);peak=Math.max(peak,table.peak);const out=new Float32Array(3);assert.ok(table.commit({tick:1,revision:1,forEachActive(fn){fn('t:17:l:3',.1,0,-.05);fn('g:1',.2,0,0)}}));assert.equal(table.active,1);for(let i=0;i<rows.length;i++){assert.ok(table.lookup(rows[i].x,rows[i].z,3,out));assert.equal(out[0],Math.fround(i===17?.1:0))}assert.ok(table.commit({tick:2,revision:2,forEachActive(){}}));assert.equal(table.active,0);assert.ok(!table.values.some(Boolean));assert.equal(table.commit({tick:3,revision:3,forEachActive(fn){fn('g:1',.2,0,0)}}),false)}
 assert.ok(peak<=8);const a={id:'a',x:2,z:3,groups:[]};assert.equal(createVegetationBranchTable([a,{...a,id:'b'}]),null)
})
test('effective profile and exclusive projected energy, duplicate denied, targeted limb recovers without root mutation',()=>{
 const row={length:2,radius:.04,gain:2,axis:[1,0,0]},pr=branchResponseProfile(row,I),state=createVegetationReaction({profiles:vegetationBranchProfiles}),table=createVegetationBranchTable([{id:'t:1',x:2,z:3,groups:[{id:1,reactionId:'t:1:l:1',profile:pr.profile},{id:2,reactionId:'t:1:l:2',profile:pr.profile}]}]);assert.equal(state.stateBytes,21760)
 assert.equal(projectedBranchImpact([1,0,0],[1,0,0],1).fraction,0);const projected=projectedBranchImpact([0,0,1],[1,0,0],.5);assert.equal(projected.fraction,.25)
 const packet={version:1,sourceId:'s',eventId:'e',tick:1,positionM:[0,0,0],direction:[1,0,0],shape:'sphere',radiusM:.25,durationTicks:0,mode:'impact',energyJ:2},row1={id:'t:1:l:1',profile:pr.profile,weight:1,direction:projected.direction},out=new Float32Array(3);state.begin(1);const q=state.impact(packet,.5,[row1]);assert.equal(q.status,'committed');assert.ok(q.appliedJ<=.5);assert.equal(state.impact(packet,.5,[row1]).reason,'duplicate');state.advance(1);table.commit(state);table.lookup(2,3,1,out);assert.ok(out[2]>0&&out[0]===0);table.lookup(2,3,2,out);assert.deepEqual(Array.from(out),[0,0,0]);state.sample('t:1',out);assert.deepEqual(Array.from(out),[0,0,0]);for(let i=2;i<800;i++){state.begin(i);state.advance(i);table.commit(state)}assert.equal(table.active,0);assert.ok(!table.values.some(Boolean))
})
test('native winning witness classifies uniform branch, mixed junction stays root, canonical response moves real contact',()=>{
 const profile={amplitude:0,flutter:false,space:'batch',limbAmplitude:.045,limbResponseMax:branchResponseMax},snapshot=vegetationPoseSnapshot({tick:1,time:0,strength:0}),base={positions:[0,0,0,0,2,0,0,0,2],indices:[0,1,2],bend:[0,0,0],limbFlex:[0,1,0,1,0,1,0,1,0,1,0,1],faceMaterial:['wood'],profile},responses=new Float32Array([0,0,0,0,.1,0,0,0]),from=p(2,.5,.5),to=p(-2,.5,.5);
 const cast=(groups,limbResponses)=>{const s=createPosedVegetationSurface({...base,limbGroups:groups});return sweepSolidContact(from,to,['tree'],0,(_,q)=>s.describe({...q,snapshot,instanceMatrix:I,modelMatrix:I,limbResponses}))}
 const a=cast([1,1,1],responses);assert.ok(a);assert.equal(a.surface.articulation.group,1);assert.ok(Math.abs(a.surface.articulation.lever-1)<1e-6);assert.ok(Math.abs(a.contactPoint.x-.1)<1e-5);const b=cast([0,1,1],null);assert.ok(b);assert.equal(b.surface.articulation,undefined);assert.ok(Math.abs(b.contactPoint.x)<1e-6)
})
test('shared view uploads only committed revision, shader lookup exists only when profile enabled',()=>{
 const t=createVegetationBranchTable([{id:'a',x:1,z:2,groups:[{id:1,reactionId:'a:l:1',profile:'limb-0-0'}]}]),view=createVegetationBranchView(t),clock=createVegetationWindClock({spatial:true,branches:view}),mat=new MeshLambertMaterial(),v=view.textures[1].version;view.update(t);assert.equal(view.textures[1].version,v);t.commit({tick:1,revision:1,forEachActive(fn){fn('a:l:1',.1,0,0)}});view.update(t);assert.equal(view.uniforms.limbActive.value,1);assert.ok(view.textures[1].version>v);applyVegetationWind(mat,{amplitude:.09,limbAmplitude:.045,limbResponseMax:.2,space:'batch'},clock);const shader={uniforms:{},vertexShader:'#include <project_vertex>\n#include <worldpos_vertex>'};mat.onBeforeCompile(shader);assert.match(shader.vertexShader,/floatBitsToUint/);assert.equal(shader.uniforms.limbOwnerKeys,view.uniforms.limbOwnerKeys);view.dispose();mat.dispose()
})

import {campaignTreeModel,campaignTreeVariants} from '../games/divina-comedia/src/campaign-tree-visual.js'
import {vegetationVertexArrays} from '../engine/src/vegetation.js'
import {vegetationParts} from '../engine/src/vegetation-catalogue.js'
import {barkPlateAtTriangle} from '../engine/src/procedural-trees.js'
import {evaluateVegetationPose} from '../engine/src/vegetation-pose.js'
import {Matrix4,Vector3,Quaternion,Euler} from 'three'
test('actual two tree variants local responses preserve native subset/full and same winning branch',()=>{
 const profile={amplitude:.09,flutter:false,space:'batch',limbAmplitude:.045,limbResponseMax:branchResponseMax},snapshot=vegetationPoseSnapshot({tick:1,time:2.5,strength:2.1}),responses=new Float32Array(12*4);responses.set([.12,0,.06,0],4);responses.set([-.05,.03,.1,0],8);let hits=0,matched=0,groups=new Set(),cases=0;
 for(const variant of campaignTreeVariants){const wood=campaignTreeModel(variant,'directional','weathered',true).wood[0],a=vegetationVertexArrays(wood,vegetationParts.wood),s=createPosedVegetationSurface({...a,profile,faceMaterial:Array.from({length:a.indices.length/3},(_,i)=>{const plate=barkPlateAtTriangle(wood,i);return plate?'bark:'+plate.id:'wood'})}),matrix=new Matrix4().compose(new Vector3(7,2,-4),new Quaternion().setFromEuler(new Euler(.03,.8,.02)),new Vector3(1.7,2.9,1.7)).elements.map(Math.fround);
 const targets=[];for(let k=0;k<a.indices.length;k+=3){const ids=a.indices.slice(k,k+3),g=a.limbGroups[ids[0]];if(g>0&&ids.every(v=>a.limbGroups[v]===g)&&ids.every(v=>a.limbFlex[4*v+3]>.15))targets.push({face:k/3,ids,g})}
 for(const row of targets.filter((_,i)=>i%Math.max(1,Math.floor(targets.length/70))===0).slice(0,80)){
 const pts=Array.from(row.ids,id=>new Vector3(...evaluateVegetationPose(snapshot,{position:a.positions.subarray(3*id,3*id+3),bend:a.bend[id],...profile,limbFlex:a.limbFlex.subarray(4*id,4*id+4),limbResponse:responses.subarray(4*row.g,4*row.g+3),instanceMatrix:matrix,modelMatrix:I}))),center=pts[0].clone().add(pts[1]).add(pts[2]).multiplyScalar(1/3),normal=pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0])).normalize(),from=center.clone().addScaledVector(normal,.15),to=center.clone().addScaledVector(normal,-.06),radius=cases%2?.015:0,cast=full=>sweepSolidContact(from,to,['tree'],radius,(_,q)=>s.describe({...q,snapshot,instanceMatrix:matrix,modelMatrix:I,limbResponses:responses,full}));cases++;
 const x=cast(false),y=cast(true);assert.equal(!!x,!!y);if(y){hits++;assert.ok(Math.abs(x.fraction-y.fraction)<2e-6);if(x.surface?.status==='surface'&&y.surface?.status==='surface'){assert.equal(x.surface.materialId,y.surface.materialId);assert.deepEqual(x.surface.articulation?.group,y.surface.articulation?.group);if(x.surface.articulation){matched++;groups.add(x.surface.articulation.group)}}}
 }}
 assert.ok(hits>50&&matched>20&&groups.size>=3,JSON.stringify({cases,hits,matched,groups:[...groups]}));console.log('Actual local branch native parity',JSON.stringify({cases,hits,matched,groups:[...groups]}))
})
