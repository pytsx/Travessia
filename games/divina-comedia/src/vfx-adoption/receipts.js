import {Vector3} from '@travessia/engine/three'
import {compileVfx} from '@travessia/engine/vfx'

// Legacy Divina particle layout consumed exactly four global random draws
// per spark in the synchronous Game→View callback. Keep the game stream
// unchanged while the public factory owns rendering. Future Game/visual
// RNG isolation must be a separate explicitly tested migration.
export function receiptSeed(n){
 if(!Number.isSafeInteger(n)||n<0||n>100)throw RangeError('VFX receipt count')
 let seed=0
 for(let i=0;i<n;i++)for(let draw=0;draw<4;draw++){
  const value=Math.random();if(i===0&&draw===0)seed=Math.floor(value*0x100000000)>>>0
 }
 return seed
}
const colors=Object.freeze({fire:'#ff6222',ice:'#39ceff',holy:'#ffd775',pull:'#33edb1',ward:'#af76ff',heal:'#ffd775',bolt:'#739aff',gust:'#71ffbc',drain:'#ff2569',enemy:'#ff1848'})
const white='#fff5d4',v=()=>new Vector3(),finite=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
const core=(id,socket,color,size,opacity,duration)=>({id,type:'core',socket,color,size,opacity,duration})
const neutralGraph=(id,components)=>({id,version:2,seed:741,components,channels:{gain:{min:0,max:1,default:1}}})
const gain={field:'opacity',input:'gain',curve:[0,1]}
const recipeCache=new Map()
function sparkRecipe(kind,n,flash){
 kind=Object.hasOwn(colors,kind)?kind:'holy'
 const color=colors[kind],key=`${kind}:${n}:${flash}`
 if(recipeCache.has(key))return recipeCache.get(key)
 const parts=[{id:'sparks',type:'sparks',socket:'origin',burst:n,life:.51,gravity:-9,speed:3.8,spread:Math.PI,size:.022,stretch:.026,color,duration:.05,opacityCurve:[1,0]}]
 if(flash)parts.push({...core('glow','origin',color,1.48,.93,.29),sizeCurve:[1,.01],opacityCurve:[1,0]},
  {...core('heart','origin',white,.51,1,.29),sizeCurve:[1,.01],opacityCurve:[1,0]},
  {id:'ring',type:'arc',socket:'origin',color,size:1.21,width:.063,duration:.29,segments:36,arcStart:0,arcSpan:Math.PI*2,basisU:'axisU',basisV:'axisV',sizeCurve:[.124,.82,1],opacityCurve:[1,0]})
 const plan=compileVfx(neutralGraph('receipt',parts));recipeCache.set(key,plan);return plan
}
// Generic consumer only after every scoped adopted receipt has declined.
// It does not guess a gameplay source from color. The accepted Game event
// supplies position/count; palette is presentation only.
export function sparkReceiptPresenter(world){
 let seen=new WeakSet(),events=0,rejected=0
 const active=new Map(),axisU=v(),axisV=v()
 function accept(data,at,field,seed){
  if(!data||!at||data.kind==='blood'||!finite({x:at.x,y:at.y??0,z:at.z})||!Number.isInteger(data.n)||data.n<1||data.n>100)return false
  if(seen.has(data))return true;seen.add(data)
  const hit=!!at.from&&at.vy!==undefined,y=hit?at.y:field.height(at.x,at.z)+(at.y||0)+(at.boss?2:1),origin=v().set(at.x,y,at.z)
  if(!finite(origin))return true
  const flash=hit||data.n>=28,plan=sparkRecipe(data.kind,data.n,flash)
  const sockets={origin,axisU:v().set(1,0,0),axisV:v().set(0,1,0)}
  const id=world.play(plan,{sockets,seed});if(id){active.set(id,sockets);events++}else rejected++
  return true
 }
 function update(camera){
  axisU.setFromMatrixColumn(camera.matrixWorld,0);axisV.setFromMatrixColumn(camera.matrixWorld,1)
  for(const [id,s] of active)if(!world.inspect(id))active.delete(id);else{s.axisU.copy(axisU);s.axisV.copy(axisV)}
 }
 function reset(){for(const id of active.keys())world.stop(id);active.clear();seen=new WeakSet();events=rejected=0}
 return {accept,update,reset,dispose:reset,rebaseZ(offset){for(const s of active.values())s.origin.z+=offset},get stats(){return {events,rejected,active:active.size}}}
}
const projectilePlans=new Map()
function projectilePlan(kind){
 if(projectilePlans.has(kind))return projectilePlans.get(kind)
 const color=colors[kind]??colors.enemy,duration=12
 const parts=[{...core('head','launch',color,.45,.63,duration),bind:[gain]},
  {...core('heart','launch',white,.145,1,duration),bind:[gain]},
  {id:'wake',type:'filament',socket:'launch',to:'tail',color,size:.123,steps:2,duration,taper:.14,opacity:.78,bind:[gain]},
  {id:'axis',type:'filament',socket:'launch',to:'tail',color:white,size:.048,steps:2,duration,taper:.06,opacity:.86,bind:[gain]},
  {id:'twist',type:'filament',socket:'launch',to:'tail',color,size:.046,steps:12,duration,bend:.128,frequency:1.27,spin:13,strands:2,opacity:.58,bind:[gain]}]
 const plan=compileVfx(neutralGraph('projectile',parts));projectilePlans.set(kind,plan);return plan
}
export function projectileReceiptPresenter(world){
 const active=new Map(),seen=new Set();let refused=new WeakSet(),count=0,rejected=0
 function begin(){seen.clear()}
 function sample(shot,launch,tail,kind,energy){
  if(refused.has(shot))return true
  seen.add(shot);let slot=active.get(shot)
  if(slot&&slot.kind!==kind){world.stop(slot.id);active.delete(shot);slot=null}
  if(!slot){
   const sockets={launch:v().copy(launch),tail:v().copy(tail)},values={gain:energy},id=world.play(projectilePlan(kind),{sockets,values})
   if(!id){refused.add(shot);rejected++;return true}
   slot={kind,id,sockets,values};active.set(shot,slot);count++
  }else{slot.sockets.launch.copy(launch);slot.sockets.tail.copy(tail);slot.values.gain=energy}
  return true
 }
 function end(){for(const [shot,s] of active)if(!seen.has(shot)){world.stop(s.id);active.delete(shot)}}
 function reset(){for(const s of active.values())world.stop(s.id);active.clear();seen.clear();refused=new WeakSet();count=rejected=0}
 return {begin,sample,end,reset,dispose:reset,rebaseZ(offset){for(const s of active.values())for(const p of Object.values(s.sockets))p.z+=offset},get stats(){return {count,rejected,active:active.size}}}
}

const linkPlans=new Map()
function linkPlan(kind){
 kind=Object.hasOwn(colors,kind)?kind:'holy';if(linkPlans.has(kind))return linkPlans.get(kind)
 const color=colors[kind],duration=.4,bolt=kind==='bolt'
 const parts=[{id:'axis',type:'filament',socket:'source',to:'target',color:white,size:bolt?.045:.045,steps:bolt?18:2,duration,bend:bolt?.37:0,noise:bolt?.12:0,opacity:1,bind:[gain]},
  {id:'wake',type:'filament',socket:'source',to:'target',color,size:bolt?.18:.085,steps:bolt?18:24,duration,bend:bolt?.37:.18,noise:bolt?.12:0,spin:19,frequency:2.1,strands:bolt?1:2,opacity:1,bind:[gain]}]
 const plan=compileVfx(neutralGraph('link',parts));linkPlans.set(kind,plan);return plan
}
// A real ritual/duel/other non-player link is not silently reclassified as
// a paid elemental cast by color. Hosts pass its actual origin and target.
export function linkReceiptPresenter(world){
 const active=new Map(),seen=new Set();let refused=new WeakSet(),count=0,rejected=0
 function begin(){seen.clear()}
 function sample(link,source,now){
  if(!finite(source)||!finite(link)||!(link.until>now))return true
  if(refused.has(link))return true
  seen.add(link);let slot=active.get(link)
  const gain=Math.max(0,Math.min(1,(link.until-now)/.36))
  if(!slot){
   const sockets={source:v().copy(source),target:v().copy(link)},values={gain},id=world.play(linkPlan(link.kind),{sockets,values})
   if(!id){refused.add(link);rejected++;return true}
   slot={id,sockets,values};active.set(link,slot);count++
  }else{slot.sockets.source.copy(source);slot.sockets.target.copy(link);slot.values.gain=gain}
  return true
 }
 function end(){for(const [link,s] of active)if(!seen.has(link)){world.stop(s.id);active.delete(link)}}
 function reset(){for(const s of active.values())world.stop(s.id);active.clear();seen.clear();refused=new WeakSet();count=rejected=0}
 return {begin,sample,end,reset,dispose:reset,rebaseZ(offset){for(const s of active.values())for(const p of Object.values(s.sockets))p.z+=offset},get stats(){return {count,rejected,active:active.size}}}
}
