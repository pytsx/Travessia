import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {prepareVoxelGame,makeVoxelPreview} from '../src/voxel-preview.js'
const dt=1/60,turn=()=>new Promise(setImmediate)
const pose=g=>({x:g.p.x,y:g.p.y,z:g.p.z,support:g.p.support,vy:g.p.vy,grounded:g.p.grounded,time:g.time})
async function setup(){
 const game=new Game(fresh('Streamed proof',true)),scene=new T.Scene(),sky=new T.Texture()
 prepareVoxelGame(game,'streamed');await game.prepareMotion()
 makeVoxelPreview(scene,{tex:{sky}},game,0)
 let nativeSteps=0,disposed=false
 const actual=game.character.step;game.character.step=(...args)=>{nativeSteps++;return actual(...args)}
 const tick=async(input={x:0,z:0})=>{
  const before=pose(game),steps=nativeSteps
  game.tick(dt,input)
  const status=game.voxelPreview.residency()
  assert.ok(status.attached<=12&&status.wanted.length<=12&&status.peakResident<=12)
  if(nativeSteps===steps)assert.deepEqual(pose(game),before,'no native movement or simulation clock while missing required data')
  await turn()
  return {status,stepped:nativeSteps>steps}
 }
 return {game,scene,tick,get nativeSteps(){return nativeSteps},dispose(){if(disposed)return;disposed=true;game.disposeMotion();scene.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of [].concat(o.material))m.dispose()}});sky.dispose()}}
}
test('actual streamed Divina host uses same KCC and fixed clock, guard blocks initial, walks global route, jumps, retires and returns',async()=>{
 const store=new Map(),previous=globalThis.localStorage
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v))}})
 const f=await setup(),{game,tick}=f
 let reopened
 try{
  const first=await tick({z:1});assert.equal(first.stepped,false);assert.equal(f.nativeSteps,0);assert.equal(first.status.worldChunks,48);assert.ok(first.status.wanted.length>first.status.required.length)
  for(let i=0;i<70;i++)await tick()
  assert.ok(game.p.grounded,JSON.stringify(pose(game)))
  const start=pose(game),initial=game.voxelPreview.residency()
  // Actual Game aim+tool command: use stronger authored tool budget at
  // protected distance, current native ray and voxel edit authority.
  game.voxelPreview.selectTool()
  game.view.look(game.p,0,-.14)
  game.action('primary');await tick()
  const edit=game.voxelPreview.lastResult
  assert.equal(edit?.status,'committed',JSON.stringify(edit))
  const saved=game.voxelPreview.voxel.snapshot();assert.equal(saved.revision,1)
  // Walk away along existing movement input. Keep an off-ray lateral route
  // initially to avoid deliberately excavated floor ahead.
  for(let i=0;i<40;i++)await tick({x:1,z:0})
  let jumpPeak=null,jumpBase=null,jumpAir=0
  const visited=new Set()
  for(let i=0;i<1000&&game.p.x<23;i++){
   if(jumpPeak===null&&game.p.x>-13&&game.p.grounded){
    // Actual jump input; isolate the vertical path from later terrain slope.
    for(let j=0;j<20;j++)await tick()
    jumpBase=game.p.y+(game.p.support||0);jumpPeak=jumpBase;game.action('jump')
    for(let j=0;j<80;j++){await tick();jumpPeak=Math.max(jumpPeak,game.p.y+(game.p.support||0));if(!game.p.grounded)jumpAir++}
    assert.ok(jumpAir>10&&jumpPeak-jumpBase>.85&&game.p.grounded,JSON.stringify({jumpBase,jumpPeak,jumpAir,actor:pose(game)}))
   }
   await tick({z:1,run:true})
   visited.add(Math.floor((game.p.x+32)/16))
   assert.ok(!game.voxelPreview.voxel.failed)
  }
  assert.ok(game.p.x>=23&&game.p.grounded,JSON.stringify(pose(game)))
  const far=pose(game),admitted=game.voxelPreview.residency()
  assert.ok(visited.size===4&&admitted.retires>initial.retires&&admitted.loads>12)
  assert.ok(jumpPeak-jumpBase>.85&&jumpAir>10)
  for(let i=0;i<1000&&game.p.x>-22;i++)await tick({z:-1,run:true})
  assert.ok(game.p.x<=-22&&game.p.grounded,JSON.stringify(pose(game)))
  assert.deepEqual(game.voxelPreview.voxel.snapshot(),saved,'global edit survives actual unload/revisit')
  const returned=game.voxelPreview.residency();assert.ok(returned.retires>admitted.retires)
  assert.ok(f.nativeSteps>300)
  assert.equal(game.voxelStorageKey,'travessia.voxel-streamed-preview.v1')
  assert.deepEqual(JSON.parse(store.get(game.voxelStorageKey)),saved)
  assert.ok(!store.has('travessia.voxel-material-preview.v1'))
  f.dispose()
  reopened=await setup()
  assert.deepEqual(reopened.game.voxelPreview.voxel.snapshot(),saved,'actual saved preview opens in new Game session')
  for(let i=0;i<12;i++)await reopened.tick()
  assert.equal(reopened.game.voxelPreview.voxel.revision,1)
  console.log('Actual streamed Game route',JSON.stringify({start,far,returnedPose:pose(game),jumpPeak,jumpBase,jumpAir,visited:[...visited],initial,admitted,returned,edit,nativeSteps:f.nativeSteps}))
 }finally{reopened?.dispose();f.dispose();assert.equal(f.scene.getObjectByName('VoxelWorld'),undefined);if(previous===undefined)delete globalThis.localStorage;else Object.defineProperty(globalThis,'localStorage',{configurable:true,value:previous})}
})
