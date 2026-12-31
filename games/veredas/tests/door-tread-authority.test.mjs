import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {createFloorPlan,compileFloorPlan,editFloorPlan,readFloorPlan,floorSession} from '@travessia/engine/floor-plan'
import {gameSpec} from '../game.js'

const {radius:r,height:H}=gameSpec.character
const intersects=(c,p)=>Math.abs(c.x-p.x)<c.halfX+r&&Math.abs(c.z-p.z)<c.halfZ+r&&p.y<=c.top+.06&&p.y+H>c.bottom
const equal=(a,b)=>assert.deepEqual(a,b)
const stableObstacles=w=>w.obstacles.map(c=>({...c})).sort((a,b)=>a.id.localeCompare(b.id))
async function step(g,dx=0,dz=0){
 const w=g.world;g.update()
 if(w.backlog)await g.settle()
 if(!w.step(dx,dz)){await g.settle();assert(w.step(dx,dz))}
}
async function walk(g,x,z){
 const w=g.world
 for(let n=0;n<500;n++){
  const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz)
  if(d<.025)break
  const a=Math.min(.035,d)
  await step(g,a*dx/d,a*dz/d)
 }
 assert(Math.hypot(w.player.x-x,w.player.z-z)<.08,JSON.stringify({target:[x,z],player:w.player}))
 for(let i=0;i<24;i++)await step(g)
 assert(w.player.grounded)
}

// Prepare a valid paid two-floor plan, then qualify a supported elevated
// save of that exact topology (existing floor schema permits its surveyed
// foundation and height). The test is a restored authoring fixture, not a
// claim that a normal player used a free elevation command.
async function fixture(){
 const g=await farm(),w=g.world
 try{
  await g.settle()
  for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
  g.craft('axe');g.gather('0:0:3','axe')
  for(let i=0;i<4;i++)g.craft('board')
  const grid=g.plan().doc.grid,env={height:(x,z)=>w.surface(x,z)?.y}
  const attempts=[]
  for(const [x,z,q] of [[.75,2.25,0],[.75,3.75,0],[-.75,2.25,0],[.75,2.25,1],[2.25,2.25,1],[.75,5.25,0],[-.75,.75,0],[2.25,.75,0]]){
   const neighbor={x:x-q*grid,z:z-(1-q)*grid}
   const floors=g.previewPlan({kind:'floor',from:{x,z},to:neighbor})
   if(floors.reason){attempts.push(floors.reason);continue}
   const doorCmd={kind:'door',from:{x:x-q*grid/2,z:z-(1-q)*grid/2},turn:q}
   let authored,raised,erase,prospective
   try{
    authored=editFloorPlan(floors.session,doorCmd,env)
    const low=Math.min(...authored.session.doc.parts.filter(p=>p.kind==='floor').map(p=>p.base))
    const deck=low+1.35
    raised=readFloorPlan({...authored.session.doc,parts:authored.session.doc.parts.map(p=>p.kind==='floor'?{...p,deck}:p)})
    const removed=compileFloorPlan(raised).find(p=>p.kind==='floor'&&Math.abs(p.x-neighbor.x)<.001&&Math.abs(p.z-neighbor.z)<.001)
    erase={kind:'erase',from:neighbor,key:removed.key}
    prospective=editFloorPlan(floorSession(raised),erase,env)
   }catch(e){attempts.push(e.message);continue}
   const existing=compileFloorPlan(raised),door=existing.find(p=>p.kind==='door')
   const exterior=compileFloorPlan(prospective.session.doc).find(p=>p.key===door.key)
   for(const c of exterior.colliders.slice(door.colliders.length)){
    // The far treads can extend beyond the removed neighboring tile.
    for(const shift of [0,.04,-.04,.10,-.10]){
     const px=c.x+q*shift,pz=c.z+(1-q)*shift,point=w.surface(px,pz)
     if(!point)continue
     const target={x:px,z:pz,y:point.y+.005}
     if(!intersects(c,target)||existing.some(p=>p.colliders.some(k=>intersects(k,target))))continue
     const away={x:px-q*1.05,z:pz-(1-q)*1.05}
     if(!w.surface(away.x,away.z))continue
     g.construct(floors)
     const next=g.previewPlan(doorCmd);assert.equal(next.reason,null,next.reason);g.construct(next)
     const save=w.snapshot();assert.equal(save.bag.board,5)
     save.plan=raised
     save.player={...target,vy:0,grounded:false}
     return {save,erase,door:door.key,target,away}
    }
   }
  }
  assert.fail('No native supported elevated-door fixture: '+attempts.join('; '))
 }finally{w.dispose()}
}

test('Veredas host rejects new doorway tread occupying player space, preserves boards/history, and reopens accepted geometry',async()=>{
 const {save,erase,door,target,away}=await fixture()
 const g=await farm(save),w=g.world
 let back
 try{
  await g.settle();for(let i=0;i<24;i++)await step(g)
  assert(w.player.grounded);assert(Math.hypot(w.player.x-target.x,w.player.z-target.z)<.08)
  const original=w.snapshot(),oldObstacles=stableObstacles(w),oldSession=g.plan(),oldGeometry=g.pieces().find(p=>p.key===door)
  assert.equal(oldGeometry.colliders.length,3)
  const hypothetical=editFloorPlan(g.plan(),erase,{height:(x,z)=>w.surface(x,z)?.y})
  const emerging=compileFloorPlan(hypothetical.session.doc).find(p=>p.key===door)
  const newlyOccupied=emerging.colliders.filter(c=>intersects(c,w.player))
  assert(newlyOccupied.length&&!oldGeometry.colliders.some(c=>intersects(c,w.player)))
  const denied=g.previewPlan(erase)
  console.log('Veredas doorway witness',JSON.stringify({player:{x:w.player.x,y:w.player.y,z:w.player.z},oldColliders:oldGeometry.colliders.length,newColliders:emerging.colliders.length,newlyOccupied:newlyOccupied.map(c=>({id:c.id,x:c.x,z:c.z,bottom:c.bottom,top:c.top})),boards:w.data.bag.board,reason:denied.reason}))
  assert.match(denied.reason??'',/Afaste-se da obra/)
  equal(w.snapshot(),original);assert.equal(g.plan(),oldSession);equal(stableObstacles(w),oldObstacles)
  await walk(g,away.x,away.z)
  const shown=g.previewPlan(erase);assert.equal(shown.reason,null,shown.reason)
  assert.equal(shown.cost,-1);assert(shown.updated.some(p=>p.key===door))
  const before=w.snapshot(),beforeSession=g.plan(),beforeObstacles=stableObstacles(w)
  assert.throws(()=>w.atomic(()=>g.construct(shown),()=>{throw Error('save failed')}),/save failed/)
  equal(w.snapshot(),before);assert.equal(g.plan(),beforeSession);equal(stableObstacles(w),beforeObstacles)
  g.construct(shown);assert.equal(w.data.bag.board,6)
  const accepted=w.snapshot(),acceptedColliders=stableObstacles(w)
  assert(g.pieces().find(p=>p.key===door).colliders.length>oldGeometry.colliders.length)
  g.construct(g.previewPlan({kind:'undo'}));assert.equal(w.data.bag.board,5)
  equal(w.data.plan,original.plan);equal(stableObstacles(w),oldObstacles)
  await walk(g,target.x,target.z)
  const beforeRedo=w.snapshot(),history=g.plan()
  const redo=g.previewPlan({kind:'redo'});assert.match(redo.reason??'',/Afaste-se da obra/)
  equal(w.snapshot(),beforeRedo);assert.equal(g.plan(),history)
  await walk(g,away.x,away.z)
  g.construct(g.previewPlan({kind:'redo'}));assert.equal(w.data.bag.board,6)
  equal(w.data.plan,accepted.plan);equal(stableObstacles(w),acceptedColliders)
  const saved=w.snapshot();back=await farm(saved);await back.settle()
  equal(back.world.data.plan,saved.plan);equal(back.world.data.bag,saved.bag)
  equal(stableObstacles(back.world),acceptedColliders)
 }finally{w.dispose();back?.world.dispose()}
})
