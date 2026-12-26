import test from 'node:test'
import assert from 'node:assert/strict'
import {combatEffects,changeHealth,validateCombatEffects} from '@travessia/engine'
const config={
  statuses:['marked'],resources:['charge'],
  actions:{
    strike:{window:[.2,.4],commands:[
      {op:'status',status:'marked',amount:3,merge:'max'},
      {op:'damage',amount:{param:'amount'},channel:'physical'},
    ]},
    heal:{window:[0,0],commands:[{op:'heal',amount:4}]},
    launch:{window:[0,0],blockedBy:['anchored'],commands:[
      {op:'impulse',distance:{param:'distance'},duration:.5,maxSpeed:8},
    ]},
  },
  combinations:{consume:{requires:'marked',consume:true,multiplier:1.5}},
}
function make(){
  const events=[],moves=[]
  const fx=combatEffects(config,{
    statuses:{marked:{get:(a,t)=>Math.max(0,(a.mark??0)-t),set:(a,v,t)=>{a.mark=v?t+v:0}}},
    resources:{charge:{get:a=>a.charge,set:(a,v)=>{a.charge=v}}},
    damage:(a,amount)=>changeHealth(a,amount),
    impulse:(a,s,d,t)=>moves.push({a,s,d,t}),
    tags:a=>a.anchored?['anchored']:[],event:e=>events.push(e),
  })
  return {fx,events,moves}
}
test('action uses simulation window, one hit per object, independent visits and explicit command events',()=>{
  const {fx,events}=make(),a={hp:20,max:20},b={hp:20,max:20}
  const swing=fx.begin('strike',1,{id:'actor'})
  assert.equal(swing.hit(a,1.1,{amount:5}),false)
  assert.equal(swing.hit(a,1.2,{amount:5}),true)
  assert.equal(swing.hit(a,1.3,{amount:5}),false)
  assert.equal(swing.hit(b,1.4,{amount:5}),true)
  assert.equal(swing.hit({hp:20,max:20},1.5,{amount:5}),false)
  assert.equal(a.hp,15)
  assert.equal(b.hp,15)
  assert.deepEqual(events.map(e=>e.command),['status','damage','status','damage'])
  assert.equal(new Set(events.map(e=>e.actionId)).size,1,'events from the same swing share one visit-local ID')
  assert.equal(fx.combine('consume',a,2),1.5)
  assert.equal(fx.combine('consume',a,2),null)
  assert.ok(fx.status(b,'marked',2))
  assert.equal(fx.status(b,'marked',5),false)
  fx.apply('heal',a,2,{})
  assert.equal(a.hp,19)
  fx.apply('heal',a,2,{})
  assert.equal(a.hp,20)
  assert.equal(make().fx.begin('strike',2).hit(a,2.25,{amount:2}),true)
})
test('unknown operations/ports and invalid parameters fail closed before actor mutation; impulse is bounded',()=>{
  const bad=structuredClone(config)
  bad.actions.strike.commands.push({op:'assign',field:'hp',amount:9000})
  assert.throws(()=>validateCombatEffects(bad),/command/)
  const wrong=structuredClone(config)
  wrong.actions.strike.commands[0].status='constructor'
  assert.throws(()=>validateCombatEffects(wrong),/status/)
  const {fx,events,moves}=make(),a={hp:10,max:10}
  assert.throws(()=>fx.begin('strike',0).hit(a,.25,{}),/parameter/)
  assert.equal(a.mark,undefined)
  assert.equal(a.hp,10)
  assert.equal(events.length,0)
  assert.throws(()=>fx.apply('launch',a,1,{distance:5}),/speed/)
  assert.equal(moves.length,0)
  assert.equal(fx.apply('launch',a,1,{distance:4}),true)
  assert.equal(moves[0].d,4)
  assert.equal(fx.apply('launch',{anchored:true},1,{distance:4}),false)
  assert.equal(moves.length,1)
  assert.equal(events.at(-1).type,'resisted')
})
