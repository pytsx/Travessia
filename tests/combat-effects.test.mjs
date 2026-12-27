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

test('data-driven impact preserves damage but gates bounded recoil on actual nonfatal accepted health contact',()=>{
  const definition=structuredClone(config)
  definition.impactProfiles={light:{momentum:150,duration:.26,maxSpeed:3,maxDistance:.65}}
  definition.actions.contact={window:[0,0],commands:[{op:'damage',amount:{param:'amount'},channel:'physical'},{op:'impact',profile:'light'}]}
  const run=(target,body,amount=3,dir={x:0,z:-23})=>{
    const moves=[],events=[]
    const fx=combatEffects(definition,{
      statuses:{marked:{get:()=>0,set:()=>{}}},resources:{charge:{get:()=>0,set:()=>{}}},
      impactBody:()=>body,damage:(a,n)=>{if(!a.invulnerable)changeHealth(a,n)},
      impulse:(a,s,d,t,c)=>moves.push({distance:d,duration:t,direction:c.impactDirection}),
      event:e=>events.push(e)
    })
    const contact=fx.begin('contact',1)
    const hit=()=>contact.hit(target,1,{amount},{direction:dir})
    return {hit,moves,events}
  }
  const target={hp:20,max:20},body={mass:75,resistance:.2},real=run(target,body)
  assert.equal(real.hit(),true);assert.equal(target.hp,17)
  assert.equal(real.hit(),false);assert.equal(real.moves.length,1)
  assert.ok(Math.abs(real.moves[0].distance-.416)<1e-12)
  assert.deepEqual(real.moves[0].direction,{x:0,z:-1})
  for(const [actor,profile] of [
    [{hp:1,max:20},body],[{hp:20,max:20,invulnerable:true},body],
    [{hp:20,max:20},{...body,anchored:true}],
    [{hp:20,max:20},{...body,guarded:true}],
    [{hp:20,max:20},{...body,busy:true}]
  ]){
    const before=actor.hp,blocked=run(actor,profile)
    assert.equal(blocked.hit(),true);assert.equal(blocked.moves.length,0)
    assert.equal(actor.hp,actor.invulnerable?before:Math.max(0,before-3))
    assert.ok(blocked.events.some(e=>e.command==='impact'&&e.type==='resisted'))
  }
  const light=run({hp:20,max:20},{mass:50,resistance:0});light.hit()
  assert.equal(light.moves[0].distance,.65)
  const heavy=run({hp:20,max:20},{mass:150,resistance:.4});heavy.hit()
  assert.ok(heavy.moves[0].distance<real.moves[0].distance)
  const invalid={hp:20,max:20},bad=run(invalid,{...body,mass:0})
  assert.throws(bad.hit,/impact body/);assert.equal(invalid.hp,20)
  const direction=run(invalid,body,3,{x:Infinity,z:0})
  assert.throws(direction.hit,/impact direction/);assert.equal(invalid.hp,20)
  const unknown=structuredClone(definition);unknown.actions.contact.commands[1].profile='not-there'
  assert.throws(()=>validateCombatEffects(unknown),/impact after damage/)
})

test('native impulse contact uses signed bounded parameters and a shared envelope without health ports',()=>{
  const spec={statuses:[],resources:[],combinations:{},actions:{
    collision:{window:[.1,.5],commands:[{op:'physical-impulse',x:{param:'x'},z:{param:'z'},maxMagnitude:30}]}
  }}
  const calls=[],events=[],contacts=[],source={id:1},target={id:2,dynamic:true},wall={id:3}
  assert.throws(()=>combatEffects(spec,{}),/host ports/)
  const fx=combatEffects(spec,{
    physicalImpulse:(actor,x,z,context,contact)=>{
      calls.push({actor,x,z,contact,context})
      return actor.dynamic===true
    },
    event:e=>events.push(e),
    onContact:(contact,context)=>contacts.push({contact,context})
  })
  const action=fx.begin('collision',1,source),context={point:{x:3,y:.5,z:2}}
  assert.equal(action.hit(target,1.05,{x:-4,z:3},context),false)
  assert.throws(()=>action.hit(target,1.1,{x:Infinity,z:2},context),/numeric parameter/)
  assert.throws(()=>action.hit(target,1.1,{x:30,z:30},context),/magnitude/)
  assert.equal(calls.length,0);assert.equal(contacts.length,0)
  assert.equal(action.hit(target,1.1,{x:-4,z:3},context),true)
  assert.equal(action.hit(target,1.2,{x:-4,z:3},context),false)
  assert.equal(action.hit(wall,1.3,{x:-4,z:3},context),true)
  assert.equal(action.hit({},1.51,{x:1,z:0},context),false)
  assert.equal(calls.length,2);assert.equal(contacts.length,2)
  assert.deepEqual({x:calls[0].x,z:calls[0].z},{x:-4,z:3})
  assert.equal(events[0].type,'effect');assert.equal(events[1].type,'resisted')
  for(let i=0;i<2;i++){
    const c=contacts[i].contact
    assert(Object.isFrozen(c));assert.equal(c.type,'contact');assert.equal(c.action,'collision')
    assert.equal(c.source,source);assert.equal(c.target,calls[i].actor)
    assert.equal(c,calls[i].contact);assert.equal(c,events[i].contact)
    assert.equal(contacts[i].context,context)
  }
  assert.equal(contacts[0].contact.actionId,contacts[1].contact.actionId)
  assert.equal(Object.hasOwn(target,'hp'),false)
  const malformed=structuredClone(spec)
  malformed.actions.collision.commands[0].maxMagnitude=Infinity
  assert.throws(()=>validateCombatEffects(malformed),/physical-impulse/)
})
