import {MeshoptSimplifier} from 'meshoptimizer/simplifier'
import * as T from 'three'
import {compileHumanBody} from './body-factory.js'
import {motionRest} from './motion-rest.js'
import {measureBody} from './body-physics.js'

// Authored animation tracks operate in fixed local frames. Adapt the bone
// sockets, never import a second skin. Both detail levels use the same rig.
function bindMotion(source){
  const rig=motionRest(source.rig),landmarks={},world=[]
  for(const [name,parent,p,q] of rig){
    const m=new T.Matrix4().compose(new T.Vector3(...p),new T.Quaternion(...q).normalize(),new T.Vector3(1,1,1))
    if(parent>=0)m.premultiply(world[parent])
    world.push(m)
    landmarks[name]=new T.Vector3().setFromMatrixPosition(m).toArray()
  }
  const physics=measureBody({...source,rig},landmarks,source.recipe.body.fat)
  physics.proportions=source.physics.proportions
  return {...source,body:source.recipe.body,rig,physics,pelvisDelta:null}
}

// Retain the full surface for close-ups. Collapse triangles only after
// measuring the closed skin, retaining each surviving vertex's weights.
// A global simplification with locked lip vertices would also change the
// sampled limbs and their fitted contact volumes. Keep the original pass,
// replacing only the patch bounded by edges common to both triangulations.
function oralLOD(detail,lock){
  const source=Uint32Array.from(detail.indices)
  const [base]=MeshoptSimplifier.simplify(source,detail.points,3,48000,.01)
  const [mouth]=MeshoptSimplifier.simplifyWithAttributes(source,detail.points,3,
    new Float32Array(0),0,[],lock,48000,.01)
  const n=lock.length
  function edges(faces){
    const map=new Map()
    for(let i=0;i<faces.length;i+=3)for(let k=0;k<3;k++){
      const a=faces[i+k],b=faces[i+(k+1)%3]
      map.set(a*n+b,i)
    }
    return map
  }
  const before=edges(base),after=edges(mouth)
  const replace=new Set(),patch=new Set()
  // Flood both triangulations from the new lip rows. A matching oriented
  // half-edge gives us exactly the same side of the border on the old LOD.
  for(const [edge,i] of after)if(lock[edge%n])patch.add(i)
  function flood(faces,region,map,other,adjacent){
    for(const i of region)for(let k=0;k<3;k++){
      const a=faces[i+k],b=faces[i+(k+1)%3]
      const peer=other.get(a*n+b)
      if(peer!==undefined)adjacent.add(peer)
      else if(map.has(b*n+a))region.add(map.get(b*n+a))
    }
  }
  let prior
  do{
    prior=patch.size
    flood(mouth,patch,after,before,replace)
    flood(base,replace,before,after,patch)
  }while(patch.size!==prior)
  const result=[]
  for(let i=0;i<base.length;i+=3)if(!replace.has(i))result.push(base[i],base[i+1],base[i+2])
  for(const i of patch)result.push(mouth[i],mouth[i+1],mouth[i+2])
  // Pay for the extra lip samples from the head's own triangle budget.
  // Keep the neckline fixed, including all triangles shared with the body.
  const head=[],body=[]
  for(let i=0;i<result.length;i+=3){
    const a=result[i],b=result[i+1],c=result[i+2]
    const part=Math.min(a,b,c)<detail.bodyCount?body:head
    part.push(a,b,c)
  }
  const [reduced]=MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(head),detail.points,3,
    new Float32Array(0),0,[],lock,base.length-body.length,.05,['LockBorder'])
  return body.concat(Array.from(reduced))
}

function compact(detail){
  const lock=new Uint8Array(detail.points.length/3)
  for(const row of Object.values(detail.oral))for(const i of row)lock[i]=1
  const faces=oralLOD(detail,lock)
  const result={...detail,detail,indices:[],bodyCount:0}
  const ids=new Set(faces),map=new Uint32Array(detail.points.length/3)
  let n=0
  for(let i=0;i<map.length;i++)if(ids.has(i)){
    map[i]=n++
    if(i<detail.bodyCount)result.bodyCount++
  }
  for(const id of faces)result.indices.push(map[id])
  result.oral=Object.fromEntries(Object.entries(detail.oral).map(([key,row])=>[key,row.map(i=>map[i])]))
  const fields={points:3,pattern:3,normals:3,weights:4,joints:4,scalp:1,lipTint:1,occlusion:1,pigment:3,pivots:4,beds:3,cells:3}
  for(const [key,stride] of Object.entries(fields)){
    const a=detail[key]
    if(!a)continue
    const out=new a.constructor(stride*(key==='beds'||key==='cells'?result.bodyCount:n))
    for(const id of ids)if(id*stride<a.length){
      for(let j=0;j<stride;j++)out[map[id]*stride+j]=a[id*stride+j]
    }
    result[key]=out
  }
  return result
}

// Translate the previous character.body fields into the same recipe path.
export function generatedVariant(model,body){
  return compact(bindMotion(compileHumanBody(null,{model,body})))
}

let shared
export async function generatedCast(){
  await MeshoptSimplifier.ready
  const model=id=>generatedVariant(id,undefined)
  return shared??={man:model('man'),woman:model('woman')}
}
