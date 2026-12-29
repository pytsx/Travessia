import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {createControlSession,createTouchState,mergeTouchController} from '@travessia/engine'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {voxelMenuEntries,voxelTouchProfile,ordinaryVoxelEntry,ordinaryFarVoxelEntry,voxelVisitMode} from '../src/voxel-suite.js'

test('one dedicated menu lists four explicit real modes; standalone and campaign profiles unchanged',()=>{
 assert.deepEqual(voxelMenuEntries(),[])
 assert.deepEqual(voxelMenuEntries({voxel:true}).map(x=>x.entry),['surface','cave'])
 assert.deepEqual(voxelMenuEntries({voxel:true,playground:true}).map(x=>x.entry),['playground'])
 assert.deepEqual(voxelMenuEntries({voxel:true,streamed:true}).map(x=>x.entry),['streamed'])
 assert.deepEqual(voxelMenuEntries({suite:true,playground:true,streamed:true,voxel:true}).map(x=>x.entry),['surface','cave','playground','streamed'])
 const ordinary=voxelTouchProfile(),editing=voxelTouchProfile({voxel:true}),comparison=voxelTouchProfile({voxel:true,playground:true})
 assert.deepEqual(ordinary.map(x=>x.button),[7,4,0,2,1,10,15,9])
 assert.deepEqual(editing.map(x=>x.label),['Escavar','Pular','Preencher','Esquivar','Correr','Ferramenta','Pausa'])
 assert.deepEqual(comparison.map(x=>x.label),['Impulso','Pular','Esquivar','Correr','Pausa'])
})
test('ordinary voxel option changes only the selected visit, never subsequent campaign or free visits',()=>{
 assert.deepEqual(ordinaryVoxelEntry,{entry:'selva-natural',label:'Selva voxel (experimental)'})
 assert.equal(voxelVisitMode(false,null),false)
 assert.equal(voxelVisitMode(false,'surface'),false)
 assert.equal(voxelVisitMode(false,ordinaryVoxelEntry.entry),true)
 assert.deepEqual(ordinaryFarVoxelEntry,{entry:'selva-natural-streamed-far',label:'Selva voxel · 24 m (experimental)'})
 assert.equal(voxelVisitMode(false,ordinaryFarVoxelEntry.entry),true)
 assert.equal(voxelVisitMode(false,'selva-natural-streamed'),false)
 assert.equal(voxelVisitMode(false,'surface'),false)
 for(const entry of [null,'surface','cave','playground','streamed','selva','selva-fine','selva-natural'])assert.equal(voxelVisitMode(true,entry),true)
 const physicalLabels=voxelTouchProfile({voxel:voxelVisitMode(false,'surface')}).map(b=>b.label)
 assert.deepEqual(physicalLabels,voxelTouchProfile().map(b=>b.label))
 assert.equal(voxelTouchProfile({voxel:voxelVisitMode(false,ordinaryVoxelEntry.entry)})[0].label,'Escavar')
})
test('existing control release gate blocks held physical, touch, key across profile switch',()=>{
 let held=false
 const physical={x:0,z:0,look:0,tilt:0,sample(){},down:i=>i===7&&held,pressed:()=>false,menu(){},settings(){},pulse(){}}
 const session=createControlSession({bindings:{KeyE:'use'},padButtons:[0,1,2,4,5,6,7,8,10,11,14,15]})
 const oldTouch=createTouchState({buttons:voxelTouchProfile({voxel:true})})
 oldTouch.setActive(true);session.setActive(true)
 let pad=mergeTouchController(physical,oldTouch)
 assert.equal(session.gamepad(pad.sample()).blocked,false)
 assert(oldTouch.begin(1,'button',0,0,7));assert(session.gamepad(pad.sample()).pressed(7))
 assert(session.keyDown({code:'KeyE',repeat:false}).first)
 held=true
 // Same host sequence as rebindVoxelTouch: suspend existing session;
 // cancel old profile; create a fresh merged pad, and re-block gate.
 session.suspend();oldTouch.cancel();oldTouch.setActive(false)
 const newTouch=createTouchState({buttons:voxelTouchProfile({voxel:true,playground:true})})
 newTouch.setActive(true);pad=mergeTouchController(physical,newTouch);session.blockPad();session.setActive(true)
 assert.equal(oldTouch.down(7),false)
 assert.equal(session.gamepad(pad.sample()).blocked,true)
 assert.equal(session.keyDown({code:'KeyE',repeat:true}).accepted,false)
 held=false;assert.equal(session.gamepad(pad.sample()).blocked,false)
 session.keyUp({code:'KeyE'});assert(session.keyDown({code:'KeyE',repeat:false}).first)
 assert(newTouch.begin(2,'button',0,0,7));assert(session.gamepad(pad.sample()).pressed(7))
 assert.equal(session.gamepad(pad.sample()).pressed(7),false)
 newTouch.end(2,{cancelled:true})
 assert.equal(session.gamepad(pad.sample()).down(7),false)
 // Return from comparison to the streamed editing profile. The same
 // physical release/keyboard latch and touch cancellation survive remount.
 assert(newTouch.begin(3,'button',0,0,7));assert(session.gamepad(pad.sample()).pressed(7))
 held=true;session.suspend();newTouch.cancel();newTouch.setActive(false)
 const streamTouch=createTouchState({buttons:voxelTouchProfile({voxel:true,playground:false})})
 streamTouch.setActive(true);pad=mergeTouchController(physical,streamTouch);session.blockPad();session.setActive(true)
 assert.equal(newTouch.down(7),false);assert.equal(session.gamepad(pad.sample()).blocked,true)
 assert.equal(session.keyDown({code:'KeyE',repeat:true}).accepted,false)
 held=false;assert.equal(session.gamepad(pad.sample()).blocked,false)
 session.keyUp({code:'KeyE'});assert(session.keyDown({code:'KeyE',repeat:false}).first)
 assert(streamTouch.begin(4,'button',0,0,7));assert(session.gamepad(pad.sample()).pressed(7));assert.equal(session.gamepad(pad.sample()).pressed(7),false)
 streamTouch.end(4,{cancelled:true});assert.equal(session.gamepad(pad.sample()).down(7),false)
})
test('actual Game surface edit → playground native trial → cave preserved edit → streamed independent edit → all reopen',async()=>{
 const saved=new Map(),events=[],texture=new T.Texture()
 globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
 let active
 const ticks=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(1/60,input)}
 async function open(entry){
  if(active){active.game.disposeMotion();assert.equal(active.scene.getObjectByName('VoxelWorld'),undefined);assert.equal(active.scene.getObjectByName('MaterialPlayground'),undefined)}
  const game=new Game(fresh('Voxel suite',true),(...a)=>events.push(a)),scene=new T.Scene()
  prepareVoxelGame(game,entry);await game.prepareMotion();makeVoxelPreview(scene,{tex:{sky:texture}},game,0)
  active={game,scene}
  if(entry==='streamed'){for(let i=0;i<120;i++){game.tick(1/60,{});await new Promise(setImmediate)}}else ticks(game,120)
  assert(game.p.grounded);assert.equal(scene.children.filter(o=>o.name==='VoxelWorld').length,1)
  return game
 }
 try{
  const a=await open('surface');a.p.pitch=-.25;a.action('primary');ticks(a,1)
  assert.equal(a.voxelPreview.voxel.revision,1)
  const snapshot=a.voxelPreview.voxel.snapshot()
  const b=await open('playground');assert.equal(b.voxelSnapshot,null);assert.equal(b.voxelPreview.inspect().phase,'ready')
  assert.equal(b.voxelPreview.voxel.revision,0)
  b.action('primary');b.action('use');ticks(b,120)
  const results=b.voxelPreview.inspect();assert.equal(results.accepted,1);assert.equal(results.phase,'finished')
  assert.deepEqual(results.rows.map(x=>x.displacement),[1.6123743057250977,1.345168113708496,1.2055282592773438])
  const c=await open('cave');assert.equal(c.materialPlayground,false);assert.deepEqual(c.voxelPreview.voxel.snapshot(),snapshot)
  assert.equal(c.voxelPreview.tool.workBudget,30000);assert.equal(c.voxelPreview.lastResult,null)
  c.p.yaw=1.95;c.p.pitch=-.1;c.action('primary');ticks(c,1)
  assert.equal(c.voxelPreview.lastResult.reason,'insufficient-work')
  assert.deepEqual(c.voxelPreview.voxel.snapshot(),snapshot)
  c.voxelPreview.selectTool();c.action('primary');ticks(c,1)
  assert.equal(c.voxelPreview.voxel.revision,2)
  const final=c.voxelPreview.voxel.snapshot()
  const d=await open('playground');assert.equal(d.voxelPreview.inspect().accepted,0);assert.equal(d.voxelPreview.inspect().phase,'ready')
  assert.deepEqual(d.voxelPreview.inspect().rows.map(x=>x.displacement),[0,0,0])
  assert.equal(saved.get('travessia.voxel-material-preview.v1'),JSON.stringify(final))
  assert.deepEqual([...saved.keys()],['travessia.voxel-material-preview.v1'])
  const e=await open('streamed')
  assert(!e.materialPlayground&&e.voxelStreamed);assert.equal(e.voxelPreview.voxel.revision,0)
  assert.equal(e.voxelPreview.residency().worldChunks,48)
  e.voxelPreview.selectTool();e.view.look(e.p,0,-.14);e.action('primary');ticks(e,1)
  assert.equal(e.voxelPreview.lastResult.status,'committed',JSON.stringify(e.voxelPreview.lastResult))
  const streamed=e.voxelPreview.voxel.snapshot()
  assert.deepEqual([...saved.keys()].sort(),['travessia.voxel-material-preview.v1','travessia.voxel-streamed-preview.v1'])
  assert.equal(saved.get('travessia.voxel-material-preview.v1'),JSON.stringify(final))
  const old=await open('surface');assert(!old.voxelStreamed&&!old.materialPlayground);assert.deepEqual(old.voxelPreview.voxel.snapshot(),final)
  const reopened=await open('streamed');assert.deepEqual(reopened.voxelPreview.voxel.snapshot(),streamed)
  assert.equal(reopened.voxelPreview.residency().worldChunks,48)
  assert(!events.some(e=>e[0]==='save'))
 }finally{active?.game.disposeMotion();texture.dispose();delete globalThis.localStorage}
})
