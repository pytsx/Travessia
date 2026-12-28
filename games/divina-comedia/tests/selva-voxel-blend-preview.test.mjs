import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
import {voxelMenuEntries,ordinaryVoxelEntry,voxelVisitMode} from '../src/voxel-suite.js'
const tick=(g,n,input={})=>{for(let i=0;i<n;i++)g.tick(1/60,input)}
test('dedicated blended natural Selva crop host mounts native volume and three original solid props, clear-lane edit and source save isolation',async()=>{
 const storage=new Map(),last=globalThis.localStorage
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v))}})
 const game=new Game(fresh('Selva dry bank proof',true)),scene=new T.Scene(),sky=new T.Texture()
 try{
  assert.deepEqual(voxelMenuEntries({suite:true}).map(e=>e.entry),['surface','cave','playground','streamed'])
  assert.deepEqual(voxelMenuEntries({blendSelva:true,voxel:true}).map(e=>e.entry),['selva-natural-blend'])
  assert.equal(ordinaryVoxelEntry.entry,'selva-natural');assert.equal(voxelVisitMode(false,'selva-natural-blend'),false);assert.equal(voxelVisitMode(true,'selva-natural-blend'),true)
  assert.deepEqual(voxelMenuEntries({farSelva:true,blendSelva:true,voxel:true}).map(e=>e.entry),['selva-natural-streamed-far'])
  assert.deepEqual(voxelMenuEntries({streamedNaturalSelva:true,blendSelva:true,voxel:true}).map(e=>e.entry),['selva-natural-streamed'])
  prepareVoxelGame(game,'selva-natural-blend');await game.prepareMotion();makeVoxelPreview(scene,{tex:{sky}},game,0)
  tick(game,70)
  const props=game.voxelPreview.selvaProps();assert.equal(props.length,3)
  assert.equal(game.voxelPreview.voxel.stats.render,9);assert.equal(game.character.terrainCount,9)
  assert.equal(game.obstacles.length,3);assert.ok(game.p.grounded)
  assert.ok(Math.abs(game.p.y+game.p.support-3.45)<.03,JSON.stringify(game.p))
  assert.equal(game.seed,234890);assert.equal(game.voxelSelvaFar,false);assert.equal(game.voxelStreamed,false);assert.equal(game.voxelSelvaNaturalStreamed,false);assert.equal(game.voxelPreview.voxel.cells,undefined);assert.equal(game.voxelPreview.voxel.stats.farVisual,undefined)
  const torch=game.obstacles.find(o=>o.kind==='torch'&&o.x<0)
  const from={x:torch.x-1.2,y:torch.y+1,z:torch.z},to={x:torch.x+1.2,y:torch.y+1,z:torch.z}
  assert.equal(game.character.clearSegment(from,to),false);assert.equal(game.character.clearSegment(from,to,torch),true)
  // Native KCC body against the actual protected original torch, not a
  // decorative visual-only obstacle. Same terrain collider support.
  const body={x:torch.x+1.5,y:torch.y+.2,z:torch.z,r:.36,vx:0,vz:0,vy:0,grounded:false,support:0}
  for(let i=0;i<90;i++)game.character.step(body,1/60,{dx:-.04,dz:0})
  assert.ok(body.x>torch.x+.65&&body.x<torch.x+1.2,JSON.stringify(body))
  // Try direct native edit proposal over original prop: fails closed.
  const lattice=game.voxelPreview.voxel.lattice(torch.x,torch.y,torch.z)
  const denied=game.voxelPreview.voxel.edit({revision:0,mode:'dig',center:lattice,radius:1,material:1,workBudget:1e6})
  assert.equal(denied.status,'denied');assert.equal(game.voxelPreview.voxel.revision,0)
  // Turn real player view along the southern bare trail and use actual action.
  game.view.look(game.p,Math.PI,-.45);game.voxelPreview.selectTool();game.action('primary');tick(game,1)
  const accepted=game.voxelPreview.lastResult;assert.equal(accepted?.status,'committed',JSON.stringify(accepted))
  assert.equal(game.voxelPreview.voxel.revision,1)
  assert.ok(game.voxelPreview.voxel.stats.opticalTransition.mixedPositions>0)
  const dug=game.voxelPreview.voxel.snapshot();game.action('use');tick(game,1);assert.equal(game.voxelPreview.lastResult?.status,'committed',JSON.stringify(game.voxelPreview.lastResult));assert.equal(game.voxelPreview.voxel.revision,2);assert.deepEqual(game.voxelPersistenceStatus,{status:'saved',revision:2,scope:'local-storage',phase:'write'});assert.notDeepEqual(game.voxelPreview.voxel.snapshot(),dug)
  assert.deepEqual([...storage.keys()],['travessia.voxel-selva-blend-crop.v1'])
  assert.deepEqual(JSON.parse(storage.get('travessia.voxel-selva-blend-crop.v1')),game.voxelPreview.voxel.snapshot())
  assert.deepEqual(game.voxelPreview.selvaProps(),props,'edits cannot change native anchored solid receipts')
  console.log('Native blended natural Selva crop host',JSON.stringify({props,accepted,torchBlocked:body.x,seed:game.seed,terrain:game.voxelPreview.voxel.stats}))
 }finally{game.disposeMotion();scene.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose()});sky.dispose();if(last===undefined)delete globalThis.localStorage;else Object.defineProperty(globalThis,'localStorage',{configurable:true,value:last})}
})
