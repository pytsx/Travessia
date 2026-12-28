import { MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody } from '@travessia/engine/articulated-body'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { previewHost } from '../studio/body-preview.js'
import { compileNpc,npcDocument,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
await prepareCharacters()
const dt=1/60
for(const terrain of ['flat','slope'])for(const angle of [180,150,-150])for(const strengths of [[110.56]]){
 const {rig,parent,clips}=actor(),s=data.man
 const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
 const document=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain,recover:true})
 document.commands=[{tick:1,move:1,turn:0,speed:1.55},{tick:40,move:0,turn:0,force:strengths[0],angle}]
 const spec=compileNpc(document)
 const sim=previewHost(spec,{slopeDegrees:19.615133305549055})
 const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
 const pose=createBodyActions(rig,clips,motion)
 const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
   sample(body,t,resolve,dt){pose(dt,body,spec.recipe,t,{resolve})}})
 try{
   let old='',phases=[],maxAssist=0,minMargin=Infinity,firstReturn=null
   for(let i=0;i<1000;i++){
     sim.advance(dt,apply)
     const f=model.frame
     if(f?.state!==old){old=f?.state;phases.push([i,old,model.state.recovery])}
     if(f?.control?.stage==='extend'){
       maxAssist=Math.max(maxAssist,f.control.assistNm)
       if(f.margin!==null)minMargin=Math.min(minMargin,f.margin)
     }
     if(firstReturn===null&&model.state.returns)firstReturn=i
   }
   console.log(JSON.stringify({terrain,slopeDegrees:terrain==='flat'?0:19.615133305549055,pace:1.55,angle,strengths,phases,maxAssist,minMargin,firstReturn,impacts:model.state.impacts,returns:model.state.returns,event:model.state.event,recovery:model.state.recovery}))
 }finally{model.dispose();sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
}
