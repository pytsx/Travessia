// Versioned author data for an ordered route measured in host coordinates.
// The existing scene stream still owns loading/releasing actual resources.
// No logical route may open a gameplay gate, move an actor or manufacture
// a native support; the host supplies the accepted position each tick.
const routeKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k))
const routeNumber=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi
const zoneAtProgress=(zones,s)=>zones.find(z=>s>=z.start&&s<z.end)??(s===zones.at(-1).end?zones.at(-1):null)
export function sceneTransitionPlan(input){
  if(!routeKeys(input,['version','zones','ahead','behind','retention','milestones'])||input.version!==1||
     !Array.isArray(input.zones)||input.zones.length<2||input.zones.length>32||
     !routeNumber(input.ahead,.001,10000)||!routeNumber(input.behind,0,10000)||!routeNumber(input.retention,0,1000))
    throw new TypeError('Invalid scene transition plan')
  const ids=new Set(),zones=input.zones.map((z,i)=>{
    if(!routeKeys(z,['id','start','end'])||typeof z.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(z.id)||ids.has(z.id)||
       !routeNumber(z.start,-1e6,1e6)||!routeNumber(z.end,-1e6,1e6)||z.end<=z.start||
       (i>0&&z.start!==input.zones[i-1].end))throw new TypeError('Invalid ordered transition zone')
    ids.add(z.id);return Object.freeze({id:z.id,start:z.start,end:z.end})
  })
  const m=input.milestones
  if(m!==undefined&&(!routeKeys(m,['prepare','forward','return'])||![m.prepare,m.forward,m.return].every(v=>routeNumber(v,0,1))||m.prepare>m.return||m.return>=m.forward))
    throw new TypeError('Invalid transition milestones')
  return Object.freeze({version:1,zones:Object.freeze(zones),ahead:input.ahead,behind:input.behind,retention:input.retention,
    ...(m?{milestones:Object.freeze({...m})}:{})})
}

// A route-space visitor layered directly on continuousScenes: only accepted
// host progress is sampled, and an entry is reported after that zone's real
// activation succeeds. Returning to a previously visited zone counts again.
export function sceneTransitionProgress(input){
  const plan=sceneTransitionPlan(input),zones=plan.zones,start=zones[0].start,end=zones.at(-1).end
  let current=null,visited=0
  const clamp=s=>Math.max(start,Math.min(end,s))
  const inRange=(zone,lo,hi,margin=0)=>zone.end+margin>=lo&&zone.start-margin<=hi
  return Object.freeze({
    plan,
    zoneAt(s){return Number.isFinite(s)?zoneAtProgress(zones,s):null},
    regionsFor(lo,hi){if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<lo)throw new RangeError('Invalid route footprint');return zones.filter(z=>inRange(z,lo,hi))},
    retains(zone,s){return Number.isFinite(s)&&inRange(zone,s,s,plan.retention)},
    // Advisory only. The host must authorize the actual prepare/rebase and
    // use its existing session transaction. Strict forward/return boundaries
    // and the inclusive preparation milestone avoid rebase oscillation.
    intents(accepted,side){
      if(!Number.isFinite(accepted)||!['source','destination'].includes(side))throw new RangeError('Invalid route milestone sample')
      const m=plan.milestones
      if(!m)return {prepare:false,rebase:null}
      const at=f=>start+(end-start)*f
      return {prepare:accepted>=at(m.prepare),rebase:side==='source'&&accepted>at(m.forward)?'destination':side==='destination'&&accepted<at(m.return)?'source':null}
    },
    advance(stream,accepted){
      if(!Number.isFinite(accepted))throw new RangeError('Invalid accepted route progress')
      const s=clamp(accepted);stream.update(s)
      const next=stream.current
      // Preserve raw endpoint eligibility: clamping aids residency but must
      // not fabricate arrival when a host is outside the authored route.
      if(!stream.ready(accepted)||next===current)return null
      current=next;visited++
      return Object.freeze({zone:current,progress:accepted,visit:visited})
    },
    get current(){return current},get visited(){return visited}
  })
}

// Generic continuous scene streaming in a stable world coordinate frame.
// The host supplies an ordered progress coordinate and resource ports. It
// never changes the actor, camera, physics clock or game progress on a seam.
export function continuousScenes(zones, { ahead=28, behind=18, prepare, activate, release, retain=()=>false, onError=()=>{} }) {
  if (typeof prepare!=='function'||typeof activate!=='function'||typeof release!=='function'||typeof retain!=='function'||!Array.isArray(zones) || zones.length<2 || !(ahead>0&&behind>=0) ||
      new Set(zones.map(z=>z.id)).size!==zones.length ||
      zones.some((z,i)=>typeof z.id!=='string'||!(z.end>z.start)||!Number.isFinite(z.start+z.end)||(i>0&&z.start!==zones[i-1].end)))
    throw new RangeError('Invalid continuous scene sequence')
  const entries=new Map()
  let disposed=false, position=zones[0].start, revision=0
  const zoneAt=s=>zoneAtProgress(zones,s)
  function drop(id) {
    const entry=entries.get(id)
    if(!entry)return
    entries.delete(id)
    entry.controller.abort()
    try {if(entry.state==='active')release(entry.zone,entry.value)}
    finally {revision++}
  }
  // A faulty host port cannot strand unrelated scene assets. Preserve the
  // actual error (or all errors) after attempting every obsolete lease.
  function dropMany(ids) {
    const errors=[]
    for(const id of ids)try{drop(id)}catch(error){errors.push(error)}
    if(errors.length===1)throw errors[0]
    if(errors.length)throw new AggregateError(errors,'Continuous scene release failed')
  }
  function load(zone) {
    const controller=new AbortController()
    const entry={zone,state:'loading',controller}
    entries.set(zone.id,entry)
    entry.promise=Promise.resolve().then(()=>prepare(zone,controller.signal)).then(value=>{
      if(disposed||controller.signal.aborted||entries.get(zone.id)!==entry){
        release(zone,value);return
      }
      try { activate(zone,value) }
      catch(error){release(zone,value);throw error}
      entry.value=value;entry.state='active';revision++
    }).catch(error=>{
      if(!controller.signal.aborted&&entries.get(zone.id)===entry){
        entry.state='failed';onError(zone,error)
      }
    })
  }
  function update(s) {
    if(disposed||!Number.isFinite(s))return
    position=Math.max(zones[0].start,Math.min(zones.at(-1).end,s))
    const wanted=zones.filter(z=>(z.end>=position-behind&&z.start<=position+ahead)||retain(z,position))
    for(const z of wanted)if(!entries.has(z.id))load(z)
    if(entries.get(zoneAt(position)?.id)?.state==='active')
      dropMany([...entries.keys()].filter(id=>!wanted.some(z=>z.id===id)))
  }
  return {
    update,
    // A seam is traversable only after its actual assets/colliders activate.
    // A real host must fail closed if preparation fails, never unload footing.
    ready(s){const z=zoneAt(s);return !!z&&entries.get(z.id)?.state==='active'},
    async settle(){ await Promise.all([...entries.values()].map(e=>e.promise)) },
    get current(){return zoneAt(position)?.id},
    get revision(){return revision},
    get active(){return [...entries.values()].filter(e=>e.state==='active').map(e=>e.zone.id)},
    get loading(){return [...entries.values()].filter(e=>e.state==='loading').map(e=>e.zone.id)},
    get failed(){return [...entries.values()].filter(e=>e.state==='failed').map(e=>e.zone.id)},
    dispose(){if(!disposed){disposed=true;dropMany([...entries.keys()])}},
  }
}

// Cooperative scene lifecycle queue. The host owns when a frame may spend
// time here; atomic jobs cannot be preempted, so measured over-budget jobs
// stay visible instead of pretending every slice meets its deadline.
export function sceneTaskQueue({budget=3, maxSteps=12, now=()=>performance.now(),onError=error=>{throw error}}={}) {
  if(!(budget>0)||!Number.isInteger(maxSteps)||maxSteps<1)throw new RangeError('Invalid scene task budget')
  const jobs=new Map(),samples=[],metrics={frames:0,steps:0,maxStepMs:0,maxSliceMs:0,overBudget:0,longTasks:0,completed:0,cancelled:0}
  let disposed=false,pumping=false,running=null
  const ready=row=>row.after.every(id=>!jobs.has(id))
  function cancel(id){
    const row=jobs.get(id);if(!row)return false
    jobs.delete(id);metrics.cancelled++
    // A generator cannot be returned while its next() is on the stack.
    // Defer its cleanup to the current quantum, without reviving the id.
    if(running===row)row.cancelled=true;else row.iterator.return?.()
    return true
  }
  function advance(id,row){
    running=row
    try{
      const result=row.iterator.next()
      running=null
      if(row.cancelled){if(!result.done)row.iterator.return?.();return}
      if(jobs.get(id)!==row)return
      jobs.delete(id)
      if(result.done)metrics.completed++;else jobs.set(id,row)
    }catch(error){running=null;if(jobs.get(id)===row)jobs.delete(id);onError(error,id)}
  }
  return {
    // Dependencies are live queue ids, not completed-history tokens.
    // A missing/cancelled dependency is no longer pending; if it is added
    // again before our quantum, it blocks again. Old callers need none.
    add(id,iterator,{after=[]}={}){
      if(disposed||jobs.has(id)||typeof iterator?.next!=='function')return false
      if(!Array.isArray(after)||after.includes(id))throw new RangeError('Invalid scene task dependencies')
      jobs.set(id,{iterator,after:[...new Set(after)],cancelled:false});return true
    },
    cancel,
    step(){
      if(disposed||pumping||!jobs.size)return 0
      pumping=true
      const start=now();let count=0
      try{
        while(!disposed&&jobs.size&&count<maxSteps&&(count===0||now()-start<budget)){
          // Blocked jobs keep their position but consume neither a quantum
          // nor the maxSteps budget. All blocked (e.g. cycle) yields to host.
          let entry
          for(const candidate of jobs)if(ready(candidate[1])){entry=candidate;break}
          if(!entry)break
          const [id,row]=entry,t=now()
          advance(id,row)
          const ms=now()-t;metrics.maxStepMs=Math.max(metrics.maxStepMs,ms);if(ms>50)metrics.longTasks++;samples[metrics.steps%512]=ms;metrics.steps++;count++
        }
        const elapsed=now()-start;metrics.frames++;metrics.maxSliceMs=Math.max(metrics.maxSliceMs,elapsed);if(elapsed>budget)metrics.overBudget++;return count
      }finally{pumping=false}
    },
    // Loading/recovery may explicitly drain work; never called from normal
    // gameplay advancement. Does not count these calls as frame slices.
    drain(id){
      const row=jobs.get(id);if(!row||disposed||pumping||!ready(row))return
      pumping=true
      try{while(!disposed&&jobs.get(id)===row&&ready(row))advance(id,row)}
      finally{pumping=false}
    },
    dispose(){
      if(disposed)return
      disposed=true
      // A failing iterator.return must not strand other admitted leases in
      // the closed queue. Preserve cancellation order and original errors.
      const errors=[]
      for(const id of [...jobs.keys()])try{cancel(id)}catch(error){errors.push(error)}
      if(errors.length===1)throw errors[0]
      if(errors.length)throw new AggregateError(errors,'Scene task disposal failed')
    },
    get pending(){return [...jobs.keys()]},get metrics(){const sorted=[...samples].sort((a,b)=>a-b);return {...metrics,p95StepMs:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:0}},
  }
}

// One host-owned transition over the existing streaming/scene task queues.
// The engine owns lifecycle, coordinate conversion and shared leases; the
// host owns actual scene, physics, camera, audio, gates and saved facts.
export function sceneTransitionSession({id, origin={x:0,y:0,z:0},
  readCheckpoint=()=>null, writeCheckpoint=()=>{}, rollback=()=>{},
  acquire=()=>{}, release=()=>{}, ownerCapacity=256, resourceCapacity=4096}={}) {
  const position=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
  const copy=p=>Object.freeze({x:p.x,y:p.y,z:p.z})
  if(typeof id!=='string'||!id||id.length>128||!position(origin)||
    ![readCheckpoint,writeCheckpoint,rollback,acquire,release].every(f=>typeof f==='function')||
    ![ownerCapacity,resourceCapacity].every(n=>Number.isSafeInteger(n)&&n>0&&n<=4096))
    throw new TypeError('Invalid scene transition session')
  let phase='preparing', at=copy(origin), busy=false, disposed=false, stream
  const owners=new Map(), refs=new Map()
  const assertOpen=()=>{if(disposed||phase==='aborted')throw Error('Transition is closed')}
  const assertIdle=()=>{assertOpen();if(busy)throw Error('Recursive transition mutation')}
  function releaseOwner(owner){
    const resources=owners.get(owner)
    if(!resources)return false
    owners.delete(owner)
    const errors=[]
    for(const resource of resources){
      const count=refs.get(resource)-1
      if(count)refs.set(resource,count)
      else {refs.delete(resource);try{release(resource)}catch(e){errors.push(e)}}
    }
    if(errors.length)throw new AggregateError(errors,'Transition resource release failed')
    return true
  }
  function clear(){
    const errors=[]
    try{stream?.dispose()}catch(e){errors.push(e)}
    for(const owner of [...owners.keys()])try{releaseOwner(owner)}catch(e){errors.push(e)}
    if(errors.length)throw new AggregateError(errors,'Transition cleanup failed')
  }
  function abort(reason='aborted'){
    if(disposed||phase==='aborted'||phase==='committed')return false
    if(busy)throw Error('Recursive transition mutation')
    phase='aborted'
    try{clear()}finally{rollback(reason)}
    return true
  }
  function failed(error){
    // A host transaction must either be atomic or have a real rollback port.
    // Fail closed, consume the attempt and never resume a partial activation.
    phase='aborted'
    const errors=[error]
    try{clear()}catch(cleanup){errors.push(cleanup)}
    try{rollback(error)}catch(cleanup){errors.push(cleanup)}
    if(errors.length>1)throw new AggregateError(errors,'Transition failed: '+error.message)
    throw error
  }
  function mutate(next,apply){
    if(typeof apply!=='function')throw new TypeError('Transition host operation required')
    phase=next;busy=true
    try{apply();return true}catch(error){return failed(error)}finally{busy=false}
  }
  return Object.freeze({
    id,
    get phase(){return phase},
    get active(){return phase==='active'},
    get committed(){return phase==='committed'},
    get origin(){return at},
    global(p){if(!position(p))throw new TypeError('Invalid local point');return {x:p.x+at.x,y:p.y+at.y,z:p.z+at.z}},
    local(p){if(!position(p))throw new TypeError('Invalid global point');return {x:p.x-at.x,y:p.y-at.y,z:p.z-at.z}},
    prepare(apply){assertIdle();if(phase!=='preparing')return false;return mutate('staged',apply)},
    activate(apply){assertIdle();if(phase!=='staged')return false;return mutate('active',apply)},
    rebase(next,apply){
      assertIdle();if(phase!=='active')return false
      if(!position(next)||typeof apply!=='function')throw new TypeError('Invalid transition origin')
      const before=at,after=copy(next),offset=copy({x:before.x-after.x,y:before.y-after.y,z:before.z-after.z})
      if(!offset.x&&!offset.y&&!offset.z)return false
      busy=true;at=after
      try{apply(Object.freeze({before,after,offset}));return true}
      catch(error){at=before;return failed(error)}finally{busy=false}
    },
    commit(apply){assertIdle();if(phase!=='active')return false;return mutate('committed',apply)},
    abort,
    readCheckpoint(){assertOpen();return structuredClone(readCheckpoint())},
    writeCheckpoint(value){assertOpen();writeCheckpoint(structuredClone(value))},
    stream(zones,ports){
      assertOpen();if(phase!=='active'||stream)throw Error('Transition stream is not available')
      stream=continuousScenes(zones,ports);return stream
    },
    // Leases are by stable owner and resource identity, not scene-local
    // numeric actor index. The last owner alone can release a resource.
    retain(owner,resources){
      assertOpen()
      if(owners.has(owner))return false
      if(owner==null||owners.size>=ownerCapacity||!Array.isArray(resources)||resources.length>resourceCapacity)
        throw new RangeError('Invalid transition resource owner')
      const set=new Set(resources)
      if([...set].some(r=>r==null)||refs.size+[...set].filter(r=>!refs.has(r)).length>resourceCapacity)
        throw new RangeError('Transition resource capacity')
      const held=new Set();owners.set(owner,held)
      try{
        for(const resource of set){
          const count=refs.get(resource)??0
          if(!count)acquire(resource)
          refs.set(resource,count+1);held.add(resource)
        }
      }catch(error){releaseOwner(owner);throw error}
      return true
    },
    release:releaseOwner,
    references(resource){return refs.get(resource)??0},
    get resources(){return refs.size},
    dispose(){
      if(disposed)return
      if(busy&&phase!=='aborted')throw Error('Recursive transition mutation')
      try{
        if(phase==='preparing'||phase==='staged'||phase==='active')abort('disposed')
        else clear()
      }finally{disposed=true}
    }
  })
}

export {sceneCollection} from "./scene-collection.js"
