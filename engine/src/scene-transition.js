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
  const zoneAt=s=>zones.find(z=>s>=z.start && s<z.end)??(s===zones.at(-1).end?zones.at(-1):null)
  function drop(id) {
    const entry=entries.get(id)
    if(!entry)return
    entries.delete(id)
    entry.controller.abort()
    if(entry.state==='active')release(entry.zone,entry.value)
    revision++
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
      for(const id of entries.keys())if(!wanted.some(z=>z.id===id))drop(id)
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
    dispose(){if(!disposed){disposed=true;for(const id of [...entries.keys()])drop(id)}},
  }
}

// Cooperative scene lifecycle queue. The host owns when a frame may spend
// time here; atomic jobs cannot be preempted, so measured over-budget jobs
// stay visible instead of pretending every slice meets its deadline.
export function sceneTaskQueue({budget=3, maxSteps=12, now=()=>performance.now(),onError=error=>{throw error}}={}) {
  if(!(budget>0)||!Number.isInteger(maxSteps)||maxSteps<1)throw new RangeError('Invalid scene task budget')
  const jobs=new Map(),samples=[],metrics={frames:0,steps:0,maxStepMs:0,maxSliceMs:0,overBudget:0,longTasks:0,completed:0,cancelled:0}
  let disposed=false
  function cancel(id){const iterator=jobs.get(id);if(!iterator)return false;jobs.delete(id);iterator.return?.();metrics.cancelled++;return true}
  return {
    add(id,iterator){if(disposed||jobs.has(id)||typeof iterator?.next!=='function')return false;jobs.set(id,iterator);return true},
    cancel,
    step(){
      if(disposed||!jobs.size)return 0
      const start=now();let count=0
      while(jobs.size&&count<maxSteps&&(count===0||now()-start<budget)){
        const [id,iterator]=jobs.entries().next().value,t=now()
        try {const result=iterator.next();jobs.delete(id);if(result.done)metrics.completed++;else jobs.set(id,iterator)}
        catch(error){jobs.delete(id);onError(error,id)}
        const ms=now()-t;metrics.maxStepMs=Math.max(metrics.maxStepMs,ms);if(ms>50)metrics.longTasks++;samples[metrics.steps%512]=ms;metrics.steps++;count++
      }
      const elapsed=now()-start;metrics.frames++;metrics.maxSliceMs=Math.max(metrics.maxSliceMs,elapsed);if(elapsed>budget)metrics.overBudget++;return count
    },
    // Loading/recovery may explicitly drain work; never called from normal
    // gameplay advancement. Does not count these calls as frame slices.
    drain(id){const iterator=jobs.get(id);if(!iterator)return;try{while(!iterator.next().done){};metrics.completed++}catch(error){onError(error,id)}finally{jobs.delete(id)}},
    dispose(){if(disposed)return;disposed=true;for(const id of [...jobs.keys()])cancel(id)},
    get pending(){return [...jobs.keys()]},get metrics(){const sorted=[...samples].sort((a,b)=>a-b);return {...metrics,p95StepMs:sorted.length?sorted[Math.ceil(sorted.length*.95)-1]:0}},
  }
}
