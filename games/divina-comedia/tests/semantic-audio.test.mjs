import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
const make=()=>{
 const events=[],g=new Game({...fresh('Som',true),free:true,seeds:{0:234890}},(kind,data)=>{if(kind==='sound')events.push(data)})
 g.mode='play';g.mobs=[];g.friends=[];g.obstacles=[]
 return {g,events}
}
test('accepted cast and impact emit immutable semantic facts once, rejected cast/guard do not duplicate',()=>{
 const {g,events}=make()
 try{
  assert.ok(g.equip('fire'));g.action('primary')
  assert.equal(g.data.spells,1);assert.deepEqual(events.map(e=>e.cue),['cast'])
  g.action('primary');assert.equal(g.data.spells,1);assert.equal(events.length,1)
  const at={...events[0].position};g.p.x+=4;assert.deepEqual(events[0].position,at)
  const target=g.enemy('guarda',g.p.x,g.p.z-4,77);g.mobs.push(target)
  g.damage(target,10,'fire');assert.ok(target.hp<target.max)
  assert.equal(events.at(-1).cue,'clash');assert.equal(events.at(-1).emitter,'actor:77')
  assert.equal(new Set(events.map(e=>e.id)).size,events.length)
  assert.ok(events.every(e=>Object.isFrozen(e)&&Object.isFrozen(e.position)&&Number.isFinite(e.at)))
  const data=JSON.stringify(g.data);assert.ok(!data.includes('audioSequence')&&!data.includes('game:1'))
 }finally{g.disposeMotion()}
})
