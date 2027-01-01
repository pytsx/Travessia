// Native bounded basin lifecycle shared by controlled research and the
// explicit playable vessel preview. No specific external source here.
import {createSurfaceWaterBed,createSurfaceBasin,triangleLevelAt,validateSurfaceBasinLedger} from '@travessia/engine/surface-basin'
import {basinDomainKeys,basinDomainResident,surveyBasinBed,basinSafeRim} from './conserved-basin-domain.js'
export const pilotBounds=Object.freeze([1,5,1,6])
export const basinRequire=(ok,message)=>{if(!ok)throw Error('Bacia de pesquisa: '+message)}
const fixedSolver=Object.freeze({stepTicks:6,conductance:.32,maxDepth:.62})
// A parked checkpoint is owned by the runtime. It must never alias the
// caller's save or expose mutable state through the resting balance cache.
function freezeCheckpoint(value,seen=new WeakSet()){
 if(value&&typeof value==='object'&&!seen.has(value)){seen.add(value);for(const item of Object.values(value))freezeCheckpoint(item,seen);Object.freeze(value)}
 return value
}
function validateStoredGeometry(water,bounds,protectBoundary){
 const req=basinRequire
 req(water.stepTicks===fixedSolver.stepTicks&&water.conductance===fixedSolver.conductance&&water.maxDepth===fixedSolver.maxDepth,'configuração física salva')
 req(typeof water.bedKey==='string'&&water.bedKey.length<=2000000,'identidade geométrica salva')
 let decoded
 try{decoded=JSON.parse(water.bedKey)}catch{}
 req(Array.isArray(decoded)&&decoded.length===2&&JSON.stringify(decoded[0])===JSON.stringify(bounds)&&Array.isArray(decoded[1])&&decoded[1].length===water.volumes.length,'contagem geométrica salva')
 const [x0,x1,z0,z1]=bounds,keys=decoded[1],cells=[]
 for(let i=0;i<keys.length;i++){
  const key=keys[i]
  req(typeof key==='string'&&(i===0||keys[i-1]<key),'chave de triângulo salva')
  let points
  try{points=key.split(';').map(p=>JSON.parse(p))}catch{}
  req(Array.isArray(points)&&points.length===3&&points.every(p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)&&p[0]>=x0-1e-6&&p[0]<=x1+1e-6&&p[2]>=z0-1e-6&&p[2]<=z1+1e-6),'coordenadas geométricas salvas')
  const [a,b,c]=points,area=Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))*.5
  req(area>1e-9&&points.map(p=>JSON.stringify(p)).sort().join(';')===key,'triângulo salvo inválido')
  const y=points.map(p=>p[1]).sort((a,b)=>a-b)
  cells.push({points,area,y,mean:(y[0]+y[1]+y[2])/3})
 }
 const rim=protectBoundary?basinSafeRim({bounds,cells}):Infinity
 for(let i=0;i<cells.length;i++)if(water.volumes[i]>1e-9){
  const c=cells[i],limit=Math.min(rim,c.y[0]+fixedSolver.maxDepth)
  req(triangleLevelAt(c,water.volumes[i])<=limit+1e-8,'capacidade geométrica salva')
 }
 // This is a bounded capacity/schema witness, NOT a reconstructed world.
 // Reacquisition still verifies native bed.key and its real geometry.
}
export function createBasinRuntime(world,record,{source,capacity=0,validateRecord,protectBoundary=false,soilEnabled=false,soilReceivers=()=>[],surfaceEvaporation=()=>undefined,boundaryEnabled=false,bounds=pilotBounds,initialBed=null}){
 const w=world,req=basinRequire
 if(!boundaryEnabled)req(w.data.seed===4172&&w.data.climatologyKey==='regional-v1','seed/clima')
 const domainKeys=boundaryEnabled?new Set(basinDomainKeys(bounds)):null
 const resident=()=>boundaryEnabled?basinDomainResident(w,bounds):[[1,1],[5,1],[1,6],[5,6]].every(([x,z])=>w.editable(x,z))
 let first=initialBed
 function bed(){
  if(boundaryEnabled){
   if(first&&first.revision===w.pages.revision&&JSON.stringify(first.bounds)===JSON.stringify(bounds)){const surveyed=first;first=null;return surveyed}
   first=null;return surveyBasinBed(w,bounds)
  }
  return createSurfaceWaterBed({bounds,revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)})
 }
 let basin=null,stored=null,paused=true,revision=-1,charged=!!record,rim=Infinity
 const safeLevel=bed=>protectBoundary?basinSafeRim(bed):Infinity
 if(record){
  req(record.version===1&&record.source===source&&record.water?.poured>0&&record.water.tick<=w.data.tick&&validateRecord(record)&&validateSurfaceBasinLedger(record.water,{cargoCapacityM3:capacity,soilEnabled,boundaryEnabled}),'save')
  validateStoredGeometry(record.water,bounds,protectBoundary)
  stored=freezeCheckpoint(structuredClone(record))
 }
 const snapshot=()=>basin?{version:1,source,water:basin.checkpoint()}:stored
 const open=(bed,checkpoint=null)=>createSurfaceBasin({bed,checkpoint,...fixedSolver,cargoCapacityM3:capacity,soilEnabled,boundaryEnabled})
 function park(){
  // Dynamic domains retain their exact checkpoint but release native
  // triangles/solver while the host region is not resident.
  if(boundaryEnabled&&basin){stored=freezeCheckpoint(snapshot());basin=null}
  paused=true
 }
 function acquire(){
  if(!resident()){park();return false}
  // A terrain edit elsewhere need not republish an identical local
  // native domain. A touching edit is handled synchronously by edited().
  if(!paused&&(boundaryEnabled||revision===w.pages.revision))return true
  const next=bed(),nextRim=safeLevel(next),candidate=snapshot(),s=candidate?.water?.poured?candidate:null
  if(s){
   req(s.water.bedKey===next.key&&s.water.revision<=next.revision&&s.water.volumes.length===next.cells.length,'geometria de retomada incompatível')
   req(s.water.volumes.every((v,i)=>v<=1e-9||triangleLevelAt(next.cells[i],v)<=nextRim+1e-8),'limite de escoamento')
   basin=open(next,{...s.water,revision:next.revision});basin.resume(w.data.tick,next)
  }else{basin=open(next);basin.resume(w.data.tick,next)}
  revision=next.revision;rim=nextRim;paused=false;return true
 }
 // Interactive admission can reacquire a previously paused domain.
 // Roll that clock/geometry adoption back as part of the same host
 // atomic write, not just the staged water exchange.
 function acquireForAction(){
  if(!boundaryEnabled)return acquire()
  const prior={basin,stored,paused,revision,charged,rim,first}
  w.onRollback(()=>{({basin,stored,paused,revision,charged,rim,first}=prior)})
  return acquire()
 }
 function edited(tx){
  const intersects=Array.from(tx.keys).some(k=>boundaryEnabled?domainKeys.has(k):k==='0,0'||k==='0,1')
  if(boundaryEnabled&&!intersects)return
  if(!charged){
   // The playable preview cannot persist an unsupported editable bed
   // before its first source and discover it only on the next frame.
   if(protectBoundary&&intersects){req(resident(),'terreno da bacia não residente');bed()}
   return
  }
  if(!resident()){
   req(!intersects,'terreno da bacia não residente')
   return
  }
  if(!basin||paused){req(!snapshot(),'retome a bacia antes de editar');return}
  const next=bed(),old=basin,prior=revision,oldRim=rim,nextRim=safeLevel(next),stage=old.stageRebase(next,{revision:prior,maxLevel:nextRim})
  w.onRollback(()=>{stage.rollback();revision=prior;rim=oldRim})
  stage.commit();revision=next.revision;rim=nextRim
 }
 function due(){
  if(!resident()){park();return false}
  return paused||!basin||w.data.tick-basin.tick>=6
 }
 function tick(){
  if(!acquire())return false
  if(w.data.tick-basin.tick>=6){
   const targetTick=basin.tick+6
   basin.step(targetTick,...(soilEnabled?[charged?soilReceivers(targetTick):[],charged?surfaceEvaporation(targetTick):undefined]:[]))
   return true
  }
  return false
 }
 function controlledSource(admit,store){
  req(acquire()&&!charged,'carga única')
  const surveyed=bed(),previous=basin.checkpoint()
  const result=admit(basin,surveyed)
  req(result.status==='committed','carga recusada')
  charged=true
  try{store?.()}catch(e){charged=false;basin=open(surveyed,previous);throw e}
  return result
 }
 // Called only within the host's existing world.atomic(callback, save).
 // A duplicate/denied stage is not accepted and cannot produce feedback.
 function moveTransfer(request,boundary){
  req(boundary===boundaryEnabled&&(boundary||capacity>0)&&(boundary?acquireForAction():acquire()),'bacia não residente')
  const stage=(boundary?basin.stageBoundary:basin.stageCargo)({...request,revision,atTick:basin.tick,maxLevel:rim})
  req(stage.status==='ready',({dry:'Não há água neste ponto',outside:'Fora da bacia de pesquisa',empty:'Recipiente vazio',capacity:'Sem capacidade disponível',duplicate:'Operação já registrada',saturated:'Solo já está totalmente irrigado',precision:'Volume inferior à medida mínima'})[stage.status]??stage.status)
  const prior=charged
  w.onRollback(()=>{stage.rollback();charged=prior})
  const result=stage.commit();charged=true;return result
 }
 const moveCargo=request=>moveTransfer(request,false)
 const moveBoundary=request=>moveTransfer(request,true)
 return {edited,tick,due,acquire,acquireForAction,...((typeof __TEST__==='undefined'||__TEST__)&&(typeof __WATER_PREVIEW__==='undefined'||!__WATER_PREVIEW__)?{controlledSource}:{}),moveCargo,...(boundaryEnabled?{moveBoundary,bounds,domainKeys}:{}),snapshot:()=>{const s=snapshot();return s?.water?.poured?s:null},
  soilAt:id=>basin?.soilAt?.(id)??stored?.water?.soil?.find(row=>row[0]===id)?.[2]??0,
  get charged(){return charged},get basin(){return basin},get paused(){return paused},
  get cargoM3(){return (basin?.cargoM3??stored?.water?.cargoM3)??0},get transferCount(){return (basin?.transferCount??stored?.water?.transfers?.length)??0},get rim(){return rim},
  receipt(){const s=snapshot();return {paused,revision,water:s?.water??null,stats:basin?.stats??null,
     samples:!boundaryEnabled&&!paused&&basin?[basin.sample(3,4.5),basin.sample(3.75,4.5),basin.sample(3,3.75)]:null}}
 }
}
