// Projectile geometry/lifecycle, not a damage/ability system. One host
// shot object; only visit-local identity, profile, queries and commits here.
import {castDisc} from './contacts.js'
import {dist} from './physics.js'
const finite=Number.isFinite
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9-]*$/.test(v)
const record=v=>v&&Object.getPrototypeOf(v)===Object.prototype
const assert=(condition,detail)=>{if(!condition)throw new TypeError('Invalid projectile: '+detail)}
const ranged=(v,min,max)=>finite(v)&&v>=min&&v<=max
const pair=(v,min,max)=>Array.isArray(v)&&v.length===2&&v[0]<=v[1]&&v.every(n=>ranged(n,min,max))
const point=p=>p&&[p.x,p.y,p.z].every(finite)
const normal=n=>point(n)&&Math.abs(Math.hypot(n.x,n.y,n.z)-1)<=1e-3
const samePoint=(a,b)=>point(a)&&point(b)&&a.x===b.x&&a.y===b.y&&a.z===b.z
const limbReceipt=a=>record(a)&&Object.keys(a).length===2&&Number.isInteger(a.group)&&ranged(a.group,1,31)&&ranged(a.lever,0,1)
const surfaceReceipt=(surface,witness)=>surface==null||
  record(surface)&&(surface.status==='unknown'?witness==null&&(Object.keys(surface).length===1||Object.keys(surface).length===2&&limbReceipt(surface.articulation)):
    surface.status==='surface'&&id(surface.materialId)&&samePoint(surface.point,witness)&&
    (surface.plateId===undefined||typeof surface.plateId==='string'&&surface.plateId.length>0&&surface.plateId.length<128)&&
    (surface.triangle===null||Number.isSafeInteger(surface.triangle)&&surface.triangle>=0)&&
    (surface.articulation===undefined||limbReceipt(surface.articulation)))
export function validateProjectileProfiles(profiles){
  assert(record(profiles)&&Object.keys(profiles).length>0,'profiles')
  for(const [name,p] of Object.entries(profiles)){
    assert(id(name)&&record(p)&&Object.keys(p).every(k=>['speed','lifetime','clock','gravity','group','sweeps','surface','extent','volumes'].includes(k)),name)
    assert(pair(p.speed,0,1000)&&p.speed[0]>0&&ranged(p.lifetime,.001,60)&&['remaining','elapsed'].includes(p.clock)&&id(p.group),name+'.motion')
    assert(ranged(p.gravity,0,100)||pair(p.gravity,0,100),name+'.gravity')
    assert(Array.isArray(p.sweeps)&&p.sweeps.length>0&&p.sweeps.length<=8&&
      p.sweeps.every(s=>record(s)&&Object.keys(s).length===2&&id(s.id)&&ranged(s.radius,0,4))&&
      new Set(p.sweeps.map(s=>s.id)).size===p.sweeps.length,name+'.sweeps')
    assert(p.extent==null||ranged(p.extent,.001,10000),name+'.extent')
    if(p.volumes!=null){
      assert(record(p.volumes),name+'.volumes')
      for(const [key,v] of Object.entries(p.volumes))
        assert(id(key)&&record(v)&&Object.keys(v).length===2&&v.shape==='disc'&&ranged(v.radius,.001,1000),name+'.volume')
    }
    if(p.surface!=null)assert(record(p.surface)&&Object.keys(p.surface).length===4&&
      ranged(p.surface.clearance,0,4)&&ranged(p.surface.partsPerCell,1,8)&&
      Number.isInteger(p.surface.refinements)&&ranged(p.surface.refinements,1,16)&&
      Number.isInteger(p.surface.maxParts)&&ranged(p.surface.maxParts,1,4096),name+'.surface')
  }
  return profiles
}
// Opt-in bounded heightfield scan; other worlds may use endpoint ground.
function surfaceContact(field,start,end,limit,profile){
  assert(field&&typeof field.height==='function'&&finite(field.step)&&field.step>0,'surface')
  const dx=end.x-start.x,dy=end.y-start.y,dz=end.z-start.z
  const at=t=>({x:start.x+dx*t,y:start.y+dy*t,z:start.z+dz*t})
  const solid=({x,y,z})=>y<=field.height(x,z)+profile.clearance
  if(solid(start))return at(0)
  const parts=Math.max(1,Math.ceil(profile.partsPerCell*limit*Math.hypot(dx,dz)/field.step))
  assert(parts<=profile.maxParts,'surface budget')
  for(let i=1;i<=parts;i++){
    let far=i*limit/parts
    if(!solid(at(far)))continue
    let near=(i-1)*limit/parts
    for(let pass=0;pass<profile.refinements;pass++){
      const middle=(near+far)*.5
      if(solid(at(middle)))far=middle
      else near=middle
    }
    return at(far)
  }
  return null
}
export function projectileRuntime(definition,{event=()=>{}}={}){
  const profiles=validateProjectileProfiles(structuredClone(definition))
  const state=new WeakMap(),frames=new WeakMap()
  let serial=0,pass=0
  assert(typeof event==='function','event port')
  const profile=name=>{assert(Object.hasOwn(profiles,name),'profile id');return profiles[name]}
  const clockValue=(shot,p)=>p.clock==='remaining'?shot.life:shot.age
  const gravity=(shot,p)=>Array.isArray(p.gravity)?shot.acceleration:p.gravity
  const velocity=shot=>[shot.vx,shot.vy,shot.vz]
  function validateShot(shot,p,launch){
    assert(point(shot)&&velocity(shot).every(finite)&&finite(clockValue(shot,p))&&clockValue(shot,p)>=0&&clockValue(shot,p)<=p.lifetime+1e-8,'shot state')
    if(Array.isArray(p.gravity))assert(ranged(gravity(shot,p),...p.gravity),'acceleration')
    if(launch){
      const speed=Math.hypot(...velocity(shot))
      assert(speed>=p.speed[0]-1e-8&&speed<=p.speed[1]+1e-8,'launch speed')
    }
  }
  function register(name,shot,owner,launch,maxDistanceM){
    const p=profile(name)
    assert(!state.has(shot),'duplicate launch');validateShot(shot,p,launch)
    assert(maxDistanceM==null||ranged(maxDistanceM,.001,10000),'distance budget')
    const s={id:++serial,generation:0,name,owner,pass:0,ended:false,remainingM:maxDistanceM??null}
    state.set(shot,s);return s
  }
  function begin(shot,name,dt,token,owner){
    assert(token===pass&&pass>0&&finite(dt)&&dt>=0,'simulation pass')
    const p=profile(name),s=state.get(shot)??register(name,shot,owner,false)
    // Finite legacy shots may be adopted once; actual launches still use
    // speed validation. Alias references advance at most once per pass.
    if(s.ended||s.pass===pass)return null
    assert(s.name===name,'profile changed outside reflection');validateShot(shot,p,false)
    if(p.clock==='remaining'&&shot.life<=0){s.ended=true;return null}
    s.pass=pass;s.owner=owner
    // A bounded launch uses the actual swept chord, never displacement
    // from its birthplace (which would undercount a turning trajectory).
    // Limit the lifetime step as well, so every query stays inside both
    // budgets. Legacy unbounded launch callers retain their old clock.
    const bounded=s.remainingM!=null
    const step=bounded?Math.min(dt,p.clock==='remaining'?shot.life:Math.max(0,p.lifetime-shot.age)):dt
    const acceleration=gravity(shot,p)
    if(Array.isArray(p.gravity)||acceleration!==0)shot.vy-=acceleration*step
    const length=Math.hypot(shot.vx,shot.vy,shot.vz)*step
    const rangeExpired=bounded&&length>=s.remainingM
    const fraction=rangeExpired&&length>0?s.remainingM/length:1
    const travelStep=step*fraction
    const end={x:shot.x+shot.vx*travelStep,y:shot.y+shot.vy*travelStep,z:shot.z+shot.vz*travelStep}
    assert(point(end),'segment')
    const frame={projectileId:s.id,generation:s.generation,end,bounded,rangeExpired}
    frames.set(frame,{shot,s,p,dt:travelStep,pass,clocked:false,positioned:false,swept:false,finished:false,result:null})
    return frame
  }
  function current(frame){
    const f=frames.get(frame)
    assert(f&&!f.finished&&f.pass===pass&&f.s.pass===pass&&!f.s.ended,'inactive frame')
    return f
  }
  function sweep(frame,groups,{surface}={}){
    const f=current(frame)
    assert(!f.swept&&record(groups),'contact query');f.swept=true
    const hits={}
    let hit=null,group=null
    for(const policy of f.p.sweeps){
      const input=Object.hasOwn(groups,policy.id)&&groups[policy.id]
      assert(input&&input.targets&&typeof input.targets[Symbol.iterator]==='function'&&
        (input.slab==null||typeof input.slab==='function')&&
        (input.query==null||typeof input.query==='function'&&input.slab==null),'contact group')
      const next=input.query?input.query(f.shot,frame.end,input.targets,policy.radius):castDisc(f.shot,frame.end,input.targets,policy.radius,input.slab??null)
      assert(next==null||point(next)&&next.body!=null&&ranged(next.fraction,0,1)&&
        (next.contactPoint==null||point(next.contactPoint))&&(next.contactNormal==null||next.contactPoint!=null&&normal(next.contactNormal))&&surfaceReceipt(next.surface,next.contactPoint),'contact result')
      hits[policy.id]=next
      // Earlier authored group wins exact fraction ties.
      if(next&&(!hit||next.fraction<hit.fraction)){hit=next;group=policy.id}
    }
    const terrain=f.p.surface?surfaceContact(surface,f.shot,frame.end,hit?.fraction??1,f.p.surface):null
    f.result={hits,hit,group,terrain,point:terrain??hit??frame.end}
    return f.result
  }
  function advanceClock(frame){
    const f=current(frame)
    assert(!f.clocked,'clock already advanced');f.clocked=true
    if(f.p.clock==='remaining'){
      f.shot.life-=f.dt
      return f.shot.life<=0||frame.rangeExpired
    }
    f.shot.age+=f.dt
    return (frame.bounded?f.shot.age>=f.p.lifetime:f.shot.age>f.p.lifetime)||frame.rangeExpired
  }
  function commitPosition(frame,at=frame.end){
    const f=current(frame)
    assert(!f.positioned&&point(at),'position commit');f.positioned=true
    if(f.s.remainingM!=null){
      const traveled=Math.hypot(at.x-f.shot.x,at.y-f.shot.y,at.z-f.shot.z)
      assert(traveled<=f.s.remainingM+1e-7,'distance commit exceeds budget')
      f.s.remainingM=Math.max(0,f.s.remainingM-traveled)
    }
    f.shot.x=at.x;f.shot.y=at.y;f.shot.z=at.z
  }
  function outside(frame){
    const f=current(frame),extent=f.p.extent
    return extent!=null&&(Math.abs(frame.end.x)>extent||Math.abs(frame.end.z)>extent)
  }
  function finish(frame,outcome,{reason,contact=false,nextProfile,owner,maxDistanceM}={}){
    const f=current(frame)
    assert(['continue','consume','reflect'].includes(outcome)&&typeof contact==='boolean','disposition')
    if(outcome==='continue'){
      assert(!contact&&f.clocked&&f.positioned&&!frame.rangeExpired,'incomplete continued step')
      f.finished=true;return
    }
    assert(id(reason)&&(!contact||f.result?.terrain||f.result?.hit),'contact outcome')
    const next=outcome==='reflect'?profile(nextProfile):null
    if(next){
      validateShot(f.shot,next,false)
      assert(contact&&next.clock===f.p.clock,'reflection profile')
      assert(maxDistanceM==null||ranged(maxDistanceM,.001,10000),'distance budget')
    }
    f.finished=true
    // Reflection hands the same live shot to a new ownership generation.
    // Host decides damage/ward/material response; the runtime reports once.
    const source=f.s.owner,generation=f.s.generation
    if(outcome==='consume')f.s.ended=true
    else {f.s.name=nextProfile;f.s.owner=owner;f.s.generation++;f.s.remainingM=maxDistanceM??null}
    const at=contact?f.result.point:f.shot
    const witness=contact&&!f.result.terrain?f.result.hit?.contactPoint:null
    const surface=contact&&!f.result.terrain?f.result.hit?.surface:null
    const contactNormal=contact&&!f.result.terrain?f.result.hit?.contactNormal:null
    // Only the native winning contact may name a surface or plate. The
    // unknown receipt carries no invented location or material identity.
    const surfaceContact=surface?(surface.status==='unknown'?Object.freeze({status:'unknown',...(surface.articulation?{articulation:Object.freeze({...surface.articulation})}:{})}):Object.freeze({status:'surface',materialId:surface.materialId,...(surface.plateId===undefined?{}:{plateId:surface.plateId}),triangle:surface.triangle,...(surface.articulation?{articulation:Object.freeze({...surface.articulation})}:{})})):null
    const envelope=Object.freeze({type:outcome==='reflect'?'reflected':'terminated',projectile:f.shot,projectileId:f.s.id,generation,
      contactId:contact?f.s.id+':'+generation:null,reason,source,owner:outcome==='reflect'?owner:source,
      faction:f.p.group,nextFaction:next?.group??null,group:contact?(f.result.terrain?'surface':f.result.group):null,
      target:contact&&!f.result.terrain?f.result.hit.body:null,
      point:Object.freeze({x:at.x,y:at.y,z:at.z}),
      ...(witness?{contactPoint:Object.freeze({x:witness.x,y:witness.y,z:witness.z})}:{}),...(contactNormal?{contactNormal:Object.freeze({x:contactNormal.x,y:contactNormal.y,z:contactNormal.z})}:{}),...(surfaceContact?{surfaceContact}:{} )})
    event(envelope)
    return envelope
  }
  // Authored horizontal contact volume. Yield in original order and query
  // eligibility/LOS live, before each host dispatch.
  function* volume(name,key,origin,targets,{eligible=()=>true,visible=()=>true}={}){
    const p=profile(name)
    assert(p.volumes&&Object.hasOwn(p.volumes,key)&&origin&&[origin.x,origin.z].every(finite)&&
      targets&&typeof targets[Symbol.iterator]==='function'&&typeof eligible==='function'&&typeof visible==='function','volume query')
    const {radius}=p.volumes[key]
    for(const target of targets)
      if(eligible(target)&&dist(target,origin)<radius&&visible(target,origin))yield target
  }
  return {
    launch(name,shot,owner,{maxDistanceM}={}){register(name,shot,owner,true,maxDistanceM);return shot},
    beginPass(){return ++pass},begin,sweep,advanceClock,commitPosition,outside,finish,volume
  }
}
