// One visual cache under existing scene/PBR leases, no native/nav authority.
import * as T from 'three'
import {voxelFarBudget} from './voxel-far-lod.js'
export {voxelFarBudget}
let nextGeneration=0
const bytes=d=>d.vertices.byteLength+d.normals.byteLength+d.uv.byteLength+d.indices.byteLength
export function createVoxelFarVisual({field,mesher='tetra',scene,materials,geometryFor,workerFactory}){
 if(!field.recipe.residency||!field.recipe.heightfieldSource||field.keys.length>voxelFarBudget.maxWorldChunks)throw RangeError('Far visual requires bounded streamed sampled source')
 const group=new T.Group();group.name='VoxelFarVisual';scene.add(group)
 const rows=new Map(),near=new Set(),rejected=new Set(),versions=new Map(field.keys.map(key=>[key,field.revision])),epochs=new Map(field.keys.map(key=>[key,0])),generation=++nextGeneration
 const boxes=new Map(field.keys.map(key=>{const k=key.split(',').map(Number),min=field.position(...k.map(x=>x*8)),max=field.position(...k.map(x=>x*8+8));return [key,{min,max,center:min.map((v,i)=>(v+max[i])/2)}]}))
 let closed=false,lastFrame=-1,triangles=0,geometryBytes=0,builds=0,invalidations=0,failures=0,workerStatus='starting',workerFailure=null,transport=null,active=null,prepared=null,serial=0,sentRevision=-1,workerRequests=0,workerStale=0,snapshotSends=0,sourceRecipeKey=null
 function release(row){if(row?.mesh){row.mesh.visible=false;try{row.mesh.removeFromParent()}finally{row.mesh.geometry.dispose()}}}
 function drop(key){const row=rows.get(key);if(!row)return;rows.delete(key);triangles-=row.data.triangles;geometryBytes-=row.bytes;try{release(row)}catch{failWorker('worker-dispose')}}
 function setNear(key,present){if(closed)return;if(near.has(key)!==present)epochs.set(key,epochs.get(key)+1);if(present)near.add(key);else near.delete(key);const row=rows.get(key);if(row?.mesh)row.mesh.visible=!present&&row.revision===versions.get(key)}
 function failWorker(reason){if(closed||workerStatus==='failed')return;workerStatus='failed';workerFailure=String(reason);active=prepared=null;try{transport?.dispose()}catch{};transport=null;failures++}
 function receive(result){if(closed||workerStatus!=='ready')return;if(!active||result?.version!==1||result.id!==active.id||result.error||Object.keys(active).some(key=>result.ticket?.[key]!==active[key])){failWorker(result?.error??'worker-ticket');return}prepared={ticket:active,reduced:result.reduced};active=null}
 function validReduced(key,d){if(!(d?.vertices instanceof Float32Array)||!(d.normals instanceof Float32Array)||!(d.uv instanceof Float32Array)||!(d.indices instanceof Uint32Array)||!Number.isSafeInteger(d.triangles)||d.triangles<0||d.triangles>6144||d.indices.length!==d.triangles*3||d.vertices.length%3||d.normals.length!==d.vertices.length||d.uv.length!==d.vertices.length/3*2||d.vertices.length/3>d.indices.length||!Array.isArray(d.groups)||d.groups.length>materials.length||bytes(d)>voxelFarBudget.maxBytes)return false
  // A dual face belongs to its primal edge and reaches into the
  // preceding cube on each perpendicular axis. The upper bound is unchanged.
  const halo=mesher==='dual'?field.recipe.cellSize:0
  const box=boxes.get(key);for(let i=0;i<d.vertices.length;i++)if(!Number.isFinite(d.vertices[i])||d.vertices[i]<box.min[i%3]-halo-1e-5||d.vertices[i]>box.max[i%3]+1e-5||!Number.isFinite(d.normals[i]))return false;for(const v of d.uv)if(!Number.isFinite(v))return false;for(const k of d.indices)if(k>=d.vertices.length/3)return false
  let start=0,prev=-1;for(const g of d.groups){if(g.start!==start||!Number.isSafeInteger(g.count)||g.count<=0||g.count%3||!Number.isSafeInteger(g.materialIndex)||g.materialIndex<=prev||g.materialIndex>=materials.length)return false;start+=g.count;prev=g.materialIndex}return start===d.indices.length}
 function present(frame,position){if(closed)return false;if(!Number.isSafeInteger(frame)||frame<0||frame<lastFrame||![position?.x,position?.y,position?.z].every(Number.isFinite))throw RangeError('Far visual presentation slot');if(frame===lastFrame)return false;lastFrame=frame;if(workerStatus!=='ready')return false
  if(prepared){const {ticket,reduced}=prepared;prepared=null;const key=ticket.key
   if(ticket.generation!==generation||ticket.keyRevision!==versions.get(key)||ticket.nearEpoch!==epochs.get(key)||near.has(key)||ticket.revision>field.revision){workerStale++;return false}
   if(!validReduced(key,reduced)){failWorker('worker-geometry');return false}builds++;const memory=bytes(reduced);if(triangles+reduced.triangles>voxelFarBudget.maxTriangles||geometryBytes+memory>voxelFarBudget.maxBytes){rejected.add(key);failures++;return false}
   let mesh=null;try{if(reduced.triangles){const geometry=geometryFor(reduced);try{mesh=new T.Mesh(geometry,materials);mesh.name='Voxel far '+key;mesh.castShadow=false;mesh.receiveShadow=true;mesh.visible=true;mesh.userData.voxelFarKey=key;mesh.userData.voxelFarRevision=ticket.keyRevision}catch(error){geometry.dispose();throw error}}const row={key,revision:ticket.keyRevision,data:reduced,mesh,bytes:memory};rows.set(key,row);triangles+=reduced.triangles;geometryBytes+=memory;if(mesh)group.add(mesh)}catch(error){drop(key);failWorker('worker-insert');return false}return true
  }
  if(active)return false
  const distance=b=>(b.center[0]-position.x)**2+(b.center[1]-position.y)**2+(b.center[2]-position.z)**2
  const nearest=[...boxes].filter(([k])=>!rows.has(k)&&!rejected.has(k)&&!near.has(k)).sort((a,b)=>distance(a[1])-distance(b[1])||(a[0]<b[0]?-1:a[0]>b[0]?1:0))[0];if(!nearest)return false
  const key=nearest[0],revision=field.revision,first=sentRevision<0,snapshot=first||revision!==sentRevision?field.snapshot():null,recipeKey=snapshot?snapshot.recipeKey:sourceRecipeKey,ticket={generation,id:++serial,revision,keyRevision:versions.get(key),nearEpoch:epochs.get(key),key,recipeKey}
  active=ticket;workerRequests++;if(snapshot){sentRevision=revision;sourceRecipeKey=recipeKey;snapshotSends++}try{transport.send({version:1,ticket:{...ticket},...(first?{recipe:field.cells?.contract??field.recipe,...(mesher==='dual'?{mesher}:{})}:{}),...(snapshot?{snapshot}:{})})}catch(error){failWorker('worker-send')}return false
 }
 function invalidate(proposal){for(const key of proposal.keys){if(rows.has(key)||rejected.has(key))invalidations++;drop(key);rejected.delete(key);versions.set(key,proposal.target)}}
 function prepareEdit(proposal){let used=false;return {discard(){used=true},commit(){if(used)throw Error('Far edit transaction consumed');used=true;invalidate(proposal)}}}
 if(typeof workerFactory!=='function')workerStatus='unavailable';else try{const t=workerFactory({onMessage:receive,onError:failWorker});if(typeof t?.send!=='function'||typeof t?.dispose!=='function')throw Error('Invalid far worker transport');if(workerStatus==='failed')t.dispose();else{transport=t;workerStatus='ready'}}catch(error){failWorker('worker-start')}
 function stats(){const visible=[...rows.values()].filter(row=>row.mesh?.visible),coverage=[...rows.values()].filter(row=>!near.has(row.key)).length;return {worldChunks:field.keys.length,cached:rows.size,coveredAbsent:coverage,visibleMeshes:visible.length,duplicateVisible:visible.filter(row=>near.has(row.key)).length,staleVisible:visible.filter(row=>row.revision!==versions.get(row.key)).length,visibleTriangles:visible.reduce((n,row)=>n+row.data.triangles,0),cacheTriangles:triangles,geometryBytes,nearHidden:[...rows.keys()].filter(k=>near.has(k)).length,pending:field.keys.length-rows.size-rejected.size,rejected:rejected.size,builds,editBuilds:0,invalidations,failures,lastFrame,workerStatus,workerFailure,workerInFlight:Number(!!active),workerPrepared:Number(!!prepared),workerRequests,workerStale,snapshotSends,...voxelFarBudget}}
 function dispose(){if(closed)return;closed=true;try{transport?.dispose()}catch{};transport=null;active=prepared=null;for(const key of [...rows.keys()])drop(key);group.removeFromParent();near.clear();rejected.clear();versions.clear()}
 return {setNear,present,prepareEdit,stats,dispose}
}
