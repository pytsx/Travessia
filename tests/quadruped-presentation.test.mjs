import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {quadrupedGait} from '../engine/src/quadruped-presentation.js'
test('distance gait has independent front/rear beats and fixed support gates',()=>{
 let flight=0,walk4=0
 for(let i=0;i<240;i++){const distance=i*.005,g=quadrupedGait(distance,'gallop'),w=quadrupedGait(distance,'walk');if(g.flight)flight++;if(Object.values(w.pose).filter(x=>x.planted).length>=3)walk4++}
 assert.ok(flight>10&&flight<180&&walk4>200)
})
test('real skin and native chain preserve support on scaled/sloped paths without moving actor parent',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {actors,humanRig,skin,humanMotion} from './engine/src/humans.js'
  import {createQuadrupedPresentation} from './engine/src/quadruped-presentation.js'
  const data=await actors(),s=data.man,results=[],timings=[]
  const exactClearance=(mesh,slot,floor)=>{
   const [kind,side]=slot.split('_'),ids=mesh.geometry.getAttribute('skinIndex'),wt=mesh.geometry.getAttribute('skinWeight'),p=new T.Vector3(),pattern=new RegExp((kind==='hand'?'^(hand|thumb_|index_|middle_|ring_|pinky_)':'^(foot|ball)')+'.*_'+side+'$')
   const allowed=new Set(mesh.skeleton.bones.map((b,i)=>pattern.test(b.name)?i:-1).filter(i=>i>=0))
   mesh.skeleton.update();let min=Infinity
   for(let i=0;i<wt.count;i++){let sum=0;for(let j=0;j<4;j++)if(allowed.has(ids.array[i*4+j]))sum+=wt.array[i*4+j];if(sum>.75){mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);min=Math.min(min,p.y-floor(p.x,p.z))}}
   return min
  }
  for(const scale of [1,2.03])for(const slope of [0,.12])for(const state of ['walk','gallop']){
   const actor=new T.Group();actor.scale.setScalar(scale);actor.rotation.y=.45
   const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
   const floor=(x,z)=>slope*z
   const pose=createQuadrupedPresentation({rig,mesh,floor})
   let minKnee=Infinity,minGap=Infinity,maxGap=0,maxError=0,maxLength=0,slip=0,flights=0,maxParentMove=0,prior=null,minArch=Infinity,bodyMin=Infinity,clearanceOracle=0
   const speed=state==='walk'?.8:2.8
   for(let i=0;i<96;i++){
    const d=i*speed/60;actor.position.set(Math.sin(.45)*d,0,Math.cos(.45)*d);actor.position.y=floor(actor.position.x,actor.position.z);actor.updateMatrixWorld(true)
    const parentPos=actor.position.clone(),start=performance.now(),r=pose.apply({state,distance:d,speed,elapsed:i/60,dt:1/60});if(i>=16)timings.push(performance.now()-start)
    maxParentMove=Math.max(maxParentMove,actor.position.distanceTo(parentPos))
    if(r.flight)flights++
    const y=n=>{const v=rig.bones[n].getWorldPosition(new T.Vector3());return (v.y-floor(v.x,v.z))/scale}
    minArch=Math.min(minArch,y('spine_02')-Math.max(y('pelvis'),y('neck_01')))
    if(i%8===0){mesh.skeleton.update();const q=new T.Vector3();for(let k=0;k<mesh.geometry.getAttribute('position').count;k++){mesh.getVertexPosition(k,q).applyMatrix4(mesh.matrixWorld);bodyMin=Math.min(bodyMin,(q.y-floor(q.x,q.z))/scale)}}
    for(const side of ['l','r']){const p=rig.bones['calf_'+side].getWorldPosition(new T.Vector3());minKnee=Math.min(minKnee,(p.y-floor(p.x,p.z))/scale)}
    for(const [k,c] of Object.entries(r.slots)){
      if(i%12===0)clearanceOracle=Math.max(clearanceOracle,Math.abs(c.clearance-exactClearance(mesh,k,floor)))
      minGap=Math.min(minGap,c.clearance/scale);maxLength=Math.max(maxLength,c.lengthError)
      if(c.planted){maxGap=Math.max(maxGap,Math.abs(c.clearance)/scale);maxError=Math.max(maxError,c.error/scale)
        if(prior?.slots[k].planted)slip=Math.max(slip,Math.hypot(c.actual[0]-prior.slots[k].actual[0],c.actual[2]-prior.slots[k].actual[2])/scale)
      }
    }
    prior=r
   }
   results.push({scale,slope,state,minKnee,minGap,maxGap,maxError,maxLength,slip,flights,maxParentMove,minArch,bodyMin,clearanceOracle})
  }
  const actor=new T.Group();actor.scale.setScalar(2.03)
  const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
  const motion=humanMotion(rig,data.clips,{keys:['sit-idle']})
  const pose=createQuadrupedPresentation({rig,mesh,floor:()=>0,sampleSeated:()=>motion.sample({'sit-idle':1},0,null)})
  const sample=(state,progress,elapsed)=>{const r=pose.apply({state,distance:0,speed:0,progress,elapsed,dt:1/60});return {r,head:rig.bones.Head.getWorldPosition(new T.Vector3()).toArray(),q:Object.values(rig.bones).map(b=>b.quaternion.toArray())}}
  const idleA=sample('patrol',0,0),idleB=sample('patrol',0,100)
  const alertA=sample('alert',0,100),alertB=sample('alert',.85,100)
  const attack=sample('attack',.35,100),recover=sample('attack',1,100),seated=sample('seated',.25,100)
  sample('patrol',0,100);actor.position.set(18,0,-20);actor.rotation.y=1.2;actor.updateMatrixWorld(true)
  const reanchored=sample('patrol',0,101).r
  // Curved boss chase on uneven ground with discontinuous yaw. Requested
  // but physically infeasible plant must never be counted as grounded.
  const steep=(x,z)=>.39*z+.18*Math.sin(x*3)
  const stressActor=new T.Group();stressActor.scale.setScalar(2.03)
  const stressRig=humanRig(stressActor,s),stressMesh=skin(stressRig.root,stressRig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
  const stressed=createQuadrupedPresentation({rig:stressRig,mesh:stressMesh,floor:steep})
  let d=0,x=0,z=0,requested=0,grounded=0,broken=0,worstGroundedGap=0,oracle=0,maxLength=0
  for(let i=0;i<100;i++){
   const yaw=i*.038+(i>48?1.6:0),speed=18
   x+=Math.sin(yaw)*speed/60;z+=Math.cos(yaw)*speed/60;d+=speed/60
   stressActor.position.set(x,steep(x,z),z);stressActor.rotation.y=yaw;stressActor.updateMatrixWorld(true)
   const frame=stressed.apply({state:'chase',distance:d,speed,elapsed:i/60,dt:1/60})
   for(const [slot,c] of Object.entries(frame.slots)){
    if(c.requestedPlant)requested++;if(c.planted){grounded++;worstGroundedGap=Math.max(worstGroundedGap,Math.abs(c.clearance))}
    if(c.reason)broken++;maxLength=Math.max(maxLength,c.lengthError)
    if(i%10===0)oracle=Math.max(oracle,Math.abs(c.clearance-exactClearance(stressMesh,slot,steep)))
   }
  }
  const stress={requested,grounded,broken,worstGroundedGap,oracle,maxLength}
  export {results,idleA,idleB,alertA,alertB,attack,recover,seated,reanchored,timings,stress}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {results,idleA,idleB,alertA,alertB,attack,recover,seated,reanchored,timings,stress}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 console.log(JSON.stringify(results));console.log("CURVED STRESS",JSON.stringify(stress));timings.sort((a,b)=>a-b);console.log("PROVIDER CPU ms",JSON.stringify({count:timings.length,median:timings[Math.floor(timings.length*.50)],p95:timings[Math.floor(timings.length*.95)]}))
 for(const r of results){assert.ok(r.minKnee>.20&&r.minArch>.06&&r.bodyMin>-.015,JSON.stringify(r));assert.ok(r.maxParentMove<1e-9&&r.maxLength<1e-8&&r.clearanceOracle<1e-7,JSON.stringify(r));assert.ok(r.minGap>-.015&&r.maxGap<.025,JSON.stringify(r));assert.ok(r.maxError<.04&&r.slip<.04,JSON.stringify(r))}
 assert.deepEqual(idleA.q,idleB.q)
 assert.ok(alertB.head[1]<alertA.head[1]-.05,JSON.stringify({before:alertA.head,after:alertB.head}));assert.ok(Object.values(alertB.r.slots).every(v=>v.planted&&Math.abs(v.clearance)<.004));assert.notDeepEqual(alertA.q,alertB.q)
 assert.ok(Object.values(idleA.r.slots).every(v=>v.planted),JSON.stringify(idleA.r.slots))
 assert.ok(attack.head[2]>idleB.head[2]+.10)
 assert.ok(Math.abs(recover.head[2]-idleB.head[2])<1e-8)
 assert.ok(seated.r.available&&Object.values(seated.r.slots).every(v=>v.planted&&Math.abs(v.clearance)<.004))
 assert.ok(Object.values(reanchored.slots).every(v=>Math.hypot(v.actual[0]-18,v.actual[2]+20)<2&&Math.abs(v.clearance)<.004))
 assert.ok(stress.grounded>0&&stress.requested===stress.grounded+stress.broken&&stress.worstGroundedGap<=.02*2.03&&stress.oracle<1e-7&&stress.maxLength<1e-8,JSON.stringify(stress))
})
