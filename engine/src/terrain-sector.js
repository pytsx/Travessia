// Bounded tiled geometry and residency over the same shared terrain grid.
// One host scene/characterWorld; no alternate renderer, physics or clock.
import * as T from 'three'
import { terrainSurfaceSteps } from './terrain-surface.js'
import { sliceGeologySurface,sliceGeologyCover } from './geology-surface.js'
import { worldStream } from './stream.js'
import { sceneTaskQueue } from './scene-transition.js'

function dimensions(field,cells){
  if(!Number.isSafeInteger(cells)||cells<8||cells>128||!Number.isSafeInteger(field?.resolution)||
    field.resolution%cells||field.resolution/cells>16||!(field.step>0)||field.heights?.length!==(field.resolution+1)**2||
    typeof field.height!=='function')throw new RangeError('Invalid terrain sectors')
  const size=cells*field.step,extent=field.resolution*field.step/2,count=field.resolution/cells
  if(!Number.isInteger(extent/size))throw new RangeError('Terrain sectors must align with world origin')
  return {size,extent,count}
}

// Generate the actual Three mesh with the existing native terrain producer.
// Boundary positions sample the exact same grid entries. World UV and shared
// finite-difference edge normals eliminate visual discontinuity at seams.
export function* terrainSectorSteps({field,x,z,cells=128,uvScale=5,maskAt=(_x,_z,_ny,out)=>{out[0]=0;out[1]=1;out[2]=1}}){
  const {size,extent,count}=dimensions(field,cells)
  if(![x,z].every(n=>Number.isSafeInteger(n)&&n>=0&&n<count)||!Number.isFinite(uvScale)||uvScale<=0||typeof maskAt!=='function')
    throw new RangeError('Invalid terrain sector coordinate')
  const stride=field.resolution+1,localStride=cells+1,heights=new Float32Array(localStride**2)
  const left=x*cells,top=z*cells,cx=-extent+(x+.5)*size,cz=-extent+(z+.5)*size
  const geologySurface=field.geologySurface===undefined?undefined:sliceGeologySurface(field.geologySurface,field.resolution,field.heights,left,top,cells,heights)
  const geologyCover=field.geologyCover===undefined?undefined:sliceGeologyCover(field.geologyCover,field.resolution,field.heights,left,top,cells,heights,field)
  for(let j=0;j<=cells;j++){
    const start=(top+j)*stride+left
    heights.set(field.heights.subarray(start,start+localStride),j*localStride)
    if((j+1)%16===0)yield
  }
  const geometry=yield* terrainSurfaceSteps({field:{heights,resolution:cells,...(geologySurface?{geologySurface}:{}),...(geologyCover?{geologyCover}:{}),materialBlendAtVertex:k=>field.materialBlendAtVertex?.((top+Math.floor(k/localStride))*stride+left+k%localStride)??-1,...(field.terrainDeposit?{terrainDeposit:{byteAtVertex:k=>field.terrainDeposit.byteAtVertex((top+Math.floor(k/localStride))*stride+left+k%localStride)}}:{})},extent:size/2,resolution:cells,uvScale,
    maskAt:(u,v,ny,out,k)=>maskAt(u+cx,v+cz,ny,out,(top+Math.floor(k/localStride))*stride+left+k%localStride)})
  geometry.translate(cx,0,cz)
  const {position,uv,normal,color}=geometry.attributes,sample=[0,1,1]
  // Match the monolithic native terrain's area-weighted triangle stars at
  // shared edges. Central finite differences disagree on nonlinear terrain,
  // and a different normalY also alters the authored material blend.
  // Use the same global Float32 positions, triangle order and accumulation
  // as terrainSurfaceSteps/Three.computeVertexNormals. No extra mesh or
  // per-frame work: at most six incident triangles per edge vertex.
  const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),cb=new T.Vector3(),ab=new T.Vector3(),sum=new T.Vector3()
  const read=(v,gx,gz)=>v.set(Math.fround(gx*field.step-extent),Math.fround(field.heights[gz*stride+gx]),Math.fround(gz*field.step-extent))
  function edgeNormal(gx,gz){
    sum.set(0,0,0)
    const k=gz*stride+gx
    function triangle(x1,z1,x2,z2,x3,z3){
      if(z1*stride+x1!==k&&z2*stride+x2!==k&&z3*stride+x3!==k)return
      read(a,x1,z1);read(b,x2,z2);read(c,x3,z3);cb.subVectors(c,b).cross(ab.subVectors(a,b))
      sum.set(Math.fround(sum.x+cb.x),Math.fround(sum.y+cb.y),Math.fround(sum.z+cb.z))
    }
    for(let z=Math.max(0,gz-1);z<=Math.min(field.resolution-1,gz);z++)for(let x=Math.max(0,gx-1);x<=Math.min(field.resolution-1,gx);x++){
      triangle(x,z,x,z+1,x+1,z);triangle(x,z+1,x+1,z+1,x+1,z)
    }
    return sum.normalize()
  }
  for(let j=0;j<=cells;j++){
    for(let i=0;i<=cells;i++){
      const k=j*localStride+i,gx=left+i,gz=top+j
      const px=gx*field.step-extent,pz=gz*field.step-extent
      position.setX(k,px);position.setZ(k,pz)
      uv.setXY(k,px/uvScale,pz/uvScale)
      if(i===0||i===cells||j===0||j===cells){
        const v=edgeNormal(gx,gz)
        normal.setXYZ(k,v.x,v.y,v.z);maskAt(position.getX(k),position.getZ(k),normal.getY(k),sample,gz*stride+gx);const substrate=field.materialBlendAtVertex?.(gz*stride+gx)??-1;if(substrate>=0)sample[0]=substrate;color.setXYZ(k,...sample)
      }
    }
    if((j+1)%16===0)yield
  }
  geometry.computeBoundingBox();geometry.computeBoundingSphere()
  return {geometry,vertices:position.array,indices:Uint32Array.from(geometry.index.array),x,z,size}
}

// The existing worldStream owns two-dimensional residency; sceneTaskQueue
// amortizes actual geometry generation on host frames. Physical terrain and
// scene mesh activate/release together; no monolithic native terrain collider.
export function createTerrainResidency({field,scene,material,physics,cells=128,radius=1,budget=2,frameBudget=3,maxSteps=12,
  uvScale=5,maskAt,onError=()=>{}}){
  const {size,extent,count}=dimensions(field,cells)
  if(!scene?.isScene||!material?.isMaterial||typeof physics?.addTerrain!=='function'||typeof physics?.removeTerrain!=='function'||
    !Number.isSafeInteger(radius)||radius<1||radius>2||!Number.isSafeInteger(budget)||budget<1||budget>4)
    throw new RangeError('Invalid terrain residency host')
  const group=new T.Group();group.name='ResidentTerrain';scene.add(group)
  const resident=new Map(),queue=sceneTaskQueue({budget:frameBudget,maxSteps})
  let disposed=false,failure=null,created=0,released=0,peak=0,serial=0
  const offset=extent/size
  function prepareTile(x,z,signal){
    if(signal.aborted)return Promise.resolve(null)
    return new Promise((resolve,reject)=>{
      const id='terrain:'+ ++serial
      let settled=false
      const finish=(value,error)=>{if(settled){value?.geometry.dispose();return};settled=true;signal.removeEventListener('abort',abort);error?reject(error):resolve(value)}
      const abort=()=>{queue.cancel(id);finish(null)}
      function* build(){
        try{finish(yield* terrainSectorSteps({field,x,z,cells,uvScale,maskAt}))}
        catch(error){finish(null,error)}
      }
      if(!queue.add(id,build()))return finish(null)
      signal.addEventListener('abort',abort,{once:true})
      if(signal.aborted)abort()
    })
  }
  function unload(key,value){
    if(!value?.mesh||value.released)return
    if(resident.get(key)!==value)throw Error('Terrain residency identity mismatch')
    value.released=true;resident.delete(key);physics.removeTerrain(key);group.remove(value.mesh);value.mesh.geometry.dispose();released++
  }
  const stream=worldStream({size,radius,budget,seed:field.seed??0,lodFor:()=>0,
    async loadSector(key,{x,z,signal}){
      const ix=x+offset,iz=z+offset
      if(ix<0||iz<0||ix>=count||iz>=count)return {outside:true}
      const tile=await prepareTile(ix,iz,signal)
      if(!tile||signal.aborted||disposed){tile?.geometry.dispose();return null}
      const mesh=new T.Mesh(tile.geometry,material);mesh.receiveShadow=true;mesh.name='TerrainSector '+key
      const resource={...tile,mesh}
      try{physics.addTerrain(key,tile.vertices,tile.indices);group.add(mesh);resident.set(key,resource)}
      catch(error){physics.removeTerrain(key);mesh.removeFromParent();tile.geometry.dispose();throw error}
      created++;peak=Math.max(peak,resident.size);return resource
    },unloadSector:unload,onError(error,key){failure={error,key};onError(error,key)}
  })
  function desiredKeys(position){
    const x=Math.floor(position?.x/size),z=Math.floor(position?.z/size),max=count-offset-1,keys=[]
    if(!Number.isFinite(x)||!Number.isFinite(z))throw TypeError('Invalid terrain focus')
    for(let i=x-radius;i<=x+radius;i++)for(let j=z-radius;j<=z+radius;j++)if(i>=-offset&&i<=max&&j>=-offset&&j<=max)keys.push(i+','+j)
    return keys
  }
  function update(position,wanted=null){
    if(disposed||failure)return
    if(wanted!==null){
      const max=count-offset-1
      if(!Array.isArray(wanted)||wanted.length>Math.min(12,count*count)||wanted.some(key=>{if(typeof key!=='string')return true;const [x,z]=key.split(',').map(Number);return key!==x+','+z||!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||x< -offset||x>max||z< -offset||z>max}))throw RangeError('Invalid resident terrain pin set')
    }
    stream.update(position,wanted);queue.step()
  }
  // A swept footprint is allowed only when every intersected tile exists.
  // The caller still executes the real KCC and owns any loading indication.
  function ready(from,to=from,r=.36){
    if(disposed||failure||![from?.x,from?.z,to?.x,to?.z,r].every(Number.isFinite)||r<0||r>2)return false
    const left=Math.min(from.x,to.x)-r,right=Math.max(from.x,to.x)+r,top=Math.min(from.z,to.z)-r,bottom=Math.max(from.z,to.z)+r
    if(left<-extent||right>extent||top<-extent||bottom>extent)return false
    const max=Math.ceil(extent/size)-1
    for(let z=Math.floor(top/size);z<=Math.min(max,Math.floor(bottom/size));z++)
      for(let x=Math.floor(left/size);x<=Math.min(max,Math.floor(right/size));x++)if(!resident.has(x+','+z))return false
    return true
  }
  return {update,ready,desiredKeys,get readyKeys(){return [...resident.keys()]},get backlog(){return stream.backlog+queue.pending.length},get failed(){return failure},
    get stats(){return {resident:resident.size,render:group.children.length,created,released,peak,physics:physics.terrainCount,queue:queue.metrics}},
    dispose(){
      if(disposed)return
      disposed=true
      // Each owner still needs retirement when another owner reports failure.
      // The resident ledger also covers resources admitted by loadSector but
      // not yet published by the stream's asynchronous continuation.
      const errors=[],retire=fn=>{try{fn()}catch(error){errors.push(error)}}
      retire(()=>stream.dispose())
      retire(()=>queue.dispose())
      for(const [key,value] of resident)retire(()=>unload(key,value))
      // A stream that stopped on a release error may still hold references to
      // retired peers. Clear those entries; unload's lease fence prevents a
      // second release. With complete stream retirement this is a no-op.
      if(stream.count)retire(()=>stream.dispose())
      retire(()=>group.removeFromParent())
      if(errors.length===1)throw errors[0]
      if(errors.length)throw new AggregateError(errors,'Terrain residency disposal failed')
    }}
}
