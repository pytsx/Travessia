// Actual baseline source, real chapter relief, exact candidate production
// caller. No screenshots or performance claims; CPU geometry/shader oracle.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {clamp} from '@travessia/engine'
import {sectors,wetFinish} from '@travessia/engine/graphics'
import {relief,extent,resolution} from '../games/divina-comedia/src/relevo.js'
import {soilSteps as candidate} from '../games/divina-comedia/src/paisagem.js'
const ref=process.argv[2]||'8067c2fcffd0345bd0f37d6f9b02a2e18e72b920'
const old=execFileSync('git',['show',ref+':games/divina-comedia/src/paisagem.js'],{encoding:'utf8'})
const src=old.slice(old.indexOf('function* soilSteps'),old.indexOf('function current'))
const baseline=Function('T','extent','resolution','clamp','sectors','wetFinish','return ('+src.trim()+')')(T,extent,resolution,clamp,sectors,wetFinish)
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function run(fn,i){
 const field=relief(i,17836),scene=new T.Scene(),tiles=Array.from({length:7},()=>new T.Texture()),game={i,field,obstacles:[{x:1.25,z:-2.5,r:.9},{x:extent-.2,z:-extent+.2,r:1}],environment:{wet:0}}
 let geometry,material,yields=0
 const a={tex:{tiles},mesh(s,g,m){geometry=g;material=m;const mesh=new T.Mesh(g,m);s.add(mesh);return mesh}}
 const start=performance.now(),it=fn(scene,a,game,undefined)
 // Candidate sectors requires lights only if supplied; same original geometry.
 const slices=[];const next=()=>{const start=performance.now(),r=it.next();slices.push(performance.now()-start);return r}
 let done=next();while(!done.done){yields++;done=next()}
 const ms=performance.now()-start
 const shader={fragmentShader:T.ShaderLib.phong.fragmentShader,uniforms:{}}
 material.onBeforeCompile(shader)
 const attrs=Object.fromEntries(Object.entries(geometry.attributes).map(([k,v])=>[k,hash(Buffer.from(v.array.buffer))]))
 const index=hash(Buffer.from(geometry.index.array.buffer))
 const camera=new T.PerspectiveCamera(62,16/9,.045,180);camera.position.set(4,field.height(4,8)+2.1,8);camera.lookAt(0,field.height(0,-8)+.27,-8);camera.updateMatrixWorld();done.value(camera)
 const culled=hash(Buffer.from(geometry.index.array.buffer))
 const result={attrs,index,culled,visibleIndices:geometry.drawRange.count,fragment:hash(shader.fragmentShader),tile:tiles.indexOf(material.map),rock:tiles.indexOf(shader.uniforms.rockTex.value),trail:tiles.indexOf(shader.uniforms.trailTex.value),color:material.color.getHex(),bumpScale:material.bumpScale,shininess:material.shininess,specular:material.specular.getHex(),yields}
 geometry.dispose();material.dispose();tiles.forEach(t=>t.dispose())
 return {result,ms,slices}
}
const beforeSamples=[],afterSamples=[],beforeSlices=[],afterSlices=[]
const repetitions=Number(process.env.TERRAIN_REPETITIONS??1)
assert(Number.isInteger(repetitions)&&repetitions>=1&&repetitions<=10)
for(let round=0;round<repetitions;round++)for(let i=0;i<8;i++){
  const [before,after]=round%2===0?[run(baseline,i),run(candidate,i)]:[null,null]
  const current=after??run(candidate,i),previous=before??run(baseline,i)
  assert.deepEqual(current.result,previous.result,'chapter '+i)
  beforeSamples.push(previous.ms);afterSamples.push(current.ms)
  beforeSlices.push(...previous.slices);afterSlices.push(...current.slices)
  if(round===0)console.log(JSON.stringify({chapter:i,...current.result}))
}
const p95=samples=>samples.slice().sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]
console.log(JSON.stringify({samplesEach:beforeSamples.length,producerP95Ms:{baseline:p95(beforeSamples),candidate:p95(afterSamples)},producerMaxMs:{baseline:Math.max(...beforeSamples),candidate:Math.max(...afterSamples)},slicesEach:beforeSlices.length,sliceP95Ms:{baseline:p95(beforeSlices),candidate:p95(afterSlices)},sliceMaxMs:{baseline:Math.max(...beforeSlices),candidate:Math.max(...afterSlices)}}))
console.log('Eight actual Divina terrain callers: byte-identical positions, normals, UV, mask, indices, shader and material inputs/yield count.')
