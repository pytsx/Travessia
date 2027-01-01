// Deterministic sensory memory and intent only. Never advances physics,
// modifies game rules/HP, reads audio playback, or performs hidden actions.
import { awareness, inVision, perceptionCadence } from './awareness.js'
const kinds = new Set(['vision','sound','alert','damage'])
const priority = {vision: 4,damage: 3,alert: 2,sound: 1}
const finite = Number.isFinite
const point = p => p && finite(p.x) && finite(p.z)
const copy = p => ({x:p.x,z:p.z})
const validId = id => typeof id==='string' && id.length>0 && id.length<=128
const rankId = (a,b) => a<b?-1:a>b?1:0

export function createAgentBrain({range=12,halfAngle=1.35,memory=3,capacity=8}={}) {
  const sensor=awareness({range,halfAngle,memory})
  if(!Number.isInteger(capacity)||capacity<1||capacity>32) throw new RangeError('Invalid sensory memory capacity')
  let clock=-Infinity,next=0,tracking=null
  const records=new Map()
  function time(t){if(!finite(t)||t<clock)throw new RangeError('Agent clock must be monotonic');clock=t}
  function expire(t){for(const [k,v] of records)if(t>=v.expires)records.delete(k)}
  function record(t,stimulus){
    const {kind,sourceId,position,ttl=memory,confidence=1}=stimulus
    if(!kinds.has(kind)||!validId(sourceId)||!point(position)||!finite(ttl)||ttl<0||
       !finite(confidence)||confidence<0||confidence>1||!finite(t+ttl))throw new RangeError('Invalid sensory stimulus')
    time(t);expire(t)
    if(ttl===0||confidence===0)return
    const k=kind+':'+sourceId
    records.set(k,{kind,sourceId,position:copy(position),observedAt:t,expires:t+ttl,confidence})
    if(records.size>capacity){
      const weakest=[...records.entries()].sort((a,b)=>a[1].observedAt-b[1].observedAt||priority[a[1].kind]-priority[b[1].kind]||rankId(a[0],b[0]))[0]
      records.delete(weakest[0])
    }
  }
  function observe(t,self,target,{sourceId='target',clear,noise=0}={}){
    if(!point(self)||!finite(self.yaw)||!point(target)||!validId(sourceId)||!finite(noise)||noise<0||typeof clear!=='function')
      throw new RangeError('Invalid observation')
    // A malformed sample must not reserve a future simulation timestamp.
    time(t)
    const d=Math.hypot(target.x-self.x,target.z-self.z)
    next=t+perceptionCadence(d,range)
    // Selection by scheduler is performed by the host before raycast.
    // Never trust the mutable target position unless actually perceived.
    const seen=inVision(sensor,self,target,d)&&clear(self,target)
    tracking=seen?sourceId:null
    if(seen)record(t,{kind:'vision',sourceId,position:target})
    // Semantic source, not a playing AudioBuffer or volume setting.
    if(noise>0&&d<=noise)record(t,{kind:'sound',sourceId,position:target})
    return read(t)
  }
  function read(t){
    time(t);expire(t)
    const live=tracking==null?null:records.get('vision:'+tracking)
    if(live&&t<next)return {mode:'track',stimulus:describe(live,t),point:copy(live.position)}
    // Most recent observed event wins; source/type break exact ties. Avoid
    // steering to the current hidden target or exposing internal references.
    let latest=null
    for(const r of records.values())if(!latest||r.observedAt>latest.observedAt||
      (r.observedAt===latest.observedAt&&(priority[r.kind]>priority[latest.kind]||priority[r.kind]===priority[latest.kind]&&rankId(r.sourceId,latest.sourceId)<0)))latest=r
    return latest?{mode:'investigate',stimulus:describe(latest,t),point:copy(latest.position)}:{mode:'idle',stimulus:null,point:null}
  }
  function describe(r,t){return {...r,position:copy(r.position),strength:r.confidence*Math.max(0,(r.expires-t)/(r.expires-r.observedAt))}}
  // A checkpoint belongs to a fresh brain. Never replay observations, recompute
  // visibility or renew a TTL while restoring streamed entities.
  function checkpoint(t){
    time(t);expire(t)
    return {next,tracking:tracking!==null&&records.has('vision:'+tracking)?tracking:null,
      records:[...records.values()].map(r=>({...r,position:copy(r.position)}))}
  }
  function restore(t,saved){
    if(clock!==-Infinity||!finite(t)||!finite(saved?.next)||saved.next<0||saved.next>t+.36||
       !Array.isArray(saved.records)||saved.records.length>capacity)throw new RangeError('Invalid sensory checkpoint')
    const pending=new Map()
    for(const {kind,sourceId,position,observedAt,expires,confidence} of saved.records){
      const key=kind+':'+sourceId
      if(!kinds.has(kind)||!validId(sourceId)||pending.has(key)||!point(position)||
         !finite(observedAt)||observedAt>t||!finite(expires)||expires<=t||
         !finite(confidence)||confidence<=0||confidence>1)throw new RangeError('Invalid sensory record')
      pending.set(key,{kind,sourceId,position:copy(position),observedAt,expires,confidence})
    }
    if(saved.tracking!==null&&(!validId(saved.tracking)||!pending.has('vision:'+saved.tracking)))throw new RangeError('Invalid sensory tracking')
    for(const [k,r] of pending)records.set(k,r)
    time(t);next=saved.next;tracking=saved.tracking
  }
  function forget(id){
    for(const [k,r] of records)if(id===undefined||r.sourceId===id)records.delete(k)
    if(id===undefined||tracking===id){tracking=null;next=0}
  }
  return {record,observe,read,checkpoint,restore,forget,translate(dx,dz){if(!finite(dx)||!finite(dz))throw new RangeError('Invalid sensory coordinate translation');for(const r of records.values()){r.position.x+=dx;r.position.z+=dz}},get next(){let expiry=-Infinity;for(const r of records.values())expiry=Math.max(expiry,r.expires);return expiry===-Infinity?next:Math.min(next,expiry)},get range(){return range},snapshot(t){time(t);expire(t);return [...records.values()].map(r=>describe(r,t)).sort((a,b)=>a.observedAt-b.observedAt||rankId(a.sourceId,b.sourceId)||rankId(a.kind,b.kind))}}
}

// Select due slots with a hard per-tick maximum; oldest deadline wins among
// normal requests and ties use stable IDs, not object iteration order.
// Reserve a normal share when urgent slots flood the request list.
export function createPerceptionScheduler({budget=64}={}){
  if(!Number.isInteger(budget)||budget<1||budget>1024)throw new RangeError('Invalid perception budget')
  let last=-Infinity
  const totals={ticks:0,due:0,granted:0,deferred:0,urgent:0}
  function select(now,agents){
    if(!finite(now)||now<last||!Array.isArray(agents))throw new RangeError('Invalid scheduler tick')
    const seen=new Set(),due=[]
    for(const a of agents){
      if(!validId(a.id)||seen.has(a.id)||!finite(a.dueAt))throw new RangeError('Invalid/duplicate agent request')
      seen.add(a.id)
      if(a.urgent||a.dueAt<=now)due.push(a)
    }
    // Admit the complete request batch before committing the monotonic clock.
    last=now
    const order=(a,b)=>a.dueAt-b.dueAt||rankId(a.id,b.id)
    const urgent=due.filter(a=>a.urgent).sort(order),normal=due.filter(a=>!a.urgent).sort(order)
    const normalShare=urgent.length&&normal.length?Math.min(normal.length,budget===1?(totals.ticks%2?1:0):Math.max(1,Math.floor(budget/2))):0
    const regular=normal.splice(0,normalShare)
    const prioritized=urgent.splice(0,budget-regular.length)
    const rest=normal.concat(urgent).sort(order)
    const chosen=regular.concat(prioritized,rest.slice(0,budget-regular.length-prioritized.length))
    totals.ticks++;totals.due+=due.length;totals.granted+=chosen.length;totals.deferred+=due.length-chosen.length;totals.urgent+=chosen.filter(a=>a.urgent).length
    return new Set(chosen.map(a=>a.id))
  }
  return {select,stats:()=>({...totals})}
}

// The game supplies eligibility (windup, range, status, hazard etc.) and
// performs decisions with its own authoritative movement and combat ports.
export function agentIntent(observation,{committed=false,attack=false,follow=false,withdraw=false,patrol=null}={}){
  if(!observation||!['idle','track','investigate'].includes(observation.mode))throw new RangeError('Invalid intent observation')
  const goal=observation.point?copy(observation.point):null
  if(committed)return {action:'commit',goal,reason:'committed-action'}
  if(withdraw)return {action:'retreat',goal,reason:'host-withdrawal'}
  if(observation.mode==='idle')return {action:'patrol',goal:point(patrol)?copy(patrol):null,reason:'no-stimulus'}
  if(observation.mode==='investigate')return {action:'investigate',goal,reason:'last-observed'}
  if(attack)return {action:'attack',goal,reason:'host-eligible'}
  if(follow)return {action:'follow',goal,reason:'observed-target'}
  return {action:'hold',goal,reason:'host-hold'}
}
