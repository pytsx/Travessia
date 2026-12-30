import assert from 'node:assert/strict'
import test from 'node:test'
import {PerspectiveCamera,Vector3} from 'three'
import {buildArchitecture,architectureCutaway} from '@travessia/engine/architecture'
import {compileFloorPlan,editFloorPlan,floorSession} from '@travessia/engine/floor-plan'
import {followCamera} from '@travessia/engine/graphics'

test('camera-facing walls and full roofs cut away inside only the connected house',()=>{
 const cam=new PerspectiveCamera(),cutaway=architectureCutaway()
 let s=floorSession()
 for(const x of [0,6])s=editFloorPlan(s,{kind:'room',from:{x,z:0},to:{x:x+2,z:2}},{height:()=>0}).session
 const list=compileFloorPlan(s.doc).map(p=>({...p,b:p.instantiate({cutaway})}))
 const hidden=()=>list.filter(p=>p.b.root.children.every(c=>!c.visible))
 const hero={x:.7,y:.1,z:.7}
 const look=(x,y,z)=>{cam.position.set(x,y,z);cutaway.update(cam,hero,1.66)}
 try{
  look(.7,6,8)
  assert.equal(hidden().length,6)
  assert.equal(hidden().filter(p=>p.kind==='roof').length,4)
  assert.ok(hidden().every(p=>p.x<4&&(p.z===3||p.kind==='roof')))
  look(-5,4,-5)
  assert.equal(hidden().length,8)
  assert.ok(hidden().every(p=>p.x===0||p.z===0||p.kind==='roof'))
  Object.assign(hero,{z:-1})
  look(.7,1.7,7)
  assert.equal(hidden().length,12)
  assert.ok(hidden().every(p=>p.kind!=='floor'))
  look(.7,1.7,7)
  assert.equal(hidden().length,12)
  assert.ok(hidden().every(p=>p.kind!=='floor'))
  look(.7,1.7,-6)
  assert.equal(hidden().length,0,'behind the player')
  look(.7,1.7,-.1)
  assert.equal(hidden().length,0,'past the camera')
  look(-8,1.7,.3)
  assert.equal(hidden().length,0,'off axis')
  look(.7,1.7,7)
  cutaway.clear()
  assert.equal(hidden().length,0)
 }finally{for(const p of list)p.b.dispose()}
})
test('rotated catalogue building with shared finishes, open doorway and unrelated fence',()=>{
 const cam=new PerspectiveCamera(),cutaway=architectureCutaway()
 const make=elements=>buildArchitecture({version:1,seed:7,elements},{cutaway})
 const hall=make([{id:'front',kind:'door',open:true,size:[3,2.5,.12],at:[0,0,1]},
  {id:'rear',kind:'wall',size:[3,2.5,.12],at:[0,0,-1]},
  {id:'top',kind:'roof',size:[3,.5,2.2],at:[0,2.5,0]}])
 const rail=make([{id:'rail',kind:'fence',size:[3,1,.12],at:[0,0,0]}])
 try{
  hall.root.position.set(5,0,0)
  hall.root.rotation.y=Math.PI/2
  for(const [x,cx,shown] of [[5,9,1],[7,5,hall.root.children.length],[3,9,0]]){
   cam.position.set(cx,1.3,0)
   cutaway.update(cam,{x,y:0,z:0},1.66)
   assert.equal(hall.root.children.filter(o=>o.visible).length,shown)
   assert.ok(rail.root.children.every(o=>o.visible))
  }
 }finally{hall.dispose();rail.dispose()}
})
test('minimum orbit uses a collision-tested higher path at an obstacle, never the feet',()=>{
 const cam=new PerspectiveCamera(39),follow=followCamera(cam,{distance:4.9,response:8,fov:39})
 const body=Object.freeze({x:0,y:2,z:0,yaw:0})
 const head=new Vector3(0,3.56,0)
 for(const obstacle of [{x:0,z:.55,r:.18,top:5,bottom:0},
  {x:0,z:.45,halfX:3,halfZ:.06,top:5,bottom:0},{x:0,z:.45,halfX:3,halfZ:.06,top:3,bottom:0}]){
  follow.reset()
  for(let i=0;i<60;i++){
   follow.update(1/60,{body,eye:head.y,focusY:3.1,third:true,pitch:-.16,minDistance:1.65,obstacles:[obstacle]})
   assert.ok(cam.position.y>=head.y&&cam.position.distanceTo(head)>=1.65-1e-6)
   if(obstacle.top>4)assert.ok(cam.position.z<.3)
  }
 }
})

test('outside cutaway retains raised foundation footprint, hides upper slabs and walls, and never reveals an unrelated house',()=>{
 const cam=new PerspectiveCamera(),cutaway=architectureCutaway(),env={height:(x,z)=>.18*x+.08*z}
 const edit=(s,kind,x,z,more={})=>editFloorPlan(s,{kind,from:{x,z},...more},env).session
 let s=edit(floorSession(),'room',0,0,{to:{x:2,z:2}})
 // Separate island with independent group, and one supported upper room.
 s=edit(s,'room',6,0,{to:{x:8,z:2}})
 s=edit(s,'erase',.75,.75,{key:'0/0/0/roof'})
 s=edit(s,'floor',.75,.75,{level:1})
 s=edit(s,'wall',.75,0,{level:1})
 const list=compileFloorPlan(s.doc).map(p=>({...p,b:p.instantiate({cutaway})}))
 const first=list.filter(p=>p.x<4),other=list.filter(p=>p.x>=4),footprint=first.filter(p=>p.kind==='floor'&&p.level===0)
 const upper=first.find(p=>p.kind==='floor'&&p.level===1)
 const allVisible=p=>p.b.root.children.every(c=>c.visible)
 const allHidden=p=>p.b.root.children.every(c=>!c.visible)
 const hero={x:.7,y:0,z:-1}
 const look=(x,y,z)=>{cam.position.set(x,y,z);cutaway.update(cam,hero,1.66)}
 try{
  assert.ok(footprint.some(p=>p.b.root.children.some(c=>c.userData.architectureKind==='wall')),'actual raised plinth')
  look(.7,1.7,7)
  assert.ok(footprint.every(allVisible),'ground slab and foundation all visible')
  assert.ok(first.filter(p=>!footprint.includes(p)).every(allHidden),'only footprint, no interior/upper slab')
  assert.ok(allHidden(upper))
  assert.ok(other.every(allVisible),'disconnected house untouched')
  look(.7,1.7,7) // repeat, then rotate away; no stale masking
  assert.ok(footprint.every(allVisible))
  look(.7,1.7,-6)
  assert.ok(list.every(allVisible),'clear sight restores all elements')
  const ground=footprint[0].y
  Object.assign(hero,{z:.7,y:ground})
  look(.7,ground+6,8)
  assert.ok(footprint.every(allVisible))
  assert.ok(allHidden(upper),'upper slab acts as interior ceiling')
  assert.ok(first.some(p=>p.kind==='wall'&&p.z===0&&allVisible(p)),'rear wall of actual interior stays visible')
  hero.y=upper.y
  look(.7,upper.y+6,8)
  assert.ok(footprint.every(allVisible));assert.ok(allVisible(upper),'occupied upper floor stays visible')
  assert.ok(other.every(allVisible))
 }finally{for(const p of list)p.b.dispose()}
})

test('catalogue footprint keeps lowest floor, not upper floor or interior staircase; fence in same assembly is not masked or an occlusion trigger',()=>{
 const cam=new PerspectiveCamera(),cutaway=architectureCutaway()
 const building=buildArchitecture({version:1,seed:9,elements:[
  {id:'base',kind:'floor',size:[3,.16,3],at:[0,0,0]},
  {id:'upper',kind:'floor',size:[3,.16,3],at:[0,2.4,0]},
  {id:'rear',kind:'wall',size:[3,2.24,.12],at:[0,.16,-1.4]},
  {id:'roof',kind:'roof',size:[3,.45,3],at:[0,4.8,0]},
  {id:'stairs',kind:'stairs',size:[2.3,2.24,.8],at:[0,.16,0],count:11},
  {id:'external',kind:'fence',size:[2,1,.12],at:[5,0,0]}
 ]},{cutaway})
 const meshes=building.root.children,at=kind=>meshes.filter(m=>m.userData.architectureKind===kind)
 const floors=at('floor').sort((a,b)=>a.geometry.boundingBox.min.y-b.geometry.boundingBox.min.y)
 const base=floors.filter(m=>m.geometry.boundingBox.min.y<1),upper=floors.filter(m=>m.geometry.boundingBox.min.y>1)
 const show=a=>a.every(m=>m.visible),hide=a=>a.every(m=>!m.visible)
 try{
  assert.ok(base.length&&upper.length)
  cam.position.set(0,1.2,6);cutaway.update(cam,{x:0,y:0,z:-3},1.66)
  assert.ok(show(base)&&hide(upper)&&hide(at('wall'))&&hide(at('roof'))&&hide(at('stairs'))&&show(at('fence')))
  // Looking through the freestanding fence in this same root does not
  // trigger removal of the distant building.
  cam.position.set(5,.65,3);cutaway.update(cam,{x:5,y:0,z:-3},1.66)
  assert.ok(show(meshes))
 }finally{building.dispose()}
})
