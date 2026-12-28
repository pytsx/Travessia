// Read-only CPU causal study on the actual seeded game and native Rapier
// controller. Candidate route selection samples existing authored height;
// all reported camera/support data come from resolved game ticks.
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {gameSpec} from '../game.js'
import {surfaceCameraProfiles,terrainSlopeCameraProfile,terrainStabilityProfile} from '../src/surface-camera.js'
import {followCamera,createCameraGait,createCameraSlope,createCameraTerrainStability} from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import {writeFileSync} from 'node:fs'
const dt=1/60,seed=234890
const routes=[],result={}
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/Math.max(1,a.length))
const p95=a=>{const s=a.map(Math.abs).sort((x,y)=>x-y);return s[Math.floor(.95*(s.length-1))]??0}
const d2=a=>a.slice(2).map((v,i)=>(v-2*a[i+1]+a[i])/dt**2)
const metric=a=>({rms:rms(d2(a)),p95:p95(d2(a)),range:Math.max(...a)-Math.min(...a)})
function routeCandidates(g){
 const f=g.field,height=f.height,p=g.p,out=[]
 for(let x=-30;x<=30;x+=2)for(let z=-30;z<=30;z+=2)
 for(let k=0;k<8;k++){
   const yaw=k*Math.PI/4,dx=Math.sin(yaw),dz=-Math.cos(yaw),heights=[]
   let valid=true
   for(let j=0;j<=30;j++){
     const xx=x+dx*j*.4,zz=z+dz*j*.4
     if(Math.max(Math.abs(xx),Math.abs(zz))>40||f.bridge(xx,zz)||f.depth(xx,zz)>.03||g.obstructed({x:xx,z:zz},{x:xx,z:zz},p.r+.4)){valid=false;break}
     heights.push(height(xx,zz))
   }
   if(!valid)continue
   const slopes=heights.slice(1).map((v,i)=>(v-heights[i])/.4)
   if(Math.max(...slopes.map(Math.abs))>.65)continue
   const rough=rms(slopes.slice(1).map((v,i)=>v-slopes[i])),grade=Math.abs((heights.at(-1)-heights[0])/12)
   if(grade<.15)out.push({x,z,yaw,rough,grade})
 }
 return out.sort((a,b)=>a.rough-b.rough)
}
function simulate(g,route,{run=false}={}){
 const p=g.p,cams=Object.fromEntries(['full','noSlope','noGait','eyeOnly','rawEye','stable','stableEye','stableSlope'].map(key=>{
   const camera=new T.PerspectiveCamera(gameSpec.camera.fov)
   return [key,{camera,follow:followCamera(camera,key==='rawEye'?{...gameSpec.camera,eyeResponse:0}:gameSpec.camera)}]
 }))
 const gait=createCameraGait({walkSpeed:gameSpec.rules.walk,runSpeed:gameSpec.rules.sprint,surfaceProfiles:surfaceCameraProfiles})
 const slope=createCameraSlope({walkSpeed:gameSpec.rules.walk,...terrainSlopeCameraProfile})
 const stableSlope=createCameraSlope({walkSpeed:gameSpec.rules.walk,...terrainSlopeCameraProfile}),stabilizer=createCameraTerrainStability(terrainStabilityProfile)
 Object.assign(p,{x:route.x,z:route.z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true,yaw:route.yaw,pitch:-.08,dash:0,push:null,cycle:0,energy:100,mana:100})
 g.cameraSupport=null;g.view.free=false;g.view.yaw=g.view.pitch=0
 const rows=[]
 for(let i=0;i<150;i++){
   g.tick(dt,i<20||i>=120?{}:{x:0,z:1,run})
   const ga=gait.update(dt,p,{yaw:p.yaw,phase:g.footfall?.phase??p.cycle,material:g.footMaterial})
   const sl=slope.update(dt,p,{support:g.cameraSupport,yaw:p.yaw})
   const forward=g.view.eyeOffset(p.pitch,p.moving,dt),eye=g.eye(p)
   const stable=stabilizer.update(dt,p,{eye,support:g.cameraSupport}),ss=stableSlope.update(dt,p,{support:stable.support,yaw:p.yaw})
   const row={stableEyeOffset:stable.eye-eye,stableSupport:stable.support,stableSlope:ss,i,actor:[p.x,p.y,p.z,p.support,p.grounded,p.moving,p.travel,p.yaw,p.pitch,p.vy],eye,support:g.cameraSupport,gait:ga,slope:sl}
   for(const [name,{camera,follow}] of Object.entries(cams)){
     follow.update(dt,{body:p,eye,eyeTarget:['stable','stableEye'].includes(name)?stable.eye:eye,yaw:p.yaw,pitch:p.pitch,fov:gameSpec.camera.fov,third:false,gait:['full','noSlope','stable','stableEye','stableSlope'].includes(name)?ga:undefined,slope:['stable','stableSlope'].includes(name)?ss:['full','noGait','stableEye'].includes(name)?sl:undefined,
       aimDistance:10,forward,motion:true,obstacles:g.obstacles,height:g.field.cameraHeight})
     const e=new T.Euler().setFromQuaternion(camera.quaternion,'YXZ')
     row[name]=[camera.position.y,e.x,e.z]
   }
   rows.push(row)
 }
 return rows
}
for(const chapter of [0,2,4]){
 const g=new Game({...fresh('Terrain camera study',true),chapter,seeds:{[chapter]:seed}})
 try{
   g.mode='play';g.mobs=[];g.friends=[];g.waves=null;g.cameraSlopeEnabled=true;g.climate.set('clear')
   g.createMotion()
   const candidates=routeCandidates(g)
   console.log('chapter',chapter,'route candidates',candidates.length)
   for(const [name,route] of [['smooth',candidates[0]],['rocky',candidates.at(-1)]]){
     if(!route)throw Error('No route')
     routes.push({chapter,name,...route})
     for(const run of [false,true]){
       const rows=simulate(g,route,{run}),middle=rows.slice(35,110),m={}
       for(const key of ['full','noSlope','noGait','eyeOnly','rawEye','stable','stableEye','stableSlope'])m[key]=['y','pitch','roll'].map((_,idx)=>metric(middle.map(r=>r[key][idx])))
       const distance=Math.hypot(middle.at(-1).actor[0]-middle[0].actor[0],middle.at(-1).actor[2]-middle[0].actor[2])
       const summary={chapter,name,run,distance,grounded:middle.filter(r=>r.actor[4]).length,support:middle.filter(r=>r.support).length,eye:metric(middle.map(r=>r.eye)),maxEyeCorrection:Math.max(...middle.map(r=>Math.abs(r.stableEyeOffset))),maxCameraDelta:Math.max(...middle.map(r=>Math.abs(r.stable[0]-r.full[0]))),metrics:m}
       result[chapter+'-'+name+'-'+run]={summary,rows}
       console.log(JSON.stringify(summary))
     }
   }
 }finally{g.disposeMotion()}
}
writeFileSync(process.env.TERRAIN_STUDY_OUT??'/tmp/terrain-camera-causal.json',JSON.stringify({routes,result},null,2))
