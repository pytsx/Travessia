// Pure scheduling of opt-in slow environmental owners. The world/stream
// retains component authority and physics/AI keep their own fixed systems.
const require=(ok,reason)=>{if(!ok)throw RangeError('Environmental schedule: '+reason)}
const count=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b
const tick=n=>count(n,0,Number.MAX_SAFE_INTEGER-1)
const identity=s=>typeof s==='string'&&s.length>0&&s.length<=256
const maxRoster=65536
const order=(a,b)=>a<b?-1:a>b?1:0
const failureReason=error=>{try{return String(error?.message??error).slice(0,256)}catch{return 'Owner callback failed'}}
// Seeded Fisher-Yates, independent of insertion order and gameplay RNG.
function shuffled(ids,seed,cycle){
 const a=[...ids].sort(order)
 let x=(seed^Math.imul(cycle>>>0,0x9e3779b1)^Math.imul(Math.floor(cycle/4294967296)>>>0,0x85ebca6b))>>>0||0x6d2b79f5
 const random=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0}
 for(let i=a.length-1;i>0;i--){
  // Rejection avoids modulo bias without touching shared RNG.
  const n=i+1,limit=Math.floor(4294967296/n)*n
  let r;do{r=random()}while(r>=limit)
  const j=r%n;[a[i],a[j]]=[a[j],a[i]]
 }
 return a
}
export function createEnvironmentalScheduler({
 seed=0,budget=10,intervalTicks=6,residentLimit=1024,
 maxDelayTicks=2*Math.ceil(residentLimit/budget)*intervalTicks,
 catchUpTicks=3600,readTick,advance,checkpoint=null
}={}){
 require(count(seed,0,0xffffffff)&&count(budget,1,maxRoster)&&count(intervalTicks,1,36000)&&
  count(residentLimit,1,maxRoster)&&tick(maxDelayTicks)&&
  2*Math.ceil(residentLimit/budget)*intervalTicks<=maxDelayTicks&&
  count(catchUpTicks,intervalTicks,Number.MAX_SAFE_INTEGER-1)&&
  typeof readTick==='function'&&typeof advance==='function','configuration/delay bound')
 const configuration={seed,budget,intervalTicks,residentLimit,maxDelayTicks,catchUpTicks}
 let epoch=-1,cycle=0,pending=[],head=0,restoring=false,busy=false
 const failed=new Set()
 if(checkpoint!==null){
  require(checkpoint&&Object.getPrototypeOf(checkpoint)===Object.prototype&&
   Object.keys(checkpoint).sort().join(',')==='configuration,cycle,epoch,failed,pending,version'&&checkpoint.version===1&&
   checkpoint.configuration&&Object.keys(checkpoint.configuration).length===Object.keys(configuration).length&&
   Object.entries(configuration).every(([k,v])=>checkpoint.configuration[k]===v)&&
   count(checkpoint.epoch,-1,Math.floor((Number.MAX_SAFE_INTEGER-1)/intervalTicks))&&
   tick(checkpoint.cycle)&&Array.isArray(checkpoint.pending)&&checkpoint.pending.length<=residentLimit&&
   checkpoint.pending.every(identity)&&new Set(checkpoint.pending).size===checkpoint.pending.length&&
   Array.isArray(checkpoint.failed)&&checkpoint.failed.length<=residentLimit&&checkpoint.failed.every(identity)&&
   new Set(checkpoint.failed).size===checkpoint.failed.length&&
   new Set([...checkpoint.pending,...checkpoint.failed]).size===checkpoint.pending.length+checkpoint.failed.length&&
   checkpoint.pending.length+checkpoint.failed.length<=residentLimit&&
   (checkpoint.cycle!==0||checkpoint.pending.length===0&&checkpoint.failed.length===0)&&(checkpoint.epoch!==-1||checkpoint.cycle===0)&&
   checkpoint.cycle<=checkpoint.epoch+1,'checkpoint')
  epoch=checkpoint.epoch;cycle=checkpoint.cycle;pending=checkpoint.pending.slice();for(const id of checkpoint.failed)failed.add(id);restoring=true
 }
 const residents=new Map(),chunks=new Map()
 function replaceChunk(chunk,items){
  require(!busy,'chunk registration reentry')
  busy=true
  try{
   require(identity(chunk)&&Array.isArray(items)&&items.length<=residentLimit,'chunk registration')
   const old=chunks.get(chunk)??new Set(),next=new Map()
   // All user-supplied getters/readTick execute under the same gate. No
   // reentrant registration, step or checkpoint may observe a half-stage.
   for(const item of items.slice()){
    const id=item?.id
    require(identity(id)&&Object.hasOwn(item,'value')&&!next.has(id)&&
     (!residents.has(id)||old.has(id)),'resident identity')
    const value=item.value
    require(tick(readTick(value)),'resident clock')
    next.set(id,{id,chunk,value})
   }
   require(residents.size-old.size+next.size<=residentLimit,'resident quota/delay bound')
   const removed=new Set([...old].filter(id=>!next.has(id)))
   if(removed.size){
    for(const id of removed){residents.delete(id);failed.delete(id)}
    pending=pending.slice(head).filter(id=>!removed.has(id));head=0
   }
   for(const [id,item] of next)residents.set(id,item)
   if(next.size)chunks.set(chunk,new Set(next.keys()));else chunks.delete(chunk)
  }finally{busy=false}
 }
 const removeChunk=chunk=>replaceChunk(chunk,[])
 function resume(id){
  require(!busy&&identity(id)&&residents.has(id)&&failed.has(id),'resume quarantined owner')
  busy=true
  try{
   const t=readTick(residents.get(id).value)
   require(tick(t),'repaired owner clock')
   failed.delete(id)
  }finally{busy=false}
 }
 function step(now){
  require(!busy&&tick(now),'clock/reentry')
  const nextEpoch=Math.floor(now/intervalTicks)
  require(nextEpoch>=epoch,'clock reversed')
  if(nextEpoch===epoch)return {status:'duplicate',epoch,cycle,visited:0,advanced:0,ids:[],failures:[],quarantined:failed.size}
  const skipped=Math.max(0,nextEpoch-epoch-1)
  epoch=nextEpoch
  // A reload restores the prior pending order only for owners which really
  // registered. Absent chunks are never implicitly mounted or evaluated.
  if(restoring){pending=pending.slice(head).filter(id=>residents.has(id));head=0;for(const id of failed)if(!residents.has(id))failed.delete(id);restoring=false}
  if(head===pending.length&&residents.size>failed.size){require(cycle<Number.MAX_SAFE_INTEGER-1,'cycle overflow');pending=shuffled([...residents.keys()].filter(id=>!failed.has(id)),seed,++cycle);head=0}
  const batch=[],failures=[],end=Math.min(head+budget,pending.length),toTick=epoch*intervalTicks
  let advanced=0
  busy=true
  try{
   while(head<end){
    const id=pending[head++];batch.push(id)
    const owner=residents.get(id);require(owner,'nonresident batch')
    try{
     const fromTick=readTick(owner.value)
     require(tick(fromTick)&&fromTick<=now,'owner clock')
     const target=Math.min(toTick,fromTick+catchUpTicks)
     if(target<=fromTick)continue
     const result=advance(owner.value,Object.freeze({id,chunk:owner.chunk,cycle,epoch,fromTick,toTick:target,
      elapsedTicks:target-fromTick,elapsedSinceOwnerTick:toTick-fromTick,remainingTicks:toTick-target}))
     require(result?.then===undefined,'asynchronous callback')
     const after=readTick(owner.value)
     // A subscriber can quantize to its own slower cadence, but may not
     // invent future work, regress or claim unprocessed elapsed time.
     require(tick(after)&&after>=fromTick&&after<=target,'callback clock')
     if(after>fromTick)advanced++
    }catch(error){
     // One owner's rejection must not starve its neighbours or repeat a
     // potentially consumed effect. It stays suspended until explicit
     // repair/resume; a restored checkpoint preserves that suspension.
     failed.add(id)
     failures.push({id,chunk:owner.chunk,reason:failureReason(error)})
    }

   }
  }finally{busy=false;if(head===pending.length){pending=[];head=0}}
  return {status:'processed',epoch,cycle,visited:batch.length,advanced,ids:batch,failures,quarantined:failed.size,skipped,resident:residents.size,remaining:pending.length-head}
 }
 function snapshot(){
  require(!busy,'checkpoint during callback')
  return {version:1,configuration:{...configuration},epoch,cycle,pending:pending.slice(head),failed:[...failed].sort(order)}
 }
 return Object.freeze({replaceChunk,removeChunk,resume,step,checkpoint:snapshot,
  get resident(){return residents.size},get chunkCount(){return chunks.size},
  get cycle(){return cycle},get pending(){return pending.length-head},get maxDelayTicks(){return maxDelayTicks}})
}
