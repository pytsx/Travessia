import {workMotion} from './work-motion.mjs'
import { motionRest } from '../engine/src/motion-rest.js'
import { humanReference } from '../engine/src/procedural-human.js'
// Offline authored pose calibration using the native female humanoid and
// existing anatomical solver. No gameplay authority or runtime solver here.
import * as T from 'three'
import {readFileSync,writeFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {limbSolver} from '../engine/src/locomotion.js'
const load=id=>JSON.parse(gunzipSync(readFileSync(new URL('../engine/assets/'+id+'.gz',import.meta.url))))
const skeleton=humanReference('woman').rig,rig=workMotion(skeleton),clip=load('movimentos').idle
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion()
const wp=b=>b.getWorldPosition(v()),wq=b=>b.getWorldQuaternion(q())
const root=new T.Group();root.rotation.y=Math.PI
const all=motionRest(skeleton).map(([id,,p,r])=>{const b=new T.Bone();b.name=id;b.position.fromArray(p);b.quaternion.fromArray(r).normalize();return b})
rig.forEach((row,i)=>(all[row[1]]||root).add(all[i]))
const b=Object.fromEntries(all.map(x=>[x.name,x])),solve=limbSolver(),front=v(0,0,-1)
const leg=['l','r'].map(side=>[b['thigh_'+side],b['calf_'+side],b['foot_'+side]])
root.updateMatrixWorld(true)
const footWorld=leg.map(a=>wp(a[2])),footRot=leg.map(a=>wq(a[2])),pelvis=b.pelvis.parent.localToWorld(v(...rig[1][2]))
const mount=new T.Group();mount.rotation.z=1.53;b.hand_r.add(mount)
const arm=[b.upperarm_r,b.lowerarm_r,b.hand_r]
const names=['root','pelvis','spine_01','spine_02','spine_03','clavicle_r','upperarm_r','lowerarm_r','hand_r','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r']
const joints=names.map(n=>({id:n,parent:names.indexOf(b[n].parent.name)}))
const tracks=new Map(clip[1].map(([name,ts,vs])=>[name,(name.endsWith('position')?new T.VectorKeyframeTrack(name,ts,vs):new T.QuaternionKeyframeTrack(name,ts,vs)).createInterpolant()]))
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
const data={}
for(const [id,base,tip] of [['axe',[.15,.415,0],[.15,.545,0]]]){
  const frames=[]
  for(let j=0;j<=60;j++){
    const phase=j/60,stance=smooth((phase-.04)/.28)*(1-smooth((phase-.8)/.16))
    const strike=smooth((phase-.39)/.35)*(1-smooth((phase-.76)/.14))
    for(const [name,,position,quaternion] of rig){
      b[name].position.fromArray(tracks.get(name+'.position')?.evaluate(.3)??position)
      b[name].quaternion.fromArray(tracks.get(name+'.quaternion')?.evaluate(.3)??quaternion).normalize()
    }
    root.updateMatrixWorld(true)
    const hips=pelvis.clone().add(v(0,-.15*stance,.02*stance))
    b.pelvis.position.copy(b.pelvis.parent.worldToLocal(hips));root.updateMatrixWorld(true)
    for(let i=0;i<2;i++){solve(...leg[i],footWorld[i].clone(),footRot[i],front,{minBend:.06,maxBend:2.42},1/60);root.updateMatrixWorld(true)}
    const trunk=b.spine_01
    trunk.quaternion.copy(wq(trunk.parent).invert().multiply(q().setFromAxisAngle(v(1,0,0),-.46*stance).multiply(wq(trunk))));root.updateMatrixWorld(true)
    const idle=arm.map(x=>x.quaternion.clone()),desiredTool=q().setFromAxisAngle(v(0,1,0),Math.PI/2).multiply(q().setFromAxisAngle(v(0,0,1),-.12)),desiredHand=desiredTool.clone().multiply(mount.quaternion.clone().invert())
    const goal=v(.28*(1-strike),1.5-.23*strike,-.24-.29*strike),wrist=goal.sub(v(...tip).applyQuaternion(desiredTool))
    solve(...arm,wrist,desiredHand,undefined,{minBend:.1,maxBend:2.42},1/60)
    arm.forEach((a,i)=>a.quaternion.copy(idle[i].slerp(a.quaternion,stance)).normalize())
    root.updateMatrixWorld(true)
    frames.push({phase:.025+.95*phase,rootY:0,joints:names.map(n=>[...b[n].position.toArray(),...b[n].quaternion.normalize().toArray()])})
  }
  data[id]={version:1,joints,frames,tool:{joint:'hand_r',position:[0,0,0],quaternion:mount.quaternion.toArray(),scale:[1,1,1],base,tip}}
}
writeFileSync(new URL('../games/veredas/src/axe-work-pose.js',import.meta.url),'// Authored native rig and mounted head. Regenerate with tools/axe-tool-author.mjs.\nexport default '+JSON.stringify(data.axe)+'\n')
