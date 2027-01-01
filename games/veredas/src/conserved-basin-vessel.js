// Playable opt-in preview. A real river footprint is an explicit external
// boundary inflow, not a claim that the authored river stores finite litres.
import {riverWetAt} from './land.js'
import {createBasinRuntime,basinRequire as req} from './conserved-basin-runtime.js'
import {createBedWaterPort,bedWaterId,bedWaterCapacity} from './conserved-basin-soil.js'
const CAPACITY=.001,SOURCE='veredas-native-river-inflow-v1'
const idFor=(kind,n)=>(kind==='source'?'river-inflow':kind==='collect'?'vessel-collect':kind==='irrigate'?'vessel-irrigate':'vessel-deposit')+'-'+n
export function createVesselPilot(game,record=null,{cultivation=false}={}){
 const w=game.world,player=w.player,soil=cultivation?createBedWaterPort(game):null
 const runtime=createBasinRuntime(w,record,{source:SOURCE,capacity:CAPACITY,protectBoundary:true,soilEnabled:cultivation,soilReceivers:tick=>soil?.receivers(tick)??[],surfaceEvaporation:tick=>soil?.surfaceEvaporation(tick),validateRecord:s=>{
  const v=s.water
  return (cultivation?v.version===3&&soil.validate(v.soil):v.version===2)&&v.cargoCapacityM3===CAPACITY&&Array.isArray(v.transfers)&&Array.isArray(v.receipts)&&
    v.transfers.every((row,i)=>Array.isArray(row)&&(['source','collect','deposit'].includes(row[1])||cultivation&&row[1]==='irrigate')&&row[0]===idFor(row[1],i+1))&&
    v.receipts.length===v.transfers.filter(row=>row[1]==='source').length&&v.receipts.every(row=>Array.isArray(row)&&row.length===2&&/^river-inflow-\d+$/.test(row[0])&&row[1]>0&&row[1]<=CAPACITY)
 }})
 // The only UI action path. Same native target and LOS contract as legacy
 // refill; the old three-charge flask and normalized crops are untouched.
 function transfer(mode,x,z,targetBed=null){
  req(mode==='collect'||mode==='deposit','operação')
  req(Number.isFinite(x)&&Number.isFinite(z)&&player.grounded&&Math.abs(player.vy)<.01&&(player.moving??0)<.08,'Pare e apoie os pés')
  req(runtime.acquire(),'Bacia não residente; transporte o recipiente de volta.')
  const point=runtime.basin.sample(x,z),ground=w.surface(x,z)
  req(ground,'Terreno indisponível')
  const river=riverWetAt(w.land,x,z,ground.y,game.weather().state)
  let kind=mode
  if(mode==='collect'){
   if(point?.depth>=.002){
    req(Math.abs(point.ground-ground.y)<=.025,'Superfície da bacia mudou')
    game.target(x,z,point.depth+.04)
   }else{
    req(river,'Não há água neste ponto')
    const sourcePoint=game.target(x,z) // same exact existing real river authority
    req(riverWetAt(w.land,x,z,sourcePoint.y,game.weather().state),'Aproxime-se da água do rio')
    kind='source'
   }
  }else{
   // The selected bed is native, not a second synthetic source. Its
   // available pore volume is derived from the existing climate moisture.
   const bed=soil?.nearest(x,z)
   if(targetBed)req(bed===targetBed,'Canteiro mudou')
   if(bed){
    const receiver=soil.receiver(bed)
    req(receiver&&!river,'Canteiro sem apoio seco')
    game.target(x,z);game.target(bed.x,bed.z)
    return runtime.moveCargo({id:idFor('irrigate',runtime.transferCount+1),kind:'irrigate',x,z,volumeM3:CAPACITY,receiver})
   }
   req(point&&!river&&Math.abs(point.ground-ground.y)<=.025,'Deposite somente dentro da bacia escavada')
   req(point.ground<runtime.rim,'Escave uma depressão abaixo da borda')
   const target=game.target(x,z,Math.max(.16,point.depth+.04))
   game.clear(target,.08) // no hidden crop, building or occupied receiver
  }
  return runtime.moveCargo({id:idFor(kind,runtime.transferCount+1),kind,x,z,volumeM3:CAPACITY})
 }
 function hydrationAt(b,tick,mode='growth'){
  if(!cultivation||tick!==Math.floor(w.data.tick/60)*60||mode!=='presentation'&&(runtime.paused||!runtime.basin||runtime.basin.tick<tick-5))return 0
  const cap=bedWaterCapacity(b)
  return cap>0?runtime.soilAt(bedWaterId(b))/cap:0
 }
 return Object.assign(runtime,{transfer,cultivation,hydrationAt,
  cultivatedBeds:()=>soil&&!runtime.paused?soil.liveBeds().filter(b=>runtime.basin.soilAt(bedWaterId(b))>0):[],
  balance:()=>{
   const s=runtime.basin?.stats
   if(s)return {freeM3:s.volumeM3,retainedM3:s.soilM3??0,evaporatedM3:(s.evaporatedM3??0)+(s.surfaceEvaporatedM3??0),drainedM3:s.drainedM3??0,uptakeM3:s.uptakeM3??0}
   const saved=runtime.snapshot()?.water
   if(!saved)return null
   const balance={freeM3:saved.volumes.reduce((a,b)=>a+b,0),retainedM3:0,evaporatedM3:saved.surfaceEvaporatedM3??0,drainedM3:0,uptakeM3:0}
   for(const row of saved.soil??[]){balance.retainedM3+=row[2];balance.evaporatedM3+=row[4];balance.drainedM3+=row[5];balance.uptakeM3+=row[6]}
   return balance
  }})
}
export const formatVesselVolume=n=>(Math.round(n*1e6)/1000).toLocaleString('pt-BR',{minimumFractionDigits:3,maximumFractionDigits:3})+' L'
