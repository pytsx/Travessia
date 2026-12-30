import test from 'node:test'
import assert from 'node:assert/strict'
import {surfaceRecipe,surfacePool,surfaceBytes} from '../engine/src/pbr-surfaces.js'
import {woodMicroRelief} from '../engine/src/surface-ultra-detail.js'
import {paint,paintSteps} from '../engine/src/pbr-texture.js'
import {substrateSampler} from '../engine/src/pbr-substrates.js'
const recipe=(substrate,more={})=>surfaceRecipe({version:1,seed:42037,preset:substrate==='bark'?'wood':substrate,
  morphology:{version:2,substrate,...more}})
test('morphology rejects incompatible or ambiguous inputs and preserves its normalized identity',()=>{
  const r=recipe('stone')
  assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(r))),r)
  for(const bad of [{preset:'wood'},{metalness:.1},{opacity:.5},{blend:'soil'},{morphology:null},{detail:{version:1,cut:.3}}])
    assert.throws(()=>surfaceRecipe({...r,...bad}))
  assert.equal(surfaceBytes(3),16777212)
  assert.throws(()=>surfacePool({budgetBytes:surfaceBytes(3)-1}).acquire(r,3))
})
for(const name of ['bark','stone','soil'])test(name+' generates independent structures with periodic seams and metric normals',()=>{
  const r=recipe(name),sample=substrateSampler(r),n=128
  for(let i=0;i<32;i++){
    const v=i/32
    assert.deepEqual(point(0,v),point(1,v))
    assert.deepEqual(point(v,0),point(v,1))
  }
  function point(x,y){const p={};sample(x,y,p);return p}
  const a=paint(r,n),it=paintSteps(r,n)
  let q,count=0
  do{q=it.next();count++}while(!q.done)
  assert.ok(count>=64);assert.deepEqual(q.value,a)
  for(const other of [surfaceRecipe({...r,seed:1}),recipe(name,{widthMm:85,density:1.6})]){
    const b=paint(other,n)
    for(let i=0;i<3;i++)assert.notDeepEqual(a[i],b[i])
  }
  const pool=surfacePool(),lease=pool.acquire(r,0),mat=lease.material
  assert.equal(mat.aoMap,mat.roughnessMap);assert.equal(mat.metalnessMap,null)
  const orm=a[2],s=mat.userData.heightRangeM*n/(2*255*r.detail.meters)
  let cavities=0,low=255,high=0,error=0
  for(let i=0;i<n*n;i++){
    const x=i%n,y=Math.floor(i/n),k=4*i
    if(orm[k]<225)cavities++
    assert.equal(orm[k+2],0)
    low=Math.min(low,orm[k+1]);high=Math.max(high,orm[k+1])
    const h=(u,v)=>orm[4*(((v+n)%n)*n+(u+n)%n)+3]
    const dx=(h(x-1,y)-h(x+1,y))*s,dy=(h(x,y-1)-h(x,y+1))*s
    error+=Math.abs((2*a[1][k]/255-1)-dx/Math.hypot(1,dx,dy))
  }
  assert.ok(error/(n*n)<.02);assert.ok(cavities>n*n*.01);assert.ok(high-low>50)
  lease.release();assert.equal(pool.stats.bytes,0)
})
test('Ultra no longer concentrates energy in the 58-cycle horizontal carrier',()=>{
  const {size:n,bytes}=woodMicroRelief()
  let total=0,bin=0
  for(let j=0;j<n;j++){
    let sum=0,sq=0,x=0,y=0
    for(let i=0;i<n;i++){
      const h=bytes[(j*n+i)*4+3],phase=2*Math.PI*i*58/n
      sum+=h;sq+=h*h;x+=Math.cos(phase)*h;y+=Math.sin(phase)*h
    }
    total+=sq-sum*sum/n;bin+=2*(x*x+y*y)/n
  }
  assert.ok(bin/total<.015)
})
test('an adherent layer changes all optical channels only where opportunity permits it',()=>{
  for(const name of ['bark','stone','soil']){
    const coat={kind:'moss',coverage:.91,habitat:{humidity:.89,precipitation:.8,shade:.86,exposure:.12}}
    const r=recipe(name,{coat}),a=paint(r,128)
    const dry=paint(recipe(name,{coat:{...coat,habitat:{humidity:0,precipitation:0}}}),128)
    const bare=paint(recipe(name),128)
    assert.deepEqual(dry[0],bare[0]);assert.deepEqual(dry[1],bare[1])
    let changed=0
    for(let i=0;i<a[0].length;i+=4)if(a[0][i]!==bare[0][i])changed++
    assert.ok(changed>1000&&changed<15500)
    assert.notDeepEqual(a[1],bare[1]);assert.notDeepEqual(a[2],bare[2])
    assert.ok(Object.isFrozen(r.morphology.coat.habitat))
    assert.throws(()=>recipe(name,{coat:{...coat,habitat:{rain:.83}}}))
    assert.throws(()=>recipe(name,{coat:{...coat,coverage:null}}))
    assert.notDeepEqual(paint(recipe(name,{coat:{kind:'silt'}}),128)[1],a[1])
  }
})

import {forestMaterialProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {proceduralTerrainMaterial} from '../engine/src/terrain-procedural.js'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {paintPacked} from '../engine/src/pbr-texture.js'

test('habitat changes the tile, live wetness does not, and the real worker packs the same maps',async()=>{
  const climate={field:{climatology:{sampleAt:()=>({humidity:.85,exposure:.32,precipitation:.79})}},state:{rain:0}}
  const profile=forestMaterialProfile({climate})
  climate.state.rain=1
  assert.deepEqual(forestMaterialProfile({climate}),profile)
  const terrain=proceduralTerrainMaterial({recipe:{seed:234890,...profile},quality:0})
  const worker=new Worker(new URL('./pbr-worker-node-fixture.mjs',import.meta.url))
  try{
    const recipe=terrain.recipe.layers.soil
    const done=once(worker,'message')
    worker.postMessage({version:1,id:1,recipe,n:128,packed:true})
    const [result]=await done
    assert.deepEqual(result.maps,paintPacked(recipe,128,true))
    terrain.setWetness(1)
    assert.deepEqual(result.maps,terrain.maps.slice(0,3).map(t=>t.image.data))
    const [c,n,o]=result.maps
    for(let i=0;i<n.length;i+=4){
      assert.equal(c[i+3],o[i]);assert.equal(n[i+3],o[i+1])
    }
  }finally{await worker.terminate();terrain.release()}
})
