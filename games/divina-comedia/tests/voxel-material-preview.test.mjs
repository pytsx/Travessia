import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview,previewRecipe} from '../src/voxel-preview.js'
import * as T from '@travessia/engine/three'
test('actual same tool on sand and cave rock, strong tool opens native ray and independent save',async()=>{
 const memory=new Map(),events=[]
 globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)}
 async function begin(entry){
  const g=new Game(fresh('Voxel mechanics',true),(...a)=>events.push(a))
  prepareVoxelGame(g,entry);await g.prepareMotion();makeVoxelPreview(new T.Scene(),{tex:{sky:new T.Texture()}},g,0)
  for(let i=0;i<120;i++)g.tick(1/60,{})
  assert(g.p.grounded)
  return g
 }
 try{
  const sand=await begin('surface')
  sand.p.pitch=-.25
  const v=sand.voxelPreview
  assert.equal(v.tool.workBudget,30000)
  sand.action('primary');sand.action('primary');sand.tick(1/60,{})
  const soft=v.lastResult
  assert.equal(soft.status,'committed')
  assert.deepEqual(soft.effort.materials.map(m=>m.id),['river-sand'])
  assert.equal(soft.effort.requiredJ,soft.effort.spentJ)
  assert(soft.effort.requiredJ<soft.workBudget);assert.equal(v.voxel.revision,1)
  for(let i=0;i<45;i++)sand.tick(1/60,{primary:true})
  assert.equal(v.voxel.revision,1,'held input cannot duplicate edits')
  sand.action('use');sand.tick(1/60,{})
  assert.equal(v.lastResult.reason,'insufficient-work');assert.equal(v.voxel.revision,1)
  v.selectTool();sand.action('use');sand.tick(1/60,{})
  assert.equal(v.lastResult.status,'committed',JSON.stringify(v.lastResult));assert.equal(v.voxel.revision,2)
  const snap=v.voxel.snapshot();sand.disposeMotion()
  const cave=await begin('cave'),c=cave.voxelPreview
  assert.deepEqual(c.voxel.snapshot(),snap)
  assert(cave.p.support>1&&cave.p.support<2)
  cave.p.yaw=1.95;cave.p.pitch=-.1
  const from={x:cave.p.x,y:cave.eye(cave.p),z:cave.p.z},dir={x:Math.sin(cave.p.yaw)*Math.cos(cave.p.pitch),y:Math.sin(cave.p.pitch),z:-Math.cos(cave.p.yaw)*Math.cos(cave.p.pitch)}
  const to={x:from.x+8*dir.x,y:from.y+8*dir.y,z:from.z+8*dir.z}
  const ray=()=>cave.character.toolOcclusion(from,to,.02)
  const before=ray();assert(before)
  const stats=c.voxel.stats
  cave.action('primary');cave.tick(1/60,{})
  const hard=c.lastResult
  assert.equal(hard.status,'denied');assert.equal(hard.reason,'insufficient-work')
  assert.deepEqual(hard.effort.materials.map(m=>m.id),['fractured-scree'])
  assert.equal(hard.workBudget,soft.workBudget);assert.equal(hard.effort.spentJ,0)
  assert(hard.effort.requiredJ>hard.workBudget)
  assert.deepEqual(c.voxel.snapshot(),snap);assert.deepEqual(c.voxel.stats,stats);assert.deepEqual(ray(),before)
  c.selectTool()
  cave.action('primary');cave.tick(1/60,{})
  const strong=c.lastResult
  assert.equal(strong.status,'committed');assert.equal(strong.effort.requiredJ,hard.effort.requiredJ)
  assert.equal(strong.effort.spentJ,hard.effort.requiredJ);assert.equal(c.voxel.revision,3)
  cave.tick(1/60,{})
  const after=ray();assert(!after||after.fraction>before.fraction+.03)
  assert.equal(cave.character.terrainCount,c.voxel.stats.render)
  const final=c.voxel.snapshot()
  assert.equal(memory.get('travessia.voxel-material-preview.v1'),JSON.stringify(final))
  assert(![...memory.keys()].some(k=>k!=='travessia.voxel-material-preview.v1'))
  assert(!events.some(e=>e[0]==='save'))
  cave.disposeMotion()
  console.log(JSON.stringify({soft,hard,strong,before,after,stats:c.voxel.stats},null,2))
 }finally{delete globalThis.localStorage}
})
