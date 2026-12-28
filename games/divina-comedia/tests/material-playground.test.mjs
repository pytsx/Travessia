import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,previewRecipe} from '../src/voxel-preview.js'
import {mountMaterialPlayground,materialPlaygroundRecipe} from '../src/material-playground.js'
const ticks=(game,n,input={x:0,z:0})=>{for(let i=0;i<n;i++)game.tick(1/60,input)}
async function setup(){
 const events=[],game=new Game(fresh('Material proof',true),(type,data)=>events.push({type,data}))
 prepareVoxelGame(game,'playground');await game.prepareMotion()
 const scene=new T.Scene(),trial=mountMaterialPlayground({scene,character:game.character,quality:0});game.voxelPreview=trial
 return {scene,game,trial,events}
}
test('actual Game fixed clock, identical rigid boxes, one accepted physical comparison, native display poses and protected KCC',async()=>{
 const {scene,game,trial}=await setup()
 try{
  assert.ok(game.materialPlayground);assert.equal(trial.inspect().phase,'settling')
  game.action('primary');assert.equal(trial.inspect().accepted,0)
  ticks(game,120);const ready=trial.inspect()
  assert.equal(ready.phase,'ready');assert.equal(ready.rows.length,3);assert.ok(ready.rows.every(r=>r.supported&&r.mode==='mechanical'))
  assert.equal(trial.voxel.stats.render,9);assert.equal(game.character.terrainCount,9)
  // Actual existing action authority, repeated queue requests before/after
  // acceptance cannot apply a second impulse. No fake direct pose writes.
  game.action('use');game.action('primary')
  ticks(game,1);assert.equal(trial.inspect().phase,'running');assert.equal(trial.inspect().accepted,1)
  for(let i=0;i<119;i++){game.action('primary');ticks(game,1)}
  const final=trial.inspect();assert.equal(final.phase,'finished');assert.equal(final.accepted,1);assert.ok(final.rows.every(r=>r.initialVelocityX===4))
  assert.ok(final.rows[0].displacement>final.rows[1].displacement&&final.rows[1].displacement>final.rows[2].displacement,JSON.stringify(final))
  for(const row of final.rows){const mesh=scene.getObjectByName('Caixa '+row.name);assert.ok(mesh);assert.equal(mesh.position.x,row.x);assert.equal(mesh.position.y,row.y+.25);assert.equal(mesh.position.z,row.z)}
  assert.equal(trial.queue(),false)
  const continued=trial.inspect();ticks(game,30);assert.equal(trial.inspect().accepted,1)
  assert.ok(Math.abs(trial.inspect().rows[0].displacement-continued.rows[0].displacement)<.001)
  // Actual KCC capsule approaches the protected lane wall at x=-4.7;
  // no teleport through physical glass or moving box.
  const actor={x:-3,y:5.51,z:-8,r:.36,vx:0,vz:0,vy:0,grounded:false,support:0}
  for(let i=0;i<150;i++)game.character.step(actor,1/60,{dx:-.04,dz:0})
  assert.ok(actor.x>-5&&actor.x<-3.7,JSON.stringify(actor))
  assert.ok(actor.grounded)
  console.log('Actual Divina material playground',JSON.stringify({ready,final,protectedActor:actor.x}))
 }finally{game.disposeMotion();assert.equal(scene.children.length,0)}
})
test('new session resets comparison, legacy voxel mode remains separate',async()=>{
 const {scene,game,trial}=await setup()
 try{
  ticks(game,120);assert.equal(trial.inspect().phase,'ready')
  assert.equal(trial.inspect().accepted,0);assert.ok(trial.inspect().rows.every(r=>r.displacement===0))
  assert.equal(game.field.bounds.x,10.5);assert.equal(game.voxelSnapshot,null)
 }finally{game.disposeMotion();assert.equal(scene.children.length,0)}
 const original=new Game(fresh('Original voxel',true))
 try{prepareVoxelGame(original,'surface');assert.equal(original.materialPlayground,false);assert.notDeepEqual(previewRecipe,materialPlaygroundRecipe)}
 finally{original.disposeMotion()}
})
