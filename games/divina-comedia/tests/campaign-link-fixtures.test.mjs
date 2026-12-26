import {test} from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { bridgeCases,completedCampaignFixture,selectBridgeCases } from './campaign-link-fixtures.mjs'

test('sete checkpoints são missões reais concluídas, não vitórias pré-injetadas da ponte',()=>{
  for(const c of bridgeCases){
    const data=completedCampaignFixture(c.from), g=new Game(data)
    assert.equal(g.i,c.from)
    assert.equal(g.region.name,c.region)
    assert.equal(g.mission.finished,true,c.id)
    assert.equal(g.mission.remaining.length,0,c.id)
    assert.equal(g.p.z,43,'canonical chapter spawn')
    assert.equal(g.p.x,0)
    assert.equal(g.p.hp,g.p.max)
    assert.deepEqual(g.alive,[])
    assert.equal(data.connection,undefined)
    assert.equal(data.levels[c.from+1],undefined)
    assert.equal(data.levels[c.from].farewell,undefined)
    assert.equal(g.book.rank(g.order[c.from+1]),0,'next gift is not unlocked before crossing')
    assert.ok(!Object.values(data.levels).flatMap(l=>l.dead).some(id=>id>=8000))
    g.disposeMotion()
    const incomplete=new Game(completedCampaignFixture(c.from,{complete:false}))
    assert.equal(incomplete.mission.finished,false,c.id)
    assert.equal(incomplete.mission.duel,true,c.id)
    assert.equal(incomplete.boss?.id,incomplete.mission.bossId)
    incomplete.disposeMotion()
  }
})

test('seleção explícita não omite ou duplica capítulos',()=>{
  assert.equal(selectBridgeCases().length,7)
  assert.deepEqual(selectBridgeCases('1,3,6').map(c=>c.from),[1,3,6])
  for(const bad of ['','7','-1','1,1','0, 2','all,1'])assert.throws(()=>selectBridgeCases(bad))
})
