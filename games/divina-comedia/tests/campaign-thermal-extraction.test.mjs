import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {strike} from './prova.mjs'
import {angle} from '../src/mundo.js'
import {releaseRankGift,gifts} from '../src/dons.js'
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<=eps,JSON.stringify({a,b,eps}))
function balance(r){near(r.inputJ,r.extractedJ+r.rejectedJ);near(r.storedBeforeJ,r.storedAfterJ+r.dissipatedJ+r.extractedJ);assert.ok(r.extractedJ>=0&&r.extractedJ<=r.inputJ&&r.storedAfterJ>=0)}

test('actual paid normal Brasa/Geada and Meteoro/Nevasca conserve retained heat, reject retarget/replay and alter identical later heating',async()=>{
const data=()=>({...fresh('Thermal native'),chapter:1,origin:'fire',seeds:{0:41,1:42}})
const run=(g,ticks)=>{for(let i=0;i<ticks;i++)g.tick(1/60,{})}
const setup=async()=>{const g=new Game(data());g.mode='play';g.climate.set('clear');await g.prepareMotion();run(g,120);assert.ok(g.crate?.strength);return g}
const position=(g,x,z)=>{Object.assign(g.p,{x,z,y:0,support:0,yaw:0,pitch:-.25});g.p.yaw=angle(g.p,g.crate)}
const nearCrate=g=>position(g,g.crate.x,g.crate.z+1.6)
const g=await setup();let reopened,neg
try{
  nearCrate(g);let mana=g.p.mana,spells=g.data.spells
  strike(g,'fire');assert.equal(g.data.spells,spells+1);near(mana-g.p.mana,12);run(g,20)
  const heat=g.materialState.receipts.at(-1);assert.equal(heat.status,'committed');assert.equal(heat.inputJ,600);assert.ok(g.crate.heat)
  const burning=g.crate.heat,strength=g.crate.strength
  const before=g.materialState.thermal.sample(g.materialRegion.receiverId).heatJ
  mana=g.p.mana;spells=g.data.spells
  strike(g,'ice');assert.equal(g.data.spells,spells+1);near(mana-g.p.mana,29)
  const ex=g.materialState.receipts.at(-1);console.log('GAME HEAT EXTRACT',JSON.stringify({heat,ex,before,crate:[g.crate.x,g.crate.z],player:[g.p.x,g.p.z]}))
  assert.equal(ex.inputJ,450);assert.equal(ex.extractedJ,450);balance(ex);assert.ok(ex.storedAfterJ<before)
  assert.equal(g.crate.heat,burning);assert.equal(g.crate.strength,strength)
  const committedCheck=g.materialState.checkpoint();const replay=g.materialState.extractArea(g,gifts.ice.thermalStimulus.tap,g.data.spells);assert.equal(replay,undefined);assert.deepEqual(g.materialState.checkpoint(),committedCheck);const count=g.materialState.receipts.length;strike(g,'ice');assert.equal(g.materialState.receipts.length,count,'cooldown')
  releaseRankGift(g,'ice',1);assert.equal(g.materialState.receipts.length,count,'earned does not extract')
  g.save();reopened=new Game(structuredClone(g.data));assert.deepEqual(reopened.materialState.checkpoint(),g.materialState.checkpoint());assert.equal(reopened.materialState.extractArea(reopened,gifts.ice.thermalStimulus.tap,reopened.data.spells),undefined);assert.deepEqual(reopened.materialState.checkpoint(),g.materialState.checkpoint());await reopened.prepareMotion();reopened.mode='play';run(reopened,1);nearCrate(reopened);const newSerial=reopened.data.spells;strike(reopened,'ice');assert.equal(reopened.data.spells,newSerial+1);const afterReopen=reopened.materialState.receipts.at(-1);assert.ok(afterReopen.extractedJ>0&&afterReopen.extractedJ<450);balance(afterReopen);console.log('REOPEN NEW',JSON.stringify(afterReopen));nearCrate(reopened);strike(reopened,'fire');run(reopened,8);const noDebt=reopened.materialState.receipts.at(-1);assert.equal(noDebt.inputJ,600);assert.equal(noDebt.retainedJ,600);assert.equal(noDebt.storedBeforeJ,0);assert.equal(noDebt.storedAfterJ,600);console.log('NO HEAT DEBT',JSON.stringify(noDebt))
  neg=await setup();nearCrate(neg);strike(neg,'ice')
  console.log('GAME COLD',JSON.stringify(neg.materialState.receipts))
  assert.equal(neg.materialState.receipts.length,1);assert.equal(neg.materialState.receipts[0].reason,'cold')
  assert.equal(neg.materialState.thermal.sample(neg.materialRegion.receiverId).heatJ,0)
  for(const kind of ['outside','occluded','unpaid','no-target']){
    const testGame=await setup()
    try{
      nearCrate(testGame);strike(testGame,'fire');run(testGame,20)
      assert.equal(testGame.materialState.receipts.at(-1).inputJ,600)
      const box=testGame.crate,solid=testGame.motionSolid(box),to={x:box.x,y:(solid.bottom+solid.top)/2,z:box.z}
      if(kind==='outside')position(testGame,box.x+9,box.z)
      if(kind==='occluded'){
        let blocked
        for(let d=1.8;d<=6.7&&!blocked;d+=.35)for(let i=0;i<64&&!blocked;i++){
          const x=box.x+Math.cos(i*Math.PI/32)*d,z=box.z+Math.sin(i*Math.PI/32)*d
          if(testGame.obstructed({x,z},{x,z},.4)||testGame.field.depth(x,z)>.05)continue
          position(testGame,x,z)
          const from={x,y:testGame.eye(testGame.p),z}
          if(Math.hypot(from.x-to.x,from.y-to.y,from.z-to.z)<=7&&testGame.character.toolOcclusion(from,to,.01,box))blocked={x,z}
        }
        assert.ok(blocked,'real authored blocker in Geada envelope')
        position(testGame,blocked.x,blocked.z)
      }
      if(kind==='unpaid')testGame.p.mana=0
      if(kind==='no-target'){testGame.changeCrate('hit');testGame.changeCrate('hit');assert.equal(testGame.crate.strength,0)}
      const beforeState=testGame.materialState.checkpoint(),receiptCount=testGame.materialState.receipts.length,casts=testGame.data.spells,castPosition=[testGame.p.x,testGame.p.z]
      strike(testGame,'ice')
      assert.equal(testGame.data.spells,casts+(kind==='unpaid'?0:1))
      assert.equal(testGame.materialState.receipts.length,receiptCount)
      assert.deepEqual(testGame.materialState.checkpoint(),beforeState)
      if(kind!=='unpaid'){nearCrate(testGame);assert.equal(testGame.materialState.extractArea(testGame,gifts.ice.thermalStimulus.tap,testGame.data.spells),undefined);assert.deepEqual(testGame.materialState.checkpoint(),beforeState);testGame.save();const reopenDenied=new Game(structuredClone(testGame.data));try{assert.equal(reopenDenied.materialState.extractArea(reopenDenied,gifts.ice.thermalStimulus.tap,reopenDenied.data.spells),undefined);assert.deepEqual(reopenDenied.materialState.checkpoint(),testGame.materialState.checkpoint())}finally{reopenDenied.disposeMotion()}}
      console.log('NEGATIVE',JSON.stringify({kind,player:castPosition,crate:[box.x,box.z],casts:testGame.data.spells,retained:beforeState.thermal.receivers[0].heatJ}))
    }finally{testGame.disposeMotion()}
  }
}finally{g.disposeMotion();reopened?.disposeMotion();neg?.disposeMotion()}
const heavy=await setup()
try{
 nearCrate(heavy);assert.ok(heavy.equip('fire'))
 let prevMana=heavy.p.mana;const fireCount=heavy.data.spells;for(let i=0;i<51;i++){prevMana=heavy.p.mana;heavy.tick(1/60,{secondary:true})}assert.equal(heavy.data.spells,fireCount+1);near(heavy.p.mana,Math.min(100,prevMana-Math.ceil(12*1.6)+6.7/60))
 run(heavy,25)
 const hot=heavy.materialState.receipts.at(-1);assert.equal(hot.inputJ,2400)
 assert.ok(heavy.equip('ice'));const count=heavy.data.spells
 for(let i=0;i<90&&heavy.data.spells===count;i++){prevMana=heavy.p.mana;heavy.tick(1/60,{secondary:true})}near(heavy.p.mana,Math.min(100,prevMana-Math.ceil(29*1.6)+6.7/60))
 assert.equal(heavy.data.spells,count+1)
 const extract=heavy.materialState.receipts.at(-1);assert.equal(extract.inputJ,1800);assert.equal(extract.extractedJ,1800);balance(extract)
 console.log('HEAVY',JSON.stringify({hot,extract}))
}finally{heavy.disposeMotion()}
const pair=[]
for(const cooled of [false,true]){
 const q=await setup()
 try{
  nearCrate(q);strike(q,'fire');run(q,20)
  const first=q.materialState.receipts.at(-1);assert.equal(first.inputJ,600);assert.equal(first.retainedJ,600)
  if(cooled)strike(q,'ice')
  run(q,20);nearCrate(q)
  const before=q.materialState.thermal.sample(q.materialRegion.receiverId).heatJ
  const time=q.time,mana=q.p.mana,serial=q.data.spells
  strike(q,'fire');assert.equal(q.data.spells,serial+1);near(mana-q.p.mana,12);run(q,8)
  const later=q.materialState.receipts.at(-1);assert.equal(later.inputJ,600);assert.equal(later.retainedJ,600)
  near(later.storedBeforeJ+later.inputJ,later.storedAfterJ+later.dissipatedJ+later.rejectedJ)
  pair.push({cooled,time,before,later,legacyHeat:q.crate.heat,legacyStrength:q.crate.strength})
 }finally{q.disposeMotion()}
}
const [control,cooled]=pair
assert.equal(cooled.time,control.time);assert.equal(cooled.later.tick,control.later.tick)
assert.ok(control.later.storedAfterJ>cooled.later.storedAfterJ&&cooled.later.storedAfterJ>=600)
assert.ok(control.later.storedAfterJ-cooled.later.storedAfterJ<450)
assert.equal(control.legacyHeat,cooled.legacyHeat);near(control.legacyStrength,cooled.legacyStrength)
console.log('LATER BRASA A/B',JSON.stringify(pair))

})

test('normal guard combat preserves the verified #402 paid Geada outcome',async()=>{
 const g=new Game({...fresh('Parity'),chapter:1,origin:'fire',seeds:{0:41,1:42}})
 try{
  g.mode='play';g.climate.set('clear');await g.prepareMotion()
  let target;for(let i=0;i<600&&!target;i++){g.tick(1/60,{});target=g.mobs.find(m=>m.kind==='guarda'&&!m.boss&&m.hp>0)}
  assert.equal(target?.id,100)
  let found=false;for(let i=0;i<16&&!found;i++){const a=i*Math.PI/8,x=target.x+Math.cos(a)*2,z=target.z+Math.sin(a)*2;if(!g.obstructed({x,z},{x,z},.4)&&g.canSee({x,z},target)){Object.assign(g.p,{x,z,y:0,support:0,yaw:a});found=true}}
  assert.ok(found);assert.equal(target.hp,90);assert.equal(g.p.mana,100)
  const time=g.time;strike(g,'ice');assert.equal(target.hp,56);assert.equal(g.p.mana,71);assert.equal(g.data.spells,1);near(target.frozenUntil-time,2.7);near(target.stun,2.7);near(g.book.remaining('ice',g.time),4)
 }finally{g.disposeMotion()}
})
