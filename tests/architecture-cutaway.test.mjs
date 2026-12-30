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
  assert.equal(hidden().length,16)
  look(.7,1.7,7)
  assert.equal(hidden().length,16)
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
