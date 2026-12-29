// Real native Game (not a synthetic brush harness): paid Brasa launch, native
// terminal witness, fixed batch, field material, save and bank streaming.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {terrainHash} from '../../../tests/helpers/sdf-impact.mjs'
import {voxelTouchProfile} from '../src/voxel-suite.js'
const dt=1/60
function storage(t){
 const rows=new Map(),old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v)),removeItem:k=>rows.delete(k)}})
 t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
 return rows
}
async function open(){
 const game=new Game(fresh('Selva · Brasa',true)),scene=new T.Scene(),sky=new T.Texture(),events=[]
 prepareVoxelGame(game,'selva-natural-streamed-far');await game.prepareMotion()
 makeVoxelPreview(scene,{tex:{sky}},game,0)
 const preview=game.voxelPreview,world=preview.voxel
 game.onProjectileEvent=e=>events.push(e)
 async function steps(n,input={}){
   for(let i=0;i<n;i++){game.tick(dt,input);await new Promise(setImmediate)}
   assert.equal(game.character.terrainCount,world.stats.render);assert.ok(world.stats.chunks<=12)
 }
 await steps(75)
 function dispose(){game.disposeMotion();scene.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material??[]))m.dispose()});sky.dispose()}
 async function aim(x,z,y=3.45){
   const p=game.p,yaw=Math.atan2(x-p.x,-(z-p.z)),pitch=Math.atan2(y-(game.eye(p)-.1),Math.hypot(x-p.x,z-p.z))
   game.view.look(p,yaw-p.yaw,pitch-p.pitch);await steps(24)
 }
 async function fire(heavy=false){
   if(!preview.tool.spell)assert(preview.selectSpell())
   await steps(24)
   const count=game.data.spells,eventsBefore=events.length,shots=game.shots.length,mana=game.p.mana
   if(heavy)await steps(53,{secondary:true});else game.action('primary')
   assert.equal(game.data.spells,count+1);assert.ok(game.p.mana<mana);assert.equal(game.p.castVariant,heavy?'hold':'tap')
   // One accepted cast, no trigger re-entry while held; never edit on launch.
   if(!heavy){assert.equal(game.shots.length,shots+1);game.action('primary');assert.equal(game.data.spells,count+1)}
   await steps(60,heavy?{secondary:true}:{})
   assert.equal(game.data.spells,count+1);assert.equal(events.length,eventsBefore+1)
   const terminal=events.at(-1),receipt=preview.lastMagic
   assert.equal(terminal.type,'terminated');assert.equal(game.shots.length,0)
   if(terminal.reason==='terrain'){
     assert.equal(receipt.stimulus.eventId,terminal.contactId)
     assert.deepEqual(receipt.stimulus.positionM,Object.values(terminal.contactPoint))
     assert.ok(Math.hypot(terminal.contactPoint.x-terminal.point.x,terminal.contactPoint.y-terminal.point.y,terminal.contactPoint.z-terminal.point.z)>.04)
   }
   await steps(1)
   return {terminal,receipt}
 }
 return {game,preview,world,steps,aim,fire,dispose}
}
test('same paid tap Brasa mobilizes real loam but not rock; charged Meteoro mobilizes the same rock',async t=>{
 const saves=storage(t),loam=await open()
 try{
   const before=terrainHash(loam.world)
   await loam.aim(-2.1,1)
   const {receipt,terminal}=await loam.fire()
   assert.equal(terminal.reason,'terrain');assert.equal(receipt.status,'committed',JSON.stringify(receipt))
   assert.equal(receipt.ledger.material,'dry-loam');assert.equal(receipt.stimulus.energyJ,500);assert.equal(receipt.stimulus.radiusM,.2)
   assert.ok(receipt.ledger.removedM3>0);assert.notEqual(terrainHash(loam.world),before)
   assert.equal(receipt.revision,1);assert.equal(loam.world.snapshot().timeline.seen[0],receipt.ledger.owner)
   const saved=loam.world.snapshot()
   // Re-delivery of the exact terminal is denied by the field's persistent
   // receipt, not by an in-memory UI counter or a separate fake inventory.
   loam.preview.resolveContacts([terminal,terminal])
   assert.equal(loam.preview.lastMagic.reason,'duplicate')
   assert.deepEqual(loam.world.snapshot(),saved)
 }finally{loam.dispose()}
 assert.deepEqual([...saves.keys()],['travessia.voxel-selva-streamed-far-crop.v1']);saves.clear()
 const rock=await open()
 let saved,priorTerminal
 try{
   await rock.aim(0,2)
   const before=JSON.stringify(rock.world.snapshot())
   const weak=await rock.fire()
   assert.equal(weak.receipt.status,'denied');assert.equal(weak.receipt.stimulus.energyJ,500)
   assert.equal(weak.receipt.reason,'insufficient-work-or-material');assert.equal(JSON.stringify(rock.world.snapshot()),before);assert.equal(saves.size,0)
   // No second terrain query and no pose override on launch. Reuse the
   // same exact aim after the normal cooldown and camera impulse settle.
   await rock.steps(90);await rock.aim(0,2)
   const strong=await rock.fire(true),r=strong.receipt
   assert.equal(strong.terminal.reason,'terrain');assert.equal(r.status,'committed',JSON.stringify(r))
   assert.equal(r.ledger.material,'fractured-scree');assert.equal(r.stimulus.energyJ,6000);assert.equal(r.stimulus.radiusM,.35)
   assert.ok(r.ledger.removedM3>.02);assert.ok(Math.abs(r.contactPoint.z-weak.receipt.contactPoint.z)<.03)
   assert.notEqual(JSON.stringify(rock.world.snapshot()),before)
   priorTerminal=strong.terminal;saved=rock.world.snapshot();assert.deepEqual(JSON.parse(saves.get(rock.game.voxelStorageKey)),saved)
   rock.game.view.look(rock.game.p,-rock.game.p.yaw,-.13-rock.game.p.pitch)
   for(let i=0;i<600&&rock.game.p.z>-8;i++)await rock.steps(1,{z:1})
   assert.ok(rock.game.p.z<=-8&&rock.world.stats.residency.retires>0)
   for(let i=0;i<600&&rock.game.p.z<-.1;i++)await rock.steps(1,{z:-1})
   assert.deepEqual(rock.world.snapshot(),saved)
   console.log('Selva magic real material probe',JSON.stringify({weak:weak.receipt,strong:r}))
 }finally{rock.dispose()}
 const reopen=await open()
 try{
   assert.deepEqual(reopen.world.snapshot(),saved)
   reopen.preview.resolveContacts([priorTerminal])
   assert.equal(reopen.preview.lastMagic.reason,'invalid-batch')
   assert.deepEqual(reopen.world.snapshot(),saved)
   await reopen.aim(-2.1,1)
   const second=await reopen.fire()
   assert.equal(second.receipt.status,'committed',JSON.stringify(second.receipt))
   assert.equal(second.receipt.stimulus.sourceId,'dante-voxel-1')
   assert.notEqual(second.receipt.ledger.owner,saved.timeline.seen[0])
   assert.deepEqual([...saves.keys()],['travessia.voxel-selva-streamed-far-crop.v1'])
 }finally{reopen.dispose()}
})
test('actual prop and sky hits never become material packets, old tool modes and paused tick remain isolated',async t=>{
 const saves=storage(t),f=await open()
 try{
   const before=f.world.snapshot(),tick=f.world.tick
   f.game.mode='talk';f.game.tick(dt,{secondary:true});assert.equal(f.world.tick,tick);f.game.mode='play'
   assert.equal(f.preview.tool.label,'Ferramenta leve')
   for(const label of ['Ferramenta forte','Impacto','Impacto temporário · 10 s','Brasa']){
     assert(f.preview.selectTool());assert.equal(f.preview.tool.label,label)
   }
   assert.equal(f.game.p.equipped,'fire');assert(f.preview.selectTool());assert.equal(f.game.p.equipped,'sword')
   assert.equal(f.preview.tool.label,'Ferramenta leve')
   assert(voxelTouchProfile({voxel:true,farSpells:true}).some(x=>x.button===4));assert(!voxelTouchProfile({voxel:true}).some(x=>x.button===4))
   const tree=f.game.obstacles.find(o=>o.id===8);assert(tree)
   await f.aim(tree.x,tree.z,tree.y+1.3)
   const prop=await f.fire()
   assert.equal(prop.terminal.reason,'wall',JSON.stringify(prop.receipt));assert.equal(prop.receipt.stimulus,undefined)
   await f.steps(90)
   f.game.view.look(f.game.p,-f.game.p.yaw,.9-f.game.p.pitch)
   await f.steps(20)
   const sky=await f.fire()
   assert.equal(sky.terminal.reason,'unresident');assert.equal(sky.terminal.contactId,null)
   assert.equal(sky.receipt.stimulus,undefined)
   assert.deepEqual(f.world.snapshot(),before);assert.equal(saves.size,0);assert.equal(f.world.revision,0)
 }finally{f.dispose()}
 // Ordinary campaign still launches the same actual gift with no edit authority.
 const classic=new Game(fresh('Classic',true)),events=[]
 classic.onProjectileEvent=e=>events.push(e)
 try{
   assert.equal(classic.voxelPreview,null)
   classic.mode='play';assert(classic.equip('fire'));classic.action('primary')
   assert.equal(classic.shots.length,1);assert.equal(classic.shots[0].physicalStimulus,undefined)
   assert.equal(saves.size,0)
 }finally{classic.disposeMotion()}
})
