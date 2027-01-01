// Optional water-preview placement port. Read the conserved surface, not a
// second water field and not the whole basin rectangle. No volume mutation.
import {surfaceBasinLimits,triangleLevelAt} from '@travessia/engine/surface-basin'
import {pilotBounds} from './conserved-basin-runtime.js'

const EPS=1e-7,AREA_EPS=1e-12,finite=Number.isFinite
// A point is [world x, ground y, world z]. Its water surface is level.
function clip(poly,distance){
 const result=[]
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=distance(a),db=distance(b)
  if(da>=0)result.push(a)
  if((da>=0)!==(db>=0)){const t=da/(da-db);result.push(a.map((v,j)=>v+(b[j]-v)*t))}
 }
 return result
}
function area(poly){
 let sum=0
 for(let i=1;i+1<poly.length;i++){
  const [a,b,c]=[poly[0],poly[i],poly[i+1]]
  sum+=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0])
 }
 return Math.abs(sum)/2
}
const boxOK=c=>c?.shape==='box'&&[c.x,c.z,c.halfX,c.halfZ,c.bottom,c.top].every(finite)&&c.halfX>0&&c.halfZ>0&&c.top>c.bottom
const boxOverlaps=(c,b)=>c.x+c.halfX>b[0]&&c.x-c.halfX<b[1]&&c.z+c.halfZ>b[2]&&c.z-c.halfZ<b[3]
function intersectsWater(points,level,c){
 if(!(level>c.bottom+EPS))return false
 let poly=clip(points,p=>level-p[1]-EPS)
 poly=clip(poly,p=>c.top-p[1]-EPS)
 poly=clip(poly,p=>p[0]-c.x+c.halfX)
 poly=clip(poly,p=>c.x+c.halfX-p[0])
 poly=clip(poly,p=>p[2]-c.z+c.halfZ)
 poly=clip(poly,p=>c.z+c.halfZ-p[2])
 return area(poly)>AREA_EPS
}
// Parked water is a durable reservation of the existing validated native
// bed, not a new liquid source. Check only a locally admissible placement
// overlapping a retained domain. Elevated geometry above stored head and
// dry space within that domain remain eligible.
function parkedIntersects(water,boxes){
 const keys=JSON.parse(water.bedKey)[1]
 for(let i=0;i<water.volumes.length;i++){
  const v=water.volumes[i];if(!(v>0))continue
  const points=keys[i].split(';').map(p=>JSON.parse(p))
  const y=points.map(p=>p[1]).sort((a,b)=>a-b)
  const a=area(points),level=triangleLevelAt({area:a,y,mean:(y[0]+y[1]+y[2])/3},v)
  if(boxes.some(c=>intersectsWater(points,level,c)))return true
 }
 return false
}
export function createConservedPlacementAuthority(getPilot){
 if(typeof getPilot!=='function')throw TypeError('Water placement authority requires a pilot')
 const cache=new WeakMap()
 let buffers
 function live(basin){
  let entry=cache.get(basin)
  if(entry?.generation===basin.generation)return entry
  buffers??={position:new Float32Array(surfaceBasinLimits.vertices*3),depth:new Float32Array(surfaceBasinLimits.vertices)}
  const {position,depth}=buffers,mesh=basin.surfaceInto(position,depth)
  const triangles=[]
  for(let i=0;i<mesh.count;i+=3){
   const points=[i,i+1,i+2].map(j=>[position[j*3],position[j*3+1]-depth[j],position[j*3+2]])
   triangles.push({points,level:position[i*3+1]})
  }
  entry={generation:basin.generation,bounds:mesh.bounds,triangles}
  cache.set(basin,entry);return entry
 }
 return colliders=>{
  const pilot=getPilot()
  if(!pilot||!colliders.length)return true
  if(!colliders.every(boxOK))return false
  const entries=pilot.renderBasins?.()??(!pilot.paused&&pilot.charged&&pilot.basin?.hasSurfaceWater?[{id:'legacy',basin:pilot.basin}]:[])
  for(const {basin} of entries){
   const e=live(basin),b=e.bounds
   if(!b)continue
   const boxes=colliders.filter(c=>boxOverlaps(c,[b[0],b[3],b[2],b[5]])&&c.bottom<b[4]+EPS)
   if(boxes.some(c=>e.triangles.some(t=>intersectsWater(t.points,t.level,c))))return false
  }
  // Only inspect saved geometry when a domain is actually parked. Active
  // dry/soil-only domains cannot veto solid placement.
  if(pilot.network){
   const balance=pilot.balance()
   if(balance.activeCount<balance.basinCount){
    const active=new Set(entries.map(e=>e.id))
    for(const [id,bounds,water] of pilot.snapshot().basins){
     if(active.has(id))continue
     const boxes=colliders.filter(c=>boxOverlaps(c,bounds))
     if(boxes.length&&parkedIntersects(water,boxes))return false
    }
   }
  }else if(pilot.paused&&pilot.charged){
   const boxes=colliders.filter(c=>boxOverlaps(c,pilotBounds))
   const saved=boxes.length&&pilot.snapshot()?.water
   if(saved&&parkedIntersects(saved,boxes))return false
  }
  return true
 }
}
