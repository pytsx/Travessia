// Preview-only host. Gameplay, eligibility and impulses never come from the rig.
import { clamp, TimedSequence, worldInteractions, defineInteractionActions } from '@travessia/engine'
import { characterWorld } from '@travessia/engine/character-controller'
import { rigidWorld, rigidStep } from '@travessia/engine/rigid-bodies'
import { bodyFrame, compileBodyRecipe } from '@travessia/engine/body-catalog'
import { compileNpc, npcGround } from './body-npc.js'

const seat = {target:'seat'}, load = {target:'case'}
const doc = (steps,walk=[]) => ({version:'1.0.0',steps,walk})
export const examples = {
  recovery:{...doc([{action:'rest',duration:12}]),impulse:[25,0,100],stand:true},
  impulse:{...doc([{action:'rest',duration:5}]),impulse:[25,0,100]},
  load:doc([
    {action:'seated',...seat,duration:1}, {action:'stand',...seat,duration:1.2},
    {action:'reach',...load}, {action:'pickup',...load,duration:1},
    {action:'carry',...load,duration:1.8}, {action:'release',...load,duration:1},
    {action:'wave',side:'l',duration:1.4},
  ],[[4.3,5.25,1],[6.8,8.2,1.25]]),
  balance:doc([
    {action:'rest',duration:.6}, {action:'surprise'}, {action:'imbalance'},
    {action:'stumble'}, {action:'recover'}, {action:'rest',duration:.7},
  ],[[1.34,3.8,1.05]]),
  posture:doc(['rest','crouch','rest','kneel','kneeling','rise-knee','rest'].map(action=>({action}))),
  // Two graded squats reuse the existing posture clips, including the same
  // authored stance. No attack, locomotion or new body action is implied.
  sport:doc([{action:'rest',duration:.6},{action:'crouch',duration:2,intensity:.68},
    {action:'rest',duration:.45},{action:'crouch',duration:2.35},{action:'rest',duration:.6}]),
  social:doc(['wave','beckon','point','greet'].map(action=>({action}))),
  force:doc(['brace','push','pull'].map(action=>({action,...load}))),
}
export function previewRecipe(input) {
  if(input?.npc!==undefined)return compileNpc(input)
  const {walk=[],impulse,articulation,stand=false,...doc}=input
  if(typeof stand!=='boolean'||(stand&&!impulse))throw Error('Retomada inválida')
  if(impulse!==undefined && (!Array.isArray(impulse)||impulse.length!==3||
    !impulse.every(x=>Number.isFinite(x)&&Math.abs(x)<=250)||walk.length ||
    doc.steps?.some(s=>s.action!=='rest')))throw Error('Impulso corporal inválido')
  const recipe=compileBodyRecipe(doc)
  if(!Array.isArray(walk)||walk.length>16||walk.some((span,i)=>!Array.isArray(span)||span.length!==3||
      !span.every(Number.isFinite)||span[0]<(i?walk[i-1][1]:0)||span[1]<=span[0]||
      span[1]>recipe.duration+1e-8||span[2]<0||span[2]>3))throw Error('Intervalo de caminhada inválido')
  return {recipe,walk:walk.map(s=>s.slice()),impulse,articulation,stand}
}
const flat={step:1,resolution:16,height:()=>0}
const source='preview', prop=1
const tick=t=>Math.round(t/rigidStep)
const support={x:0,y:.54,z:-.33}
export const chair={id:'seat',x:0,z:-.42,bottom:0,top:.415,halfX:.34,halfZ:.17}
export const plinths=[.33,1.28].map((z,i)=>({id:'stand-'+i,x:-.34,z,bottom:0,top:1.01,halfX:.115,halfZ:.135}))
const grasp=p=>({x:p.x,y:p.y+.16,z:p.z})
export function previewHost({recipe,walk,npc},{slopeDegrees,treadMaterials}={}) {
  const ground=npc&&npcGround(npc.terrain,slopeDegrees)
  const field=ground?.field??flat
  const clock=new TimedSequence({duration:recipe.duration,capacity:1})
  clock.enqueue(recipe)
  clock.begin()
  const body={x:0,y:0,z:0,r:.21,yaw:Math.PI,grounded:true,moving:0,vy:0}
  const character=characterWorld(field,{splitSupport:true})
  const physics=rigidWorld(field,npc?{contactHz:120}:undefined)
  const contacts=recipe.steps.filter(s=>s.def.target==='required')
  const item=recipe.steps.find(s=>s.target==='case'), hasSeat=recipe.steps.some(s=>s.target==='seat')
  const sign=item?.side==='l'?1:-1
  const stands=item?plinths.map(s=>({...s,x:sign*Math.abs(s.x)})):[]
  const solids=ground?.solids??[...(hasSeat?[chair]:[]),...stands]
  character.sync(solids)
  if(ground)for(const [i,s] of solids.entries()){
    const material=treadMaterials?.[i]
    physics.add({...s,shape:'box',height:s.top,y:0,friction:material?.friction,restitution:material?.restitution??0})
  }
  if(item){
    for(const [i,s] of stands.entries()) physics.add({...s,id:i+2,shape:'box',height:s.top,y:0})
    physics.add({id:prop,shape:'box',dynamic:true,mass:1,height:.19,halfX:.085,halfZ:.075,
      friction:.8,restitution:0,x:sign*.315,y:1.01,z:.33})
  }
  const commits=[]
  let held=null, previous=physics.pose(prop), current, sequence=0, enabled=true
  const key=s=>'body-'+s.index
  const rules=contacts.map(s=>{
    const durationTicks=Math.max(1,tick(s.end)-tick(s.at))
    return {id:key(s),range:.85,height:1.7,halfAngle:s.target==='seat'?Math.PI:1.4,
      durationTicks,commitTick:Math.max(1,Math.round(durationTicks*(s.def.markers.contact??.5)))}
  })
  function anchor(id) {
    if(id==='seat'&&hasSeat)return support
    if(id==='case'&&item)return grasp(physics.pose(prop))
  }
  const authorized=s=>enabled && body.grounded && (s.target==='seat' ? body.moving<.025 :
    s.action==='release'||s.action==='carry' ? held===s.side :
    s.action==='pickup' ? !held && physics.supported(prop) && Math.abs(anchor('case').x-body.x-(s.side==='r'?-.315:.315))<.15 : !held)
  const interactions=rules.length?worldInteractions({
    actions:defineInteractionActions(rules),
    actor:()=>body,
    candidates:()=>{
      const position=current&&anchor(current.target)
      return position?[{id:current.target,actionId:key(current),position}]:[]
    },
    authorize:()=>authorized(current),
    visible:(_,a,t)=>character.clearSegment({x:a.x,y:1.34,z:a.z},t.position),
    commit:event=>{
      if(current.action==='pickup')held=current.side
      if(current.action==='release')held=null
      if(current.action==='push'||current.action==='pull')physics.impulse(prop,0,current.action==='push'?.34:-.34)
      commits.push({action:current.action,token:event.token,tick:event.tick,target:event.targetId})
      return true
    },
  }):null
  // Follow an actor-relative carrying point with a bounded force on the real
  // dynamic body. Gravity, collisions and the resulting position stay in Rapier.
  function advanceProp(){
    const p=physics.pose(prop)
    if(held){
      const force=(axis,goal,gravity=0)=>clamp(360*(goal-p[axis])-34*(p[axis]-previous[axis])/rigidStep+gravity,-50,50)
      physics.force(prop,force('x',body.x+(held==='r'?-.315:.315)),force('y',1.12,9.81),force('z',body.z+.33))
    }
    previous=p
    physics.step()
  }
  function resolve(step) {
    const position=anchor(step.target)
    if(!enabled || !position)return null
    if(step.def.target==='optional')return {targetId:step.target,position,authorized:true}
    const action=interactions?.action(source)
    if(!action||action.actionId!==key(step)||action.targetId!==step.target)return null
    return {targetId:action.targetId,authorized:true,position}
  }
  let ticks=0
  function update(sample) {
    const t=ticks*rigidStep
    const speed=walk.find(([start,end])=>t>=start&&t<end)?.[2]??0
    if(!npc)character.step(body,rigidStep,{dx:0,dz:speed*rigidStep})
    if(item)advanceProp()
    if(interactions){
      const step=bodyFrame(recipe,t+1e-9).find(f=>f.step.def.target==='required')?.step
      if(step!==current){
        interactions.cancel(source)
        current=step
        if(current)interactions.request(source,++sequence,interactions.resolve(source))
      }
    }
    sample(body,t+1e-9,resolve,rigidStep)
    if(!item && physics.articulatedCount)physics.step()
    interactions?.step(ticks+1)
    interactions?.drainEvents()
    ticks++
  }
  return {
    grip(point){
      const i=solids.findIndex(s=>Math.abs(point.x-s.x)<=s.halfX&&Math.abs(point.z-s.z)<=s.halfZ)
      return i<0?.65:treadMaterials?.[i]?.friction??.6
    },
    body,solids,commits,resolve,physics,surfaces:character.surfaces,character,field,ground,
    floor(x,z){
      let y=field.height(x,z)
      if(ground)for(const s of solids)if(Math.abs(x-s.x)<=s.halfX&&Math.abs(z-s.z)<=s.halfZ)y=Math.max(y,s.top)
      return y
    },
    adopt(delta){
      const next={...body}
      character.step(next,rigidStep,{dx:delta.x,dz:delta.z})
      if(!next.grounded || Math.hypot(next.x-body.x-delta.x,next.z-body.z-delta.z)>.012)return false
      Object.assign(body,next,{moving:0})
      return true
    },
    get held(){return held},get object(){return item?physics.pose(prop):undefined},
    get ticks(){return ticks},
    get frame(){return clock.sample()},
    advance(dt,sample) {
      const frame=clock.advance(dt)
      if(!frame)return null
      while(ticks<tick(frame.elapsed))update(sample)
      return frame
    },
    cancel(){enabled=false;interactions?.cancel(source);clock.cancel()},
    dispose(){clock.cancel();interactions?.dispose();character.dispose();physics.dispose()},
  }
}
