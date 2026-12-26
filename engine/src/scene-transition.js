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
