import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import * as T from 'three'
import {ownSceneLease,dispose,disposeSteps} from '../engine/src/meshes.js'
import {atmosphereDome} from '../engine/src/sky.js'
import {fogSkyRadianceStats} from '../engine/src/fog-sky-radiance.js'

const count=resource=>{let n=0;resource.addEventListener('dispose',()=>n++);return ()=>n}
test('explicit scene lease is one-shot, handles reentrant retirement and no stale direct disposal',()=>{
 const scene=new T.Scene(),a=new T.BufferGeometry(),b=new T.MeshBasicMaterial(),c=new T.Texture()
 const ca=count(a),cb=count(b),cc=count(c),primary=Error('primary owner failure')
 scene.add(new T.Mesh(a,b))
 let first,second
 second=ownSceneLease(scene,[b],()=>b.dispose())
 first=ownSceneLease(scene,[a],()=>{first();second();a.dispose();throw primary})
 ownSceneLease(scene,[c],()=>c.dispose())
 assert.throws(first,e=>e===primary);first();second()
 assert.deepEqual([ca(),cb(),cc()],[1,1,0])
 // A retired resource does not remain a live scene lease, including a
 // shared-set preflight. Weak retirement receipts prevent a second dispose.
 dispose(scene,new Set([a,b]))
 assert.deepEqual([ca(),cb(),cc()],[1,1,1])
 dispose(scene);assert.deepEqual([ca(),cb(),cc()],[1,1,1])
})
test('explicit dome and eventual scene retirement close the same native owner, without retiring the borrowed cloud volume',()=>{
 for(const explicit of [true,false]){
  const scene=new T.Scene(),clouds=new T.Data3DTexture(new Uint8Array(64**3),64,64,64)
  const cd=count(clouds),sky=atmosphereDome(scene,{clouds,starDir:[0,1,0]}),mesh=scene.children.find(o=>o.material?.userData.sky)
  const cg=count(mesh.geometry),cm=count(mesh.material)
  assert(fogSkyRadianceStats(scene))
  if(explicit)sky.dispose();else {
   const task=disposeSteps(scene,new Set([clouds]),1);assert(!task.next().done);task.return()
  }
  assert.equal(fogSkyRadianceStats(scene),null);assert(!scene.children.includes(mesh))
  sky.dispose();dispose(scene,new Set([clouds]))
  assert.deepEqual([cg(),cm(),cd()],[1,1,0]);clouds.dispose()
 }
})
// Plain outdoor authoring uses the native scene and replaceable atmosphere
// owner, not a browser or fake texture. Force collection only in a child
// when the normal Node test runner does not expose it.
async function probe(){
 const {pathToFileURL}=await import('node:url'),root=pathToFileURL(process.cwd()+'/')
 const load=p=>import(new URL(p,root))
 await load('./games/divina-comedia/src/mundo.js')
 const T=await import('three'),{createOutdoorEnvironment,environmentDefaults}=await load('./studio/environment.js'),{blank,studioSpec}=await load('./studio/world.js')
 const doc={...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'plain'}},n=12
 function cohort(keep){
  const refs=[],scene=new T.Scene()
  for(let i=0;i<n;i++){
   const env=createOutdoorEnvironment(scene,studioSpec,{...doc,environment:{...doc.environment,hour:10+i/4}},undefined,64)
   const texture=env.sky.clouds.value,data=texture.image.data
   refs.push({texture:new WeakRef(texture),data:new WeakRef(data),bytes:data.byteLength})
   env.dispose()
   if(scene.children.length)throw Error('Studio scene still contains retired environment roots')
  }
  return {refs,scene:keep?scene:null}
 }
 const held=cohort(true),dropped=cohort(false)
 for(let i=0;i<8;i++){await new Promise(setImmediate);global.gc()}
 const live=g=>({textures:g.refs.filter(r=>r.texture.deref()).length,buffers:g.refs.filter(r=>r.data.deref()).length,nominalBytes:g.refs.filter(r=>r.data.deref()).reduce((s,r)=>s+r.bytes,0)})
 return {held:live(held),dropped:live(dropped),retiredChildren:held.scene.children.length}
}
test('actual Studio replacement in the same scene releases old cloud uniform storage (dropped-scene control)',async()=>{
 let result
 if(typeof global.gc==='function')result=await probe()
 else{
  const cwd=fileURLToPath(new URL('../',import.meta.url)),script='const probe='+probe.toString()+';console.log(JSON.stringify(await probe()))'
  const child=spawnSync(process.execPath,['--expose-gc','--import','./tools/test-physics.mjs','--input-type=module','-e',script],{cwd,encoding:'utf8',timeout:30000})
  assert.equal(child.status,0,child.stderr);result=JSON.parse(child.stdout.trim().split(/\r?\n/).at(-1))
 }
 console.log('Native retained cloud bytes',JSON.stringify(result))
 assert.deepEqual(result,{held:{textures:0,buffers:0,nominalBytes:0},dropped:{textures:0,buffers:0,nominalBytes:0},retiredChildren:0})
})
