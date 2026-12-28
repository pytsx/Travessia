import test from 'node:test'
import assert from 'node:assert/strict'
import { selectedDizimo } from '../src/dizimo-pilot.js'
test('Dízimo designation admits every actual Aqueronte guard class, never other NPCs or an active connection',()=>{
 const selection=(chapter,free,connection,ids)=>ids.filter(([id,kind,boss])=>selectedDizimo({i:chapter,data:{free},connection},{id,kind,boss})).map(([id])=>id)
 const roster=[[0,'guarda',false],[2,'guarda',false],[100,'guarda',false],[102,'guarda',false],[3,'Remo de Caronte',true],[1,'arauto',false]]
 assert.deepEqual(selection(1,true,null,roster),[0,2,100,102])
 assert.deepEqual(selection(1,false,null,roster),[0,2,100,102])
 assert.deepEqual(selection(1,false,{active:true},roster),[])
 assert.deepEqual(selection(0,true,null,roster),[])
 assert.deepEqual(selection(2,true,null,roster),[])
})

import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
test('both Dízimo identities dispatches the real paid Brasa without enabling the global recoil flag',()=>{
 const rows=[]
 for(const id of [0,2]){
  const g=new Game({...fresh('Porta Dízimo',true),chapter:1,seeds:{1:234891}})
  try{
   const p=g.p
   g.friends=[];g.mobs=[]
   let a,yaw
   for(const heading of [0,Math.PI/2,Math.PI,-Math.PI/2]){
    const m=g.enemy('guarda',p.x+4*Math.sin(heading),p.z-4*Math.cos(heading),id)
    if(g.canSee(p,m)&&g.field.depth(m.x,m.z)<.08){a=m;yaw=heading;break}
   }
   assert.ok(a,'native clear dry test target')
   g.mobs=[a]
   // Narrow routing oracle only: the actual lease and its real rig have
   // separate native engine/browser proofs. No simulated physics success.
   g.dizimoPilot={acceptsImpact:m=>selectedDizimo(g,m),dispose(){}}
   assert.equal(g.physicalBrasa,false)
   g.equip('fire');p.yaw=yaw;p.pitch=Math.atan2(g.eye(a)-g.eye(p),4)
   const before=p.mana,base=g.book.current('fire')
   g.action('primary')
   assert.equal(g.shots.length,1)
   assert.equal(before-p.mana,base.cost)
   for(let t=0;t<60&&g.shots.length;t++)g.projectiles(1/60)
   assert.equal(a.hp,90-base.damage)
   assert.equal(!!a.push?.impact,true)
   rows.push({hp:a.hp,mana:p.mana,cooldown:g.book.remaining('fire',g.time)})
  }finally{g.disposeMotion()}
 }
 assert.deepEqual(rows[0],rows[1],'recipient selection must not change damage, cost or cooldown')
})
