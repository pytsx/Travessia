// One portable vessel and one measured external river ledger for all
// locally surveyed closed basins. A local import/export is a paired
// boundary transfer, never another source of water.
import {wadingPace} from '@travessia/engine'
import {validateSurfaceBasinLedger,surfaceBasinLimits} from '@travessia/engine/surface-basin'
import {riverWetAt,riverSurfaceAt} from './land.js'
import {createBasinRuntime,basinRequire as req} from './conserved-basin-runtime.js'
import {createBedWaterPort,bedWaterId,bedWaterCapacity} from './conserved-basin-soil.js'
import {basinDomainLimits as limits,decodeBasinDomain,containsBasinPoint,basinDomainsOverlap,discoverBasinDomain,basinDomainResident} from './conserved-basin-domain.js'

const CAPACITY=.001,EPS=1e-9,SOURCE='veredas-native-water-network-v1',LOCAL='veredas-native-basin-boundary-v1'
const finite=Number.isFinite,int=n=>Number.isSafeInteger(n)&&n>=0,near=(a,b)=>Math.abs(a-b)<=Math.max(EPS,Math.abs(b)*1e-8)
const ordered=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
const idFor=i=>'water-network-'+i
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const sum=a=>a.reduce((s,x)=>s+x,0)
const shape=(s,keys)=>s&&typeof s==='object'&&!Array.isArray(s)&&same(Object.keys(s).sort(),keys.slice().sort())
const soilFor=(game,domain)=>createBedWaterPort(game,{bounds:domain.bounds,halfOpen:true})
function checkpointBalance(s){
 const out={freeM3:sum(s.volumes),soilM3:0,infiltratedM3:0,evaporatedM3:0,drainedM3:0,uptakeM3:0,surfaceEvaporatedM3:s.surfaceEvaporatedM3,importedM3:s.poured,exportedM3:s.exportedM3}
 for(const [,capacity,stored,infiltrated,evaporated,drained,uptake] of s.soil){
  out.soilM3+=stored;out.infiltratedM3+=infiltrated;out.evaporatedM3+=evaporated;out.drainedM3+=drained;out.uptakeM3+=uptake
 }
 out.localAccountedM3=out.freeM3+out.soilM3+out.evaporatedM3+out.drainedM3+out.uptakeM3+out.surfaceEvaporatedM3
 return out
}
function decodeRecord(game,s){
 const w=game.world,here=w.data.tick,revision=w.pages.revision
 req(shape(s,['version','source','seed','recipe','cargoM3','operations','basins','cursor','serviceTick'])&&
   s.version===1&&s.source===SOURCE&&s.seed===w.data.seed&&s.recipe===w.data.recipe&&
   finite(s.cargoM3)&&s.cargoM3>=0&&s.cargoM3<=CAPACITY+EPS&&Array.isArray(s.operations)&&s.operations.length>0&&s.operations.length<=limits.maxReceipts&&
   Array.isArray(s.basins)&&s.basins.length<=limits.count&&(s.cursor===null||typeof s.cursor==='string')&&
   (s.serviceTick===-1||int(s.serviceTick)&&s.serviceTick<=here),'save da rede')
 const domains=new Map(),byBed=new Map(w.data.beds.map(b=>[bedWaterId(b),b]))
 for(const row of s.basins){
  req(Array.isArray(row)&&row.length===3,'registro da bacia')
  const [id,bounds,water]=row,domain=decodeBasinDomain(id)
  req(domain&&same(domain.bounds,bounds)&&!domains.has(id)&&![...domains.values()].some(q=>basinDomainsOverlap(q.domain.bounds,bounds)),'identidade/limites da bacia')
  req(water?.version===4&&water.poured>0&&int(water.tick)&&water.tick<=here&&int(water.revision)&&water.revision<=revision&&typeof water.bedKey==='string'&&water.bedKey.length<=2000000,'registro local')
  let keyBounds;try{keyBounds=JSON.parse(water.bedKey)[0]}catch{}
  req(same(keyBounds,bounds),'geometria local salva')
  validateSurfaceBasinLedger(water,{soilEnabled:true,boundaryEnabled:true})
  const soil=soilFor(game,domain)
  req(soil.validate(water.soil),'solo local incompatível')
  domains.set(id,{domain,soil,water,receipts:[]})
 }
 req(s.cursor===null||domains.has(s.cursor),'cursor da rede')
 let cargo=0,sourceM3=0,lastTick=0,lastRevision=0
 for(let i=0;i<s.operations.length;i++){
  const op=s.operations[i],kind=op?.[1]
  req(Array.isArray(op)&&['source','collect','deposit','irrigate'].includes(kind)&&op.length===(kind==='source'?7:kind==='irrigate'?11:10)&&op[0]===idFor(i+1)&&finite(op[2])&&op[2]>=EPS&&op[2]<=CAPACITY+EPS&&int(op[3])&&op[3]>=lastTick&&op[3]<=here&&int(op[4])&&op[4]>=lastRevision&&op[4]<=revision&&[op[5],op[6]].every(finite)&&Math.max(Math.abs(op[5]),Math.abs(op[6]))<=50005,'recibo global')
  const [id,,amount,tick,rev,x,z,domainId,localTick,localRev,receiver]=op
  lastTick=tick;lastRevision=rev
  if(kind==='source'){
   req(riverSurfaceAt(w.land,x,z)!==null,'fronteira do rio no recibo')
   sourceM3+=amount;cargo+=amount
  }else{
   const entry=domains.get(domainId)
   req(entry&&containsBasinPoint(entry.domain.bounds,x,z)&&int(localTick)&&localTick<=tick&&int(localRev)&&localRev<=rev,'recibo local no global')
   if(kind==='irrigate'){
    const b=byBed.get(receiver)
    req(b&&b.x===x&&b.z===z&&bedWaterCapacity(b)>0,'receptor físico do recibo')
   }
   entry.receipts.push([id,kind,amount,localTick,localRev,x,z,...(kind==='irrigate'?[receiver]:[])])
   cargo+=kind==='collect'?amount:-amount
  }
  req(cargo>=-EPS&&cargo<=CAPACITY+EPS,'custódia global')
 }
 req(near(cargo,s.cargoM3),'saldo do recipiente global')
 let local=0
 for(const {water,receipts} of domains.values()){
  req(same(water.boundaryReceipts,receipts)&&receipts.length>0,'pareamento exato dos recibos locais')
  local+=checkpointBalance(water).localAccountedM3
 }
 req(near(local+s.cargoM3,sourceM3),'conservação global salva')
 return {domains,cargo:s.cargoM3,sourceM3,operations:structuredClone(s.operations),cursor:s.cursor,serviceTick:s.serviceTick}
}
export function createWaterNetworkPilot(game,record=null){
 const w=game.world,player=w.player
 const restored=record===null?null:decodeRecord(game,record),entries=new Map()
 let cargo=restored?.cargo??0,sourceM3=restored?.sourceM3??0,operations=restored?.operations??[],cursor=restored?.cursor??null,serviceTick=restored?.serviceTick??-1
 let service={tick:serviceTick,visited:[],steps:0,budget:limits.stepsPerTick}
 const orderedEntries=()=>[...entries.values()].sort(ordered)
 function entryFor(domain,{soil=soilFor(game,domain),water=null,initialBed=null}={}){
  const runtime=createBasinRuntime(w,water?{version:1,source:LOCAL,water}:null,{
   source:LOCAL,capacity:0,protectBoundary:true,soilEnabled:true,boundaryEnabled:true,bounds:domain.bounds,initialBed,
   soilReceivers:tick=>soil.receivers(tick),surfaceEvaporation:tick=>soil.surfaceEvaporation(tick),
   validateRecord:s=>s.water.version===4&&soil.validate(s.water.soil)
  })
  return {id:domain.id,bounds:domain.bounds,soil,runtime}
 }
 if(restored)for(const {domain,soil,water} of restored.domains.values())entries.set(domain.id,entryFor(domain,{soil,water}))
 const restingBalances=new WeakMap()
 function localBalance(entry){
  const runtime=entry.runtime
  if(runtime.basin)return runtime.basin.accounting
  const water=runtime.snapshot()?.water
  if(!water)return null
  if(!restingBalances.has(water))restingBalances.set(water,checkpointBalance(water))
  return restingBalances.get(water)
 }
 function balance(){
  const totals={freeM3:0,retainedM3:0,evaporatedM3:0,drainedM3:0,uptakeM3:0,infiltratedM3:0,importedM3:0,exportedM3:0,sourceM3,cargoM3:cargo,basinCount:entries.size,activeCount:0,totalM3:cargo}
  for(const entry of entries.values()){
   if(!entry.runtime.paused)totals.activeCount++
   const s=localBalance(entry);if(!s)continue
   totals.freeM3+=s.freeM3;totals.retainedM3+=s.soilM3;totals.evaporatedM3+=s.evaporatedM3+s.surfaceEvaporatedM3;totals.drainedM3+=s.drainedM3;totals.uptakeM3+=s.uptakeM3
   totals.infiltratedM3+=s.infiltratedM3;totals.importedM3+=s.importedM3;totals.exportedM3+=s.exportedM3;totals.totalM3+=s.localAccountedM3
  }
  return totals
 }
 function assertGlobal(){
  const s=balance()
  req(near(s.totalM3,sourceM3)&&near(sourceM3-cargo,s.importedM3-s.exportedM3)&&cargo>=-EPS&&cargo<=CAPACITY+EPS,'conservação global')
  return s
 }
 function snapshot(){
  if(!operations.length)return null
  assertGlobal()
  return {version:1,source:SOURCE,seed:w.data.seed,recipe:w.data.recipe,cargoM3:cargo,operations:structuredClone(operations),
   basins:orderedEntries().map(e=>[e.id,[...e.bounds],structuredClone(e.runtime.snapshot().water)]),cursor,serviceTick}
 }
 const find=(x,z)=>orderedEntries().find(e=>containsBasinPoint(e.bounds,x,z))??null
 function nearestBed(x,z){
  return game.residentBeds().map(b=>({b,d:Math.hypot(b.x-x,b.z-z)})).filter(q=>q.d<.60).sort((a,b)=>a.d-b.d)[0]?.b??null
 }
 function begin(){
  req(operations.length<limits.maxReceipts,'limite de operações da rede')
  const oldCargo=cargo,oldSource=sourceM3,oldLength=operations.length,oldCursor=cursor
  const oldEntries=new Map(entries)
  w.onRollback(()=>{cargo=oldCargo;sourceM3=oldSource;operations.length=oldLength;cursor=oldCursor;entries.clear();for(const [id,e] of oldEntries)entries.set(id,e)})
  return idFor(oldLength+1)
 }
 const resultReceipt=(id,kind,amount,extra={})=>({status:'committed',id,kind,amountM3:amount,cargoM3:cargo,totalM3:assertGlobal().totalM3,...extra})
 function externalSource(x,z){
  const point=game.target(x,z)
  req(riverWetAt(w.land,x,z,point.y,game.weather().state),'Aproxime-se da água do rio')
  const amount=Math.max(0,CAPACITY-cargo);req(amount>=EPS,'Sem capacidade disponível')
  const id=begin()
  cargo+=amount;sourceM3+=amount
  operations.push([id,'source',amount,w.data.tick,w.pages.revision,x,z])
  return resultReceipt(id,'source',amount,{external:true})
 }
 function destination(x,z,purpose){
  const existing=find(x,z)
  if(existing)return {entry:existing,created:false}
  req(entries.size<limits.count,'limite de bacias da rede')
  const domain=discoverBasinDomain(w,x,z,{purpose,existing:orderedEntries()})
  return {entry:entryFor(domain,{initialBed:domain.bed}),created:true}
 }
 function localTransfer(entry,created,kind,x,z,receiver=null){
  const possible=kind==='collect'?CAPACITY-cargo:cargo
  req(possible>=EPS,kind==='collect'?'Sem capacidade disponível':'Recipiente vazio')
  const id=begin()
  const local=entry.runtime.moveBoundary({id,kind,x,z,volumeM3:possible,...(receiver?{receiver}:{})})
  req(local.status==='committed'&&local.amountM3>0&&local.amountM3<=possible+EPS,'intercâmbio local')
  if(created){req(!entries.has(entry.id),'domínio duplicado');entries.set(entry.id,entry)}
  if(kind==='collect')cargo+=local.amountM3;else cargo-=local.amountM3
  if(Math.abs(cargo)<1e-15)cargo=0
  operations.push([id,kind,local.amountM3,w.data.tick,w.pages.revision,x,z,entry.id,local.tick,local.revision,...(kind==='irrigate'?[local.receiver]:[])])
  return resultReceipt(id,kind,local.amountM3,{basinId:entry.id,local,created})
 }
 function transfer(mode,x,z,targetBed=null){
  req(mode==='collect'||mode==='deposit','operação')
  req(finite(x)&&finite(z)&&player.grounded&&Math.abs(player.vy)<.01&&(player.moving??0)<.08,'Pare e apoie os pés')
  const ground=w.surface(x,z)
  req(ground,'Terreno indisponível')
  const river=riverWetAt(w.land,x,z,ground.y,game.weather().state)
  if(mode==='collect'){
   const e=find(x,z)
   if(e){
    req(e.runtime.acquireForAction(),'Bacia não residente; aproxime-se da bacia')
    const q=e.runtime.basin.sample(x,z)
    if(q?.depth>=.002){
     req(Math.abs(q.ground-ground.y)<=.025,'Superfície da bacia mudou')
     game.target(x,z,q.depth+.04)
     return localTransfer(e,false,'collect',x,z)
    }
   }
   req(river,'Não há água neste ponto')
   return externalSource(x,z)
  }
  req(cargo>=EPS,'Recipiente vazio')
  req(!river,'Deposite fora do rio')
  const b=nearestBed(x,z)
  if(targetBed)req(b===targetBed,'Canteiro mudou')
  if(b){
   game.target(x,z);game.target(b.x,b.z)
   const {entry,created}=destination(b.x,b.z,'irrigate'),receiver=entry.soil.receiver(b)
   req(receiver,'Canteiro sem apoio seco')
   return localTransfer(entry,created,'irrigate',b.x,b.z,receiver)
  }
  const {entry,created}=destination(x,z,'deposit')
  req(entry.runtime.acquireForAction(),'Bacia não residente')
  const q=entry.runtime.basin.sample(x,z)
  req(q&&Math.abs(q.ground-ground.y)<=.025,'Superfície da bacia mudou')
  req(q.ground<entry.runtime.rim,'Escave uma depressão abaixo da borda')
  game.clear(game.target(x,z,Math.max(.16,q.depth+.04)),.08)
  return localTransfer(entry,created,'deposit',x,z)
 }
 // Safe bounded round robin over actual resident domains; no raster of
 // unsurveyed procedural world water, no work per hidden entity.
 function tick(){
  if(serviceTick===w.data.tick)return service
  req(serviceTick<w.data.tick,'relógio da rede')
  serviceTick=w.data.tick
  const all=orderedEntries(),due=all.filter(e=>e.runtime.due())
  const after=all.findIndex(e=>e.id===cursor)
  const rotated=[...all.slice(after+1),...all.slice(0,after+1)]
  const wanted=new Set(due.map(e=>e.id)),visited=[]
  let steps=0
  for(const e of rotated){
   if(visited.length>=limits.stepsPerTick)break
   if(!wanted.has(e.id))continue
   visited.push(e.id);if(e.runtime.tick())steps++
   cursor=e.id
  }
  service={tick:serviceTick,visited,steps,budget:limits.stepsPerTick}
  if(visited.length)assertGlobal()
  return structuredClone(service)
 }
 function edited(tx){for(const e of entries.values())e.runtime.edited(tx)}
 function hydrationAt(b,tick,mode='growth'){
  if(tick!==Math.floor(w.data.tick/60)*60)return 0
  const e=find(b.x,b.z)
  if(!e||mode!=='presentation'&&(e.runtime.paused||!e.runtime.basin||e.runtime.basin.tick<tick-11))return 0
  const capacity=bedWaterCapacity(b)
  return capacity>0?e.runtime.soilAt(bedWaterId(b))/capacity:0
 }
 function cultivatedBeds(){
  return game.residentBeds().filter(b=>{
   const e=find(b.x,b.z)
   return e&&!e.runtime.paused&&e.runtime.soilAt(bedWaterId(b))>0
  })
 }
 // Optional walking in this explicit research preview only. The actor's
 // absolute feet are the native voxel KCC reference, not the bed's depth,
 // and support is the same absolute height (never add it again). A parked
 // or unknown column must not acquire terrain or infer submerged space.
 function movementPace({jump=false}={}){
  const {x,y,z,vy,grounded}=player
  if(jump||grounded!==true||![x,y,z,vy].every(finite)||vy>0)return 1
  const solidTolerance=.025 // same native bed agreement as domain discovery
  for(const e of entries.values()){
   if(!containsBasinPoint(e.bounds,x,z))continue
   if(e.runtime.paused||!e.runtime.basin?.hasSurfaceWater||!basinDomainResident(w,e.bounds))return 1
   const q=e.runtime.basin.sample(x,z)
   if(!q||!(q.depth>0)||![q.ground,q.surface].every(finite)||y<q.ground-solidTolerance)return 1
   return wadingPace(Math.max(0,q.surface-y))
  }
  if(riverSurfaceAt(w.land,x,z)===null)return 1
  const sky=game.weather().state,surface=riverSurfaceAt(w.land,x,z,sky)
  if(!finite(surface)||y>=surface)return 1
  // Native river height alone is not an occupied water column. A cave or
  // enclosed space below the surveyed surface cannot be called wet.
  const ground=w.surface(x,z)
  if(!ground||!finite(ground.y)||ground.y>=surface||y<ground.y-solidTolerance)return 1
  return wadingPace(surface-y)
 }
 const renderBasins=()=>orderedEntries().filter(e=>!e.runtime.paused&&e.runtime.basin?.hasSurfaceWater).map(e=>({id:e.id,basin:e.runtime.basin}))
 // Map presentation may read only currently resident free-water domains.
 // A subpixel reservoir needs a point witness on its actual wet polygon,
 // not a fabricated whole tile or the centre of its surveyed domain.
 const mapWitnesses=new WeakMap();let mapBuffers
 function mapBasins(){
  return orderedEntries().filter(e=>!e.runtime.paused&&e.runtime.basin?.hasSurfaceWater&&basinDomainResident(w,e.bounds)).map(e=>{
   const basin=e.runtime.basin,generation=basin.generation
   let cached=mapWitnesses.get(basin)
   if(cached?.generation!==generation){
    mapBuffers??={position:new Float32Array(surfaceBasinLimits.vertices*3),depth:new Float32Array(surfaceBasinLimits.vertices)}
    const {position,depth}=mapBuffers,mesh=basin.surfaceInto(position,depth)
    let point=null
    for(let i=0;i<mesh.count;i+=3){
     const x=(position[3*i]+position[3*i+3]+position[3*i+6])/3,z=(position[3*i+2]+position[3*i+5]+position[3*i+8])/3
     if(basin.sample(x,z)?.depth>0){point=Object.freeze({x,z});break}
    }
    cached={generation,point};mapWitnesses.set(basin,cached)
   }
   return {id:e.id,bounds:[...e.bounds],basin,point:cached.point}
  })
 }
 const receipt=()=>({water:snapshot(),stats:assertGlobal(),service:structuredClone(service),
  basins:orderedEntries().map(e=>({id:e.id,bounds:[...e.bounds],paused:e.runtime.paused,water:structuredClone(e.runtime.snapshot()?.water??null),stats:{...localBalance(e)}}))})
 assertGlobal()
 return Object.freeze({network:true,cultivation:true,transfer,tick,edited,hydrationAt,cultivatedBeds,balance,snapshot,receipt,renderBasins,mapBasins,movementPace,
  get cargoM3(){return cargo},get charged(){return operations.length>0},get paused(){return [...entries.values()].every(e=>e.runtime.paused)}})
}
