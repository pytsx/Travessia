// Finite authored objects remain present independently of the moving native
// collider window. Sample the SAME committed voxel triangles at visit start;
// no offscreen native world, simulation, source-height guess or per-frame mesh.
import * as T from '@travessia/engine/three'
import {createVoxelField} from '@travessia/engine/voxel-world'

export function selvaVoxelVisualAnchors(proof,voxel, snapshot){
 const field=createVoxelField(proof.recipe,snapshot),cache=new Map(),ray=new T.Ray(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),hit=new T.Vector3(),normal=new T.Vector3()
 let triangles=0,bytes=0
 const get=key=>{let mesh=cache.get(key);if(!mesh){mesh=field.mesh(key);cache.set(key,mesh);triangles+=mesh.triangles;bytes+=mesh.vertices.byteLength+mesh.indices.byteLength+mesh.normals.byteLength+mesh.uv.byteLength}return mesh}
 const anchors=proof.objects.map(o=>{
  ray.origin.set(o.x,o.y+2,o.z);ray.direction.set(0,-1,0)
  const keys=voxel.keysForBounds({min:[o.x,Math.max(0,o.y-2),o.z],max:[o.x,Math.min(proof.recipe.chunks[1]*8*proof.recipe.cellSize,o.y+2),o.z]})
  let y=-Infinity
  for(const key of keys){const {vertices,indices}=get(key);for(let i=0;i<indices.length;i+=3){
   a.fromArray(vertices,3*indices[i]);b.fromArray(vertices,3*indices[i+1]);c.fromArray(vertices,3*indices[i+2])
   if(ray.intersectTriangle(a,b,c,false,hit)&&hit.y>=o.y-2&&hit.y>y){T.Triangle.getNormal(a,b,c,normal);if(normal.y>=.01)y=hit.y}
  }}
  if(!Number.isFinite(y)||Math.abs(y-o.y)>.12)throw Error('Original visual prop has no committed terrain support')
  return Object.freeze({...o,y,delta:y-o.y})
 })
 return {anchors:Object.freeze(anchors),stats:Object.freeze({rows:anchors.length,sourceChunks:cache.size,triangles,bytes})}
}
