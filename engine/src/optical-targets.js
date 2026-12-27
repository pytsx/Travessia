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
  return mat?.visible!==false&&(!mat?.transparent||mat.opacity>=.65)
}
export function createOpticalTargetResolver(){
  const raycaster=new T.Raycaster(),sphere=new T.Sphere(),point=new T.Vector3(),cameraPos=new T.Vector3(),rotation=new T.Quaternion()
  const candidates=[],hits=[]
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
        if(t?.relation!=='hostile'||t.alive!==true||!t.root||!visibleRoot(t.root)||!Array.isArray(t.center)||t.center.length!==3||!t.center.every(Number.isFinite)||!Number.isFinite(t.radius)||t.radius<=0||t.radius>12)return null
        sphere.center.fromArray(t.center);sphere.radius=t.radius
        const entry=raycaster.ray.intersectSphere(sphere,point)
        if(!entry)return null
        const distance=entry.distanceTo(origin)
        return distance<=raycaster.far?distance:null
      }
      const cached=last&&targets.find(t=>t.id===last.id&&t.root===last.root)
      if(lastCamera===camera&&time-lastAt<.085&&cameraPos.distanceToSquared(origin)<.0004&&Math.abs(rotation.dot(camera.quaternion))>.9999995){
        if(!last)return null
        if(cached&&broadphase(cached)!==null&&cached.center.every((x,i)=>Math.abs(x-last.center[i])<.1)&&(!clearSegment||clearSegment(origin,last.point)))return last.result
      }
      lastAt=time;lastCamera=camera;cameraPos.copy(origin);rotation.copy(camera.quaternion);last=null
      candidates.length=0
      for(const target of targets){
        const distance=broadphase(target)
        if(distance!==null)candidates.push({target,distance})
      }
      candidates.sort((a,b)=>a.distance-b.distance)
      let nearest=Infinity
      for(const {target,distance} of candidates.slice(0,8)){
        if(distance>nearest)break
        hits.length=0
        // Actual living presentation geometry, bounded by broadphase and
        // sample cadence. Detached/pool reuse and hidden children excluded.
        target.root.traverse(o=>{
          if(o.isMesh&&visible(o,target.root)&&o.layers.test(camera.layers))raycaster.intersectObject(o,false,hits)
        })
        hits.sort((a,b)=>a.distance-b.distance)
        const hit=hits.find(h=>visibleMaterial(h)&&h.distance<nearest&&h.distance<=raycaster.far)
        if(!hit||clearSegment&&!clearSegment(origin,hit.point))continue
        nearest=hit.distance
        const depth=-point.copy(hit.point).applyMatrix4(camera.matrixWorldInverse).z
        if(!Number.isFinite(depth)||depth<.2)continue
        const result=Object.freeze({id:target.id,distance:depth,tolerance:Math.min(.35,Math.max(.10,depth*.025))})
        last={id:target.id,root:target.root,center:target.center.slice(),point:hit.point.clone(),result}
      }
      return last?.result??null
    }
  }
}
