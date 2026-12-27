import {Group,Vector3} from '@travessia/engine/three'
import {compileVfx,createVfx} from '@travessia/engine/vfx'
import authored from '../vfx/world-feedback.json' with {type:'json'}

const palette=Object.freeze({fire:'#ff6222',ice:'#39ceff',holy:'#ffd775',pull:'#33edb1',ward:'#af76ff',heal:'#ffd775',bolt:'#739aff',gust:'#71ffbc',drain:'#ff2569',enemy:'#ff1848'})
const upright=new Set(['rise','cast','return'])
const finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
const limit=(n,hi)=>Math.max(0,Math.min(hi,n))
const position=(x,y,z)=>({x,y,z})
const tau=Math.PI*2, phase=t=>(t%tau+tau)%tau
const horizontal={axisU:position(1,0,0),axisV:position(0,0,1)}
const worldUp=position(0,1,0)
const radialXZ={axisU:position(0,0,1),axisV:position(1,0,0)}
const definitions={}
for(const [key,doc] of Object.entries(authored)){
  definitions[key]=doc.parameters?.tint?Object.freeze(Object.fromEntries(Object.keys(palette).map(tint=>[tint,compileVfx(doc,{tint:palette[tint]})]))):compileVfx(doc)
}
export const worldFeedbackRecipes=Object.freeze(definitions)

// Presentation only. No target selection, mutation, combat, health or
// mission command. A host keeps legacy components when has() is false.
// All accepted live cues share one bounded factory, not one per actor.
export function worldFeedbackPresenter(parent,quality=1,{capacity=64}={}){
  if(![0,1,2].includes(quality)||!Number.isInteger(capacity)||capacity<1||capacity>128)
    throw RangeError('world feedback budget')
  const root=new Group();root.name='Divina · VFX de mundo';parent.add(root)
  let field
  const fx=createVfx(root,{effects:capacity,particles:1,segments:[4096,8192,12288][quality],spheres:1,instances:1,near:16,far:120,height:(x,z)=>field.height(x,z)})
  const slots=new Map(),retire=[],screenRight=new Vector3(),screenUp=new Vector3()
  let frame=0,closed=false,accepted=0,rejected=0
  function slotMap(owner){
    let map=slots.get(owner)
    if(!map){map=new Map();slots.set(owner,map)}
    return map
  }
  function sample(owner,key,tint,sockets,values,dt){
    if(!owner||!Object.values(sockets).every(finite))return false
    const recipe=tint?definitions[key][tint]??definitions[key].enemy:definitions[key]
    const map=slotMap(owner)
    let slot=map.get(key)
    if(slot&&(slot.recipe!==recipe||!fx.inspect(slot.id)||fx.inspect(slot.id).time+dt>=recipe.duration)){
      fx.stop(slot.id);map.delete(key);slot=null
    }
    if(!slot){
      const anchors=Object.fromEntries(Object.keys(sockets).map(name=>[name,new Vector3()]))
      for(const [name,p] of Object.entries(sockets))anchors[name].copy(p)
      const channels={...values},id=fx.play(recipe,{sockets:anchors,values:channels})
      if(!id){rejected++;return false}
      slot={id,recipe,anchors,channels,frame};map.set(key,slot);accepted++
    }else{
      for(const [name,p] of Object.entries(sockets))slot.anchors[name].copy(p)
      Object.assign(slot.channels,values);slot.frame=frame
    }
    return true
  }
  function draw(g,camera,t,dt,hand){
    if(closed)return
    if(![t,dt,g?.time].every(Number.isFinite)||dt<0||dt>1)throw RangeError('world feedback clock')
    frame++;field=g.field
    // Exact legacy camera/world bases including actual camera roll.
    screenRight.setFromMatrixColumn(camera.matrixWorld,0)
    screenUp.setFromMatrixColumn(camera.matrixWorld,1)
    const billboard={axisU:screenRight,axisV:screenUp}
    const vertical={axisU:screenRight,axisV:worldUp}
    const ground=(x,z)=>g.field.height(x,z)
    for(const m of g.mobs??[]){
      if(!(m.hp>0))continue
      if(m.aegis>g.time)sample(m,'aegis',null,{center:position(m.x,g.eye(m)-.44,m.z),...horizontal},
        {phase0:phase(t*4),phase1:phase(t*4+2),phase2:phase(t*4+4)},dt)
      if(m.frozenUntil>g.time||m.boundUntil>g.time)
        sample(m,'status',m.frozenUntil>g.time?'ice':'pull',{center:position(m.x,g.eye(m)-.3,m.z),...horizontal},
          {phase:phase(t*3),radius:limit(m.r+.26,5)},dt)
      if(m.wind>0&&!upright.has(m.postureFrame?.state))
        sample(m,'wind',palette[m.tint]?m.tint:'enemy',{center:position(m.x,g.eye(m)+.24,m.z),...billboard},{radius:limit(.16+m.wind*.38,2),phase:phase(t*5)},dt)
      const d=m.duel
      if(!d?.started)continue
      const exposed=d.exposed>g.time,center=position(m.x,g.eye(m)+.95,m.z)
      if(d.spec){
        if(d.cast||exposed)sample(m,'guardian',exposed?'holy':m.tint,{center,...vertical},{charge:d.cast?limit((d.cast.at-g.time)/1.35,1):0,phase:phase(t)},dt)
        continue
      }
      if(!d.frost)sample(m,'echoPhase',exposed?'holy':'ward',{center,...vertical},
        {active0:Number(m.phase>0),active1:Number(m.phase>1),active2:Number(m.phase>2),phase0:phase(t),phase1:phase(-t),phase2:phase(t)},dt)
      if(!d.frost&&d.pending)
        sample(m,'pending',d.pending.mark,{center,...vertical},{charge:limit((d.pending.at-g.time)/1.42,1),phase:phase(-t)},dt)
      if(d.frost){
        sample(m,'frostCrown',exposed?'holy':'ice',{center,...radialXZ},
          {phase:phase(t*.65),count:4+m.phase*2,pulse:.5+.5*Math.sin(4*t)},dt)
        for(const wave of d.rings??[]){
          if(g.time<wave.at)sample(wave,'frostWarning',null,{center:position(wave.x,ground(wave.x,wave.z)+.22,wave.z),...horizontal},{radius:limit(.58+(wave.at-g.time)*.63,4),phase:phase(t)},dt)
          else if(wave.r>=0&&wave.r<18)sample(wave,'frostWave',null,{center:position(wave.x,ground(wave.x,wave.z)+.18,wave.z),...radialXZ},
            {radius:wave.r,segments:24+Math.floor(wave.r*4),phase:phase(-t*6)},dt)
        }
      }
      for(const node of d.nodes??[]){
        if(d.frost&&node.used&&!exposed)continue
        const tint=node.used?'ice':'holy',base=position(node.x,ground(node.x,node.z)+.12,node.z)
        const top=position(node.x,base.y+1.17+(.5+.5*Math.sin(4*t))*.12,node.z)
        sample(node,'nodeBase',tint,{base,top,...horizontal},{phase:phase(t)},dt)
        if(d.frost)sample(node,'frostLinks',tint,{top,...vertical,axisUHalf:position(screenRight.x*.6,screenRight.y*.6,screenRight.z*.6)},{phase:phase(t)},dt)
        else{
          const upper=position(top.x,top.y+.83,top.z),lower=position(top.x,top.y-.83,top.z)
          const left=position(top.x-screenRight.x*.58,top.y-screenRight.y*.58,top.z-screenRight.z*.58)
          const right=position(top.x+screenRight.x*.58,top.y+screenRight.y*.58,top.z+screenRight.z*.58)
          sample(node,'nodeDiamond',tint,{upper,lower,left,right},{},dt)
          sample(node,'mirrorRing',node.used?'holy':'ward',{top,...vertical},{phase:phase(t)},dt)
          if(d.pending&&!node.used)sample(node,'mirrorPending',d.pending.mark,{top},{charge:limit((d.pending.at-g.time)/1.42,1)},dt)
        }
        if(g.canSee(node,m)){
          const boss=position(m.x,g.eye(m)-.39,m.z),progress=node.used?t%1:1-(t%1)
          const pulse=position(top.x+(boss.x-top.x)*progress,top.y+(boss.y-top.y)*progress,top.z+(boss.z-top.z)*progress)
          sample(node,'nodeLink',tint,{top,boss,pulse},{active:Number(node.used&&exposed)},dt)
        }
      }
    }
    const memory=g.trial?.memory
    if(memory){
      const center=position(memory.x,ground(memory.x,memory.z)+1.36+Math.sin(3*t)*.14,memory.z)
      sample(memory,'memoryCore',null,{center},{},dt)
      sample(memory,'memoryArc',null,{center,...billboard},{phase:phase(t*2)},dt)
      if(finite(hand)&&Math.hypot(memory.x-g.p.x,memory.z-g.p.z)<6)
        sample(memory,'memoryLink',null,{center,hand},{},dt)
    }
    retire.length=0
    for(const [owner,map] of slots){
      for(const [key,slot] of map)if(slot.frame!==frame){retire.push(slot.id);map.delete(key)}
      if(!map.size)slots.delete(owner)
    }
    if(retire.length)fx.stopMany(retire)
    if(fx.stats.effects||fx.stats.particles)fx.update(dt)
  }
  function has(owner,key){return !closed&&slots.get(owner)?.get(key)?.frame===frame&&!!slots.get(owner)?.get(key)}
  function inspect(owner,key){
    const slot=slots.get(owner)?.get(key)
    if(!slot)return null
    return {id:slot.id,anchors:Object.fromEntries(Object.entries(slot.anchors).map(([k,v])=>[k,v.toArray()])),channels:{...slot.channels},time:fx.inspect(slot.id)?.time}
  }
  function reset(){fx.reset();slots.clear();retire.length=0;frame=accepted=rejected=0}
  return {
    draw,has,inspect,reset,
    rebaseZ(offset){
      if(!Number.isFinite(offset))throw RangeError('world feedback rebase')
      for(const map of slots.values())for(const slot of map.values())for(const [name,p] of Object.entries(slot.anchors))if(name!=='normal'&&!name.startsWith('axis'))p.z+=offset
      fx.rebase({x:0,y:0,z:offset})
    },
    get stats(){return {...fx.stats,accepted,rejected,capacity,tracked:slots.size}},
    dispose(){if(closed)return;reset();closed=true;fx.dispose();root.removeFromParent()}
  }
}
