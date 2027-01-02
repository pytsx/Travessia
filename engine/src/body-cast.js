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
function compact(detail){
  const lock=new Uint8Array(detail.points.length/3)
  for(const row of Object.values(detail.oral))for(const i of row)lock[i]=1
  const [faces]=MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(detail.indices),
    detail.points,3,new Float32Array(0),0,[],lock,48000,.01)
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
