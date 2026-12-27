// Presentation-only path overlay for the existing Studio scene. No renderer,
// raycast or motion authority. Geometry is owned by the diagnostic group.
import * as T from '@travessia/engine/three'
export function navigationOverlay(scene){
  const group=new T.Group();group.name='StudioNavigationDiagnostic';scene.add(group)
  let disposed=false
  function clear(){
    for(const object of [...group.children]){group.remove(object);object.geometry.dispose();object.material.dispose()}
  }
  function show(route){
    if(disposed)return
    clear()
    if(!route.points?.length)return
    const points=route.points.map(p=>new T.Vector3(p.x,p.y+.08,p.z))
    const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0x74dfac,depthTest:true}))
    line.name='DetourRoute';group.add(line)
    for(const [index,p] of points.entries()){
      const marker=new T.Mesh(new T.SphereGeometry((index===0||index===points.length-1) ? .14 : .075,8,6),
        new T.MeshBasicMaterial({color:index===0?0x64a9ff:index===points.length-1?0xffd56a:0x74dfac}))
      marker.position.copy(p);marker.name='DetourWaypoint';group.add(marker)
    }
  }
  return {show,clear,dispose(){if(disposed)return;disposed=true;clear();group.removeFromParent()}}
}
