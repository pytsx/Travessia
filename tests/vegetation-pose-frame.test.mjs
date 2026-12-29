import test from 'node:test'
import assert from 'node:assert/strict'
import {createPosedVegetationSurface} from '../engine/src/posed-vegetation-contact.js'
import {vegetationPoseSnapshot,evaluateVegetationPose,prepareVegetationPoseFrame} from '../engine/src/vegetation-pose.js'
import {sweepSolidContact} from '../engine/src/character-controller.js'
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],p=(x,y,z)=>({x,y,z})
test('prepared canonical pose copies frame matrices and branch receipt values; later compaction cannot mutate old native mesh',()=>{
 const profile={amplitude:0,space:'batch',flutter:false,limbAmplitude:.045,limbResponseMax:.2},snapshot=vegetationPoseSnapshot({tick:1,time:0,strength:0}),s=createPosedVegetationSurface({positions:[0,0,0,0,2,0,0,0,2],indices:[0,1,2],bend:[0,0,0],limbFlex:[0,1,0,1,0,1,0,1,0,1,0,1],limbGroups:[1,1,1],faceMaterial:['wood'],profile}),matrix=I.slice(),values=new Float32Array([0,0,0,0,.10,0,0,0]),q={from:p(2,.5,.5),to:p(-2,.5,.5),radius:0},opts={snapshot,instanceMatrix:matrix,modelMatrix:I,limbResponses:values},frame=s.prepare(opts),a=frame.describe(q),oldVertices=a.mesh.vertices.slice();
 assert.deepEqual(a.mesh.vertices,s.describe({...opts,...q}).mesh.vertices);assert.equal(a.candidateCount,1)
 matrix[12]=.3;values[4]=.15;const fresh=s.prepare(opts),b=fresh.describe(q);assert.deepEqual(a.mesh.vertices,oldVertices);assert.deepEqual(frame.describe(q).mesh.vertices,oldVertices);assert.notDeepEqual(b.mesh.vertices,oldVertices)
 const hit=sweepSolidContact(q.from,q.to,['tree'],0,(_,r)=>frame.describe(r));assert.equal(hit.surface.articulation.group,1);assert.ok(Math.abs(hit.contactPoint.x-.10)<1e-5);const newHit=sweepSolidContact(q.from,q.to,['tree'],0,(_,r)=>fresh.describe(r));assert.ok(Math.abs(newHit.contactPoint.x-.45)<1e-5)
 assert.throws(()=>frame.describe({...q,radius:-1}),/Invalid posed/);assert.throws(()=>s.prepare({...opts,limbResponses:new Float32Array([0,0,0,0,.3,0,0,0])}),/bound/)
})
test('prepared scalar evaluator equals public oracle including same field origin and actual affine inputs',()=>{
 const M=[2,0,0,0,.1,1.5,.2,0,0,0,2,0,23,1,16,1],B=[1,0,0,0,.2,1,.1,0,0,0,1,0,1,0,2,1],N=[.9,0,.1,0,0,.8,0,0,-.1,0,.9,0,3,2,5,1],bytes=Uint8Array.from({length:4096},(_,i)=>i%256),position=[.1,2,-.3],limbFlex=[1,2,.2,.7],limbResponse=[.1,.03,-.1],out=[0,0,0];
 for(let k=0;k<100;k++){const snapshot=vegetationPoseSnapshot({tick:k,time:k*.35,strength:(k%27)/10,origin:[17,-22],field:k%2?{size:32,bytes,bounds:[-155,1/320,1/64],blend:k%4/3}:null}),opts={amplitude:.09,flutter:!!(k%3),space:k%2?'batch':'world',instanceMatrix:k%7?M:null,modelMatrix:k%5?N:null,batchingMatrix:k%11?B:null,limbAmplitude:.045,limbResponseMax:.2},evaluate=prepareVegetationPoseFrame(snapshot,opts);evaluate(position,0,.3,limbFlex,0,limbResponse,0,out,0);assert.deepEqual(out,evaluateVegetationPose(snapshot,{...opts,position,bend:.3,limbFlex,limbResponse}))}
})
