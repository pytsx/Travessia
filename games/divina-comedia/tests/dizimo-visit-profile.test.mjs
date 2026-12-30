import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {dizimoVisitProfile,dizimoOrdinaryData,dizimoPreviewData,ordinaryDizimoEntry} from '../src/dizimo-preview.js'
import {selectedDizimo} from '../src/dizimo-pilot.js'
import {ordinaryVoxelEntry,voxelVisitMode} from '../src/voxel-suite.js'
test('both discoverable experimental menu visits use exclusive, resettable runtime intent and ordinary default remains off',()=>{
 assert.match(ordinaryDizimoEntry,/experimental/)
 assert.deepEqual(dizimoVisitProfile(),{entry:null,visit:false,curated:false,body:false})
 assert.deepEqual(dizimoVisitProfile({entry:'ordinary'}),{entry:'ordinary',visit:true,curated:false,body:true})
 for(const entry of ['base','head'])assert.deepEqual(dizimoVisitProfile({entry}),{entry,visit:true,curated:true,body:true})
 assert.deepEqual(dizimoVisitProfile({dedicated:true}),{entry:'head',visit:true,curated:true,body:true})
 assert.deepEqual(dizimoVisitProfile({query:true}),{entry:null,visit:false,curated:false,body:true})
 assert.deepEqual(dizimoVisitProfile({voxel:true,query:true}),{entry:null,visit:false,curated:false,body:false})
 assert.throws(()=>dizimoVisitProfile({voxel:true,entry:'ordinary'}),/incompatíveis/)
 assert.throws(()=>dizimoVisitProfile({entry:'wrong'}),/inválida/)
 assert.equal(voxelVisitMode(false,ordinaryVoxelEntry.entry),true)
 assert.equal(voxelVisitMode(false,'surface'),false)
 const reset=dizimoVisitProfile();assert(!reset.visit&&!reset.body)
})
test('ordinary explicit Aqueronte uses complete real free-game roster/start, unchanged guard stats, isolated saves',()=>{
 const data=dizimoOrdinaryData(234891),events=[],normalEvents=[]
 const g=new Game(data,(type,v)=>events.push(type),{dizimoBodyEnabled:true})
 const legacy=new Game({...fresh('Controle',true),chapter:1,seeds:{1:234891}},type=>normalEvents.push(type))
 try{
  assert.equal(g.dizimoPreview,false);assert.equal(g.dizimoBodyEnabled,true)
  assert.equal(legacy.dizimoBodyEnabled,false)
  assert.deepEqual([g.p.x,g.p.z],[legacy.p.x,legacy.p.z])
  assert.deepEqual(g.mobs.map(a=>[a.id,a.kind,a.x,a.z,a.hp,a.speed,a.damage]),legacy.mobs.map(a=>[a.id,a.kind,a.x,a.z,a.hp,a.speed,a.damage]))
  assert(g.mobs.length>2&&g.friends.length>0)
  assert.deepEqual(g.mobs.filter(a=>selectedDizimo(g,a)).map(a=>a.id),[0,2])
  assert.equal(data.dizimoCase,undefined)
  g.save();legacy.save();assert(!events.includes('save'));assert(normalEvents.includes('save'))
  assert.equal(dizimoPreviewData('head').dizimoCase,'head')
  assert.throws(()=>dizimoOrdinaryData(-1),/Seed/)
 }finally{g.disposeMotion();legacy.disposeMotion()}
})

test('campaign protection preserves patrol, progression and normal checkpoint events',()=>{
  const start=()=>({...fresh('Corpo',false),chapter:1,seeds:{1:234891}})
  const events=[]
  const g=new Game(start(),type=>events.push(type),{guardProtection:true})
  const base=new Game(start())
  try{
    assert.equal(base.guardProtection,false)
    assert.equal(g.guardProtection,true)
    assert.equal(g.dizimoPreview,false)
    assert.equal(g.dizimoBodyEnabled,false)
    assert.equal(g.forestOwnership,base.forestOwnership)
    assert.deepEqual([g.p.x,g.p.z,g.p.hp,g.p.mana],[base.p.x,base.p.z,base.p.hp,base.p.mana])
    assert.ok(g.waves)
    g.save()
    assert.ok(events.includes('save'))
    assert.equal(g.data.guardProtection,undefined)
  }finally{g.disposeMotion();base.disposeMotion()}
})
