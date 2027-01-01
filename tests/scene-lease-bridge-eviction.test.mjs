import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import * as T from 'three'
import * as graphics from '../engine/src/graphics.js'
import {retainedPresentationResources} from '../engine/src/actor-pool.js'
import {fogSkyRadianceStats} from '../engine/src/fog-sky-radiance.js'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {skyDome} from '../games/divina-comedia/src/ceu.js'

const count=r=>{let n=0;r.addEventListener('dispose',()=>n++);return ()=>n}
const source=readFileSync(new URL('../games/divina-comedia/src/campaign-bridge.js',import.meta.url),'utf8').replace(/\r\n/g,'\n')
const cut=(a,b)=>{const start=source.indexOf(a),end=source.indexOf(b,start);assert(start>=0&&end>start);return source.slice(start,end)}
const evict=cut('  function* evictSource(){','  function* prepareUpcoming(){')
const share=cut('function sharedResources(scene,cast)','export const attachFirstLink')
const retire=cut('      for(const geometry of evicted)retained.add(geometry)','      for(const [,v] of retiredChunks)')
const bridge=Function('targetScene','view','original','origin','shift','sourceAnimation','evicted','retainedPresentationResources','sceneLeaseResources',
 'let sourceEvicted=0;'+evict+share+'\nreturn {evictSource,sharedResources,get sourceEvicted(){return sourceEvicted}};')
const release=Function('retiredScene','retained','evicted','disposeSteps','released','return (function*(){'+retire+'})();')
function fixture(){
 const old=new Game({...fresh('Lease bridge'),origin:'fire',seeds:{0:234890,1:234891}}),next=new Game({...fresh('Lease bridge destination'),origin:'fire',chapter:1,seeds:{0:234890,1:234891}})
 const scene=new T.Scene(),target=new T.Scene(),clouds=graphics.volume(),sky=skyDome(scene,clouds,old,0xaabbcc,0x444444),skyNext=skyDome(target,clouds,next,0xaabbcc,0x444444),dome=scene.getObjectByName('Firmamento')
 const plain=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()),shared=new T.BoxGeometry()
 scene.add(plain,new T.Mesh(shared,new T.MeshBasicMaterial()));target.add(new T.Mesh(shared,new T.MeshBasicMaterial()))
 const leased=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial()),leases=[leased.geometry,leased.material]
 scene.add(leased);graphics.ownSceneLease(scene,()=>leases,()=>{for(const r of leases)r.dispose()})
 const late=new T.BoxGeometry();leases.push(late);scene.add(new T.Mesh(late,new T.MeshBasicMaterial()))
 const evicted=new Set(),cast={slots:[],batches:new Map(),art:{tex:{sky:clouds,light:null,water:null,tiles:[],plants:{},armor:[]}}}
 const f=bridge(target,{cast},{scene},1,1,{},evicted,retainedPresentationResources,graphics.sceneLeaseResources)
 return {scene,target,clouds,sky,skyNext,dome,plain,shared,leased,late,evicted,cast,f,close(){old.disposeForestVisit();old.disposeMotion();next.disposeForestVisit();next.disposeMotion();sky.dispose?.();skyNext.dispose?.();clouds.dispose()}}
}
test('actual Selva/Aqueronte sky and native bridge eviction retire leased resources once while evicting ordinary geometry',()=>{
 const x=fixture()
 try{
  const tracked=[x.dome.geometry,x.dome.material,x.plain.geometry,x.shared,x.leased.geometry,x.leased.material,x.late,x.clouds],counts=tracked.map(count)
  const {scene,target,cast,f,evicted}=x
  // The native source eviction loop runs once on rebase; an already evicted
  // resource remains deduplicated across subsequent queue calls.
  for(let i=0;i<2;i++)for(const _ of f.evictSource()){}
  assert.equal(evicted.has(x.plain.geometry),true)
  assert.equal(evicted.has(x.shared),false)
  for(const r of [x.dome.geometry,x.leased.geometry,x.late])assert.equal(evicted.has(r),false)
  assert.equal(f.sourceEvicted,1)
  assert.deepEqual(counts.map(c=>c()),[0,0,1,0,0,0,0,0])
  const retained=f.sharedResources(target,cast)
  for(const _ of release(scene,retained,evicted,graphics.disposeSteps,new Set())){}
  assert.equal(scene.children.length,0);assert.equal(fogSkyRadianceStats(scene),null)
  assert(fogSkyRadianceStats(target));assert(target.children.includes(target.getObjectByName('Firmamento')))
  x.sky.dispose();graphics.dispose(scene,retained)
  assert.deepEqual(counts.map(c=>c()),[1,1,1,0,1,1,1,0])
 }finally{x.close()}
})
test('true surviving-scene use of a private geometry remains a hard ownership error',()=>{
 const x=fixture()
 try{
  const g=x.dome.geometry,seen=count(g),material=new T.MeshBasicMaterial(),foreign=new T.Mesh(g,material)
  x.target.add(foreign)
  for(const _ of x.f.evictSource()){}
  assert.equal(x.evicted.has(g),false)
  assert.throws(()=>{for(const _ of release(x.scene,x.f.sharedResources(x.target,x.cast),x.evicted,graphics.disposeSteps,new Set())){}},/Scene-private lease retained elsewhere/)
  assert.equal(seen(),0)
  x.target.remove(foreign);material.dispose()
  for(const _ of release(x.scene,x.f.sharedResources(x.target,x.cast),x.evicted,graphics.disposeSteps,new Set())){}
  assert.equal(seen(),1)
 }finally{x.close()}
})
