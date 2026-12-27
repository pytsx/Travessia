// CPU only. Compare both paths in the same process, alternating the first sample.
import { actor, humans } from '../tests/body-rig.mjs'
import { compileBodyRecipe } from '@travessia/engine/body-catalog'
import { bodyClips, createBodyActions } from '@travessia/engine/body-actions'
const score=compileBodyRecipe({version:'1.0.0',steps:[{action:'carry',target:'handle'}]})
const body={x:0,y:0,z:0,yaw:0,grounded:true,moving:0}
const input={resolve:()=>({targetId:'handle',authorized:true,position:{x:-.22,y:1.17,z:.34}})}
for (const model of ['man','woman']) {
  const variants=[false,true].map(enabled=>{
    const {rig,clips}=actor(model)
    const base=humans.groundActionMotion(rig,clips,{floor:()=>0,contextual:bodyClips})
    const pose=createBodyActions(rig,clips,base)
    return {enabled,run:enabled ? ()=>pose(1/60,body,score,.8,input) : ()=>base(1/60,body), samples:[]}
  })
  for(let i=-500;i<3000;i++) for(const v of variants.reverse()){
    const t=performance.now()
    v.run()
    if(i>=0)v.samples.push((performance.now()-t)*1000)
  }
  for(const {enabled,samples} of variants){
    samples.sort((a,b)=>a-b)
    console.log({model,enabled,frames:samples.length,medianUs:samples[1500],p95Us:samples[2850]})
  }
}
