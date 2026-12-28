import {actor,humans,data} from './body-rig.mjs'
import {Vector3,Quaternion,Color} from 'three'
import {createBodyActions,bodyClips} from '../engine/src/body-actions.js'
import {compileBodyRecipe} from '../engine/src/body-catalog.js'
import {examples} from '../studio/body-preview.js'
import {bindHumanoidBody} from '../engine/src/articulation/controller.js'
import {characterWorld,prepareCharacters} from '../engine/src/character-controller.js'
await prepareCharacters()
const field={step:1,resolution:16,height:()=>0}
export function measure(model,side,intensity,observed){
 const {rig,clips}=actor(model),b=rig.bones
 humans.fittedOutfit(rig,data[model],{coat:new Color(),trousers:new Color(),skin:new Color(),shoes:new Color()})
 const world=characterWorld(field,{splitSupport:true})
 world.sync([])
 const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:field.height})
 const use=createBodyActions(rig,clips,motion)
 const doc=compileBodyRecipe({style:observed?'observed':undefined,steps:examples.social.steps.map(s=>({...s,side,intensity})),version:'1.0.0'})
 const p=id=>b[id].getWorldPosition(new Vector3()),q=id=>b[id].getWorldQuaternion(new Quaternion())
 const body={x:0,z:0,y:0,grounded:true,yaw:Math.PI,moving:0}
 const physical=observed?bindHumanoidBody(rig,world.surfaces):null
 const names=['upperarm','lowerarm','hand','thigh','calf'].map(name=>name+'_'+side).concat('neck_01','spine_02')
 let old,origin,prevV,peak=0,worst,acceleration=0,drift=0,depth=0,pair,unloaded=0,base=1
 const rows=[]
 for(let i=-25;i<=321;i++){
   const sample=()=>{use(1/60,body,doc,Math.max(0,i===321?doc.duration:i/60))}
   if(physical)physical.sample(sample)
   else sample()
   if(i<0)continue
   const hand='hand_'+side
   const segs=names.map(id=>q(id))
   const normal=new Vector3(side==='r'?-1:1,0,0).applyQuaternion(q(hand))
   const finger=p('index_03_'+side).sub(p('index_01_'+side)).normalize()
   const curl=p('middle_03_'+side).sub(p('middle_01_'+side)).angleTo(finger)
   const now=[p('foot_r'),p('foot_l')]
   origin??=now
   drift=Math.max(drift,...now.map((p,k)=>p.distanceTo(origin[k])))
   if(physical){
     const f=physical.frame
     if(f.self?.after.max>depth)pair=[i,...f.self.pair]
     depth=Math.max(depth,f.self?.after.max??0)
     if(f.contacts.filter(c=>c.planted).length!==2)unloaded++
     if(f.base.margin!=null)base=Math.min(base,f.base.margin)
   }
   if(old){
     const speeds=segs.map((q,k)=>q.angleTo(old[k])*60)
     for(const [k,s]of speeds.entries()){
       if(s>peak){peak=s;worst=[names[k],i]}
       if(prevV)acceleration=Math.max(acceleration,Math.abs(s-prevV[k])*60)
     }
     prevV=speeds
   }
   old=segs
   rows.push({hip:p('pelvis').x,head:p('Head').y,ny:normal.y,nz:normal.z,index:finger.z,curl,hand:p(hand).y})
 }
 physical?.dispose()
 world.dispose()
 const range=(key,from=0,to=321)=>{const values=rows.slice(from,to).map(f=>f[key]);return Math.max(...values)-Math.min(...values)}
 return {model,side,intensity,observed,peak,worst,acceleration,depth:observed?depth:null,pair,base:observed?base:null,drift,unloaded:observed?unloaded:null,
   width:range('hip'),wave:rows[40].nz,beckon:range('curl',105,161),up:rows[117].ny,down:-rows[222].ny,index:rows[222].index,
   fingers:rows[222].curl,nod:range('head',251,321),lowest:Math.min(...rows.slice(40,280).map(r=>r.hand))}
}
