import { strict as assert } from 'node:assert'
import * as T from '@travessia/engine/three'
import { terrainHorizon } from '../engine/src/terrain-horizon.js'
import { terrainSurfaceSteps } from '../engine/src/terrain-surface.js'
import { finishSteps } from '../engine/src/preparation.js'
import { relief, extent, resolution as n } from '../games/divina-comedia/src/relevo.js'
import { gameSpec } from '../games/divina-comedia/game.js'
import { riverContinuationLand } from '../engine/src/river-continuation.js'
import { continuationFor } from '../games/divina-comedia/src/paisagem.js'

// Independent first-hit check on the complete native triangle mesh.
// Enumerate cells along the segment and intersect both triangles, front side only.
const a=new T.Vector3(), b=new T.Vector3(), c=new T.Vector3(), hit=new T.Vector3()
const ray=new T.Ray(), delta=new T.Vector3(), end=new T.Vector3(),cam=new T.PerspectiveCamera(70,16/9,.06,360)
function intercept(geo,eye,target,step){
  delta.subVectors(target,eye)
  const length=delta.length()
  ray.set(eye,delta.normalize())
  const p=geo.attributes.position,ids=geo.index.array
  let i=Math.floor((eye.x+extent)/step),j=Math.floor((eye.z+extent)/step)
  let t=0
  while(t<length && i>=0 && j>=0 && i<n && j<n){
    for(let k=(j*n+i)*6,last=k+6;k<last;k+=3){
      a.fromBufferAttribute(p,ids[k])
      b.fromBufferAttribute(p,ids[k+1])
      c.fromBufferAttribute(p,ids[k+2])
      if(ray.intersectTriangle(a,b,c,true,hit)){
        const depth=hit.distanceTo(eye)
        return depth>.06 && depth<length*.801
      }
    }
    const u=delta.x ? ((i+Number(delta.x>0))*step-extent-eye.x)/delta.x : Infinity
    const v=delta.z ? ((j+Number(delta.z>0))*step-extent-eye.z)/delta.z : Infinity
    t=Math.min(u,v)
    if(u<=v)i+=Math.sign(delta.x)
    if(v<=u)j+=Math.sign(delta.z)
  }
  return false
}
const maskAt=()=>{}
function grid(geometry,cols,width,height){
 const boxes=[],vertex=new T.Vector3()
 for(let j=0;j<n;j+=height)for(let i=0;i<cols;i+=width){
   const box=new T.Box3()
   for(let v=j;v<=j+height;v++)for(let u=i;u<=i+width;u++)
     box.expandByPoint(vertex.fromBufferAttribute(geometry.attributes.position,v*(cols+1)+u))
   boxes.push(cols===n ? box.expandByScalar(.06) : box)
 }
 return boxes
}
const output=[]
for(let chapter=0;chapter<8;chapter++)for(const seed of [234890+chapter,78113+chapter]){
 const field=relief(chapter,seed)
 const geo=finishSteps(terrainSurfaceSteps({field,extent,resolution:n,maskAt}))
 const mat=new T.MeshStandardMaterial()
 const horizon=terrainHorizon(new T.Mesh(geo,mat),n)
 const continuation=continuationFor({i:chapter,field})
 const extra=riverContinuationLand(geo,continuation,maskAt)
 const boxes=[grid(geo,n,4,4),extra.flatMap(g=>grid(g,continuation.recipe.columns,6,12))]
 const sampled=[0,0]
 let poses=0,rays=0
 for(let frame=0;frame<16;frame++){
   const x=41.23*Math.sin(frame*.85+chapter),z=frame%2?field.river(x)+1.8:46.73*Math.cos(frame*1.11)
   const p=cam.position
   p.set(x,field.height(x,z)+1.67,z)
   cam.lookAt(x+Math.sin(frame*1.54),p.y-.16,z+Math.cos(frame*1.54))
   cam.updateMatrixWorld()
   const test=horizon(cam)
   if(!test)continue
   poses++
   for(let side=0;side<2;side++){
     const list=boxes[side],start=(frame*103+seed)%list.length
     for(let i=0,taken=0;i<list.length && taken<10;i++){
       const box=list[(i*157+start)%list.length]
       if(!test(box))continue
       sampled[side]++
       taken++
       for(let k=0;k<9;k++){
         if(k===8)box.getCenter(end)
         else end.set(k&1?box.min.x:box.max.x,k&2?box.min.y:box.max.y,k&4?box.min.z:box.max.z)
         assert.ok(intercept(geo,p,end,field.step),JSON.stringify({chapter,seed,frame,p,box,k}))
         rays++
       }
     }
   }
 }
 assert.ok(poses>0 && rays>0)
 output.push({biome:gameSpec.variants[chapter].biome,seed,poses,ground:sampled[0],continuations:sampled[1],rays})
 for(const g of [geo,...extra])g.dispose()
 mat.dispose()
}
console.log(JSON.stringify(output,null,2))
