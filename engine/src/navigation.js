// Optional, static pathfinding only. Recast builds a walkable surface;
// Detour returns steering waypoints. The caller still owns collision/motion.
import { init, NavMeshQuery, Raw, Detour, statusDetail } from '@recast-navigation/core'
import { generateSoloNavMesh } from '@recast-navigation/generators'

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
