import {actor,humans,data} from './body-rig.mjs'
import {Color,Vector3} from 'three'
import {prepareCharacters} from '../engine/src/character-controller.js'
import {bodyClips,createBodyActions} from '../engine/src/body-actions.js'
import {createArticulatedBody,humanoidBody,protectiveBody} from '../engine/src/articulation/public.js'
import {previewHost,previewRecipe,examples} from '../studio/body-preview.js'
await prepareCharacters()
export function falling(model='man',sign=1,observed=true,strength=1,latency){
 const {rig,parent,clips}=actor(model),spec=previewRecipe(examples.recovery),sim=previewHost(spec)
 humans.fittedOutfit(rig,data[model],{coat:new Color(),trousers:new Color(),skin:new Color(),shoes:new Color()})
 const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:()=>0})
 const pose=createBodyActions(rig,clips,motion)
 const r=humanoidBody(rig)
 r.recovery={strength:1,seconds:8,slope:.8}
 r.segments[1].joint.swing=[[-.45,.45],[-.4,.4]]
 const recipe=observed?protectiveBody(r):r
 if(latency!==undefined)recipe.protection.latency=latency
 const ph=createArticulatedBody({rig,recipe,surfaces:sim.surfaces,physics:sim.physics})
 let fired=false,attempted=false,started=false,rest=0
 const frames=[],transitions=[]
 const dt=1/60
 for(let i=0;i<680;i++){
   sim.advance(dt,(b,t,resolve)=>{
     parent.position.set(b.x,b.y+b.support,b.z)
     const sample=()=>{pose(dt,b,spec.recipe,t,{resolve})}
     if(!started){for(let i=0;i<24;i++)sample();started=true}
     if(fired){
       rest=ph.frame?.state==='resting'?rest+1:0
       if(!attempted&&rest>=24)attempted=ph.recover(true)
       if(attempted&&ph.frame?.state==='controlled')ph.handoff(delta=>{
         if(!sim.adopt(delta))return false
         parent.position.set(b.x,b.y+b.support,b.z)
         return true
       })
     }
     ph.sample(sample,{dt})
     if(!fired&&t>=.6)fired=ph.impact('pelvis',{x:25*strength,y:0,z:100*sign*strength})
   })
   const f=ph.frame
   if(!fired||!f)continue
   const current=f.state??f.mode
   if(current!==transitions.at(-1)?.[1])transitions.push([i,current])
   if(current==='supported'&&i>90)break
   const angle=id=>f.joints?.find(j=>j.id===id)?.angle??0
   const contacts=[...new Set(f.contacts.map(c=>c.id))]
   frames.push({i,state:current,height:f.center.y,tilt:f.tilt,margin:f.margin,speed:f.velocity?.length(),spin:f.spin,depth:f.penetration??0,gap:f.gap??0,brace:f.protection??0,contacts,
      chest:angle('spine_02'),arm:angle('upperarm_r'),elbow:angle('lowerarm_r'),knee:angle('calf_r'),self:f.selfPairs,deep:f.deepest?.a})
 }
 ph.dispose()
 sim.dispose()
 const peak=(k,rows=frames)=>Math.max(...rows.map(f=>f[k])),first=re=>frames.find(f=>f.contacts.some(id=>re.test(id)))?.i
 const descent=frames.filter(f=>f.state!=='rising'&&f.state!=='controlled')
 return {model,sign,observed,strength,transitions,contact:{hand:first(/^hand/),forearm:first(/^lowerarm/),head:first(/^neck/),trunk:first(/^spine|^pelvis/),knee:first(/^calf/)},
   spin:peak('spin'),depth:peak('depth'),gap:peak('gap'),fallDepth:peak('depth',descent),peakResponse:peak('brace'),frames}
}