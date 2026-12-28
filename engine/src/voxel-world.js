// Bounded optional volumetric field, not a replacement for the terrain API.
// Coordinates are integer lattice samples; the serialized delta is sparse.
import * as T from 'three'
import {materialCatalogue} from './material-catalogue.js'
import {surfacePool} from './pbr-surfaces.js'
import {createPhysicalMaterialCatalogue,materialEditWork} from './physical-materials.js'
const CHUNK=8,MAX_CHUNKS=12,MAX_DELTAS=4096,MAX_REVISION=1000000
const own=(o,k)=>Object.hasOwn(o,k)
const plain=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype
const exact=(o,keys)=>plain(o)&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>Object.getOwnPropertyDescriptor(o,k)?.enumerable&&own(Object.getOwnPropertyDescriptor(o,k),'value'))
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b
const number=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
const vec=(v,p)=>Array.isArray(v)&&v.length===3&&v.every(p)
const freezeVec=v=>Object.freeze([...v])
const bound=(x,a,b)=>Math.max(a,Math.min(x,b))
export const voxelBudget=Object.freeze({chunkCells:CHUNK,maxChunks:MAX_CHUNKS,maxDeltas:MAX_DELTAS,maxEditRadius:3,maxTrianglesPerChunk:CHUNK**3*12})
// Pure coordinate hash, independent of traversal, residency and edit order.
function hash(seed,x,z){
  let h=(seed^Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495))>>>0
  h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b)
  return ((h^(h>>>16))>>>0)/4294967295
}
function relief(seed,x,z){
  const nx=Math.floor(x/4),nz=Math.floor(z/4),u=x/4-nx,v=z/4-nz
  const a=u*u*(3-2*u),b=v*v*(3-2*v)
  const left=hash(seed,nx,nz)*(1-a)+hash(seed,nx+1,nz)*a
  const right=hash(seed,nx,nz+1)*(1-a)+hash(seed,nx+1,nz+1)*a
  return (left*(1-b)+right*b)*2-1
}
export function voxelRecipe(input){
  const mechanical=plain(input)&&own(input,'mechanics'),zoned=plain(input)&&own(input,'materialZones')
  const fields=['version','seed','chunks','cellSize','ground','relief','cave','materials']
  if(!exact(input,[...fields,...(mechanical?['mechanics']:[]),...(zoned?['materialZones']:[])])||
    input.version!==1||!integer(input.seed,0,4294967295)||!vec(input.chunks,n=>integer(n,1,3))||
    input.chunks.reduce((a,b)=>a*b,1)>MAX_CHUNKS||!number(input.cellSize,.5,2)||
    !number(input.ground,2,input.chunks[1]*CHUNK-2)||!number(input.relief,0,2)||
    input.ground+input.relief>input.chunks[1]*CHUNK-1||input.ground-input.relief<1||
    !Array.isArray(input.materials)||!integer(input.materials.length,2,mechanical?4:2)||new Set(input.materials).size!==input.materials.length||
    input.materials.some(k=>typeof k!=='string'||!own(materialCatalogue,k)||materialCatalogue[k].recipe.opacity!==1))
    throw RangeError('Invalid voxel recipe')
  const {cave}=input
  if(cave!==null&&(!exact(cave,['y','z','radius'])||!number(cave.radius,1,3)||
    !number(cave.y,cave.radius+.5,input.ground-.5)||!number(cave.z,cave.radius+.5,input.chunks[2]*CHUNK-cave.radius-.5)))
    throw RangeError('Invalid voxel cave')
  const canonical={version:1,seed:input.seed,chunks:freezeVec(input.chunks),cellSize:input.cellSize,ground:input.ground,relief:input.relief,
    cave:cave===null?null:Object.freeze({y:cave.y,z:cave.z,radius:cave.radius}),materials:freezeVec(input.materials)}
  if(mechanical){
    const m=input.mechanics
    if(!exact(m,['version','profiles'])||m.version!==1||!exact(m.profiles,input.materials))throw RangeError('Invalid voxel mechanical material map')
    const profiles=createPhysicalMaterialCatalogue(m.profiles)
    // Stable semantic field order, independent of authored JSON key order.
    const ordered=Object.fromEntries(input.materials.map(id=>{
      const {version,densityKgM3,friction,restitution,excavationJPerM3,placementJPerM3}=profiles[id]
      return [id,Object.freeze({version,densityKgM3,friction,restitution,excavationJPerM3,placementJPerM3})]
    }))
    canonical.mechanics=Object.freeze({version:1,profiles:Object.freeze(ordered)})
  }
  if(zoned){
    const zones=input.materialZones,max=[input.chunks[0]*CHUNK,input.chunks[2]*CHUNK]
    const point=v=>Array.isArray(v)&&v.length===2&&v.every((n,i)=>integer(n,0,max[i]))
    if(!mechanical||!Array.isArray(zones)||!integer(zones.length,1,4)||
      zones.some(z=>!exact(z,['min','max','material'])||!point(z.min)||!point(z.max)||
        z.min.some((n,i)=>n>=z.max[i])||typeof z.material!=='string'||!input.materials.includes(z.material)))
      throw RangeError('Invalid voxel material zones')
    // Closed global XZ sample ranges; even touching at a single shared
    // lattice sample would make two material assignments ambiguous.
    for(let i=0;i<zones.length;i++)for(let j=i+1;j<zones.length;j++)
      if(zones[i].min.every((n,k)=>n<=zones[j].max[k]&&zones[j].min[k]<=zones[i].max[k]))throw RangeError('Overlapping voxel material zones')
    canonical.materialZones=Object.freeze(zones.map(z=>Object.freeze({min:freezeVec(z.min),max:freezeVec(z.max),material:z.material}))
      .sort((a,b)=>a.min[0]-b.min[0]||a.min[1]-b.min[1]||a.max[0]-b.max[0]||a.max[1]-b.max[1]))
  }
  return Object.freeze(canonical)
}
export function createVoxelField(input,stored=null){
  const recipe=voxelRecipe(input),recipeKey=JSON.stringify(recipe),dims=recipe.chunks.map(n=>n*CHUNK)
  const [nx,ny,nz]=dims,stride=nx+1,plane=stride*(ny+1)
  const inside=(x,y,z)=>[x,y,z].every((n,i)=>integer(n,0,dims[i]))
  const editable=(x,y,z)=>inside(x,y,z)&&x>0&&x<nx&&y>0&&y<ny&&z>0&&z<nz
  const index=(x,y,z)=>x+y*stride+z*plane
  const coords=id=>[id%stride,Math.floor(id/stride)%(ny+1),Math.floor(id/plane)]
  const position=(x,y,z)=>[(x-nx/2)*recipe.cellSize,y*recipe.cellSize,(z-nz/2)*recipe.cellSize]
  const lattice=(x,y,z)=>{if(![x,y,z].every(Number.isFinite))throw RangeError('Invalid voxel world position');return [Math.round(x/recipe.cellSize+nx/2),Math.round(y/recipe.cellSize),Math.round(z/recipe.cellSize+nz/2)]}
  const ground=(x,z)=>recipe.ground+recipe.relief*relief(recipe.seed,x,z)
  function base(x,y,z){
    if(!editable(x,y,z))return [-256,0] // protected enclosing negative skirt, no open world edge
    const g=ground(x,z)
    let density=g-y
    if(recipe.cave)density=Math.min(density,Math.hypot(y-recipe.cave.y,z-recipe.cave.z)-recipe.cave.radius)
    // Zones only choose a material at the shared global lattice sample.
    // All density, zero crossings, smooth normals and world UV are unchanged.
    const zone=recipe.materialZones?.find(r=>x>=r.min[0]&&x<=r.max[0]&&z>=r.min[1]&&z<=r.max[1])
    const mat=zone?recipe.materials.indexOf(zone.material):recipe.materials.length===2?(g-y<1.5?0:1):Math.min(recipe.materials.length-1,Math.floor(Math.max(0,g-y)/1.5))
    // Fixed signed lattice, avoid exact zero degeneracy at lattice samples.
    return [bound(Math.round(density*256)||-1,-32767,32767),mat]
  }
  let delta=new Map(),revision=0
  function sampleFrom(d,x,y,z){return d.get(index(x,y,z))??base(x,y,z)}
  // Canonical unique sorted delta triples (id,density,material). No replay
  // or host timeline is required after reload; grid IDs derive from recipe.
  function load(snapshot){
    if(!exact(snapshot,['version','recipeKey','revision','deltas'])||snapshot.version!==1||snapshot.recipeKey!==recipeKey||!integer(snapshot.revision,0,MAX_REVISION)||
      !Array.isArray(snapshot.deltas)||snapshot.deltas.length>MAX_DELTAS||snapshot.revision===0&&snapshot.deltas.length)
      throw RangeError('Invalid voxel snapshot')
    let prev=-1
    const next=new Map()
    for(const row of snapshot.deltas){
      if(!Array.isArray(row)||row.length!==3||!integer(row[0],0,(nx+1)*(ny+1)*(nz+1)-1)||row[0]<=prev||
        !integer(row[1],-32767,32767)||row[1]===0||!integer(row[2],0,recipe.materials.length-1))throw RangeError('Invalid voxel delta')
      const [id,d,m]=row,p=coords(id),b=base(...p)
      if(!editable(...p)||b[0]===d&&b[1]===m)throw RangeError('Noncanonical voxel delta')
      next.set(id,Object.freeze([d,m]));prev=id
    }
    delta=next;revision=snapshot.revision
  }
  if(stored!==null)load(stored)
  const snapshot=()=>({version:1,recipeKey,revision,deltas:[...delta].sort((a,b)=>a[0]-b[0]).map(([id,[d,m]])=>[id,d,m])})
  const keys=[]
  for(let z=0;z<recipe.chunks[2];z++)for(let y=0;y<recipe.chunks[1];y++)for(let x=0;x<recipe.chunks[0];x++)keys.push(x+','+y+','+z)
  const keySet=new Set(keys)
  function chunk(key){if(!keySet.has(key))throw RangeError('Unknown voxel chunk');return key.split(',').map(Number)}
  function sample(x,y,z){if(!inside(x,y,z))throw RangeError('Voxel sample outside lattice');return [...sampleFrom(delta,x,y,z)]}
  // Only affected cells and a one-sample gradient halo are remeshed. Shared
  // sample coordinates across a boundary invalidate every touching chunk.
  function prepare(request){
    const editKeys=['revision','mode','center','radius','material'],mechanical=!!recipe.mechanics
    if(!exact(request,mechanical?[...editKeys,'workBudget']:editKeys)||
      request.revision!==revision||revision===MAX_REVISION||!['dig','fill'].includes(request.mode)||
      !vec(request.center,(n,i)=>Number.isSafeInteger(n))||!editable(...request.center)||
      !integer(request.radius,1,3)||!integer(request.material,0,recipe.materials.length-1)||
      mechanical&&!number(request.workBudget,0,1e13))throw RangeError('Invalid or stale voxel edit')
    const next=new Map(delta),changed=new Set(),dirty=new Set(),[cx,cy,cz]=request.center,r=request.radius
    for(let z=cz-r;z<=cz+r;z++)for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++){
      if((x-cx)**2+(y-cy)**2+(z-cz)**2>r*r||!editable(x,y,z))continue
      const id=index(x,y,z),old=sampleFrom(delta,x,y,z),b=base(x,y,z)
      const sign=request.mode==='dig'?-1:1
      // Opt-in mechanics edits occupancy only. Existing material cannot be
      // repainted by filling a solid or digging air; no work-free conversion.
      if(mechanical&&(sign<0?old[0]<0:old[0]>0))continue
      // Set a bounded signed margin for interpolation; preserve deeper solid
      // or air if already on requested side, but allow fill material painting.
      const density=sign<0?Math.min(old[0],-256):Math.max(old[0],256)
      const mat=sign<0?b[1]:request.material
      if(old[0]===density&&old[1]===mat)continue
      if(density===b[0]&&mat===b[1])next.delete(id);else next.set(id,Object.freeze([density,mat]))
      changed.add(id)
      for(let k=Math.floor((z-2)/CHUNK);k<=Math.floor((z+1)/CHUNK);k++)
        for(let j=Math.floor((y-2)/CHUNK);j<=Math.floor((y+1)/CHUNK);j++)
          for(let i=Math.floor((x-2)/CHUNK);i<=Math.floor((x+1)/CHUNK);i++){
            const key=i+','+j+','+k;if(keySet.has(key))dirty.add(key)
          }
    }
    const effort=mechanical?editEffort({changed,coords,dims,recipe,mode:request.mode,material:request.material,
      before:(...p)=>sampleFrom(delta,...p),after:(...p)=>sampleFrom(next,...p)}):null
    const from=revision
    if(effort&&effort.requiredJ>request.workBudget)return Object.freeze({from,target:from,changed:0,keys:Object.freeze([]),
      denied:true,effort,commit(){throw Error('Insufficient voxel edit work')}})
    if(next.size>MAX_DELTAS)throw RangeError('Voxel delta budget')
    const dirtyKeys=Object.freeze(keys.filter(k=>dirty.has(k))),target=from+Number(changed.size>0)
    let used=false
    return Object.freeze({from,target,changed:changed.size,keys:dirtyKeys,...(effort?{effort}:{}),
      mesh:key=>meshChunk(chunk(key),(...p)=>sampleFrom(next,...p),position,dims,recipe.materials.length),
      commit(){if(used||revision!==from)throw Error('Stale voxel proposal');used=true;delta=next;revision=target;return snapshot()}})
  }
  return Object.freeze({recipe,keys:Object.freeze(keys),dims:freezeVec(dims),sample,position,lattice,snapshot,prepare,
    get revision(){return revision},
    mesh:key=>meshChunk(chunk(key),(...p)=>sampleFrom(delta,...p),position,dims,recipe.materials.length)})
}
// Six tetrahedra share cube diagonal 0→6 with identical face diagonals in
// every chunk. For each crossing edge interpolate the *same* global samples
// in canonical endpoint order; no independently rounded per-chunk edges.
// Original implementation of elementary linear zero crossing, no copied tables.
const corners=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]]
const tets=[[0,1,2,6],[0,2,3,6],[0,3,7,6],[0,7,4,6],[0,4,5,6],[0,5,1,6]]
const subtract=(a,b)=>a.map((v,i)=>v-b[i])
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
function unit(a){const len=Math.hypot(...a);return len>1e-12?a.map(v=>v/len):null}
// Exact volume fraction of the positive half of a linearly interpolated
// tetrahedron. Reference tetra has determinant1 (volume1/6); its affine
// change of basis to the same mesh tetra cancels in the normalized fraction.
const tetraReference=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]
const determinant=(a,b,c,d)=>Math.abs(dot(subtract(b,a),cross(subtract(c,a),subtract(d,a))))
export function voxelTetraSolidFraction(densities){
  if(!Array.isArray(densities)||densities.length!==4||densities.some(d=>!Number.isFinite(d)||d===0))throw RangeError('Invalid voxel tetra density')
  const rows=densities.map((d,i)=>({d,p:tetraReference[i]})),positive=rows.filter(r=>r.d>0),negative=rows.filter(r=>r.d<0)
  if(!positive.length)return 0
  if(!negative.length)return 1
  const ratio=(a,b)=>a.d/(a.d-b.d)
  if(positive.length===1)return negative.reduce((v,b)=>v*ratio(positive[0],b),1)
  if(negative.length===1)return 1-positive.reduce((v,b)=>v*ratio(negative[0],b),1)
  const [a,b]=positive,[c,d]=negative
  const point=(p,q)=>p.p.map((v,i)=>v+(q.p[i]-v)*ratio(p,q))
  const ac=point(a,c),ad=point(a,d),bc=point(b,c),bd=point(b,d)
  // The clipped wedge is three nonoverlapping tetrahedra.
  return bound(determinant(a.p,b.p,ac,ad)+determinant(b.p,ac,ad,bd)+determinant(b.p,ac,bc,bd),0,1)
}
function editEffort({changed,coords,dims,recipe,mode,material,before,after}){
  // Only cells incident to changed lattice samples can change solid volume.
  // No geometry allocation, native query or hidden edit occurs here.
  const cells=new Map(),volumes=recipe.materials.map(()=>0)
  for(const id of changed){
    const [x,y,z]=coords(id)
    for(let a=x-1;a<=x;a++)for(let b=y-1;b<=y;b++)for(let c=z-1;c<=z;c++)
      if(a>=0&&b>=0&&c>=0&&a<dims[0]&&b<dims[1]&&c<dims[2])cells.set(a+','+b+','+c,[a,b,c])
  }
  const cellVolume=recipe.cellSize**3/6
  const profiles=recipe.materials.map(id=>recipe.mechanics.profiles[id])
  for(const cell of cells.values()){
    const points=corners.map(c=>c.map((v,i)=>v+cell[i]))
    const prev=points.map(p=>before(...p)),next=points.map(p=>after(...p))
    for(const tet of tets){
      if(tet.every(i=>prev[i][0]===next[i][0]))continue
      const a=voxelTetraSolidFraction(tet.map(i=>prev[i][0])),b=voxelTetraSolidFraction(tet.map(i=>next[i][0]))
      const volume=(mode==='dig'?a-b:b-a)*cellVolume
      if(volume< -1e-12)throw Error('Nonmonotonic voxel material edit')
      if(volume<=0)continue
      let mat=material
      if(mode==='dig'){
        // Conservative mixed-cell rule: use hardest OLD positive sample
        // across this actual changed tetra. It cannot underprice mineral
        // extraction next to a softer optical layer.
        mat=tet.map(i=>prev[i]).filter(v=>v[0]>0).map(v=>v[1])
          .reduce((best,m)=>best===null||profiles[m].excavationJPerM3>profiles[best].excavationJPerM3?m:best,null)
        if(mat===null)throw Error('Removed volume without solid material')
      }
      volumes[mat]+=volume
    }
  }
  const materials=Object.freeze(recipe.materials.flatMap((id,i)=>volumes[i]>0?[Object.freeze({id,volumeM3:volumes[i],
    workJ:materialEditWork(profiles[i],mode,volumes[i])})]:[]))
  return Object.freeze({volumeM3:materials.reduce((n,m)=>n+m.volumeM3,0),
    requiredJ:materials.reduce((n,m)=>n+m.workJ,0),spentJ:0,materials})
}
function meshChunk(chunk,sample,position,dims,materialCount=2){
  // Out-of-domain gradients use the same fixed air skirt; no chunk-local
  // derivatives, no terrain height lookup over caves/overhangs.
  const density=(x,y,z)=>x<0||y<0||z<0||x>dims[0]||y>dims[1]||z>dims[2]?-256:sample(x,y,z)[0]
  const start=chunk.map(v=>v*CHUNK),cache=new Map(),buckets=Array.from({length:materialCount},()=>[])
  const compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
  function corner(p){
    const id=p.join(',')
    if(cache.has(id))return cache.get(id)
    const [x,y,z]=p,[d,mat]=sample(...p)
    const normal=[density(x-1,y,z)-density(x+1,y,z),density(x,y-1,z)-density(x,y+1,z),density(x,y,z-1)-density(x,y,z+1)]
    const row={p,d,mat,n:normal};cache.set(id,row);return row
  }
  function crossing(a,b){
    if(compare(a.p,b.p)>0)[a,b]=[b,a]
    const t=a.d/(a.d-b.d)
    const p=position(...a.p.map((v,i)=>v+(b.p[i]-v)*t))
    const normal=unit(a.n.map((v,i)=>v+(b.n[i]-v)*t))
    return {p,n:normal,mat:a.d>0?a.mat:b.mat}
  }
  function triangle(a,b,c,outward){
    let n=unit(cross(subtract(b.p,a.p),subtract(c.p,a.p)))
    if(!n)return // zero area guard; no authored solid from a degenerate edge
    if(dot(n,outward)<0){[b,c]=[c,b];n=n.map(v=>-v)}
    const mat=a.mat===b.mat||a.mat===c.mat?a.mat:b.mat===c.mat?b.mat:Math.min(a.mat,b.mat,c.mat)
    // Dominant-face world UV projection; no chunk-local phase reset. This
    // initial smooth mesh has projection seams, not a triplanar renderer.
    const axis=Math.abs(n[1])>=Math.abs(n[0])&&Math.abs(n[1])>=Math.abs(n[2])?1:Math.abs(n[0])>=Math.abs(n[2])?0:2
    for(const v of [a,b,c]){
      const uv=axis===1?[v.p[0],v.p[2]]:axis===0?[v.p[2],v.p[1]]:[v.p[0],v.p[1]]
      buckets[mat].push(...v.p,...(v.n??n),...uv)
    }
  }
  for(let z=start[2];z<start[2]+CHUNK;z++)for(let y=start[1];y<start[1]+CHUNK;y++)for(let x=start[0];x<start[0]+CHUNK;x++){
    const rows=corners.map(c=>corner([x+c[0],y+c[1],z+c[2]]))
    for(const tet of tets){
      const solid=tet.map(i=>rows[i]).filter(r=>r.d>0),air=tet.map(i=>rows[i]).filter(r=>r.d<0)
      if(!solid.length||!air.length)continue
      const center=r=>r.reduce((a,b)=>a.map((v,i)=>v+b.p[i]/r.length),[0,0,0])
      const outward=subtract(center(air),center(solid))
      if(solid.length===1){const a=solid[0];triangle(...air.map(b=>crossing(a,b)),outward)}
      else if(air.length===1){const a=air[0];triangle(...solid.map(b=>crossing(a,b)),outward)}
      else{
        const [a,b]=solid,[c,d]=air
        const ac=crossing(a,c),ad=crossing(a,d),bc=crossing(b,c),bd=crossing(b,d)
        triangle(ac,ad,bd,outward);triangle(ac,bd,bc,outward)
      }
    }
  }
  const count=buckets.reduce((n,b)=>n+b.length/8,0)
  if(count/3>voxelBudget.maxTrianglesPerChunk)throw Error('Voxel geometry budget')
  const vertices=new Float32Array(count*3),normals=new Float32Array(count*3),uv=new Float32Array(count*2),indices=new Uint32Array(count),groups=[]
  let i=0
  for(let mat=0;mat<buckets.length;mat++){
    const b=buckets[mat],first=i
    for(let j=0;j<b.length;j+=8,i++){
      vertices.set(b.slice(j,j+3),i*3);normals.set(b.slice(j+3,j+6),i*3);uv.set(b.slice(j+6,j+8),i*2);indices[i]=i
    }
    if(i>first)groups.push({start:first,count:i-first,materialIndex:mat})
  }
  return {vertices,normals,uv,indices,groups,triangles:count/3}
}
export function voxelGeometry(mesh){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(mesh.vertices,3))
  geo.setAttribute('normal',new T.BufferAttribute(mesh.normals,3))
  geo.setAttribute('uv',new T.BufferAttribute(mesh.uv,2))
  geo.setIndex(new T.BufferAttribute(mesh.indices,1))
  for(const g of mesh.groups)geo.addGroup(g.start,g.count,g.materialIndex)
  if(mesh.triangles){geo.computeBoundingBox();geo.computeBoundingSphere()}
  return geo
}
// The host owns one existing scene, native terrain port group and fixed tick.
// All initial chunks are resident (<=12). No extra renderer, physics world,
// background ticking, or 3D streaming claim. Edit callback is synchronous;
// host must prohibit edits during physics/render and validate live occupants.
export function createVoxelScene({recipe,snapshot=null,scene,physics,pool,quality=0,admitEdit,homogeneousTerrainMaterials=false}={}){
  if(!scene?.isScene||typeof physics?.addTerrain!=='function'||typeof physics?.removeTerrain!=='function'||
    !integer(quality,0,2)||typeof admitEdit!=='function'||typeof homogeneousTerrainMaterials!=='boolean')throw TypeError('Invalid voxel scene host')
  const field=createVoxelField(recipe,snapshot)
  if(homogeneousTerrainMaterials&&!field.recipe.mechanics)throw RangeError('Homogeneous terrain materials require mechanical profiles')
  const ownedPool=pool??surfacePool(),leases=[]
  const group=new T.Group();group.name='VoxelWorld'
  const rows=new Map(),orphans=new Set()
  let closed=false,failure=null,busy=false,serial=0,remeshes=0
  function release(row){
    if(row.released)return
    if(row.id!==null){if(physics.removeTerrain(row.id)===false)throw Error('Voxel native remove refused');row.id=null}
    row.mesh.removeFromParent();row.mesh.geometry.dispose();row.released=true;orphans.delete(row)
  }
  function stage(key,data){
    const geometry=voxelGeometry(data),mesh=new T.Mesh(geometry,leases.map(l=>l.material))
    mesh.name='Voxel '+key;mesh.castShadow=mesh.receiveShadow=true
    const row={key,data,mesh,released:false,id:data.triangles?'voxel:'+key+':'+(++serial):null}
    // Only a literally homogeneous emitted triangle group receives its
    // exact independently authored mechanical profile. A mixed chunk must
    // remain ONE native trimesh with existing uniform fallback: splitting by
    // material would change native seam contacts. Render geometry unchanged.
    const g=data.groups.length===1?data.groups[0]:null
    const profile=homogeneousTerrainMaterials&&g&&g.start===0&&g.count===data.indices.length
      ?field.recipe.mechanics.profiles[field.recipe.materials[g.materialIndex]]:undefined
    try{if(row.id!==null&&(profile===undefined?physics.addTerrain(row.id,data.vertices,data.indices)
      :physics.addTerrain(row.id,data.vertices,data.indices,profile))===false)throw Error('Voxel native add refused')}
    catch(error){geometry.dispose();throw error}
    orphans.add(row);return row
  }
  function rollback(staged,error){
    const errors=[error]
    for(const row of [...staged].reverse())try{release(row)}catch(e){errors.push(e)}
    if(errors.length>1){failure=new AggregateError(errors,'Voxel native rollback failed');throw failure}
    throw error
  }
  try{
    for(const key of field.recipe.materials)leases.push(ownedPool.acquire(materialCatalogue[key].recipe,quality))
    for(const key of field.keys){const row=stage(key,field.mesh(key));rows.set(key,row);orphans.delete(row);if(row.data.triangles)group.add(row.mesh)}
    scene.add(group)
  }catch(error){
    try{rollback([...rows.values()],error)}finally{for(const l of leases)l.release();if(!pool)ownedPool.dispose()}
  }
  function edit(request){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    busy=true
    try{
      const proposal=field.prepare(request)
      if(proposal.denied)return {status:'denied',reason:'insufficient-work',revision:field.revision,dirty:[],effort:proposal.effort}
      if(!proposal.changed)return {status:'unchanged',revision:field.revision,dirty:[],...(proposal.effort?{effort:proposal.effort}:{})}
      // Admission is host-owned. Never auto-fill through an actor/rigid body.
      // Caller receives exact affected world AABB including interpolation halo.
      const bounds={min:field.position(...request.center.map(v=>v-request.radius-1)),max:field.position(...request.center.map(v=>v+request.radius+1))}
      if(admitEdit(Object.freeze({mode:request.mode,bounds:Object.freeze({min:freezeVec(bounds.min),max:freezeVec(bounds.max)}),revision:proposal.from,...(proposal.effort?{effort:proposal.effort}:{})}))!==true)
        return {status:'denied',revision:field.revision,dirty:[],...(proposal.effort?{reason:'occupied-or-host-denied',effort:proposal.effort}:{})}
      const staged=[]
      try{for(const key of proposal.keys)staged.push(stage(key,proposal.mesh(key)))}
      catch(error){rollback(staged,error)}
      // Both old and staged registrations exist only during this synchronous
      // transaction, without a native tick or render. Commit new visual and
      // physics together. A removal fault cannot be guaranteed reversible:
      // surface access faults closed; caller must stop and dispose/reload.
      try{for(const key of proposal.keys)release(rows.get(key))}
      catch(error){failure=error;for(const row of staged)try{release(row)}catch{};throw error}
      for(const row of staged){rows.set(row.key,row);orphans.delete(row);if(row.data.triangles)group.add(row.mesh)}
      proposal.commit();remeshes+=staged.length
      return {status:'committed',revision:field.revision,changed:proposal.changed,dirty:[...proposal.keys],...(proposal.effort?{effort:{...proposal.effort,spentJ:proposal.effort.requiredJ}}:{})}
    }finally{busy=false}
  }
  function navigationInput(){
    if(closed||failure||busy)throw Error('Voxel scene unavailable')
    const vertices=[],indices=[]
    for(const {data} of rows.values()){const offset=vertices.length/3;for(const v of data.vertices)vertices.push(v);for(const i of data.indices)indices.push(i+offset)}
    return {revision:field.revision,positions:Float32Array.from(vertices),indices:Uint32Array.from(indices)}
  }
  return {edit,snapshot:field.snapshot,navigationInput,lattice:field.lattice,position:field.position,get revision(){return field.revision},get failed(){return failure},
    get stats(){const data=[...rows.values()].map(r=>r.data);return {chunks:rows.size,render:group.children.length,triangles:data.reduce((n,d)=>n+d.triangles,0),
      geometryBytes:data.reduce((n,d)=>n+d.vertices.byteLength+d.normals.byteLength+d.uv.byteLength+d.indices.byteLength,0),remeshes,materials:ownedPool.stats}},
    dispose(){if(closed)return;closed=true;const errors=[];for(const row of new Set([...rows.values(),...orphans]))try{release(row)}catch(e){errors.push(e)}
      group.removeFromParent();for(const l of leases)l.release();if(!pool)ownedPool.dispose();rows.clear()
      if(errors.length)throw new AggregateError(errors,'Voxel disposal incomplete')}}
}
