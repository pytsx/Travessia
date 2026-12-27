import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {gunzipSync} from 'node:zlib'
import {readFileSync} from 'node:fs'
const cwd=process.cwd()
const base=process.argv[2]
if(!base||!/^([0-9a-f]{7,40})$/.test(base))throw Error('Use node tools/benchmark-vegetation.mjs <baseline-git-sha>')
const prior=execFileSync('git',['show',base+':games/divina-comedia/src/flora.js'],{cwd,encoding:'utf8'})
const assets=JSON.parse(gunzipSync(readFileSync(cwd+'/engine/assets/vegetation.gz')))
const source=`
import * as T from 'three'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {layout} from './games/divina-comedia/src/mundo.js'
import {flora as candidate} from './games/divina-comedia/src/flora.js'
import {flora as baseline} from 'baseline-vegetation'
export async function run(assetData){
 const output=[],camera=new T.PerspectiveCamera(70,16/10,.045,150)
 const assets=Object.fromEntries(Object.entries(assetData).map(([k,v])=>[k,{...v,tex:new T.Texture()}]))
 const hash=view=>createHash('sha256').update(Buffer.from(view.buffer,view.byteOffset,view.byteLength)).digest('hex')
 const frames=[{x:0,z:43,target:[0,0,0],fog:.02},{x:18,z:9,target:[0,0,-12],fog:.055},{x:-21,z:-12,target:[0,0,12],fog:.11}]
 globalThis.location={search:'?mirrorCull=1'}
 for(const quality of [0,1,2]){
   const layoutData=layout(0,234890),game={...layoutData,i:0,seed:234890,p:{x:0,z:43,y:0},climate:{state:{windTravel:12.4,wind:1.6}}}
   const rows=[]
   for(const [name,create] of [['baseline',baseline],['candidate',candidate]]){
     const scene=new T.Scene();scene.fog=new T.FogExp2(0x445566,.02)
     const start=performance.now(),update=create(scene,assets,game,quality===2,{overlaps:s=>s.center.x*s.center.x+s.center.z*s.center.z<625}),init=performance.now()-start
     const meshes=scene.children.filter(o=>o.isInstancedMesh),snapshots=[],times=[]
     const unique=new Set(meshes.map(m=>m.geometry)),memory=[...unique].reduce((n,g)=>n+Object.values(g.attributes).reduce((a,v)=>a+v.array.byteLength,0)+g.index.array.byteLength,0)+meshes.reduce((n,m)=>n+m.instanceMatrix.array.byteLength,0)
     for(const f of frames){
       camera.position.set(f.x,game.field.bed(f.x,f.z)+2.4,f.z);camera.lookAt(...f.target);camera.updateMatrixWorld()
       scene.fog.density=f.fog
       for(let j=0;j<15;j++){update(camera,true);await new Promise(resolve=>setImmediate(resolve))}
       const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
       for(const m of meshes)m.userData.shadowCull?.(frustum)
       const snapshot=()=>meshes.map(m=>({count:m.count,visible:m.visible,capacity:m.instanceMatrix.count,geometry:m.geometry.index.count,
           hash:hash(m.instanceMatrix.array.subarray(0,m.count*16)),depth:!!m.userData.staticShadow,reflection:!!m.userData.excludeReflection}))
       const view=snapshot(),restores=meshes.filter(m=>m.userData.mirrorCull).map(m=>m.userData.mirrorCull(frustum))
       const reflection=snapshot()
       restores.reverse().forEach(fn=>fn())
       assert.deepEqual(snapshot(),view)
       snapshots.push({view,reflection,draws:view.filter(r=>r.count>0&&r.visible&&!r.depth).length,instances:view.filter(r=>!r.depth).reduce((n,v)=>n+v.count,0)})
       for(let i=0;i<14;i++){camera.position.x=f.x+i*.035;camera.updateMatrixWorld();const t=performance.now();update(camera,true);times.push(performance.now()-t)}
     }
     times.sort((a,b)=>a-b);rows.push({name,init,p95:times[Math.ceil(times.length*.95)-1],memory,meshes:meshes.length,snapshots})
     meshes.forEach(m=>m.dispose());[...unique].forEach(g=>g.dispose());[...new Set(meshes.map(m=>m.material))].forEach(m=>m.dispose())
   }
   assert.deepEqual(rows[0].snapshots,rows[1].snapshots,'seeded matrices/LOD/shadow/reflection must be identical')
   assert.equal(rows[0].memory,rows[1].memory)
   output.push({quality,baseline:{initMs:rows[0].init,p95Ms:rows[0].p95,typedBufferBytes:rows[0].memory},candidate:{initMs:rows[1].init,p95Ms:rows[1].p95,typedBufferBytes:rows[1].memory},frames:rows[1].snapshots.map(({draws,instances})=>({draws,instances})),batches:rows[1].meshes})
 }
 return output
}`
const {outputFiles:[bundle]}=await build({absWorkingDir:cwd,stdin:{resolveDir:cwd,contents:source},bundle:true,write:false,platform:'node',format:'esm',loader:{'.gz':'binary','.webp':'empty'},plugins:[{name:'prior',setup(b){b.onResolve({filter:/^\.\.\/assets\/flora\.gz$/},()=>({path:cwd+'/engine/assets/vegetation.gz'}));b.onResolve({filter:/^baseline-vegetation$/},()=>({path:'baseline-vegetation',namespace:'prior'}));b.onLoad({filter:/.*/,namespace:'prior'},()=>({contents:prior,resolveDir:cwd+'/games/divina-comedia/src',loader:'js'}))}}]})
const {run}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'))
const result=await run(assets);console.log(JSON.stringify(result,null,2))
