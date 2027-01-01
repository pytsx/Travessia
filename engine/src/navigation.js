// Optional, static pathfinding only. Recast builds a walkable surface;
// Detour returns steering waypoints. The caller still owns collision/motion.
import { init, NavMeshQuery, Raw, Detour, statusDetail, statusFailed, NavMesh, NavMeshParams, FloatArray, IntArray, RecastChunkyTriMesh } from '@recast-navigation/core'
import { generateSoloNavMesh, buildTiledNavMeshRcConfig, generateTileNavMeshData } from '@recast-navigation/generators'

export function navigationGeometry(surface, solids, { extent, spacing, height=1.8, maxStep=.28 }) {
  if (![extent, spacing].every(n => Number.isFinite(n) && n > 0) || 2 * extent / spacing > 244)
    throw new RangeError('Invalid navigation extent')
  const source=solids.map(o => ({ ...o, halfX: o.halfX ?? o.r, halfZ: o.halfZ ?? o.r }))
  // Explicit terrainVertical opt-in only: ordinary solids keep their
  // original conservative horizontal exclusion, even with bottom/top.
  const requested=source.filter(o=>o.terrainVertical!==undefined)
  if(requested.length&&(!Number.isFinite(height)||height<=0||!Number.isFinite(maxStep)||maxStep<0||
    requested.some(o=>!o.terrainVertical||![o.x,o.z,o.halfX,o.halfZ,o.terrainVertical.bottom,o.terrainVertical.top].every(Number.isFinite)||o.halfX<=0||o.halfZ<=0||
      o.terrainVertical.top<=o.terrainVertical.bottom||typeof o.terrainVertical.stepable!=='boolean')))
    throw new RangeError('Invalid navigation structural interval')
  const obstacles=source.filter(o=>Math.abs(o.x)<extent+o.halfX&&Math.abs(o.z)<extent+o.halfZ)
  const vertical=obstacles.filter(o=>o.terrainVertical!==undefined)
  const positions=[],indices=[]
  const vertex=(x,z,y=surface.height(x,z))=>{
    indices.push(positions.length/3)
    positions.push(x,y,z)
  }
  const horizontal=vertical.length?obstacles.filter(o=>o.terrainVertical===undefined):obstacles
  for(let z=-extent;z<extent;z+=spacing)
    for(let x=-extent;x<extent;x+=spacing){
      const right=x+spacing,bottom=z+spacing
      const intersects=o=>x<o.x+o.halfX&&right>o.x-o.halfX&&z<o.z+o.halfZ&&bottom>o.z-o.halfZ
      // Conservatively discard intersecting terrain cells. Recast adds the
      // character radius clearance; Rapier remains authoritative on motion.
      if(horizontal.some(intersects))continue
      if(vertical.length&&vertical.some(intersects)){
        // Use the same four terrain samples and triangulation emitted here.
        // A low broad step or overhead clearance is not a wall. This remains
        // a ground-surface route estimate, not walkable upper-storey geometry.
        const a=surface.height(x,z),b=surface.height(x,bottom),c=surface.height(right,z),d=surface.height(right,bottom)
        const lo=Math.min(a,b,c,d),hi=Math.max(a,b,c,d)
        if(!Number.isFinite(lo)||!Number.isFinite(hi))throw RangeError('Invalid structural navigation ground')
        const intervals=vertical.filter(intersects).map(o=>o.terrainVertical)
        const lowStep=q=>q.stepable&&q.top<=lo+maxStep
        // A low step raises the local standing envelope for a ceiling
        // in the same raster cell. Test the combined native intervals,
        // not just each part in isolation. The .015m KCC skin is reserved.
        const standing=intervals.reduce((y,q)=>lowStep(q)?Math.max(y,q.top):y,hi)
        if(intervals.some(q=>q.top>lo&&!lowStep(q)&&q.bottom<=standing+height+.015))continue
        vertex(x,z,a);vertex(x,bottom,b);vertex(right,z,c)
        vertex(right,bottom,d);vertex(right,z,c);vertex(x,bottom,b)
      }else{
        vertex(x,z);vertex(x,bottom);vertex(right,z)
        vertex(right,bottom);vertex(right,z);vertex(x,bottom)
      }
    }
  return {positions,indices}
}

let ready
export const prepareNavigation = () => (ready ??= init())
const finitePoint = p => p && [p.x,p.y,p.z].every(Number.isFinite)
const distanceXZ = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const incomplete = status => [Detour.DT_PARTIAL_RESULT,Detour.DT_BUFFER_TOO_SMALL,Detour.DT_OUT_OF_NODES]
  .some(detail=>statusDetail(status,detail))

// Triangle winding must point upwards on a walkable floor. Flatten indexed
// input so each submitted index names one actual vertex in the WASM buffer.
// Bound both raster size and triangle count before native allocation.
function geometry(positions,indices,cellSize) {
  if (!positions?.length || positions.length%3 || !indices?.length || indices.length%3 || indices.length>360000)
    throw new RangeError('Invalid or oversized navigation geometry')
  const count=positions.length/3
  if (count>360000) throw new RangeError('Oversized navigation vertices')
  const vertices=new Float32Array(indices.length*3), triangles=new Uint32Array(indices.length)
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity,low=Infinity,high=-Infinity
  for(let i=0;i<indices.length;i++){
    const v=indices[i]
    if(!Number.isInteger(v)||v<0||v>=count) throw new RangeError('Invalid navigation index')
    const x=positions[v*3],y=positions[v*3+1],z=positions[v*3+2]
    if(![x,y,z].every(Number.isFinite)||Math.max(Math.abs(x),Math.abs(y),Math.abs(z))>100000)
      throw new RangeError('Invalid navigation position')
    vertices[i*3]=x;vertices[i*3+1]=y;vertices[i*3+2]=z;triangles[i]=i
    left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,z);top=Math.max(top,z)
    low=Math.min(low,y);high=Math.max(high,y)
  }
  if(!(right>left&&top>bottom)||Math.ceil((right-left)/cellSize+1)*Math.ceil((top-bottom)/cellSize+1)>262144||high-low>100)
    throw new RangeError('Navigation raster exceeds the pilot budget')
  return {vertices,triangles}
}

/**
 * Prepare a bounded immutable navmesh from authoritative triangles.
 * Path queries return null when either endpoint is absent, too far from a
 * polygon, disconnected, or truncated. Do not turn a partial corridor into
 * an apparently completed route. All native query arrays are freed.
 */
export async function createNavigationMesh({positions,indices,cellSize=0.5,cellHeight=0.2,
  radius=0.36,height=1.8,maxStep=0.28,maxSlope=45,snapDistance=0.75}={}) {
  if(![cellSize,cellHeight,radius,height,maxStep,maxSlope,snapDistance].every(Number.isFinite)||
    cellSize<0.1||cellSize>2||cellHeight<0.05||cellHeight>1||radius<=0||radius>2||
    height<radius*2||height>5||maxStep<0||maxStep>1||maxSlope<=0||maxSlope>60||snapDistance<=0||snapDistance>2)
    throw new RangeError('Invalid navigation dimensions')
  const {vertices,triangles}=geometry(positions,indices,cellSize)
  await prepareNavigation()
  const result=generateSoloNavMesh(vertices,triangles,{
    cs:cellSize,ch:cellHeight,walkableRadius:Math.ceil(radius/cellSize),
    walkableHeight:Math.max(3,Math.ceil(height/cellHeight)),walkableClimb:Math.floor(maxStep/cellHeight),
    walkableSlopeAngle:maxSlope,maxEdgeLen:Math.ceil(12/cellSize),maxSimplificationError:0.75,
    minRegionArea:4,mergeRegionArea:12,
  })
  if(!result.success)return null
  const mesh=result.navMesh
  return nativePathQuery(mesh,{cellHeight,maxStep,snapDistance})
}

// One native Detour query contract shared by solo and resident tiled meshes.
// Path is complete or null, never a partial corridor.
function nativePathQuery(mesh,{cellHeight,maxStep,snapDistance}) {
  let query
  try { query=new NavMeshQuery(mesh,{maxNodes:2048}) }
  catch(error){ mesh.destroy();throw error }
  let disposed=false
  const halfExtents={x:snapDistance,y:Math.max(0.5,maxStep+cellHeight*2),z:snapDistance}
  const near=(position)=>{
    const found=query.findNearestPoly(position,{halfExtents})
    return found.success&&found.nearestRef&&finitePoint(found.nearestPoint)&&
      distanceXZ(position,found.nearestPoint)<=snapDistance&&Math.abs(position.y-found.nearestPoint.y)<=halfExtents.y
      ?found:null
  }
  function path(start,end){
    if(disposed||!finitePoint(start)||!finitePoint(end))return null
    const a=near(start),b=near(end)
    if(!a||!b)return null
    let corridor,straight
    try{
      corridor=query.findPath(a.nearestRef,b.nearestRef,a.nearestPoint,b.nearestPoint,{maxPathPolys:256})
      if(!corridor.success||incomplete(corridor.status)||!corridor.polys.size||
        corridor.polys.get(corridor.polys.size-1)!==b.nearestRef)return null
      straight=query.findStraightPath(a.nearestPoint,b.nearestPoint,corridor.polys,{maxStraightPathPoints:128})
      if(!straight.success||incomplete(straight.status)||!straight.straightPathCount||
        !(straight.straightPathFlags.get(straight.straightPathCount-1)&Detour.DT_STRAIGHTPATH_END))return null
      const points=[]
      for(let i=0;i<straight.straightPathCount;i++){
        const point={x:straight.straightPath.get(i*3),y:straight.straightPath.get(i*3+1),z:straight.straightPath.get(i*3+2)}
        if(!finitePoint(point))return null
        points.push(point)
      }
      return distanceXZ(points.at(-1),end)<=snapDistance?points:null
    }finally{
      corridor?.polys.destroy()
      straight?.straightPath.destroy()
      straight?.straightPathFlags.destroy()
      straight?.straightPathRefs.destroy()
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    const filter=query.defaultFilter.raw
    query.destroy()
    Raw.destroy(filter)
    mesh.destroy()
  }
  return {path,dispose}
}


// Existing conservative terrain raster, translated to one real tile with
// border context for Recast native cross-tile portal stitching. Outer world
// cells are clipped rather than fabricating terrain beyond the authored domain.
export function navigationTileGeometry(surface,solids,{originX,originZ,tileX,tileZ,tileSize,columns,rows,spacing=.5,border=2,height=1.8,maxStep=.28}){
  if(![originX,originZ,tileSize,spacing,border].every(Number.isFinite)||tileSize<=0||spacing<=0||border<0||
     ![tileX,tileZ,columns,rows].every(Number.isSafeInteger)||tileX<0||tileZ<0||tileX>=columns||tileZ>=rows||
     !Number.isInteger(tileSize/spacing)||!Number.isInteger(border/spacing))throw new RangeError('Invalid navigation tile')
  const cx=originX+(tileX+.5)*tileSize,cz=originZ+(tileZ+.5)*tileSize
  const geometry=navigationGeometry({height:(x,z)=>surface.height(x+cx,z+cz)},solids.map(o=>({...o,x:o.x-cx,z:o.z-cz})),{extent:tileSize/2+border,spacing,height,maxStep})
  const {positions,indices}=geometry
  for(let i=0;i<positions.length;i+=3){positions[i]+=cx;positions[i+2]+=cz}
  const maxX=originX+columns*tileSize,maxZ=originZ+rows*tileSize
  const inside=i=>positions[i*3]>=originX&&positions[i*3]<=maxX&&positions[i*3+2]>=originZ&&positions[i*3+2]<=maxZ
  const clipped=[]
  for(let i=0;i<indices.length;i+=3)if(inside(indices[i])&&inside(indices[i+1])&&inside(indices[i+2]))clipped.push(indices[i],indices[i+1],indices[i+2])
  return {positions,indices:clipped}
}

// Native Detour tiled topology. Recast generates each bounded tile from its
// own border geometry; addTile/removeTile own native portal links. The host
// controls residency and physical authority. No route through unloaded tiles.
export async function createTiledNavigationMesh({originX,originZ,minY,maxY,columns,rows,tileSize=64,cellSize=.25,cellHeight=.15,
  radius=.36,height=1.8,maxStep=.28,maxSlope=45,snapDistance=.75}={}){
  if(![originX,originZ,minY,maxY,tileSize,cellSize,cellHeight,radius,height,maxStep,maxSlope,snapDistance].every(Number.isFinite)||
     ![columns,rows].every(n=>Number.isSafeInteger(n)&&n>0&&n<=16)||columns*rows>64||
     tileSize<=0||!Number.isInteger(tileSize/cellSize)||cellSize<.1||cellSize>2||cellHeight<.05||cellHeight>1||
     radius<=0||radius>2||height<radius*2||height>5||maxStep<0||maxStep>1||maxSlope<=0||maxSlope>60||
     snapDistance<=0||snapDistance>2||maxY<=minY||maxY-minY>100||
     (Math.ceil(tileSize/cellSize)+2*(Math.ceil(radius/cellSize)+3))**2>262144)throw new RangeError('Invalid tiled navigation dimensions')
  await prepareNavigation()
  const {config,orig,maxTiles,maxPolysPerTile}=buildTiledNavMeshRcConfig({
    recastConfig:{cs:cellSize,ch:cellHeight,tileSize:tileSize/cellSize,walkableRadius:Math.ceil(radius/cellSize),
      walkableHeight:Math.max(3,Math.ceil(height/cellHeight)),walkableClimb:Math.floor(maxStep/cellHeight),
      walkableSlopeAngle:maxSlope,maxEdgeLen:Math.ceil(12/cellSize),maxSimplificationError:.75,minRegionArea:4,mergeRegionArea:12},
    navMeshBounds:[[originX,minY,originZ],[originX+columns*tileSize,maxY,originZ+rows*tileSize]]
  })
  const mesh=new NavMesh(),params=NavMeshParams.create({orig,tileWidth:tileSize,tileHeight:tileSize,maxTiles,maxPolys:maxPolysPerTile})
  try{
    if(!mesh.initTiled(params))throw Error('Could not initialize tiled navigation')
  }catch(error){mesh.destroy();Raw.destroy(config);throw error}
  finally{Raw.destroy(params.raw)}
  let query
  try{query=nativePathQuery(mesh,{cellHeight,maxStep,snapDistance})}
  catch(error){Raw.destroy(config);throw error}
  let disposed=false,revision=0
  const tiles=new Map(),key=(x,z)=>x+','+z
  const valid=(x,z)=>[x,z].every(Number.isSafeInteger)&&x>=0&&x<columns&&z>=0&&z<rows
  function add(x,z,input){
    if(disposed||!valid(x,z)||tiles.has(key(x,z)))throw Error('Invalid navigation tile add')
    if(!input?.indices?.length){tiles.set(key(x,z),null);revision++;return false}
    const {vertices,triangles}=geometry(input.positions,input.indices,cellSize)
    const arrays=[new FloatArray(),new IntArray()],chunky=new RecastChunkyTriMesh()
    try{
      arrays[0].copy(vertices);arrays[1].copy(new Int32Array(triangles))
      if(!chunky.init(arrays[0],arrays[1],triangles.length/3,256))throw Error('Invalid tiled navigation triangles')
      const bx=originX+x*tileSize,bz=originZ+z*tileSize
      const result=generateTileNavMeshData(arrays[0],arrays[1],config,chunky,
        {x,y:z,bmin:[bx,minY,bz],bmax:[bx+tileSize,maxY,bz+tileSize]},{buildBvTree:true})
      if(!result.success)throw Error('Navigation tile failed: '+result.error)
      if(!result.data){tiles.set(key(x,z),null);revision++;return false}
      const joined=mesh.addTile(result.data,Detour.DT_TILE_FREE_DATA,0)
      if(statusFailed(joined.status)||!joined.tileRef){result.data.destroy();throw Error('Could not attach navigation tile')}
      tiles.set(key(x,z),joined.tileRef)
      revision++
      return true
    }finally{chunky.destroy();for(const a of arrays)a.destroy()}
  }
  function remove(x,z){
    const k=key(x,z)
    if(disposed||!tiles.has(k))return false
    const ref=tiles.get(k)
    if(ref){const removed=mesh.removeTile(ref);Raw.destroy(removed.raw)}
    tiles.delete(k);revision++;return true
  }
  return {add,remove,path:query.path,has:(x,z)=>tiles.has(key(x,z)),get count(){return tiles.size},get nativeCount(){return [...tiles.values()].filter(Boolean).length},
    get revision(){return revision},
    dispose(){if(disposed)return;disposed=true;revision++;tiles.clear();query.dispose();Raw.destroy(config)}}
}

// Budget path requests per fixed tick. A moving destination invalidates a
// cached corridor even if the gameplay object is reused.
export function routePlanner(mesh, surface, { agents, queries, inside = () => true,
  stats = { queries: 0, routes: 0, detours: 0, fallbacks: 0 } }) {
  if (![agents, queries].every(n => Number.isSafeInteger(n) && n >= 0))
    throw new RangeError('Invalid navigation budget')
  let remaining = 0
  // A planner only owns corridors it queried against its current topology.
  // Keep this metadata private; actor navigation snapshots retain their shape.
  const topology = new WeakMap()
  const point = ({ x, z }) => ({ x, y: surface.height(x, z), z })
  function waypoint(actor, target, index) {
    if (index >= agents || !inside(actor) || !inside(target)) {
      actor.navigation = null
      return target
    }
    let route = actor.navigation
    const revision = mesh.revision
    if (route && (!topology.has(route) || topology.get(route) !== revision))
      actor.navigation = route = null
    if (route?.target !== target || distanceXZ(route, target) > 0.75) {
      if (remaining <= 0) return target
      remaining--
      stats.queries++
      let points
      try { points = mesh.path(point(actor), point(target)) }
      catch { /* Unreachable or unloaded tile. Keep the local steering target. */ }
      if (points) {
        stats.routes++
        if (points.length > 2) stats.detours++
      } else stats.fallbacks++
      route = actor.navigation = { target, x: target.x, z: target.z, points: points ?? [], index: 0 }
      topology.set(route, revision)
    }
    while (route.index < route.points.length && distanceXZ(actor, route.points[route.index]) < 0.08)
      route.index++
    return route.points[route.index] ?? target
  }
  return { waypoint, stats, begin() { remaining = queries }, dispose: () => mesh.dispose() }
}

// A distant agent amortizes a longer capsule sweep over several visual ticks.
export function advanceAgent(controller, actor, goal, dt, { speed, range, index, urgent, axis = 1 }) {
  const batch = range < 32 || urgent || actor.grounded === false ? 1 : range < 105 ? 3 : 10
  const plan = (actor.plan ??= { remaining: 0 })
  if (plan.remaining <= 0 || batch === 1 || plan.goal !== goal || plan.remaining > batch * dt + 0.001) {
    const ticks = plan.goal ? batch : 1 + index % batch
    const duration = Math.max(dt, Math.min(ticks * dt, 0.18))
    const amount = Math.min(1, speed * duration / Math.max(distanceXZ(actor, goal), 1e-6))
    const dx = (goal.x - actor.x) * amount, dz = (goal.z - actor.z) * amount
    actor.yaw = Math.atan2(dx, -axis * dz)
    const { x, y, z, vy, support, r, grounded } = actor
    Object.assign(plan, { x, y, z, vy, support, r, grounded, goal, remaining: duration })
    controller.step(plan, duration, { dx, dz })
    actor.moving = plan.moving
    if (actor.moving > 0.01) actor.travel = axis === 1 ? plan.travel : Math.PI - plan.travel
  }
  const fraction = Math.min(1, dt / plan.remaining)
  for (const axis of ['x', 'y', 'z']) actor[axis] += (plan[axis] - actor[axis]) * fraction
  actor.support = (actor.support || 0) + (plan.support - (actor.support || 0)) * fraction
  actor.grounded = plan.grounded
  actor.vy = plan.vy
  plan.remaining = Math.max(0, plan.remaining - dt - 1e-10)
}
