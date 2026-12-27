// Optional semantic optical targets. The engine reads presentation geometry
// and the actual camera ray, never player aim, AI, combat or transforms.
// Host owns relation/alive state and optional collision visibility.
import * as T from 'three'

const visible=(mesh,root)=>{
  for(let o=mesh;o;o=o.parent){
    if(!o.visible)return false
    if(o===root)return true
  }
  return false
}
function visibleRoot(root){
  for(let o=root;o;o=o.parent)if(!o.visible)return false
  return !!root.parent
}
function visibleMaterial(hit){
  const list=hit.object.material
  const mat=Array.isArray(list)?list[hit.face?.materialIndex??0]:list
  return mat?.visible!==false&&mat?.depthWrite!==false&&(!mat?.transparent||mat.opacity>=.65)
}

// Scene-local explicit object selection. Static batched meshes retain their
// original shared geometry/material and local transform as query-only parts;
// no duplicate rendered mesh, vertex buffers or physics body is created.
const sceneObjects=new WeakMap()
export function registerOpticalObject(scene,root,{id,object=null,batched=false}={}){
  if(!scene?.isScene||!root?.parent||id==null)throw TypeError('optical object')
  root.updateWorldMatrix(true,true)
  const box=new T.Box3().setFromObject(root),sphere=box.getBoundingSphere(new T.Sphere())
  if(!Number.isFinite(sphere.radius)||sphere.radius<=0||sphere.radius>12)return false
  const inverse=root.matrixWorld.clone().invert(),localCenter=sphere.center.clone().applyMatrix4(inverse)
  const parts=[]
  if(batched)root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isSkinnedMesh||!visible(mesh,root)||mesh.material?.transparent||mesh.material?.depthWrite===false)return
    const query=new T.Mesh(mesh.geometry,mesh.material)
    query.matrixAutoUpdate=false;query.layers.mask=mesh.layers.mask
    parts.push({query,local:inverse.clone().multiply(mesh.matrixWorld)})
  })
  const records=sceneObjects.get(scene)??[]
  if(!sceneObjects.has(scene))sceneObjects.set(scene,records)
  records.push({id,object,root,parts,localCenter,radius:sphere.radius})
  return true
}
const objectCenter=new T.Vector3()
export function registeredOpticalObjects(scene,cameraPosition){
  const result=[]
  for(const record of sceneObjects.get(scene)??[]){
    const {root,id,object,parts,localCenter,radius}=record
    let owner=root,shown=true
    while(owner&&owner!==scene){if(!owner.visible){shown=false;break}owner=owner.parent}
    if(!shown||owner!==scene)continue
    objectCenter.copy(localCenter).applyMatrix4(root.matrixWorld)
    if(cameraPosition&&objectCenter.distanceToSquared(cameraPosition)>(45+radius)**2)continue
    result.push({id,object,root,parts,relation:'object',alive:true,center:objectCenter.toArray(),radius})
  }
  return result
}

export function createOpticalTargetResolver(){
  const raycaster=new T.Raycaster(),sphere=new T.Sphere(),point=new T.Vector3(),cameraPos=new T.Vector3(),rotation=new T.Quaternion()
  const candidates=[],hits=[],projected=new T.Vector3()
  const roi=.12
  let lastAt=-Infinity,last=null,lastCamera=null
  const reset=()=>{lastAt=-Infinity;last=null;lastCamera=null}
  return {
    reset,
    sample(camera,targets,time,{clearSegment}={}){
      if(!Number.isFinite(time)||!camera?.isPerspectiveCamera||!Array.isArray(targets))throw TypeError('optical targets')
      if(time<lastAt)reset()
      // Matrices are current from the presentation host. Never update the
      // gameplay camera or actor in the resolver.
      raycaster.setFromCamera({x:0,y:0},camera)
      raycaster.layers.mask=camera.layers.mask
      raycaster.near=Math.max(.05,camera.near);raycaster.far=Math.min(45,camera.far)
      const origin=raycaster.ray.origin
      const broadphase=t=>{
        if(!['hostile','neutral','object'].includes(t?.relation)||t.alive!==true||!t.root||!visibleRoot(t.root)||!Array.isArray(t.center)||t.center.length!==3||!t.center.every(Number.isFinite)||!Number.isFinite(t.radius)||t.radius<=0||t.radius>12)return null
        sphere.center.fromArray(t.center)
        const depth=-projected.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse).z
        if(depth<=0||depth>raycaster.far+t.radius)return null
        sphere.radius=t.radius+roi*depth*Math.max(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5])
        const entry=raycaster.ray.intersectSphere(sphere,point)
        if(!entry)return null
        const distance=entry.distanceTo(origin)
        return distance<=raycaster.far?distance:null
      }
      const cached=last&&targets.find(t=>t.id===last.id&&t.root===last.root)
      if(lastCamera===camera&&time-lastAt<.085&&cameraPos.distanceToSquared(origin)<.0225&&Math.abs(rotation.dot(camera.quaternion))>.99995){
        if(!last)return null
        if(cached&&broadphase(cached)!==null&&cached.center.every((x,i)=>Math.abs(x-last.center[i])<.1)&&(!clearSegment||clearSegment(origin,last.point,cached))){
          projected.copy(last.point).project(camera)
          const region=Math.hypot(projected.x,projected.y)
          const depth=-point.copy(last.point).applyMatrix4(camera.matrixWorldInverse).z
          if(region<=roi&&depth>=.2)return Object.freeze({...last.result,distance:depth,uv:Object.freeze([.5+projected.x*.5,.5+projected.y*.5])})
        }
      }
      lastAt=time;lastCamera=camera;cameraPos.copy(origin);rotation.copy(camera.quaternion);last=null
      candidates.length=0
      for(const target of targets){
        const distance=broadphase(target)
        if(distance!==null)candidates.push({target,distance})
      }
      candidates.sort((a,b)=>a.distance-b.distance)
      let bestScore=Infinity
      for(const {target} of candidates.slice(0,8)){
        // Central attention region, not a single pixel. Prioritize central
        // actual surface, then a bounded target-centre/cross sample. Relevance
        // is only a small tiebreak inside the same gaze field.
        let hit=null,uv=[.5,.5],score=Infinity
        projected.fromArray(target.center).project(camera)
        const radius=Math.hypot(projected.x,projected.y)
        const factor=radius>roi?roi/radius:1
        const rays=[[0,0],[projected.x*factor,projected.y*factor],[-.085,0],[.085,0],[0,-.085],[0,.085],[-.065,-.065],[.065,-.065],[-.065,.065],[.065,.065]].sort((a,b)=>Math.hypot(...a)-Math.hypot(...b))
        const meshes=[]
        target.root.traverse(o=>{if(o.isMesh&&visible(o,target.root)&&o.layers.test(camera.layers))meshes.push(o)})
        for(const {query,local} of target.parts??[]){query.matrixWorld.multiplyMatrices(target.root.matrixWorld,local);if(query.layers.test(camera.layers))meshes.push(query)}
        const sampled=new Set()
        for(const [x,y] of rays){
          const angle=Math.hypot(x,y)
          if(!Number.isFinite(angle)||angle>roi+.0001)continue
          const key=x.toFixed(3)+':'+y.toFixed(3);if(sampled.has(key))continue;sampled.add(key)
          raycaster.setFromCamera({x,y},camera);hits.length=0
          for(const mesh of meshes)raycaster.intersectObject(mesh,false,hits)
          hits.sort((a,b)=>a.distance-b.distance)
          const candidate=hits.find(h=>visibleMaterial(h)&&h.distance<=raycaster.far&&(!clearSegment||clearSegment(origin,h.point,target)))
          if(!candidate)continue
          const cost=angle*8+candidate.distance*.02-(target.prompt?.04:0)
          if(cost<score){hit=candidate;uv=[.5+x*.5,.5+y*.5];score=cost}
          // Rays are sorted by centrality. Stop at the first real surface.
          break
        }
        raycaster.setFromCamera({x:0,y:0},camera)
        if(!hit||score>=bestScore)continue
        const depth=-point.copy(hit.point).applyMatrix4(camera.matrixWorldInverse).z
        if(!Number.isFinite(depth)||depth<.2)continue
        bestScore=score
        const result=Object.freeze({id:target.id,relation:target.relation,uv:Object.freeze(uv),distance:depth,tolerance:Math.min(.35,Math.max(.10,depth*.025))})
        last={id:target.id,root:target.root,center:target.center.slice(),point:hit.point.clone(),result}
      }
      return last?.result??null
    }
  }
}
