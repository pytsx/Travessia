import * as T from '@travessia/engine/three'
import {random,noise} from '@travessia/engine'
import {floorOccupies} from '@travessia/engine/floor-plan'
import {exposedSurface} from '@travessia/engine/living-environment'
import {size,cell,water,distance} from './land.js'

const tuft=new T.ConeGeometry(.036,.24,3)
tuft.translate(0,.12,0)
export const wild=new T.MeshLambertMaterial({side:T.DoubleSide})
// Same native triangle positions/index array used by the resident view and
// (near pages) its Rapier collider. Local coordinates keep the existing
// exposed-surface bins bounded even at the far end of a persistent world.
// The cache follows immutable mesh identity; remeshing replaces it, and
// eviction leaves no retained page or GL resource.
const surfaceCache=new WeakMap(), editCache=new WeakMap()
function bed(page){
 const mesh=page.mesh
 let cached=surfaceCache.get(mesh)
 if(cached)return cached
 const cx=(page.x+.5)*size,cz=(page.z+.5)*size,positions=mesh.vertices.slice()
 let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity
 for(let i=0;i<positions.length;i+=3){
  positions[i]-=cx;positions[i+2]-=cz
  minX=Math.min(minX,positions[i]);maxX=Math.max(maxX,positions[i])
  minZ=Math.min(minZ,positions[i+2]);maxZ=Math.max(maxZ,positions[i+2])
 }
 const extent=Math.max(size/2,Math.abs(minX),Math.abs(maxX),Math.abs(minZ),Math.abs(maxZ))+.01
 const source=exposedSurface({positions,indices:mesh.indices,revision:page.atRevision},extent)
 cached={cx,cz,minX,maxX,minZ,maxZ,source};surfaceCache.set(mesh,cached)
 return cached
}
function nativeHeight(world,x,z){
 const ix=Math.floor(x/size),iz=Math.floor(z/size),u=x-ix*size,v=z-iz*size
 const xs=[ix],zs=[iz]
 // Dual contour triangles can extend through a core edge. Query the
 // adjacent actual mesh only within its one-cell halo, including corners.
 if(u<cell)xs.push(ix-1);if(u>size-cell)xs.push(ix+1)
 if(v<cell)zs.push(iz-1);if(v>size-cell)zs.push(iz+1)
 let best=-Infinity
 for(const i of xs)for(const j of zs){
  const page=world.active.get(i+','+j);if(!page)continue
  const b=bed(page),px=x-b.cx,pz=z-b.cz
  if(px<b.minX-1e-6||px>b.maxX+1e-6||pz<b.minZ-1e-6||pz>b.maxZ+1e-6)continue
  // The existing exposedSurface returns zero for no upward surface.
  // The Veredas native support floor is at cell height, not zero.
  const h=b.source.height(px,pz);if(h>=cell-1e-6)best=Math.max(best,h)
 }
 return best
}
function changedColumns(world){
 const pages=world.pages
 const old=editCache.get(pages)
 if(old?.revision===pages.revision)return old.columns
 const columns=new Map()
 if(pages.revision)for(const [at] of pages.snapshot().deltas){
  const [x,y,z]=at.split(',').map(Number),k=x+','+z
  columns.set(k,Math.max(y,columns.get(k)??-Infinity))
 }
 editCache.set(pages,{revision:pages.revision,columns})
 return columns
}
function disturbed(world,columns,x,z){
 const y=columns.get(Math.round(x/cell)+','+Math.round(z/cell))
 if(y===undefined)return false
 const top=world.top(x,z)
 // Keep intact upper surfaces, but do not spontaneously replant a
 // freshly dug or transported top cell. Restoring the exact lot clears
 // the canonical delta and naturally restores its deterministic scatter.
 return !top||y>=top.center[1]
}
// One instanced draw per near region. The random stream describes virgin
// scatter only; dynamic occupancy/edits never consume or skip RNG.
export function undergrowth(page,world) {
  const rng=random(world.land.seed^Math.imul(page.x,7919)^Math.imul(page.z,131071))
  const blot=noise(world.land.seed+1),mat=new T.Object3D()
  const layer=new T.InstancedMesh(tuft,wild,1500)
  let n=0
  const color=new T.Color(),columns=changedColumns(world)
  for(let i=0;i<210;i++) {
    const x=(page.x+rng())*size,z=(page.z+rng())*size,y=world.land.heightAt(x,z)
    if(y<water+.05||world.land.materialAt(x,z)!==1||blot(x*.61,z*.61)<-.62)continue
    const site=world.land.history?.sampleAt(x,z)
    if(site&&rng()>.22+.78*site.pioneer+.19*site.moisture)continue
    const a=rng(),h=(.5+.6*rng())*(site ? .65+.81*site.pioneer:1)
    const blocked=world.data.plan&&floorOccupies(world.data.plan,{x,z},.08)||world.data.beds.some(b=>distance(b,{x,z})<.87)||
      world.data.buildings.some(b=>distance(b,{x,z})<1.72)
    for(let j=0;j<6;j++){
      const px=Math.fround(x+.11*(rng()-.5)),pz=Math.fround(z+.11*(rng()-.5))
      const sy=h*(.65+rng()*.7),rx=rng()-.5,ry=6*rng(),rz=rng()-.5
      if(blocked||disturbed(world,columns,px,pz))continue
      const support=nativeHeight(world,px,pz)
      if(!Number.isFinite(support))continue
      mat.position.set(px,support-.054,pz)
      mat.scale.set(.81,sy,.75)
      mat.rotation.set(rx,ry,rz)
      mat.updateMatrix()
      layer.setMatrixAt(n,mat.matrix)
      layer.setColorAt(n++,color.setHex(j===0&&a>.86?0xffdfa6:a>.57?0xa4be60:a>.2?0x6a9b3f:0x9b9e3a))
    }
  }
  if(world.land.history&&n){
    // Grounded blades use a unit-local Y axis translated at the foot.
    const initial=layer.instanceMatrix.array.slice(0,n*16),colors=layer.instanceColor.array.slice(0,n*3)
    let tick=-1
    layer.userData.evolve=state=>{
      if(!state||state.tick===tick)return
      tick=state.tick
      for(let i=0;i<n;i++){
        const base=i*16+4
        for(let j=0;j<3;j++)layer.instanceMatrix.array[base+j]=initial[base+j]*state.growth
        layer.instanceColor.array[i*3]=colors[i*3]*(1.22-.42*state.moisture)
        layer.instanceColor.array[i*3+1]=colors[i*3+1]*(.76+.36*state.moisture+.15*state.moss)
      }
      layer.instanceMatrix.needsUpdate=layer.instanceColor.needsUpdate=true
      layer.boundingSphere=null
    }
  }
  layer.count=n
  layer.receiveShadow=true
  return layer
}
