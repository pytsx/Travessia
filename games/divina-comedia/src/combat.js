// Named declarative effects and explicit compatibility ports for the existing
// actors. The universal executor never assigns a field selected by JSON.
import { combatEffects, angle, strikeWindow } from '@travessia/engine'
import { recordNpcDamage } from './npc-memory.js'
const param = name => ({param:name})
const action = (...commands) => ({window:[0,0], commands})
const damage = (channel = 'magia') => ({op:'damage', amount:param('amount'), channel})
const status = (name, amount, merge = 'set') => ({op:'status', status:name, amount, merge})
const clear = name => ({op:'clear', status:name})
// Sampled from the mounted original world rig at 24 equal phases. The tip
// reaches 1.493m without body advance. The authored 2.85m envelope and
// marker window remain design/reference metadata. The coordinated lunge
// now uses the mounted blade pose and native scenery/actor sweep instead
// of treating this generous arc as independent damaging collision.
export const swordEnvelope={
  duration:.39,reach:2.85,halfAngle:.96,
  curve:[
    [9/24,1.1677],[10/24,.7259],[11/24,.3139],[12/24,.0564],
    [13/24,-.2164],[14/24,-.4077],[15/24,-.5144],
  ],
}
export const combat = {
  statuses:['frozen','stun','wind','bound','pulling','aegis','ward'],
  resources:['energy'],
  // Explicit opt-in pilot. Momentum and authored actor masses only set a
  // bounded recoil request; the existing Rapier KCC resolves actual motion.
  impactProfiles:{brasa:{momentum:150,duration:.26,maxSpeed:3,maxDistance:.65}},
  impactBodies:{
    ordinary:{mass:75,resistance:.2}, feline:{mass:60,resistance:.1},
    heavy:{mass:110,resistance:.25}, light:{mass:50,resistance:.1},
    guardian:{mass:240,resistance:1,anchored:true}
  },
  actions:{
    sword:{window:strikeWindow(swordEnvelope), commands:[damage('espada')]},
    damage:action(damage()),
    'environmental-contact':action(damage('environment')),
    'brasa-impact':action(damage(),{op:'impact',profile:'brasa'}),
    assist:action(damage('guia')),
    freeze:action(status('frozen',param('freeze')),status('stun',param('stun')),clear('wind'),damage()),
    guard:action(status('frozen',param('freeze')),status('stun',param('stun')),clear('wind')),
    parry:action(status('stun',param('stun'),'max')),
    bind:action(clear('wind'),status('stun',param('stun')),status('bound',2)),
    pull:{...action(status('pulling',.32)),blockedBy:['anchored']},
    shock:action(status('stun',.4,'max')),
    restore:action({op:'heal',amount:param('amount')}),
    energize:action({op:'resource',resource:'energy',amount:100}),
    protect:action(status('ward',param('seconds'))),
    repel:action(clear('wind'),status('stun',.58,'max')),
    impulse:{...action({op:'impulse',distance:param('distance'),duration:.32,maxSpeed:9/.32},clear('pulling')),blockedBy:['anchored']},
    'rank-pulse':{...action({op:'impulse',distance:param('distance'),duration:.32,maxSpeed:2.1}),blockedBy:['anchored']},
  },
  combinations:{
    rupture:{requires:'frozen',consume:true,multiplier:1.85},
    shatter:{requires:'frozen',consume:true,multiplier:2.5},
    cut:{requires:'bound',consume:true,multiplier:param('multiplier')},
    conduction:{requires:'bound',consume:false,multiplier:1},
  },
}
const timer = field => ({get:(a) => Math.max(0,a[field]??0),set:(a,v) => {a[field]=v}})
const deadline = field => ({get:(a,now) => Math.max(0,(a[field]??0)-now),set:(a,v,now) => {a[field]=v>0?now+v:0}})
export function createCombat(g, spec) {
  return combatEffects(spec,{
    statuses:{
      frozen:deadline('frozenUntil'),stun:timer('stun'),wind:timer('wind'),bound:deadline('boundUntil'),
      pulling:timer('pulling'),aegis:deadline('aegis'),ward:deadline('wardUntil'),
    },
    resources:{energy:{get:a=>a.energy,set:(a,v)=>{a.energy=Math.min(100,v)}}},
    tags:target=>target.boss?['anchored']:[],
    damage:(target,amount,channel,context,source,contact)=>{
      const environmental=channel==='environment'
      if(environmental&&!(context.cause==='environment'&&source?.kind==='environment'))return
      const before=target.hp
      g.damage(target,amount,channel,context.combo,contact,environmental?'environment':undefined)
      if(!environmental&&target.hp>0&&target.hp<before)recordNpcDamage(g,target,source)
    },
    impactBody:(target,now)=>{
      const kind=target.boss?'guardian':target.kind==='onça'?'feline':target.kind==='leão'?'heavy':target.kind==='loba'?'light':'ordinary'
      return {...spec.impactBodies[kind],guarded:target.aegis>now || !!target.shield,
        busy:!!target.push || target.pulling>0}
    },
    impulse:(target,source,distance,duration,context)=>{
      const yaw=angle(source,target),direction=context?.impactDirection
      target.push={x:(direction?.x??Math.sin(yaw))*distance,z:(direction?.z??-Math.cos(yaw))*distance,left:duration,duration,...(direction?{impact:true}:{})}
    },
    event:e=>g.onCombatEffect?.(e),
  })
}
