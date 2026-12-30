import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {groundToolAuthority} from '../src/ground-tool-action.js'
import {treeWorkTarget} from '../src/tool-contact.js'
import {logs} from '../src/materials.js'

async function ready(id='0:0:3'){
 const work=groundToolAuthority(),g=await farm(undefined,{authorizeToolFor:(tool,selection)=>tool==='axe'||selection&&work.supports(tool,selection)?work.authorizeTool:undefined}),w=g.world
 await g.settle()
 for(let i=0;i<60;i++)w.step(0,0)
 for(const i of [0,1,2,4,5])g.gather('0:0:'+i)
 g.craft('axe')
 return {work,g,w,tree:w.entities().find(q=>q.id===id)}
}
function walk(w,x,z){
 for(let i=0;i<400;i++){const dx=x-w.player.x,dz=z-w.player.z,d=Math.hypot(dx,dz);if(d<.01)break;assert(w.step(dx/d*Math.min(.025,d),dz/d*Math.min(.025,d)))}
 for(let i=0;i<30;i++)assert(w.step(0,0))
}
function approach(w,tree,theta){
 const initial=Math.atan2(w.player.z-tree.z,w.player.x-tree.x)
 walk(w,tree.x+1.1*Math.cos(initial),tree.z+1.1*Math.sin(initial))
 for(let a=initial;Math.abs(theta-a)>.2;){const next=a+Math.sign(theta-a)*Math.min(.2,Math.abs(theta-a));walk(w,tree.x+1.1*Math.cos(next),tree.z+1.1*Math.sin(next));a=next}
 walk(w,tree.x+.69*Math.cos(theta),tree.z+.69*Math.sin(theta))
 assert(Math.abs(Math.hypot(w.player.x-tree.x,w.player.z-tree.z)-.69)<.03)
}
test('sixteen real KCC approaches on two trees, native axe contact pays only at the actual rendered stroke',async()=>{
 for(const id of ['0:0:3','-1:0:0'])for(const theta of Array.from({length:8},(_,i)=>i*Math.PI/4)){
  const {work,g,w,tree}=await ready(id)
  try{
   assert.throws(()=>work.startTree(g,tree,()=>assert.fail()),/Aproxime-se/)
   approach(w,tree,theta)
   assert.throws(()=>g.gather(tree.id,'axe'),/autorizada/)
   const aim=treeWorkTarget(w,tree),before=w.snapshot(),start=w.data.tick,receipts=[]
   assert.equal(work.previewTree(g,tree.id).ok,true)
   assert.deepEqual(w.snapshot(),before);assert(!work.active);assert.equal(work.record,null)
   assert(work.startTree(g,tree,id=>{receipts.push({tick:w.data.tick,id});w.atomic(()=>g.gather(id,'axe'))}))
   assert.equal(work.startTree(g,tree,()=>assert.fail()),false)
   for(let i=1;i<=108;i++){
    assert(w.step(0,0))
    const reason=work.advance('axe')
    if(i<Math.ceil(108*.4))assert.deepEqual(w.data.bag,before.bag)
    if(i<108)assert(work.active,JSON.stringify({theta,i,reason,player:w.player}))
   }
   assert.equal(receipts.length,1);assert.equal(receipts[0].id,tree.id)
   const r=work.record
   assert(r.committed);assert.equal(r.finishReason,'complete');assert.equal(r.finishTick-start,108)
   assert(r.contact.tick-start>=108*.4&&r.contact.tick-start<=108*.75)
   const hit=r.contact.event
   assert.equal(hit.id,tree.id)
   assert(Math.abs(Math.hypot(hit.contactPoint.x-tree.x,hit.contactPoint.z-tree.z)-aim.solid.r)<.002)
   assert(Math.hypot(hit.contactPoint.x-aim.target.x,hit.contactPoint.y-aim.target.y,hit.contactPoint.z-aim.target.z)<.045)
   assert.equal(w.data.bag.wood,logs);assert.deepEqual([...w.removed].sort(),[...before.removed,tree.id].sort())
   assert.deepEqual(w.pages.snapshot(),before.matter)
   assert.throws(()=>g.gather(tree.id,'axe'),/Fora de alcance/)
   const reopened=await farm(w.snapshot());try{await reopened.settle();assert.equal(reopened.world.data.bag.wood,logs);assert(!reopened.world.entities().some(q=>q.id===tree.id))}finally{reopened.world.dispose()}
   console.log('AXE ACTUAL',theta,r.contact.tick-start,hit.contactPoint)
  }finally{w.dispose()}
 }
})
test('axe movement, switch, cancel, no ownership and intervening geometry deny before material consequences',async()=>{
 for(const cause of ['move','switch','cancel','unowned','block']){
  const {work,g,w,tree}=await ready()
  try{
   approach(w,tree,Math.PI/4)
   if(cause==='unowned'){
    delete w.data.bag.axe
    assert.throws(()=>work.startTree(g,tree,()=>assert.fail()),/Equipe/)
    continue
   }
   if(cause==='block'){
    const a=treeWorkTarget(w,tree)
    // Real Rapier obstacle in front of target. Use native sync, not a fake
    // query return; receiver is still bound to the selected tree.
    w.physics.sync([...w.obstacles,{id:'block',x:a.target.x+a.normal.x*.18,z:a.target.z+a.normal.z*.18,
      bottom:a.target.y-.5,top:a.target.y+.5,r:.13}])
    const before=w.snapshot()
    assert(work.startTree(g,tree,()=>assert.fail('blocked stroke must not commit')))
    for(let i=0;i<108;i++){w.step(0,0);work.advance('axe')}
    assert(!work.record.committed);assert.deepEqual(w.data.bag,before.bag);assert.deepEqual([...w.removed].sort(),before.removed)
    continue
   }
   const before=w.snapshot()
   assert(work.startTree(g,tree,()=>assert.fail('stale stroke must not commit')))
   for(let i=0;i<18;i++){w.step(0,0);work.advance('axe')}
   if(cause==='move'){w.step(.05,0);work.advance('axe',true)}
   else if(cause==='switch'){w.step(0,0);work.advance('hoe')}
   else work.cancel()
   assert(!work.active);assert(!work.record.committed)
   assert.deepEqual(w.data.bag,before.bag);assert.deepEqual([...w.removed].sort(),before.removed)
  }finally{w.dispose()}
 }
})
