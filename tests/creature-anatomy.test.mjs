import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {quadrupedGait,extendedCreatureProfile} from '../engine/src/quadruped-presentation.js'
test('extended patrol walks in staggered diagonal pairs with overlap and no flight',()=>{
 const n=10000
 let supports=4,sameLeft=0,sameRight=0,opposite=0,flight=0,runFlight=0
 for(let i=0;i<n;i++){
   const w=quadrupedGait((i+.5)/n*extendedCreatureProfile.walkStride,'walk',extendedCreatureProfile),g=quadrupedGait((i+.5)/n*extendedCreatureProfile.gallopStride,'gallop',extendedCreatureProfile)
   supports=Math.min(supports,Object.values(w.pose).filter(x=>x.planted).length)
   if(w.pose.hand_l.planted===w.pose.foot_r.planted)sameLeft++
   if(w.pose.hand_r.planted===w.pose.foot_l.planted)sameRight++
   if(w.pose.hand_l.planted!==w.pose.hand_r.planted)opposite++
   if(w.flight)flight++;if(g.flight)runFlight++
 }
 console.log('DIAGONAL WALK',JSON.stringify({supports,sameLeft,sameRight,opposite,flight,runFlight,n}))
 assert.equal(flight,0);assert.ok(supports>=2&&sameLeft/n>.92&&sameRight/n>.92&&opposite/n>.45&&runFlight/n>.05)
})
test('extended gallop keeps both anterior palms planted longer and a genuine short aerial phase',()=>{
 const n=10000,counts={hand_l:0,hand_r:0,foot_l:0,foot_r:0},rearCounts={...counts}
 let unsupported=0,oldUnsupported=0,oneFront=0
 for(let i=0;i<n;i++){
  const distance=(i+.5)/n*extendedCreatureProfile.gallopStride
  const now=quadrupedGait(distance,'gallop',extendedCreatureProfile),old=quadrupedGait(distance,'gallop',{...extendedCreatureProfile,gallopFrontStance:undefined})
  for(const k of Object.keys(counts)){if(now.pose[k].planted)counts[k]++;if(old.pose[k].planted)rearCounts[k]++}
  if(now.flight)unsupported++;if(old.flight)oldUnsupported++
  if(now.pose.hand_l.planted!==now.pose.hand_r.planted)oneFront++
 }
 console.log('PLANT DUTY',JSON.stringify({before:rearCounts,after:counts,unsupported,oldUnsupported,oneFront,n}))
 assert.equal(counts.foot_l,rearCounts.foot_l);assert.equal(counts.foot_r,rearCounts.foot_r)
 assert.ok(counts.hand_l>rearCounts.hand_l+700&&counts.hand_r>rearCounts.hand_r+700)
 assert.ok(unsupported>200&&unsupported<=oldUnsupported&&unsupported<1600&&oneFront>2000)
})
test('real skin and native chain preserve support on scaled/sloped paths without moving actor parent',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {actors,humanRig,skin,humanMotion} from './engine/src/humans.js'
  import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
  import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
  const data=await actors(),s=proportionHumanoid(data.man,creatureArmProportion),results=[],timings=[]
  const original=data.man,baseActor=new T.Group(),base=humanRig(baseActor,original),baseMesh=skin(base.root,base.skeleton,original.points,original.joints,original.weights,original.indices,null,new T.MeshBasicMaterial())
  const shapeActor=new T.Group(),shape=humanRig(shapeActor,s),shapeMesh=skin(shape.root,shape.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
  const len=(r,a,b)=>r.bones[a].getWorldPosition(new T.Vector3()).distanceTo(r.bones[b].getWorldPosition(new T.Vector3()))
  const ratio=(a,b)=>len(shape,a,b)/len(base,a,b)
  const armRatios=['l','r'].map(side=>[ratio('upperarm_'+side,'lowerarm_'+side),ratio('lowerarm_'+side,'hand_'+side)])
  const untouched=original.rig.every(([name,p,v,q],i)=>name.startsWith('lowerarm_')||name.startsWith('hand_')||v.every((x,j)=>x===s.rig[i][2][j]))&&original.rig.every(([name,p,v,q],i)=>q.every((x,j)=>x===s.rig[i][3][j]))
  const independent=s!==original&&proportionHumanoid(original,creatureArmProportion)===s&&proportionHumanoid(original)===original
  const skinStructure=s.weights===original.weights&&s.joints===original.joints&&s.indices===original.indices&&s.points!==original.points&&s.normals!==original.normals
  const bindError=()=>{let e=0;shapeActor.updateMatrixWorld(true);shapeMesh.skeleton.update();for(let i=0;i<s.points.length/3;i++)e=Math.max(e,shapeMesh.getVertexPosition(i,new T.Vector3()).distanceTo(new T.Vector3().fromArray(s.points,i*3)));return e}
  const bindPoseError=bindError(),fingerRatios=[]
  for(const [name,p] of original.rig)if(p>=0&&/^(thumb|index|middle|ring|pinky)_/.test(name)){const parentName=original.rig[p][0];fingerRatios.push(ratio(parentName,name))}
  const legRatios=['l','r'].flatMap(side=>[ratio('thigh_'+side,'calf_'+side),ratio('calf_'+side,'foot_'+side)])
  const normalError=Math.max(...Array.from({length:s.normals.length/3},(_,i)=>Math.abs(new T.Vector3().fromArray(s.normals,i*3).length()-1)))
  let unchanged=0,unshifted=0,maxHandError=0
  const hand=side=>new Set(shape.skeleton.bones.map((b,i)=>new RegExp('^(hand|thumb_|index_|middle_|ring_|pinky_).*_'+side+'$').test(b.name)?i:-1).filter(i=>i>=0))
  const handIds={l:hand('l'),r:hand('r')}
  for(let i=0;i<original.points.length/3;i++){
   const expected=new T.Vector3().fromArray(original.points,3*i),actual=new T.Vector3().fromArray(s.points,3*i)
   if(actual.distanceTo(expected)<1e-10)unchanged++
   for(const side of ['l','r']){
    let total=0,handWeight=0
    for(let k=0;k<4;k++){const w=original.weights[i*4+k];total+=w;if(handIds[side].has(original.joints[i*4+k]))handWeight+=w}
    if(total>0&&Math.abs(total-handWeight)<1e-8){const shift=shape.bones['hand_'+side].getWorldPosition(new T.Vector3()).sub(base.bones['hand_'+side].getWorldPosition(new T.Vector3()));maxHandError=Math.max(maxHandError,actual.distanceTo(expected.add(shift)));unshifted++}
   }
  }
  const shapeChecks={armRatios,untouched,independent,skinStructure,bindPoseError,fingerRatios,legRatios,normalError,unchanged,unshifted,maxHandError}
  const baseline=createQuadrupedPresentation({rig:base,mesh:baseMesh,floor:()=>0})
  const baselineMetrics={minFront:Infinity,maxFront:-Infinity,minRear:Infinity,maxRear:-Infinity,spanMin:Infinity,spanMax:-Infinity}
  for(let i=0;i<96;i++){const distance=i*2.8/60;baseActor.position.z=distance;baseActor.updateMatrixWorld(true);baseline.apply({state:'gallop',speed:2.8,distance,elapsed:i/60,dt:1/60});const local=n=>baseActor.worldToLocal(base.bones[n].getWorldPosition(new T.Vector3())).z,front=Math.max(local('hand_l'),local('hand_r')),rear=Math.min(local('foot_l'),local('foot_r'));for(const side of ['l','r']){baselineMetrics.minFront=Math.min(baselineMetrics.minFront,local('hand_'+side));baselineMetrics.maxFront=Math.max(baselineMetrics.maxFront,local('hand_'+side));baselineMetrics.minRear=Math.min(baselineMetrics.minRear,local('foot_'+side));baselineMetrics.maxRear=Math.max(baselineMetrics.maxRear,local('foot_'+side))}baselineMetrics.spanMin=Math.min(baselineMetrics.spanMin,front-rear);baselineMetrics.spanMax=Math.max(baselineMetrics.spanMax,front-rear)}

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
   const pose=createQuadrupedPresentation({rig,mesh,profile:extendedCreatureProfile,floor})
   let minKnee=Infinity,minGap=Infinity,maxGap=0,maxError=0,maxLength=0,slip=0,flights=0,airClearancePeak=0,minActualPlants=4,minLateral=Infinity,maxParentMove=0,prior=null,requested=0,grounded=0,frontRequested=0,frontGrounded=0,rearRequested=0,rearGrounded=0,frontGap=0,rearGap=0,minArch=Infinity,minShoulder=Infinity,maxShoulder=0,minFront=Infinity,maxFront=-Infinity,minRear=Infinity,maxRear=-Infinity,spanMin=Infinity,spanMax=-Infinity,handSeparation=0,bodyMin=Infinity,clearanceOracle=0,previousAnchor={},handStepMin=Infinity,handStepMax=0,steps=0,previousPalm={},nativeTouchOrder=[],walkTouch={},walkPairDelays=[],footToPalmGaps=[],footToPalmCycles=[],rearPlantMax=-Infinity,rearPlantMin=Infinity
   const speed=state==='walk'?.8:2.8
   for(let i=0;i<144;i++){
    const d=i*speed/60;actor.position.set(Math.sin(.45)*d,0,Math.cos(.45)*d);actor.position.y=floor(actor.position.x,actor.position.z);actor.updateMatrixWorld(true)
    const parentPos=actor.position.clone(),start=performance.now(),r=pose.apply({state,distance:d,speed,elapsed:i/60,dt:1/60});if(i>=16)timings.push(performance.now()-start)
    maxParentMove=Math.max(maxParentMove,actor.position.distanceTo(parentPos))
    minActualPlants=Math.min(minActualPlants,Object.values(r.slots).filter(c=>c.planted).length);for(const [slot,c] of Object.entries(r.slots)){const x=actor.worldToLocal(new T.Vector3(...c.actual)).x;minLateral=Math.min(minLateral,slot.endsWith('_l')?x:-x)}
    if(r.flight){flights++;airClearancePeak=Math.max(airClearancePeak,Math.min(...Object.values(r.slots).map(v=>v.clearance/scale)))}
    const y=n=>{const v=rig.bones[n].getWorldPosition(new T.Vector3());return (v.y-floor(v.x,v.z))/scale}
    minArch=Math.min(minArch,y('spine_02')-Math.max(y('pelvis'),y('neck_01')))
    const sh=y('upperarm_l')-y('pelvis');minShoulder=Math.min(minShoulder,sh);maxShoulder=Math.max(maxShoulder,sh);for(const side of ['l','r']){const v=actor.worldToLocal(rig.bones['hand_'+side].getWorldPosition(new T.Vector3())).z;minFront=Math.min(minFront,v);maxFront=Math.max(maxFront,v);const z=actor.worldToLocal(rig.bones['foot_'+side].getWorldPosition(new T.Vector3())).z;minRear=Math.min(minRear,z);maxRear=Math.max(maxRear,z)}
    const local=n=>actor.worldToLocal(rig.bones[n].getWorldPosition(new T.Vector3())).z,hands=[local('hand_l'),local('hand_r')],feet=[local('foot_l'),local('foot_r')],span=Math.max(...hands)-Math.min(...feet);spanMin=Math.min(spanMin,span);spanMax=Math.max(spanMax,span);handSeparation=Math.max(handSeparation,Math.abs(hands[0]-hands[1]))
    if(i%8===0){mesh.skeleton.update();const q=new T.Vector3();for(let k=0;k<mesh.geometry.getAttribute('position').count;k++){mesh.getVertexPosition(k,q).applyMatrix4(mesh.matrixWorld);bodyMin=Math.min(bodyMin,(q.y-floor(q.x,q.z))/scale)}}
    for(const side of ['l','r']){const p=rig.bones['calf_'+side].getWorldPosition(new T.Vector3());minKnee=Math.min(minKnee,(p.y-floor(p.x,p.z))/scale)}
    for(const [k,c] of Object.entries(r.slots)){
      if(i%12===0)clearanceOracle=Math.max(clearanceOracle,Math.abs(c.clearance-exactClearance(mesh,k,floor)))
      minGap=Math.min(minGap,c.clearance/scale);maxLength=Math.max(maxLength,c.lengthError)
      if(c.planted&&!prior?.slots[k]?.planted&&i>0)nativeTouchOrder.push(k)
      if(c.planted&&!prior?.slots[k]?.planted&&state==='walk'&&i>0){
        walkTouch[k]=i
        const pair=k==='hand_l'?'foot_r':k==='hand_r'?'foot_l':k==='foot_l'?'hand_r':'hand_l',priorTouch=walkTouch[pair]
        if(priorTouch!=null&&i-priorTouch<8){walkPairDelays.push(i-priorTouch)}
      }
      if(c.planted&&!prior?.slots[k]?.planted&&k.startsWith('hand')){if(previousAnchor[k]){const a=previousAnchor[k],d=Math.hypot(c.actual[0]-a[0],c.actual[2]-a[2])/scale;handStepMin=Math.min(handStepMin,d);handStepMax=Math.max(handStepMax,d);steps++}previousAnchor[k]=c.actual.slice();previousPalm[k.slice(-1)]={anchor:c.actual.slice(),frame:i,distance:d}}
      if(c.planted&&k.startsWith('foot')&&!prior?.slots[k]?.planted){
        const palm=previousPalm[k.endsWith('_l')?'r':'l']
        if(palm&&i>palm.frame){const along=(Math.sin(.45)*(c.actual[0]-palm.anchor[0])+Math.cos(.45)*(c.actual[2]-palm.anchor[2]))/scale;footToPalmGaps.push(along);footToPalmCycles.push((d-palm.distance)/(extendedCreatureProfile.gallopStride*scale))}
      }
      if(c.planted&&k.startsWith('foot')){const z=actor.worldToLocal(new T.Vector3(...c.actual)).z;rearPlantMax=Math.max(rearPlantMax,z);rearPlantMin=Math.min(rearPlantMin,z)}
      if(c.requestedPlant){requested++;if(k.startsWith('hand'))frontRequested++;else rearRequested++}if(c.planted){grounded++;if(k.startsWith('hand')){frontGrounded++;frontGap=Math.max(frontGap,Math.abs(c.clearance)/scale)}else {rearGrounded++;rearGap=Math.max(rearGap,Math.abs(c.clearance)/scale)};maxGap=Math.max(maxGap,Math.abs(c.clearance)/scale);maxError=Math.max(maxError,c.error/scale)
        if(prior?.slots[k].planted)slip=Math.max(slip,Math.hypot(c.actual[0]-prior.slots[k].actual[0],c.actual[2]-prior.slots[k].actual[2])/scale)
      }
    }
    prior=r
   }
   results.push({scale,slope,state,minKnee,minGap,maxGap,maxError,maxLength,slip,flights,airClearancePeak,minActualPlants,minLateral,maxParentMove,requested,grounded,frontRequested,frontGrounded,rearRequested,rearGrounded,frontGap,rearGap,minArch,minShoulder,maxShoulder,minFront,maxFront,minRear,maxRear,spanMin,spanMax,handSeparation,handStepMin,handStepMax,steps,footToPalmGaps,footToPalmCycles,nativeTouchOrder,walkPairDelays,rearPlantMax,rearPlantMin,bodyMin,clearanceOracle})
  }
  const actor=new T.Group();actor.scale.setScalar(2.03)
  const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
  const motion=humanMotion(rig,data.clips,{keys:['sit-idle']})
  const pose=createQuadrupedPresentation({rig,mesh,profile:extendedCreatureProfile,floor:()=>0,sampleSeated:()=>motion.sample({'sit-idle':1},0,null)})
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
  const stressed=createQuadrupedPresentation({rig:stressRig,mesh:stressMesh,profile:extendedCreatureProfile,floor:steep})
  let d=0,x=0,z=0,requested=0,grounded=0,broken=0,worstGroundedGap=0,oracle=0,maxLength=0,frontRequested=0,frontGrounded=0,frontGap=0,rearRequested=0,rearGrounded=0,rearGap=0
  for(let i=0;i<100;i++){
   const yaw=i*.038+(i>48?1.6:0),speed=18
   x+=Math.sin(yaw)*speed/60;z+=Math.cos(yaw)*speed/60;d+=speed/60
   stressActor.position.set(x,steep(x,z),z);stressActor.rotation.y=yaw;stressActor.updateMatrixWorld(true)
   const frame=stressed.apply({state:'chase',distance:d,speed,elapsed:i/60,dt:1/60})
   for(const [slot,c] of Object.entries(frame.slots)){
    if(c.requestedPlant){requested++;if(slot.startsWith('hand'))frontRequested++;else rearRequested++}if(c.planted){grounded++;worstGroundedGap=Math.max(worstGroundedGap,Math.abs(c.clearance));if(slot.startsWith('hand')){frontGrounded++;frontGap=Math.max(frontGap,Math.abs(c.clearance))}else{rearGrounded++;rearGap=Math.max(rearGap,Math.abs(c.clearance))}}
    if(c.reason)broken++;maxLength=Math.max(maxLength,c.lengthError)
    if(i%10===0)oracle=Math.max(oracle,Math.abs(c.clearance-exactClearance(stressMesh,slot,steep)))
   }
  }
  const stress={requested,grounded,broken,worstGroundedGap,oracle,maxLength,frontRequested,frontGrounded,frontGap,rearRequested,rearGrounded,rearGap}
  export {shapeChecks,baselineMetrics,results,idleA,idleB,alertA,alertB,attack,recover,seated,reanchored,timings,stress}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {shapeChecks,baselineMetrics,results,idleA,idleB,alertA,alertB,attack,recover,seated,reanchored,timings,stress}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 console.log("SHAPE",JSON.stringify({...shapeChecks,fingerRatios:shapeChecks.fingerRatios.length}));console.log("BASELINE METRICS",JSON.stringify(baselineMetrics));console.log(JSON.stringify(results));console.log("CURVED STRESS",JSON.stringify(stress));timings.sort((a,b)=>a-b);console.log("PROVIDER CPU ms",JSON.stringify({count:timings.length,median:timings[Math.floor(timings.length*.50)],p95:timings[Math.floor(timings.length*.95)]}))
 assert.ok(shapeChecks.independent&&shapeChecks.untouched&&shapeChecks.skinStructure)
 assert.ok(shapeChecks.armRatios.every(r=>Math.abs(r[0]-1.36)<1e-8&&Math.abs(r[1]-1.64)<1e-8),JSON.stringify(shapeChecks))
 assert.ok(shapeChecks.legRatios.every(r=>Math.abs(r-1)<1e-8)&&shapeChecks.fingerRatios.every(r=>Math.abs(r-1)<1e-8))
 assert.ok(shapeChecks.bindPoseError<1e-6&&shapeChecks.normalError<1e-6&&shapeChecks.maxHandError<1e-8&&shapeChecks.unshifted>100&&shapeChecks.unchanged>1000,JSON.stringify(shapeChecks))
 for(const r of results){assert.ok(r.minKnee>.20&&r.minArch>-.04&&r.bodyMin>-.015&&r.minShoulder>-.12&&r.maxShoulder<.12&&r.minRear<-.30&&r.maxFront>.90&&r.grounded/r.requested>.95,JSON.stringify(r));assert.ok(r.maxParentMove<1e-9&&r.maxLength<1e-8&&r.clearanceOracle<1e-7,JSON.stringify(r));assert.ok(r.minGap>-.015&&r.maxGap<.025,JSON.stringify(r));assert.ok(r.maxError<.04&&r.slip<.04,JSON.stringify(r));assert.ok(r.minLateral>.04,JSON.stringify(r));if(r.state==='walk'){assert.ok(r.flights===0&&r.minActualPlants>=2&&r.frontGrounded===r.frontRequested&&r.rearGrounded===r.rearRequested&&r.walkPairDelays.length>0&&r.walkPairDelays.every(v=>v<=4),JSON.stringify(r))}if(r.state==='gallop'){assert.ok(r.frontGrounded===r.frontRequested&&r.rearGrounded===r.rearRequested&&r.frontGap<.004&&r.rearGap<.004,JSON.stringify(r));const order=['hand_r','foot_l','hand_l','foot_r'];assert.ok(r.nativeTouchOrder.length>=6&&r.nativeTouchOrder.every((k,i,a)=>!i||order[(order.indexOf(a[i-1])+1)%4]===k),JSON.stringify(r));assert.ok(r.steps>0&&Math.abs(r.handStepMin-1.45)<.02&&Math.abs(r.handStepMax-1.45)<.02&&r.footToPalmGaps.length>0&&r.footToPalmGaps.every(v=>Math.abs(v)<.12)&&r.footToPalmCycles.every(v=>v>.40&&v<.50)&&r.rearPlantMax>.17&&r.airClearancePeak>.01,JSON.stringify(r))}}
 const open=results.find(r=>r.scale===1&&r.slope===0&&r.state==='gallop');assert.ok(open.handSeparation>.16&&open.flights>0&&open.grounded===open.requested);assert.ok(open.maxFront>baselineMetrics.maxFront+.20&&open.minRear<baselineMetrics.minRear-.15&&open.spanMax>baselineMetrics.spanMax+.40);assert.deepEqual(idleA.q,idleB.q)
 assert.ok(alertB.head[1]<alertA.head[1]-.05,JSON.stringify({before:alertA.head,after:alertB.head}));assert.ok(Object.values(alertB.r.slots).every(v=>v.planted&&Math.abs(v.clearance)<.004),JSON.stringify(alertB.r.slots));assert.notDeepEqual(alertA.q,alertB.q)
 assert.ok(Object.values(idleA.r.slots).every(v=>v.planted),JSON.stringify(idleA.r.slots))
 assert.ok(attack.head[2]>idleB.head[2]+.10)
 assert.ok(Math.abs(recover.head[2]-idleB.head[2])<1e-8)
 assert.ok(seated.r.available&&Object.values(seated.r.slots).every(v=>v.planted&&Math.abs(v.clearance)<.004))
 assert.ok(Object.values(reanchored.slots).every(v=>Math.hypot(v.actual[0]-18,v.actual[2]+20)<2&&Math.abs(v.clearance)<.004))
 assert.ok(stress.grounded>0&&stress.requested===stress.grounded+stress.broken&&stress.worstGroundedGap<=.02*2.03&&stress.oracle<1e-7&&stress.maxLength<1e-8,JSON.stringify(stress))
})
