import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,layoutSteps} from '../src/mundo.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareCampaignLink} from '../src/campaign-bridge-state.js'
import {mossCellCenter} from '../src/campaign-moss-evolution.js'

const seed=234890
test('the eight histories retain authored quests, stairs, landmarks, routes, allowed species and clean restarts',()=>{
 for(let i=0;i<8;i++){
   const original=layout(i,seed+i)
   const iterator=layoutSteps(i,seed+i,1),stages=[]
   let step
   while(!(step=iterator.next()).done)if(step.value?.grid)stages.push(step.value)
   const map=step.value
   assert.equal(stages.at(-1),map.field.genesis)
   assert.equal(stages[0].stage,'relief')
   for(const k of ['star','spawns','stranger','items'])assert.deepEqual(map[k],original[k])
   const anchors=m=>m.scenery.filter(o=>['torch','gate','pillar'].includes(o.kind))
   assert.deepEqual(anchors(map),anchors(original))
   for(const p of [...original.items,original.star,...map.spawns.map(([,x,z])=>({x,z})),...anchors(map)])
     assert.equal(map.field.height(p.x,p.z),original.field.height(p.x,p.z))
   for(let z=-48;z<=48;z+=.5){
     const x=map.field.path(z)
     for(const dx of [-1.5,0,1.5]){
       assert.equal(map.field.height(x+dx,z),original.field.height(x+dx,z))
       assert.equal(map.field.bed(x+dx,z),original.field.bed(x+dx,z))
     }
   }
   const trees=map.scenery.filter(o=>['tree','cypress'].includes(o.kind))
   assert.equal(trees.length>0,!!original.field.spec.tree)
   assert(trees.every(o=>o.kind===original.field.spec.tree))
   assert.notDeepEqual(map.scenery,original.scenery)
   assert.equal(new Set(map.obstacles).size,map.obstacles.length)
   assert.equal(layout(i,seed+i,1).field,map.field)
   const old=layout(i,seed+i)
   assert.equal(old.field.genesis,undefined);assert.deepEqual(old.field.heights,original.field.heights)
 }
 assert.throws(()=>layout(0,seed,9))
})

test('campaign bridge preparation keeps version, destination history and scheduled moss checkpoints',()=>{
 const game=new Game({...fresh('Gênese'),genesis:1,origin:'fire',seeds:{0:seed,1:seed+1}})
 let plan
 try{
   plan=prepareCampaignLink(game)
   assert.equal(plan.next.data.genesis,1)
   for(const g of [game,plan.next]){
     assert.deepEqual(g.field.climatology.sampleAt(13,-22),g.climate.field.climatology.sampleAt(13,-22))
   }
   assert.equal(plan.next.field.genesis,layout(1,seed+1,1).field.genesis)
   game.prepareForestVisit()
   const m=game.forestVisit.mossEvolution
   const before=m.checkpoint()
   assert(before.rows.length>0)
   for(const [k,,v] of before.rows){
     const {x,z}=mossCellCenter(k)
     assert.equal(v,.75+.58*game.field.genesis.sampleAt(x,z).moss)
   }
   assert.equal(m.step(60).failures.length,0)
   assert(m.stats.updates>0)
 }finally{
   for(const g of [game,plan?.next]){g?.disposeForestVisit();g?.disposeMotion()}
 }
})

import {genesisCheckpoint} from '@travessia/engine/world-genesis'
test('cold save restores completed formation exactly and rejects a changed climate, age or damaged payload',()=>{
 const first=layout(0,seed,1,100000,seed)
 const stored=structuredClone(genesisCheckpoint(first.field.genesis,first.formation))
 const cold=(age,wind=seed)=>{
   layout(0,seed)
   const it=layoutSteps(0,seed,1,age,wind,stored),frames=[]
   for(;;){
    const row=it.next()
    if(row.done)return {map:row.value,frames}
    if(row.value?.grid)frames.push(row.value)
   }
 }
 const {map,frames}=cold(100000)
 assert.equal(frames.length,0)
 assert.equal(map.field.genesis.restored,true)
 assert.deepEqual(map.field.heights,first.field.heights)
 assert.deepEqual(map.scenery,first.scenery)
 assert.deepEqual(map.field.genesis.grid,first.field.genesis.grid)
 assert.equal(cold(200000).frames.at(-1).year,200000)
 assert.equal(cold(100).frames.at(-1).year,100)
 assert(cold(100000,seed+1).frames.length)
 stored.grid.height[0]++
 assert(cold(100000).frames.length)
 for(const age of [99,200001,NaN,125.5])assert.throws(()=>layout(0,seed,1,age))
})
