import * as T from '@travessia/engine/three'
import {releasePresentationResources} from '@travessia/engine'

// One renderer and one asset catalogue. Temporary instances never enter the
// simulation, picking group, actor pool, project or undo stack.
export function sceneTools({gl,scene,create,height,visuals}){
  let candidate
  const boxes=new Map()
  const remove=()=>{
    if(!candidate)return
    scene.remove(candidate.root)
    releasePresentationResources(candidate.owned)
    candidate=null
  }
  function preview(type,point,yaw=0,scale=1){
    if(!type){remove();return}
    if(candidate?.type!==type){
      remove()
      candidate={type,...create(type)}
      scene.add(candidate.root)
    }
    const {root}=candidate
    root.visible=!!point
    if(!point)return
    root.position.set(point.x,height(point.x,point.z),point.z)
    root.rotation.y=T.MathUtils.degToRad(yaw)
    root.scale.setScalar(scale)
  }
  function thumbnail(type){
    const {root,owned}=create(type)
    const stage=new T.Scene(),size=112,light=new T.DirectionalLight(0xffeed8,2.45)
    stage.background=new T.Color(0x323b43)
    light.position.set(4,6,4)
    stage.add(root,light,new T.HemisphereLight(0xe2f0ff,0xaca28a,1.95))
    const camera=new T.OrthographicCamera(-1,1,1,-1,.01,300)
    const target=new T.WebGLRenderTarget(size,size,{colorSpace:T.SRGBColorSpace})
    const previous=gl.getRenderTarget(),face=gl.getActiveCubeFace?.()??0,mip=gl.getActiveMipmapLevel?.()??0
    try{
      const box=new T.Box3().setFromObject(root),center=box.getCenter(new T.Vector3())
      const span=box.getSize(new T.Vector3())
      const person=['guide','ally','enemy','player','actor'].includes(type)
      const radius=person?span.y*.33:Math.max(span.y*.61,Math.hypot(span.x,span.z)*.56,.2)
      if(person)center.y+=span.y*.21
      camera.zoom=1/radius
      camera.updateProjectionMatrix()
      camera.position.set(person?-4:12,person?2:9,20).add(center)
      camera.lookAt(center)
      gl.setRenderTarget(target)
      gl.render(stage,camera)
      const pixels=new Uint8Array(size*size*4)
      gl.readRenderTargetPixels(target,0,0,size,size,pixels)
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=size
      const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size)
      const stride=size*4
      for(let y=0;y<size;y++)image.data.set(pixels.subarray(y*stride,(y+1)*stride),(size-y-1)*stride)
      ctx.putImageData(image,0,0)
      return canvas.toDataURL()
    }finally{
      gl.setRenderTarget(previous,face,mip)
      target.dispose()
      releasePresentationResources(owned)
    }
  }
  function mark(ids){
    for(const [id,box] of boxes)if(!ids.has(id)){
      scene.remove(box);box.dispose();boxes.delete(id)
    }
    for(const id of ids){
      const root=visuals.get(id)?.root
      if(!root)continue
      if(!boxes.has(id)){
        const box=new T.Box3Helper(new T.Box3(),0x83ded1)
        box.material.fog=false
        boxes.set(id,box);scene.add(box)
      }
      boxes.get(id).box.setFromObject(root)
    }
  }
  return {preview,thumbnail,mark,remove}
}
