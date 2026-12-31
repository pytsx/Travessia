// Native bounded basin lifecycle shared by controlled research and the
// explicit playable vessel preview. No specific external source here.
import {createSurfaceWaterBed,createSurfaceBasin,triangleLevelAt,validateSurfaceBasinLedger} from '@travessia/engine/surface-basin'
export const pilotBounds=Object.freeze([1,5,1,6])
export const basinRequire=(ok,message)=>{if(!ok)throw Error('Bacia de pesquisa: '+message)}
export function createBasinRuntime(world,record,{source,capacity=0,validateRecord,protectBoundary=false,soilEnabled=false,soilReceivers=()=>[],surfaceEvaporation=()=>undefined}){
 const w=world,bounds=pilotBounds,req=basinRequire
 req(w.data.seed===4172&&w.data.climatologyKey==='regional-v1','seed/clima')
 const resident=()=>[[1,1],[5,1],[1,6],[5,6]].every(([x,z])=>w.editable(x,z))
 const bed=()=>createSurfaceWaterBed({bounds,revision:w.pages.revision,meshes:[...w.active.values()].filter(p=>!p.lod).map(p=>p.mesh)})
 let basin=null,stored=record,paused=true,revision=-1,charged=!!record,rim=Infinity
 const safeLevel=bed=>{if(!protectBoundary)return Infinity;const value=Math.min(...bed.cells.flatMap(c=>c.points.filter(p=>bounds.some((v,k)=>Math.abs(p[k<2?0:2]-v)<1e-6)).map(p=>p[1])))-.01;req(Number.isFinite(value),'limite de escoamento');return value}
 if(stored)req(stored.version===1&&stored.source===source&&stored.water?.poured>0&&stored.water.tick<=w.data.tick&&validateRecord(stored)&&validateSurfaceBasinLedger(stored.water,{cargoCapacityM3:capacity,soilEnabled}),'save')
 const snapshot=()=>basin?{version:1,source,water:basin.checkpoint()}:stored
 const open=(bed,checkpoint=null)=>createSurfaceBasin({bed,checkpoint,cargoCapacityM3:capacity,soilEnabled})
 function acquire(){
  if(!resident()){paused=true;return false}
  if(!paused&&revision===w.pages.revision)return true
  const next=bed(),nextRim=safeLevel(next),candidate=snapshot(),s=candidate?.water?.poured?candidate:null
  if(s){
   req(s.water.bedKey===next.key&&s.water.revision<=next.revision&&s.water.volumes.length===next.cells.length,'geometria de retomada incompatível')
   req(s.water.volumes.every((v,i)=>v<=1e-9||triangleLevelAt(next.cells[i],v)<=nextRim+1e-8),'limite de escoamento')
   basin=open(next,{...s.water,revision:next.revision});basin.resume(w.data.tick,next)
  }else{basin=open(next);basin.resume(w.data.tick,next)}
  revision=next.revision;rim=nextRim;paused=false;return true
 }
 function edited(tx){
  if(!charged){
   // The playable preview cannot persist an unsupported editable bed
   // before its first source and discover it only on the next frame.
   if(protectBoundary&&Array.from(tx.keys).some(k=>k==='0,0'||k==='0,1')){req(resident(),'terreno da bacia não residente');bed()}
   return
  }
  if(!resident()){
   req(!Array.from(tx.keys).some(k=>k==='0,0'||k==='0,1'),'terreno da bacia não residente')
   return
  }
  if(!basin||paused){req(!snapshot(),'retome a bacia antes de editar');return}
  const next=bed(),old=basin,prior=revision,oldRim=rim,nextRim=safeLevel(next),stage=old.stageRebase(next,{revision:prior,maxLevel:nextRim})
  w.onRollback(()=>{stage.rollback();revision=prior;rim=oldRim})
  stage.commit();revision=next.revision;rim=nextRim
 }
 function tick(){
  if(!acquire())return
  if(w.data.tick-basin.tick>=6)basin.step(basin.tick+6,...(soilEnabled?[charged?soilReceivers():[],charged?surfaceEvaporation():undefined]:[]))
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
 function moveCargo(request){
  req(capacity>0&&acquire(),'bacia não residente')
  const stage=basin.stageCargo({...request,revision,atTick:basin.tick,maxLevel:rim})
  req(stage.status==='ready',({dry:'Não há água neste ponto',outside:'Fora da bacia de pesquisa',empty:'Recipiente vazio',capacity:'Sem capacidade disponível',duplicate:'Operação já registrada',saturated:'Solo já está totalmente irrigado'})[stage.status]??stage.status)
  const prior=charged
  w.onRollback(()=>{stage.rollback();charged=prior})
  const result=stage.commit();charged=true;return result
 }
 return {edited,tick,acquire,...((typeof __TEST__==='undefined'||__TEST__)&&(typeof __WATER_PREVIEW__==='undefined'||!__WATER_PREVIEW__)?{controlledSource}:{}),moveCargo,snapshot:()=>{const s=snapshot();return s?.water?.poured?s:null},
  soilAt:id=>basin?.soilAt?.(id)??stored?.water?.soil?.find(row=>row[0]===id)?.[2]??0,
  get charged(){return charged},get basin(){return basin},get paused(){return paused},
  get cargoM3(){return (basin?.cargoM3??stored?.water?.cargoM3)??0},get transferCount(){return (basin?.transferCount??stored?.water?.transfers?.length)??0},get rim(){return rim},
  receipt(){const s=snapshot();return {paused,revision,water:s?.water??null,stats:basin?.stats??null,
     samples:!paused&&basin?[basin.sample(3,4.5),basin.sample(3.75,4.5),basin.sample(3,3.75)]:null}}
 }
}
