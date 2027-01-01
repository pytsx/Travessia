import test from 'node:test'
import assert from 'node:assert/strict'
import {sweptToolContacts} from '@travessia/engine/tool-sweep'
import {farm} from '../src/farming.js'
import {pickupAuthority} from '../src/pickup-action.js'
import {generate} from '../src/world.js'

// A real KCC displacement, below the host's planted thresholds. No change
// to player coordinates, contact radius, resource or body velocity.
async function visit({drift=0,block=false,jump=false,hz=60,id='0:0:1'}={}){
  const pickup=pickupAuthority()
  const game=await farm(generate(4172),{authorizePickup:pickup.authorize})
  const w=game.world
  let calls=0,obstruction=null,errorMm=null,delta=null,paidAt=null
  try{
    await game.settle()
    for(let i=0;i<60;i++)assert(w.step(0,0))
    const item=w.entities().find(q=>q.id===id)
    assert(pickup.start(game,item,'hand',key=>{
      calls++
      return w.atomic(()=>game.gather(key,'hand'))
    }))
    const before=w.snapshot()
    let credit=0
    for(let frame=0;frame<6*hz&&pickup.active;frame++){
      credit+=60
      while(credit>=hz&&pickup.active){
        credit-=hz
        const old=pickup.frame,move=pickup.movement()
        const previous=old?.pose.toolPose(old.phase,w.player,old.yaw)
        if(block&&old?.phase===0){
          // After the preview, a solid borders the right side of the swing.
          w.sync([...w.obstacles,{id:'edge',x:3.803,z:3.595,r:.012,bottom:3.835,top:3.865}])
        }
        const dx=old&&old.phase<.21?drift:0
        assert(w.step(move?.dx??dx,move?.dz??0,jump&&old?.phase===.15))
        const live=old?.pose.toolPose(old.phase+1/60,w.player,old.yaw)
        // Independent inspection of the host's *mounted* trajectory, before
        // a possible transaction rebuilds the world. Only full active ticks.
        if(old&&old.phase>=.12&&old.phase<.8&&!old.committed){
          const segment=sweptToolContacts(previous,live,(...args)=>w.physics.toolOcclusion(...args),{radius:.055})
          obstruction??=segment.obstruction?.id??null
        }
        pickup.advance('hand')
        const r=pickup.record
        if(!r.contact)assert(!w.removed.has(id))
        if(r.contact&&r.contact.tick===w.data.tick){
          const e=r.contact.event,at=p=>p.base.clone().lerp(p.tip,e.sample)
          const center=at(previous).lerp(at(live),e.fraction)
          errorMm=1000*center.distanceTo(e.point)
          delta=w.player.x-r.origin.x
          paidAt=r.contact.tick-r.startTick
          assert.equal(e.id,id)
          assert.ok(e.contactPoint)
          assert.equal(w.player.grounded,true)
        }
      }
    }
    const r=pickup.record
    assert(!pickup.active)
    assert.deepEqual(w.pages.snapshot(),before.matter)
    assert.equal(w.removed.has(id),r.committed)
    assert.equal(calls,Number(r.committed))
    if(!r.committed)assert.deepEqual(w.data.bag,before.bag)
    const after=w.snapshot(),reopened=await farm(after)
    try{
      await reopened.settle()
      assert.deepEqual(reopened.world.data.bag,after.bag)
      assert.equal(reopened.world.entities().some(q=>q.id===id),!r.committed)
    }finally{reopened.world.dispose()}
    return {id,drift,block,obstruction,calls,paidAt,errorMm,delta,reason:r.finishReason}
  }finally{w.dispose()}
}

test('KCC × mãos · o recibo nativo segue a palma entre dois apoios aceitos',async()=>{
  for(const drift of [-.0012,0,.0012]){
    const records=[]
    for(const hz of [30,60,120])records.push(await visit({drift,hz}))
    const [r]=records
    console.log('palm',JSON.stringify(r))
    assert.equal(r.calls,1)
    if(drift)assert.ok(Math.abs(r.delta)>.014&&Math.abs(r.delta)<.018)
    assert.ok(r.errorMm<.1,JSON.stringify(r))
    for(const other of records.slice(1))assert.deepEqual(other,r)
  }
})

test('Rapier × mãos · o mesmo ressalto barra só a trajetória que o atinge',async()=>{
  const control=await visit({block:true}),hit=await visit({block:true,drift:.0012})
  console.log('edge',JSON.stringify({control,hit}))
  assert.equal(control.obstruction,null)
  assert.equal(control.calls,1)
  assert.equal(hit.obstruction,'edge')
  assert.equal(hit.calls,0)
  assert.equal(hit.paidAt,null)
})

test('perder o chão antes de tocar cancela a coleta, sem pagamento após reabrir',async()=>{
  const r=await visit({jump:true})
  assert.equal(r.calls,0)
  assert.equal(r.reason,'stale')
})

test('a grazing first touch without a surface witness cannot pay on a later crossing',async()=>{
  const control=await visit({id:'0:0:0'})
  const grazing=await visit({id:'0:0:0',drift:.0012})
  assert.equal(control.calls,1)
  assert.equal(control.paidAt,33)
  assert.equal(grazing.obstruction,null)
  assert.equal(grazing.reason,'complete')
  assert.equal(grazing.calls,0)
})
