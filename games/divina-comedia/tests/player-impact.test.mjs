import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { fresh } from '../src/memoria.js'
import { playerImpact, woundStrength, woundOpacity, playerBlood } from '../src/player-impact.js'
test('only accepted player hits produce a transient directional presentation event',()=>{
  const emitted=[]
  const g=new Game(fresh('Impacto',true),(type,data)=>{if(type==='sparks'&&data.kind==='blood')emitted.push(data)});g.mode='play'
  const p=g.p, a={x:p.x,z:p.z-2,hp:100}
  const before=p.hp
  g.hurt(a,12)
  assert.ok(p.hp<before)
  assert.equal(g.playerWound,woundStrength(before-p.hp))
  assert.deepEqual(g.playerImpacts[0].direction,{x:0,y:0,z:1})
  assert.equal(g.playerImpacts[0].type,'melee')
  assert.equal(g.playerImpacts[0].pointKind,'pose-fallback');assert(Object.isFrozen(g.playerImpacts[0]))
  assert.equal(emitted.length,1);assert.equal(emitted[0].kind,'blood')
  g.hurt(a,12)
  assert.equal(g.playerImpacts.length,1,'invulnerability creates no duplicate')
  assert.equal(emitted.length,1)
  p.hurt=0;p.dash=1;g.hurt(a,12);assert.equal(g.playerImpacts.length,1)
  p.dash=0;g.hurt(a,10,false,a,{travel:{x:-3,y:0,z:0},point:{x:p.x,y:g.eye(p)-.2,z:p.z}})
  assert.equal(g.playerImpacts[1].type,'projectile')
  assert.equal(g.playerImpacts[1].pointKind,'contact');assert(Object.isFrozen(g.playerImpacts[1].point))
  assert.deepEqual(g.playerImpacts[1].direction,{x:-1,y:0,z:0})
  p.hurt=0;g.hurt(a,10,true,a,{origin:{x:p.x-2,z:p.z}})
  assert.equal(g.playerImpacts[2].type,'area')
  assert.deepEqual(g.playerImpacts[2].direction,{x:1,y:0,z:0})
  assert.equal(emitted.length,3)
  assert.equal(Object.hasOwn(g.data,'playerImpacts'),false)
  g.load(0);assert.deepEqual(g.playerImpacts,[]);assert.equal(g.playerWound,0)
})
test('real direction/accepted force determines visual profile; coincident hit has no invented direction',()=>{
  const p={x:0,z:0}, a={x:0,z:-2}
  assert.ok(playerImpact('melee',32,p,a).strength>playerImpact('guard',32,p,a).strength)
  assert.ok(playerImpact('guard',32,p,a).strength>playerImpact('parry',32,p,a).strength)
  assert.equal(playerImpact('melee',32,p,p),null)
})

test('damage vignette scales with accepted loss, clears naturally and respects reduced motion',()=>{
  const light=woundStrength(8),heavy=woundStrength(32)
  assert.ok(light<heavy)
  assert.ok(woundOpacity(.4,light,true)<woundOpacity(.4,heavy,true))
  assert.ok(woundOpacity(.2,heavy,true)<woundOpacity(.4,heavy,true))
  assert.equal(woundOpacity(0,heavy,true),0)
  assert.equal(woundOpacity(.4,heavy,false),0)
  assert.equal(woundStrength(0),0)
  assert.equal(woundOpacity(.4,100,true),.66)
})

test('blood-only effects use bounded actual accepted damage and exact projectile point, never guard',()=>{
  const p={x:1,z:2}
  const point={x:1.1,y:1.3,z:1.7}
  const event=playerBlood(24,p,1.67,{x:1,z:0},{point,travel:{x:0,y:0,z:3}})
  assert.deepEqual(event.at,{...point,world:true})
  assert.deepEqual(event.direction,{x:0,y:0,z:1})
  assert.ok(event.n<=10&&event.n>=3)
  assert.equal(playerBlood(0,p,1.67,p),null)
  const emitted=[]
  const g=new Game(fresh('Guard',true),(type,data)=>{if(type==='sparks'&&data.kind==='blood')emitted.push(data)})
  g.mode='play';const m=g.mobs[0];m.x=g.p.x;m.z=g.p.z-2
  g.p.shield=true;g.p.guard=.5;g.p.yaw=0
  const before=g.p.hp;g.hurt(m,25)
  assert.equal(g.p.hp,before);assert.deepEqual(emitted,[])
})
