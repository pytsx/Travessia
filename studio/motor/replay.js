import * as T from '@travessia/engine/three'
import {humanFeatures} from '@travessia/engine/humans'
import {bodyRoom} from '../body-stage.js'
import {npcGround} from '../body-npc.js'
import {actorFor,poseNodes} from './episode.js'

// Review the immutable native solution. This scene is never stepped and
// none of its objects is shared with an active lease. One Studio renderer.
function lane(library,take){
  const {npc}=take.doc
  const scene=new T.Scene(),ground=npcGround(npc.terrain,npc.slope,npc)
  bodyRoom(scene,{ground,solids:ground.solids,floor:ground.field.height})
  const {person,rig}=actorFor(library,npc)
  humanFeatures(rig,library[npc.model],[])
  scene.add(person)
  const nodes=poseNodes(person,rig)
  if(nodes.length*7!==take.stride)throw Error('Rig diferente do replay')
  const line=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({vertexColors:true,depthTest:false,depthWrite:false}))
  const position=new T.BufferAttribute(new Float32Array(1024*3),3)
  const color=new T.BufferAttribute(new Float32Array(1024*3),3)
  line.geometry.setAttribute('position',position)
  line.geometry.setAttribute('color',color)
  line.frustumCulled=false;line.renderOrder=999;scene.add(line)
  const camera=new T.PerspectiveCamera(38,1,.035,40)
  const v=a=>new T.Vector3().fromArray(a)
  let count=0
  function segment(a,b,c){
    for(const p of [a,b]){
      if(count>=position.count)return
      position.setXYZ(count,p.x,p.y,p.z);color.setXYZ(count++,...c)
    }
  }
  function mark(p,r,c){
    for(let j=0;j<3;j++){
      const d=new T.Vector3().setComponent(j,r)
      segment(p.clone().sub(d),p.clone().add(d),c)
    }
  }
  function show(t,orbit,aspect,overlay){
    let offset=t*take.stride
    for(const o of nodes){
      o.position.fromArray(take.poses,offset)
      o.quaternion.fromArray(take.poses,offset+3)
      offset+=7
    }
    const row=take.rows[t],center=row.center?v(row.center):new T.Vector3(row.root[0],0,row.root[1])
    const target=center.clone()
    target.y=ground.field.height(center.x,center.z)+.54+(center.y-ground.field.height(center.x,center.z))*.39+orbit.lift
    const {angle,tilt}=orbit
    camera.aspect=aspect;camera.updateProjectionMatrix()
    const radius=orbit.radius*Math.max(1,.78/aspect)
    camera.position.set(Math.cos(tilt)*Math.sin(angle),Math.sin(tilt),Math.cos(tilt)*Math.cos(angle))
      .multiplyScalar(radius).add(target)
    camera.lookAt(target)
    count=0;line.visible=overlay
    if(overlay){
      if(row.center)mark(center,.057,[1,.7,.21])
      if(row.velocity)segment(center,center.clone().addScaledVector(v(row.velocity),.17),[.25,.8,1])
      for(const [point,,depth] of row.contacts)mark(v(point),.018,depth<-.004?[1,.18,.1]:[.7,.86,.92])
      for(const [p,n,ns] of row.patches){
        const point=v(p)
        segment(point,point.clone().addScaledVector(v(n),Math.min(.7,ns*60/1500)),[.05,1,.55])
        mark(point,.037,[.05,1,.55])
      }
      line.geometry.setDrawRange(0,count);position.needsUpdate=color.needsUpdate=true
    }
  }
  return {scene,camera,show,dispose(){
    scene.traverse(n=>{n.geometry?.dispose();n.shadow?.dispose();for(const m of [n.material].flat())m?.dispose()})
    rig.skeleton.dispose()
  }}
}
export function replayPair(renderer,lib,pair){
  const lanes=[lane(lib,pair.A),lane(lib,pair.B)]
  const canvas=renderer.domElement
  return {
    draw(t,orbit,overlay){
      const w=Math.max(320,Math.round(canvas.clientWidth/2)*2),h=Math.max(150,canvas.clientHeight)
      if(w!==canvas.width||h!==canvas.height)renderer.setSize(w,h,false)
      for(const [i,s] of lanes.entries()){
        s.show(t,orbit,w*.5/h,overlay)
        renderer.setViewport(i*w/2,0,w/2,h);renderer.setScissor(i*w/2,0,w/2,h)
        renderer.render(s.scene,s.camera)
      }
    },dispose(){for(const s of lanes)s.dispose()}
  }
}
