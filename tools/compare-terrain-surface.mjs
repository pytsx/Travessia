// Actual baseline source, real chapter relief, exact candidate production
// caller. No screenshots or performance claims; CPU geometry/shader oracle.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {clamp} from '@travessia/engine'
import {relief,extent,resolution} from '../games/divina-comedia/src/relevo.js'
import {soilSteps as candidate} from '../games/divina-comedia/src/paisagem.js'
const ref=process.argv[2]||'8067c2fcffd0345bd0f37d6f9b02a2e18e72b920'
const old=execFileSync('git',['show',ref+':games/divina-comedia/src/paisagem.js'],{encoding:'utf8'})
const src=old.slice(old.indexOf('function* soilSteps'),old.indexOf('function current'))
const baseline=Function('T','extent','resolution','clamp','sectors','wetFinish','return ('+src.trim()+')')(T,extent,resolution,clamp,()=>()=>{},()=>()=>{})
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function run(fn,i){
 const field=relief(i,17836),scene=new T.Scene(),tiles=Array.from({length:7},()=>new T.Texture()),game={i,field,obstacles:[{x:1.25,z:-2.5,r:.9},{x:extent-.2,z:-extent+.2,r:1}],environment:{wet:0}}
 let geometry,material,yields=0
 const a={tex:{tiles},mesh(s,g,m){geometry=g;material=m;const mesh=new T.Mesh(g,m);s.add(mesh);return mesh}}
 const it=fn(scene,a,game,undefined)
 // Candidate sectors requires lights only if supplied; same original geometry.
 for(let r=it.next();!r.done;r=it.next())yields++
 const shader={fragmentShader:T.ShaderLib.phong.fragmentShader,uniforms:{}}
 material.onBeforeCompile(shader)
 const attrs=Object.fromEntries(Object.entries(geometry.attributes).map(([k,v])=>[k,hash(Buffer.from(v.array.buffer))]))
 const result={attrs,index:hash(Buffer.from(geometry.index.array.buffer)),fragment:hash(shader.fragmentShader),tile:tiles.indexOf(material.map),rock:tiles.indexOf(shader.uniforms.rockTex.value),trail:tiles.indexOf(shader.uniforms.trailTex.value),color:material.color.getHex(),bumpScale:material.bumpScale,shininess:material.shininess,specular:material.specular.getHex(),yields}
 geometry.dispose();material.dispose();tiles.forEach(t=>t.dispose())
 return result
}
for(let i=0;i<8;i++){const before=run(baseline,i),after=run(candidate,i);assert.deepEqual(after,before,'chapter '+i);console.log(JSON.stringify({chapter:i,...after}))}
console.log('Eight actual Divina terrain callers: byte-identical positions, normals, UV, mask, indices, shader and material inputs/yield count.')
