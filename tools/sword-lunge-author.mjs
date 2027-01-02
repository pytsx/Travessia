// Authoring calibration from the original native Divina rig and actual sword.
// It generates only the action pose data; no simulation is run here in production.
// Normalized sampled quaternions keep rigid lengths exactly (original 1e-8 gate).
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {join} from 'node:path'
import * as T from '@travessia/engine/three'
import R from '@dimforge/rapier3d-compat'
import {limbSolver} from '../engine/src/locomotion.js'
import {characterWorld} from '../engine/src/character-controller.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {sweptToolContacts,cylinderToolQuery} from '../engine/src/tool-sweep.js'
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const q=()=>new T.Quaternion()
const rad=x=>x*Math.PI/180
const up=v(0,1,0),front=v(0,0,-1)
const wp=b=>b.getWorldPosition(v())
const wq=b=>b.getWorldQuaternion(q())
const tmp=mkdtempSync('.blade-research-')
let runtime
try{
 const output=join(tmp,'runtime.mjs')
 await build({stdin:{contents:"export {actors} from './games/divina-comedia/src/corpo.js';export {Art} from './games/divina-comedia/src/arte.js';export {model} from './games/divina-comedia/src/personagens.js'",resolveDir:process.cwd()},loader:{'.webp':'empty','.gz':'binary'},external:['three','three/*'],bundle:true,format:'esm',outfile:output})
 runtime=await import(pathToFileURL(output))
}finally{rmSync(tmp,{recursive:true,force:true})}
const data=await runtime.actors(),tex=new T.Texture()
const art=new runtime.Art({sky:tex,actors:data,armor:Array(4).fill(tex),tiles:[tex,tex],light:tex})
const m={kind:'player',x:0,z:0,hp:100,face:0,moving:0,wind:0,swing:0,pitch:0,yaw:0,equipped:'sword',swingDuration:gameSpec.strike.duration,grounded:true,cycle:0,hurt:0,stun:0}
const scene=new T.Group(),run=runtime.model(scene,art,m,{height:()=>0,i:0}),solve=limbSolver()
const bone=name=>{const b=scene.getObjectByName(name);assert(b?.isBone,name);return b}
const sword=scene.getObjectByName('Espada do peregrino'),root=scene.getObjectByName('Peregrino')
assert(sword&&root)
function pose(){return {base:sword.localToWorld(v(0,.02,0)),tip:sword.localToWorld(v(0,1.07,0))}}
function rotateWorld(b,axis,angle){
 const desired=q().setFromAxisAngle(axis,angle).multiply(wq(b))
 b.quaternion.copy(wq(b.parent).invert().multiply(desired)).normalize();scene.updateMatrixWorld(true)
}
function moveJointWorld(b,offset){
 const target=wp(b).add(offset)
 b.position.copy(b.parent.worldToLocal(target));scene.updateMatrixWorld(true)
}
const limb=(a,b,c)=>[wp(a).distanceTo(wp(b)),wp(b).distanceTo(wp(c))]
const arm=[bone('upperarm_r'),bone('lowerarm_r'),bone('hand_r')]
const legs=['l','r'].map(side=>[bone('thigh_'+side),bone('calf_'+side),bone('foot_'+side)])
const spine=bone('spine_01'),pelvis=bone('pelvis')
const allBones=[]
scene.traverse(o=>{if(o.isBone)allBones.push(o)})
const snapshot=()=>allBones.map(b=>({b,p:b.position.clone(),q:b.quaternion.clone(),s:b.scale.clone()}))
function restore(state){for(const {b,p,q,s} of state){b.position.copy(p);b.quaternion.copy(q);b.scale.copy(s)}scene.updateMatrixWorld(true)}
const variants={
 cut:{lean:18,twist:.3,elbowDegrees:24,bladePitch:-23,armPitch:-8,hipAdvance:0,hipLower:0},
 lunge:{lean:35,twist:.35,elbowDegrees:18,bladePitch:-22,armPitch:-11,hipAdvance:.31,hipLower:.13},
 diagonal:{lean:29,twist:.35,elbowDegrees:18,bladePitch:-27,armPitch:-11,hipAdvance:.29,hipLower:.13}
}
const samples={original:[],cut:[],lunge:[],diagonal:[]}
const jointNames=['root','pelvis','spine_01','spine_02','spine_03','clavicle_r','upperarm_r','lowerarm_r','hand_r','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r']
const selected=jointNames.map(bone),tracks={lunge:[],diagonal:[]}
const rigRoot=scene.getObjectByName('Humano')
scene.updateMatrixWorld(true)
const toolMatrix=new T.Matrix4().copy(arm[2].matrixWorld).invert().multiply(sword.matrixWorld)
const toolPosition=v(),toolOrientation=q(),toolScale=v();toolMatrix.decompose(toolPosition,toolOrientation,toolScale)
let t=0,anatomy,legErrorMax=0,lengthErrorMax=0,rootErrorMax=0;const detailedErrors={blade:0,arm:[0,0],legs:[[0,0],[0,0]],localScale:0,localLength:0}
for(let j=0;j<60;j++){t+=1/60;run(t,false,false,true)}
for(let j=0;j<=24;j++){
 const phase=j/24;m.swing=(1-phase)*m.swingDuration;t+=m.swingDuration/24
 run(t,false,false,true);scene.updateMatrixWorld(true)
 // Float32 sampled quaternions carry micro-scale error unless normalized.
 for(const b of allBones)b.quaternion.normalize();scene.updateMatrixWorld(true)
 const original=pose(),originalRoot=wp(root),lengths=[limb(...arm),...legs.map(l=>limb(...l))]
 if(phase<gameSpec.strike.curve[0][0]||phase>gameSpec.strike.curve.at(-1)[0])continue
 const authoredHeading=Math.atan2(original.tip.x,-original.tip.z)
 const saved=snapshot(),bladeLength=original.base.distanceTo(original.tip)
 anatomy??={upperArm:lengths[0][0],forearm:lengths[0][1],bladeLength,handToTip:wp(arm[2]).distanceTo(original.tip),shoulderToRoot:wp(arm[0]).distanceTo(originalRoot),legs:lengths.slice(1)}
 samples.original.push({...original,phase,shoulder:wp(arm[0]),feet:legs.map(l=>wp(l[2])),pelvis:wp(pelvis)})
 for(const [name,c] of Object.entries(variants)){
  restore(saved)
  // The source cut has an asymmetric azimuth. The new physical movement
  // uses an equally extended shoulder-led sweep on both sides; the old
  // generous envelope's extreme lateral edge still cannot be invented.
  const heading=name==='diagonal' ? authoredHeading*(authoredHeading>=0?.95/1.1677:.68/.5144)+.08*Math.exp(-(((phase-.46)/.047)**2)) : name==='lunge' ? authoredHeading*(authoredHeading>=0?1.42/1.1677:1.32/.5144) : authoredHeading
  const dir=v(Math.sin(heading),0,-Math.cos(heading))
  // The native rig and its bone lengths remain authoritative. Lunge uses
  // a planted split stance and pelvis displacement within its authored capsule
  // radius, not a translated gameplay root. Both ankles are solved by the
  // existing two-bone solver, never by stretching the legs.
  if(c.hipAdvance){
   moveJointWorld(pelvis,v(0,-c.hipLower,-c.hipAdvance))
   const targets=[v(-.18,.095,-.58),v(.18,.095,.28)]
   legs.forEach((leg,i)=>{
    solve(...leg,targets[i].clone(),wq(leg[2]),front);for(const b of leg)b.quaternion.normalize()
    scene.updateMatrixWorld(true)
    legErrorMax=Math.max(legErrorMax,wp(leg[2]).distanceTo(targets[i]))
   })
  }
  // Shoulder-led diagonal cut. Upper torso twists toward the actual
  // authored cutting azimuth, then leans into the swing. Keep the original
  // tool length and grip; use a flexed elbow and downward blade direction.
  rotateWorld(spine,up,-heading*c.twist)
  rotateWorld(spine,up.clone().cross(dir).normalize(),rad(c.lean))
  const shoulder=wp(arm[0]),[a,b]=limb(...arm),bend=rad(c.elbowDegrees)
  const distance=Math.sqrt(a*a+b*b+2*a*b*Math.cos(bend))
  // High right shoulder, a diagonal downward cut through the center,
  // then a low left finish. Physical arm and sword remain rigid.
  const u=(phase-gameSpec.strike.curve[0][0])/(gameSpec.strike.curve.at(-1)[0]-gameSpec.strike.curve[0][0])
  const profile=(a,b,c)=>u<=.5?T.MathUtils.lerp(a,b,2*u):T.MathUtils.lerp(b,c,2*u-1)
  const armPitch=name==='diagonal'?profile(30,-4,-22):c.armPitch
  const bladePitch=name==='diagonal'?profile(36,-16,-33):c.bladePitch
  const armDir=dir.clone().multiplyScalar(Math.cos(rad(armPitch))).addScaledVector(up,Math.sin(rad(armPitch)))
  const bladeDir=dir.clone().multiplyScalar(Math.cos(rad(bladePitch))).addScaledVector(up,Math.sin(rad(bladePitch)))
  const current=pose(),bladeAxis=current.tip.clone().sub(current.base).normalize()
  const desiredWrist=q().setFromUnitVectors(bladeAxis,bladeDir).multiply(wq(arm[2]))
  solve(...arm,shoulder.clone().addScaledVector(armDir,distance),desiredWrist);for(const b of arm)b.quaternion.normalize()
  scene.updateMatrixWorld(true)
  const actual=pose(),actualLengths=[limb(...arm),...legs.map(l=>limb(...l))]
  rootErrorMax=Math.max(rootErrorMax,wp(root).distanceTo(originalRoot))
  detailedErrors.blade=Math.max(detailedErrors.blade,Math.abs(actual.base.distanceTo(actual.tip)-bladeLength))
  for(let i=0;i<2;i++){
    detailedErrors.arm[i]=Math.max(detailedErrors.arm[i],Math.abs(actualLengths[0][i]-lengths[0][i]))
    for(let j=0;j<2;j++)detailedErrors.legs[j][i]=Math.max(detailedErrors.legs[j][i],Math.abs(actualLengths[j+1][i]-lengths[j+1][i]))
  }
  for(const item of saved){
    detailedErrors.localScale=Math.max(detailedErrors.localScale,item.b.scale.distanceTo(item.s))
    if(item.b!==pelvis)detailedErrors.localLength=Math.max(detailedErrors.localLength,item.b.position.distanceTo(item.p))
  }
  lengthErrorMax=Math.max(lengthErrorMax,Math.abs(actual.base.distanceTo(actual.tip)-bladeLength),...actualLengths.flatMap((l,i)=>l.map((x,k)=>Math.abs(x-lengths[i][k]))))
  samples[name].push({...actual,phase,shoulder:wp(arm[0]),feet:legs.map(l=>wp(l[2])),pelvis:wp(pelvis)})
  if(tracks[name])tracks[name].push({phase,rootY:rigRoot.position.y,joints:selected.map(b=>[...b.position.toArray(),...b.quaternion.toArray()])})
 }
 restore(saved)
}

const targets=[
 {id:'standing',x:.2,z:-1.2,r:.2,min:0,max:2.2},
 {id:'low',x:.2,z:-1.2,r:.43,min:0,max:1.15},
 {id:'far',x:0,z:-2.5,r:.43,min:0,max:2.2},
 // An authored 2.85m envelope also includes the target radius.
 {id:'authored-edge',x:0,z:-3.27,r:.43,min:0,max:2.2},
]
const wall=new R.Cuboid(.7,1.2,.12),wallPos={x:0,y:1.2,z:-1},identity={x:0,y:0,z:0,w:1},zero={x:0,y:0,z:0}
const occlusion=(a,b,radius)=>{
 const sphere=new R.Ball(radius),travel={x:b.x-a.x,y:b.y-a.y,z:b.z-a.z}
 const hit=sphere.castShape(a,identity,travel,wall,wallPos,identity,zero,0,1,true)
 return hit?{id:'wall',fraction:hit.time_of_impact,blocking:true}:null
}
function hit(poses,target,blocked=false){
 const query=cylinderToolQuery([target],blocked?occlusion:undefined)
 for(let i=1;i<poses.length;i++){
  const result=sweptToolContacts(poses[i-1],poses[i],query,{radius:.04})
  if(result.contacts.length)return {contact:true,frame:i,point:result.contacts[0].point}
  if(result.obstruction)return {contact:false,obstruction:result.obstruction.id}
 }
 return {contact:false}
}
function translated(poses,advance){return poses.map(p=>({...p,base:p.base.clone().addScaledVector(front,advance),tip:p.tip.clone().addScaledVector(front,advance)}))}
function minStep(poses,target){
 if(hit(poses,target).contact)return 0
 for(let d=.025;d<=1.6;d+=.025)if(hit(translated(poses,d),target).contact){
  let lo=d-.025,hi=d
  for(let i=0;i<8;i++){const mid=(lo+hi)/2;if(hit(translated(poses,mid),target).contact)hi=mid;else lo=mid}
  return hi
 }
 return null
}
const round=n=>Number(n.toFixed(4))
const report={anatomy,authoredReach:gameSpec.strike.reach,rootErrorMax,lengthErrorMax,legErrorMax,detailedErrors,variants:{}}
for(const [name,poses] of Object.entries(samples)){
 const hits=Object.fromEntries(targets.map(target=>[target.id,hit(poses,target)]))
 const maxReach=Math.max(...poses.map(p=>Math.hypot(p.tip.x,p.tip.z)))
 const frontReach=Math.max(...poses.map(p=>-p.tip.z))
 const minHeight=Math.min(...poses.map(p=>Math.min(p.base.y,p.tip.y))),maxHeight=Math.max(...poses.map(p=>Math.max(p.base.y,p.tip.y)))
 const edge=targets.at(-1),minimumRootAdvance=minStep(poses,edge)
 // Merely offsetting all poses is an intentionally non-authoritative
 // diagnostic: it can start after a wall, so do not treat it as legal.
 const blockedAtEdge=minimumRootAdvance==null?null:hit(translated(poses,minimumRootAdvance+.025),edge,true)
 let kccHypothesis=null
 if(minimumRootAdvance!=null&&minimumRootAdvance>0){
   kccHypothesis={}
   const activeOpens=gameSpec.strike.curve[0][0]*gameSpec.strike.duration
   const ticks=Math.ceil(activeOpens*60),dt=1/60,advance=minimumRootAdvance+.025
   for(const blocked of [false,true]){
     const world=characterWorld({height:()=>0},{extent:8,resolution:16,bounds:{x:8,z:8},splitSupport:true,
       height:gameSpec.character.height,maxStep:gameSpec.character.maxStep,acceleration:gameSpec.character.acceleration,jumpSpeed:gameSpec.character.jumpSpeed})
     const replica={x:0,y:0,z:0,r:gameSpec.character.radius,vx:0,vy:0,vz:0,support:0,grounded:true}
     try{
       world.sync(blocked?[{id:'wall',x:0,z:-1,halfX:.7,halfZ:.12,yaw:0,bottom:0,top:2.4}]:[])
       for(let i=0;i<ticks;i++)world.step(replica,dt,{dx:0,dz:-advance/ticks})
       kccHypothesis[blocked?'wall':'open']={requested:round(advance),resolved:round(-replica.z),ticks,
         averageRequestedSpeed:round(advance/(ticks*dt)),
         edge:hit(translated(poses,-replica.z),edge,blocked)}
     }finally{world.dispose()}
   }
 }
 report.variants[name]={maxReach:round(maxReach),frontReach:round(frontReach),height:[round(minHeight),round(maxHeight)],
  contacts:Object.entries(hits).filter(([,h])=>h.contact).map(([key])=>key),
  wallStanding:hit(poses,targets[0],true),minimumRootAdvance:minimumRootAdvance==null?null:round(minimumRootAdvance),unphysicalDirectOffsetWallDiagnostic:blockedAtEdge,kccHypothesis}
}
console.log(JSON.stringify(report,null,2))
// Strict pre-existing research gate is retained. Output above is diagnostic,
// including if this condition fails; never present such a run as a PASS.
assert(rootErrorMax<1e-10&&lengthErrorMax<1e-8&&legErrorMax<.02)
for(const [name,frames] of Object.entries(tracks)){
const dataTrack={version:1,joints:selected.map(b=>({id:b.name,parent:selected.indexOf(b.parent)})),frames,
 tool:{joint:'hand_r',position:toolPosition.toArray(),quaternion:toolOrientation.normalize().toArray(),scale:toolScale.toArray(),base:[0,.02,0],tip:[0,1.07,0]}}
writeFileSync('games/divina-comedia/src/sword-'+name+'-pose.js','// Generated with the procedural pilgrim. See tools/sword-lunge-author.mjs.\nexport default '+JSON.stringify(dataTrack,null,0)+'\n')
}
