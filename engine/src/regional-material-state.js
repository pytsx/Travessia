// Optional regional material state. The meteorological field remains the
// weather authority; these cells retain only soil moisture and its clock.
import {fixedStep} from './core.js'
import {data,fields,integer} from './attributes/contract.js'
import {stimulusLimits} from './physical-stimuli.js'

export const regionalMaterialLimits=Object.freeze({
 cellM:10, intervalTicks:15, resident:1024, retained:2048, footprints:8,
 coordinateM:stimulusLimits.coordinateM,tick:stimulusLimits.tick,
})
const L=regionalMaterialLimits, maxCell=L.coordinateM/L.cellM
const range=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max
const validIndex=x=>integer(x,-maxCell,maxCell-1)
const validTick=x=>integer(x,0,L.tick)
const quarterTick=x=>validTick(x)&&x%L.intervalTicks===0
const check=(ok,why)=>{if(!ok)throw RangeError('Invalid regional material state: '+why)}
const clamp=x=>Math.max(0,Math.min(1,x))
const cellKey=(ix,iz)=>ix+','+iz
const order=(a,b)=>a.ix-b.ix||a.iz-b.iz
const center=(ix,iz)=>({ix,iz,key:cellKey(ix,iz),x:(ix+.5)*L.cellM,z:(iz+.5)*L.cellM})

export function regionalMaterialCell(x,z){
 check(range(x,-L.coordinateM,L.coordinateM)&&x<L.coordinateM&&
       range(z,-L.coordinateM,L.coordinateM)&&z<L.coordinateM,'coordinate')
 return Object.freeze(center(Math.floor(x/L.cellM),Math.floor(z/L.cellM)))
}
// Footprints are half-open global metres. The host submits the union of
// actual active world bounds once, never camera/player radius or query order.
function footprintCells(input,limit){
 const boxes=data(input,128)
 check(Array.isArray(boxes)&&boxes.length<=L.footprints,'footprints')
 const cells=new Map()
 for(const b of boxes){
  fields(b,'footprint',['minX','maxX','minZ','maxZ'])
  check([b.minX,b.maxX,b.minZ,b.maxZ].every(v=>range(v,-L.coordinateM,L.coordinateM))&&b.maxX>b.minX&&b.maxZ>b.minZ,'footprint bounds')
  const ax=Math.floor(b.minX/L.cellM),bx=Math.ceil(b.maxX/L.cellM)-1,az=Math.floor(b.minZ/L.cellM),bz=Math.ceil(b.maxZ/L.cellM)-1
  check(validIndex(ax)&&validIndex(bx)&&validIndex(az)&&validIndex(bz)&&(bx-ax+1)*(bz-az+1)<=limit,'resident quota')
  for(let ix=ax;ix<=bx;ix++)for(let iz=az;iz<=bz;iz++){
   const key=cellKey(ix,iz);if(!cells.has(key))cells.set(key,center(ix,iz))
   check(cells.size<=limit,'resident quota')
  }
 }
 return [...cells.values()].sort(order)
}
function climateTick(time){
 check(range(time,0,L.tick*fixedStep),'weather clock')
 const tick=Math.round(time/fixedStep);check(validTick(tick),'weather tick')
 return tick
}
// A rounded fixed tick is an address, not proof of the same observation.
// Allow only floating roundoff from equivalent elapsed-time arithmetic.
const sameWeatherTime=(a,b)=>a===b||Math.abs(a-b)<=4*Number.EPSILON*Math.max(1,Math.abs(a),Math.abs(b))
// Existing spatialClimate facade: sampleAt is local-grid input, but the
// generated weather is global. Use its authoritative clock/envelope for all
// aligned, already updated grids. Nearest covering origin with stable tie
// break; unlike clamping outside a grid, this cannot invent edge weather.
// Neighbors may be a second facade, or {field,fieldTime} supplied by the
// bridge host after it updates that existing meteorology grid.
export function regionalClimateSource(climate,neighbors=[]){
 check(typeof climate?.sampleAt==='function'&&climate.state?.spatial===true&&Array.isArray(neighbors)&&neighbors.length<L.footprints,'spatial climate facade')
 const byOrigin=new Map()
 for(const owner of [climate,...neighbors]){
  const f=owner?.field,reference=climate.field
  check(typeof f?.sample==='function'&&Number.isFinite(f.cell)&&f.cell>0&&f.cell===reference?.cell&&
    (f.originX+f.min-reference.originX-reference.min)%f.cell===0&&(f.originZ+f.min-reference.originZ-reference.min)%f.cell===0&&f.interval===L.intervalTicks*fixedStep&&
    [f.originX,f.originZ].every(v=>range(v,-L.coordinateM,L.coordinateM)&&v%L.cellM===0)&&
    Number.isFinite(f.min)&&Number.isFinite(f.max)&&f.min<f.max,'aligned weather field')
  const key=cellKey(f.originX,f.originZ),old=byOrigin.get(key)
  check(!old||old.owner===owner&&old.field===f,'ambiguous weather origin')
  if(!old)byOrigin.set(key,{owner,field:f})
 }
 const aligned=[...byOrigin.values()].sort((a,b)=>a.field.originX-b.field.originX||a.field.originZ-b.field.originZ)
 // Native meteorology exposes its actual sampled time independently of
 // the facade. A streaming owner must never label older field bytes with
 // the facade's new tick. Existing adapters with no backing clock retain
 // their explicit owner-time contract.
 function observationTime(owner,field){
  const time=owner.fieldTime
  if('fieldTime' in field)check(field.fieldTime===time,'weather backing clock')
  return time
 }
 return Object.freeze({
  get tick(){return climateTick(observationTime(climate,climate.field))},
  sampleAt(x,z,out={}){
   regionalMaterialCell(x,z)
   const time=observationTime(climate,climate.field),tick=climateTick(time)
   let chosen,score=Infinity
   for(const source of aligned){
    const f=source.field,lx=x-f.originX,lz=z-f.originZ
    if(lx<f.min||lx>f.max||lz<f.min||lz>f.max)continue
    const d=lx*lx+lz*lz
    if(d<score){chosen=source;score=d}
   }
   check(chosen,'weather coverage/clock')
   const f=chosen.field,selectedTime=observationTime(chosen.owner,f)
   check(climateTick(selectedTime)===tick&&sameWeatherTime(selectedTime,time),'weather coverage/clock')
   const result=typeof chosen.owner.sampleAt=='function'?chosen.owner.sampleAt(x-f.originX,z-f.originZ,out,f):climate.sampleAt(x-f.originX,z-f.originZ,out,f)
   check(observationTime(climate,climate.field)===time&&observationTime(chosen.owner,f)===selectedTime,'weather changed during sample')
   return result
  },
 })
}
// Normalized moisture (not fluid mass). Existing climate temperature is a
// dimensionless drying modifier, not Kelvin or an absolute temperature.
export function relaxMaterialMoisture(moisture,local,seconds){
 check(range(moisture,0,1)&&range(seconds,0,L.tick*fixedStep)&&
   range(local?.rain,0,1)&&range(local?.humidity,0,1)&&range(local?.temperature,0,1),'moisture inputs')
 const {rain,humidity,temperature}=local
 const target=clamp(.04+.36*humidity+.66*rain)
 const rate=target>moisture ? .75+.15*rain : .15*(.75+.5*temperature)*(1-.4*humidity)
 return clamp(moisture+(target-moisture)*-Math.expm1(-seconds*rate))
}
function row(ix,iz,moisture,tick){return Object.freeze({...center(ix,iz),moisture,tick})}
function decode(input,residentLimit,retainedLimit){
 const s=data(input,retainedLimit*7+residentLimit+32)
 fields(s,'checkpoint',['version','tick','cells','active'])
 check(s.version===1&&quarterTick(s.tick)&&Array.isArray(s.cells)&&s.cells.length<=retainedLimit&&Array.isArray(s.active)&&s.active.length<=residentLimit,'checkpoint header')
 const cells=new Map(),active=new Set()
 for(const v of s.cells){
  check(Array.isArray(v)&&v.length===4&&validIndex(v[0])&&validIndex(v[1])&&range(v[2],0,1)&&quarterTick(v[3])&&v[3]>0&&v[3]<=s.tick,'checkpoint cell')
  const cell=row(...v);check(!cells.has(cell.key),'duplicate cell');cells.set(cell.key,cell)
 }
 for(const key of s.active){
  check(typeof key==='string'&&cells.get(key)?.tick===s.tick&&!active.has(key),'checkpoint active cell')
  active.add(key)
 }
 check([...cells.values()].every(c=>(c.tick===s.tick)===active.has(c.key)),'checkpoint active set')
 return {tick:s.tick,cells,active}
}

// Invoke after the existing climate update on each absolute 15-tick boundary
// (or every fixed tick: non-boundaries do nothing). Do not sample from render
// passes. No absent port means no update and no silent fallback state change.
export function createRegionalMaterialState({initialMoisture=.12,residentLimit=L.resident,retainedLimit=L.retained,checkpoint}={}){
 check(range(initialMoisture,0,1)&&integer(residentLimit,1,L.resident)&&integer(retainedLimit,residentLimit,L.retained),'limits')
 let tick=0,cells=new Map(),active=new Set(),busy=false,revision=0
 function restore(input){
  check(!busy,'restore during update')
  if(input===undefined||input===null)return false // pre-capability save
  const decoded=decode(input,residentLimit,retainedLimit)
  ;({tick,cells,active}=decoded);revision++
  return true
 }
 restore(checkpoint)
 function result(status,updated=0,evicted=0){return Object.freeze({status,tick,updated,evicted,resident:active.size,retained:cells.size})}
 function step(next,footprints,source,formationAt){
  check(!busy&&validTick(next),'step clock')
  if(source===undefined||source===null)return result('unsupported')
  if(next<tick)return result('stale')
  if(next===tick)return result('duplicate')
  if(!quarterTick(next))return result('not-due')
  check(typeof source.sampleAt==='function'&&source.tick===next,'weather must advance first')
  const ready=footprintCells(footprints,residentLimit),nextActive=new Set(ready.map(c=>c.key)),nextCells=new Map(cells),scratch={}
  busy=true
  try{
   for(const cell of ready){
    scratch.rain=scratch.humidity=scratch.temperature=NaN
    const local=source.sampleAt(cell.x,cell.z,scratch)??scratch
    const previous=cells.get(cell.key)
    // Retained dormant cells analytically relax under the current sample
    // across elapsed ticks. This is not reconstruction of missing weather.
    // A newly admitted/evicted cell starts at authored baseline for .25s.
    const elapsed=(previous?next-previous.tick:L.intervalTicks)*fixedStep
    const initial=previous?.moisture??formationAt?.(cell.x,cell.z)??initialMoisture
    nextCells.set(cell.key,row(cell.ix,cell.iz,relaxMaterialMoisture(initial,local,elapsed),next))
   }
   check(source.tick===next,'weather changed during sample')
   const remove=Math.max(0,nextCells.size-retainedLimit)
   if(remove){
    const dormant=[...nextCells.values()].filter(c=>!nextActive.has(c.key)).sort((a,b)=>a.tick-b.tick||order(a,b))
    for(let k=0;k<remove;k++)nextCells.delete(dormant[k].key)
   }
   cells=nextCells;active=nextActive;tick=next;revision++
   return result('updated',ready.length,remove)
  }finally{busy=false}
 }
 function sampleAt(x,z){
  const cell=regionalMaterialCell(x,z)
  return active.has(cell.key)?cells.get(cell.key):undefined
 }
 return Object.freeze({
  step,restore,sampleAt,moistureAt:(x,z)=>sampleAt(x,z)?.moisture,
  checkpoint(){
   check(!busy,'checkpoint during update')
   return {version:1,tick,cells:[...cells.values()].sort(order).map(c=>[c.ix,c.iz,c.moisture,c.tick]),
      active:[...cells.values()].filter(c=>active.has(c.key)).sort(order).map(c=>c.key)}
  },
  get tick(){return tick},
  // Read-only presentation invalidation, not a persisted physical clock.
  get revision(){return revision},
  get stats(){return Object.freeze({resident:active.size,retained:cells.size,residentLimit,retainedLimit})},
 })
}
