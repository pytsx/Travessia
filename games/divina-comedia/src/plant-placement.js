import * as T from '@travessia/engine/three'

export function plantPlacement(view,canvas){
  const {scene,cam,game}=view
  const field=game.field,world=game.open
  const ray=new T.Raycaster()
  const sample=new T.Vector3()
  const root=new T.Group()
  root.name='Prévia de plantio'
  root.visible=false
  const material=new T.MeshBasicMaterial({transparent:true,opacity:.74,depthWrite:false,fog:false})
  const ring=new T.Mesh(new T.RingGeometry(.42,.49,40),material)
  ring.rotation.x=-Math.PI/2
  ring.position.y=.035
  const stem=new T.Mesh(new T.CylinderGeometry(.023,.035,.57,6),material)
  stem.position.y=.29
  const leaves=new T.Mesh(new T.IcosahedronGeometry(.23,1),material)
  leaves.position.y=.62
  leaves.scale.y=1.2
  root.add(ring,stem,leaves)
  scene.add(root)

  function groundAt({clientX,clientY}){
    const b=canvas.getBoundingClientRect()
    if(clientX<b.left||clientX>=b.right||clientY<b.top||clientY>=b.bottom)return null
    ray.setFromCamera({x:2*(clientX-b.left)/b.width-1,y:1-2*(clientY-b.top)/b.height},cam)
    if(ray.ray.direction.y>=-.01)return null
    const height=t=>{
      ray.ray.at(t,sample)
      return sample.y-field.height(sample.x,sample.z)
    }
    for(let t=cam.near+.12;t<=24;t+=.15){
      if(height(t)>0)continue
      let low=Math.max(cam.near,t-.15),high=t
      for(let i=0;i<7;i++){
        const mid=(low+high)/2
        if(height(mid)>0)low=mid
        else high=mid
      }
      ray.ray.at(high,sample)
      return {x:sample.x,z:sample.z}
    }
    return null
  }
  return {
    preview(pointer){
      const at=groundAt(pointer)
      root.visible=!!at
      if(!at)return {reason:'Aponte para o solo'}
      const reason=world.previewPlant(at)
      root.position.set(at.x,field.height(at.x,at.z),at.z)
      material.color.set(reason?0xff846d:0x8aff9c)
      return {at,reason}
    },
    commit(at){return world.plant(at)},
    dispose(){
      root.removeFromParent()
      for(const mesh of root.children)mesh.geometry.dispose()
      material.dispose()
    },
  }
}
