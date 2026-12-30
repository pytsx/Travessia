import * as T from '@travessia/engine/three'
import { random,noise } from '@travessia/engine'
import { actors,humanCharacter,fittedOutfit } from '@travessia/engine/humans'
import {createHandGestureSampler,standardHandCatalog} from '@travessia/engine/hand-poses'
import { gameSpec } from '../game.js'
import { size,water,distance } from './land.js'

const materials=new Map()
const sphere=new T.IcosahedronGeometry(1,0),block=new T.BoxGeometry(),rod=new T.CylinderGeometry(.85,1,1,9)
function part(root,geometry,color,x,y,z,w,h,d) {
  if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.85}))
  const mesh=new T.Mesh(geometry,materials.get(color))
  mesh.scale.set(w,h,d)
  mesh.position.set(x,y,z)
  mesh.castShadow=mesh.receiveShadow=true
  root.add(mesh)
  return mesh
}
export async function grower(scene,world) {
  const group=new T.Group()
  scene.add(group)
  const library=await actors()
  const rig=humanCharacter(group,library,gameSpec)
  const coat=new T.Color(0xc7502a),trousers=new T.Color(0x204966),hair=new T.Color(0x35221d)
  fittedOutfit(rig,rig.source,{coat,trousers,hair,skin:new T.Color(0xc18258),shoes:new T.Color(0x422d22)})
  const motion=rig.motion({floor:(x,z)=>world.surface(x,z)?.y??world.player.y})
  group.updateMatrixWorld(true)
  const head=rig.bones.Head
  if(head) {
    const hat=new T.Group()
    part(hat,rod,0xe4ae55,0,0,0,.295,.029,.295)
    part(hat,rod,0xedbf74,0,.078,0,.158,.147,.158)
    part(hat,rod,0x893921,0,.048,0,.165,.047,.165)
    hat.position.set(0,rig.source.eyes[0][1]+.082,0)
    group.add(hat)
    head.attach(hat)
  }
  const tools={}
  for(const id of ['axe','hoe','pick']) {
    const tool=new T.Group()
    part(tool,rod,0x8e542f,0,.15,0,.025,.78,.025)
    if(id==='axe')part(tool,block,0x505964,.05,.48,0,.24,.17,.048)
    if(id==='hoe')part(tool,block,0x576776,0,.5,.06,.19,.055,.21)
    if(id==='pick')part(tool,block,0x354352,0,.51,0,.48,.066,.057)
    tool.rotation.z=1.53
    rig.bones.hand_r.add(tool)
    tools[id]=tool
  }
  group.traverse(o=>{if(o.isMesh)o.castShadow=true})
  const grasp=createHandGestureSampler(rig.bones,library.clips,standardHandCatalog,'grasp-r')
  let facing=Math.PI,acted=-10,workReceipt=null
  return {
    get workReceipt(){return workReceipt},
    turn(p,t){facing=Math.atan2(p.x-world.player.x,world.player.z-p.z);acted=t},
    pose(dt,t,equipped,work) {
      const b=world.player
      if(work)facing=work.yaw
      else if(b.moving>.1 && t-acted>.3)facing=b.travel
      group.position.set(b.x,b.y,b.z)
      group.rotation.y=Math.PI-facing
      motion.pose(dt,t,{...b,y:b.grounded?0:b.y,yaw:facing,facing,speed:b.moving||0},true)
      for(const [id,q] of Object.entries(tools))q.visible=equipped===id&&!work?.pickup
      const phase=Math.min(1,(t-acted)/.44)
      if(__TEST__&&!work)workReceipt=null
      if(work){work.pose.apply(rig,work.phase)
        if(work.pickup&&work.committed)grasp(work.phase,{gain:work.grip})
        if(__TEST__){const actual=work.pose.mountedPose(work.pickup?rig.bones.hand_r:tools[equipped]),predicted=work.pose.toolPose(work.phase,b,work.yaw)
          workReceipt={phase:work.phase,error:Math.max(actual.base.distanceTo(predicted.base),actual.tip.distanceTo(predicted.tip)),
            ...(work.pickup?{pelvisM:rig.bones.pelvis.getWorldPosition(new T.Vector3()).y-b.y,palm:actual.base.toArray()}: {})}}
      }
      else if(phase>=0 && phase<1) {
        rig.bones.spine_02.rotateX(-.25*Math.sin(phase*Math.PI))
        rig.bones.upperarm_r?.rotateZ(-.98*Math.sin(phase*Math.PI))
      }
    }}
}
export function loose(q) {
  const g=new T.Group()
  for(let i=0;i<3;i++) {
    const x=(i-1)*.13
    if(q.kind==='twig') {
      const wood=part(g,rod,0x874923,x*.7,.063+i*.033,x,.042,.59-i*.055,.042)
      wood.rotation.set(1.51,.6-i*.2,.3)
    } else if(q.kind==='stone') {
      part(g,sphere,[0x7a7972,0x9d9a91,0xb8aea0][i],x,.104,.07*(i%2),.157,.14+i*.028,.156).rotation.y=i
    } else {
      part(g,rod,0xb28a28,x,.225,x,.019,.56,.019).rotation.z=-x
      part(g,sphere,0xffcb43,x*1.25,.51,x,.071,.214,.065).rotation.z=-x
    }
  }
  return g
}

const tuft=new T.ConeGeometry(.036,.24,3)
tuft.translate(0,.12,0)
const wild=new T.MeshLambertMaterial({side:T.DoubleSide})
// One instanced draw per region. No persistent decoration and no grass
// suspended over a removed cell or growing through a cultivated bed.
import {floorOccupies} from '@travessia/engine/floor-plan'
export function undergrowth(page,world) {
  const rng=random(world.land.seed^Math.imul(page.x,7919)^Math.imul(page.z,131071))
  const blot=noise(world.land.seed+1),mat=new T.Object3D()
  const layer=new T.InstancedMesh(tuft,wild,1500)
  let n=0
  const color=new T.Color()
  for(let i=0;i<210;i++) {
    const x=(page.x+rng())*size,z=(page.z+rng())*size,y=world.land.heightAt(x,z)
    if(y<water+.05||world.land.materialAt(x,z)!==1||blot(x*.61,z*.61)<-.62)continue
    if(world.data.plan&&floorOccupies(world.data.plan,{x,z},.08)||world.data.beds.some(b=>distance(b,{x,z})<.87)||
      world.data.buildings.some(b=>distance(b,{x,z})<1.72))continue
    if(world.pages.revision && Math.abs(world.top(x,z).center[1]-Math.floor(y/.75))>0)continue
    const a=rng(),h=.5+.6*rng()
    for(let j=0;j<6;j++){
      mat.position.set(x+.11*(rng()-.5),y-.054,z+.11*(rng()-.5))
      mat.scale.set(.81,h*(.65+rng()*.7),.75)
      mat.rotation.set(rng()-.5,6*rng(),rng()-.5)
      mat.updateMatrix()
      layer.setMatrixAt(n,mat.matrix)
      layer.setColorAt(n++,color.setHex(j===0&&a>.86?0xffdfa6:a>.57?0xa4be60:a>.2?0x6a9b3f:0x9b9e3a))
    }
  }
  layer.count=n
  layer.receiveShadow=true
  return layer
}
const stalkGeo=new T.CylinderGeometry(.014,.019,1,5)
export function plot(b) {
  const root=new T.Group()
  root.position.set(b.x,b.y,b.z)
  const earth=b.moisture>.48?0x513326:0x805237
  part(root,block,earth,0,.012,0,1.22,.094,1.17)
  for(let i=0;i<4;i++) {
    const x=i*.282-.423
    part(root,block,earth,x,.086,0,.203,.089,1.08)
  }
  if(b.planted) {
    const stalks=new T.InstancedMesh(stalkGeo,wild,36),tips=new T.InstancedMesh(sphere,wild,36)
    const obj=new T.Object3D(),col=new T.Color()
    const h=.046+b.growth*.73
    for(let i=0;i<36;i++) {
      const x=i%4*.282-.423+Math.cos(i)*.039,z=Math.floor(i/4)*.119-.47
      const height=h*(.86+.14*Math.sin(i))
      obj.position.set(x,.13+height/2,z)
      obj.scale.set(1,height,1)
      obj.rotation.z=.09*Math.sin(i)
      obj.updateMatrix()
      stalks.setMatrixAt(i,obj.matrix)
      stalks.setColorAt(i,col.setHex(b.growth<.78?0x739829:0xd99a20))
      obj.position.set(x-height*.04*Math.sin(i),.13+height,z)
      obj.scale.set(.035,.04+.092*b.growth,.037)
      obj.updateMatrix()
      tips.setMatrixAt(i,obj.matrix)
      tips.setColorAt(i,col.setHex(b.growth<.78?0xb5cc34:0xffcb4c))
    }
    tips.castShadow=stalks.castShadow=true
    root.add(stalks,tips)
  }
  return root
}
