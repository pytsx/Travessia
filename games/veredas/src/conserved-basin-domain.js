// Local water domains are discovered from the actual resident native
// triangulation, not a seed, authored test pit, or river surface level.
import {createSurfaceWaterBed,createSurfaceBasin,triangleVolumeAt} from '@travessia/engine/surface-basin'
import {cell,size} from './land.js'
import {nativeDryFootprint} from './dry-footprint.js'

const radii=Object.freeze([2,3,4,6,8]) // 3, 4.5, 6, 9, 12 m squares
const EPS=1e-7
export const basinDomainLimits=Object.freeze({count:12,stepsPerTick:2,maxSideM:12,maxReceipts:1024})
const finite=Number.isFinite
const normalize=n=>Object.is(n,-0)?0:n
const address=(x,z,radius)=>Object.freeze({id:`b:${x}:${z}:${radius}`,bounds:Object.freeze([(x-radius)*cell,(x+radius)*cell,(z-radius)*cell,(z+radius)*cell])})
export function decodeBasinDomain(id){
 if(typeof id!=='string'||!/^b:-?\d+:-?\d+:\d+$/.test(id))return null
 const [x,z,r]=id.slice(2).split(':').map(Number)
 if(![x,z,r].every(Number.isSafeInteger)||Math.max(Math.abs(x),Math.abs(z))*cell>50000||!radii.includes(r))return null
 const domain=address(x,z,r)
 return domain.id===id?domain:null
}
export const containsBasinPoint=(bounds,x,z)=>x>=bounds[0]&&x<bounds[1]&&z>=bounds[2]&&z<bounds[3]
export const basinDomainsOverlap=(a,b)=>Math.min(a[1],b[1])-Math.max(a[0],b[0])>EPS&&Math.min(a[3],b[3])-Math.max(a[2],b[2])>EPS
export function basinDomainKeys(bounds){
 const [x0,x1,z0,z1]=bounds,keys=[]
 for(let x=Math.floor(x0/size);x<=Math.floor(x1/size);x++)for(let z=Math.floor(z0/size);z<=Math.floor(z1/size);z++)keys.push(x+','+z)
 return keys
}
export function basinDomainResident(world,bounds){
 return basinDomainKeys(bounds).every(k=>{
  const p=world.active.get(k);return p&&p.lod===0&&p.meshLod===0
 })
}
export function basinSafeRim(bed){
 const bounds=bed.bounds,edge=bed.cells.flatMap(c=>c.points.filter(p=>bounds.some((v,k)=>Math.abs(p[k<2?0:2]-v)<1e-6)).map(p=>p[1]))
 const value=Math.min(...edge)-.01
 if(!finite(value))throw Error('Bacia de pesquisa: limite de escoamento')
 return value
}
export function surveyBasinBed(world,bounds){
 if(!basinDomainResident(world,bounds))throw Error('Bacia de pesquisa: domínio não residente')
 const [x0,x1,z0,z1]=bounds
 // Reuse the real dry footprint authority, including the conservative
 // authored river high-water envelope. Never incorporate the river mesh
 // or local ocean as a finite reservoir, even after a terrain revision.
 if(!nativeDryFootprint(world,{x:(x0+x1)/2,z:(z0+z1)/2,halfX:(x1-x0)/2,halfZ:(z1-z0)/2},.04))
  throw Error('Bacia de pesquisa: domínio não isolado do rio')
 return createSurfaceWaterBed({bounds,revision:world.pages.revision,meshes:basinDomainKeys(bounds).map(k=>world.active.get(k).mesh)})
}
export function discoverBasinDomain(world,x,z,{existing=[],purpose='deposit'}={}){
 if(!finite(x)||!finite(z)||Math.max(Math.abs(x),Math.abs(z))>50000||!['deposit','irrigate'].includes(purpose))
  throw Error('Bacia de pesquisa: ponto inválido')
 const cx=normalize(Math.round(x/cell)),cz=normalize(Math.round(z/cell)),reasons=[]
 for(const radius of radii){
  const candidate=address(cx,cz,radius)
  if(existing.some(q=>basinDomainsOverlap(q.bounds,candidate.bounds))){reasons.push('sobreposição');continue}
  try{
   const bed=surveyBasinBed(world,candidate.bounds),rim=basinSafeRim(bed)
   const survey=createSurfaceBasin({bed,soilEnabled:true,boundaryEnabled:true}),point=survey.sample(x,z),ground=world.surface(x,z)
   if(!point||!ground||Math.abs(point.ground-ground.y)>.025){reasons.push('superfície');continue}
   if(purpose==='deposit'){
    const c=bed.cells[point.i],capacity=triangleVolumeAt(c,Math.min(rim,c.y[0]+.62))
    if(point.ground>=rim||capacity<1e-9){reasons.push('borda aberta');continue}
   }
   return Object.freeze({...candidate,bed,rim})
  }catch(error){reasons.push(String(error.message))}
 }
 throw Error('Bacia de pesquisa: nenhuma depressão fechada e residente, sem sobrepor o rio ou outra bacia ('+[...new Set(reasons)].slice(0,2).join('; ')+')')
}
