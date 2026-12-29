import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import R from '@dimforge/rapier3d-compat'
import * as T from '@travessia/engine/three'
import {generateWorld,finishSteps} from '@travessia/engine'
import {characterController,prepareCharacters,rapierTerrain} from '@travessia/engine/character-controller'
import {terrainSurfaceSteps} from '@travessia/engine/graphics'
import {roundedRidge} from '../engine/src/river.js'
import {gameSpec} from '../games/divina-comedia/game.js'
import {campaignChapterField} from '../games/divina-comedia/src/campaign-bridge-layout.js'

const {rockRelief,earthRelief,reliefPatchSize,...ridgeOnly}=gameSpec.world.valley
const recipe={...gameSpec.world,valley:ridgeOnly}
const world=(seed=234890,roundness=recipe.valley.ridgeRoundness)=>generateWorld({...recipe,seed,valley:{...recipe.valley,ridgeRoundness:roundness}})
const q=(a,p)=>a.sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]
const angle=(a,b)=>Math.acos(Math.max(-1,Math.min(1,a.reduce((v,x,i)=>v+x*b[i],0)/(Math.hypot(...a)*Math.hypot(...b)))))*180/Math.PI
const ns=[234890,42,918721]
const legacy=[
 '4e66c4e617305f8e99635b3c6392641cdff2c9bfb0ada4cac1831ab4bcd43199',
 '6e193b3731192eae3c6e8edbb7441811b20fe2924f339db8ad9466b7d1fefd6b',
 '65587a67db13b1f36088fac5a12ce7d063ee041f96255216154d76898af3f26a'
]
test('C1 rounding is continuous and unchanged outside its band; legacy grids remain exact',()=>{
 const band=.12,d=1e-6
 assert.equal(roundedRidge(.5,band),.5)
 assert.equal(roundedRidge(-.5,band),.5)
 assert.equal(roundedRidge(0,0),1)
 assert(Math.abs((roundedRidge(d,band)-roundedRidge(-d,band))/(2*d))<1e-8)
 for(const x of [-band,band]){
  const left=(roundedRidge(x,band)-roundedRidge(x-d,band))/d,right=(roundedRidge(x+d,band)-roundedRidge(x,band))/d
  assert(Math.abs(left-right)<1e-4)
 }
 for(let i=0;i<ns.length;i++){
  const {ridgeRoundness,...valley}=recipe.valley
  const omitted=generateWorld({...recipe,seed:ns[i],valley}),zero=world(ns[i],0)
  assert.deepEqual(zero.heights,omitted.heights)
  assert.equal(createHash('sha256').update(Buffer.from(zero.heights.buffer)).digest('hex'),legacy[i])
 }
 for(const v of [-.01,.251,NaN,Infinity,'0.12',null])assert.throws(()=>world(234890,v),/Invalid river valley/)
 assert.equal(gameSpec.variants[0].valley.ridgeRoundness,.12)
 assert(gameSpec.variants.slice(1).every(v=>v.valley.ridgeRoundness===undefined))
})

function metrics(field,original){
 const {resolution:n,step:s,heights:h}=field,stride=n+1,e=n*s/2,bins={}
 for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
  const x=i*s-e,z=j*s-e,bank=field.bank(x,z),path=Math.abs(x-field.path(z))
  const key=bank<-.5?'water':bank<8?'bank':path<3?'path':Math.abs(x)<20?'floor':Math.abs(x)<48&&Math.abs(z)<48?'hills':'rim'
  const b=bins[key]??={diagonal:[],slope:[],delta:[]}
  const k=j*stride+i,a=h[k],u=h[k+1],v=h[k+stride],d=h[k+stride+1]
  b.diagonal.push(angle([-(u-a)/s,1,-(v-a)/s],[-(d-v)/s,1,-(d-u)/s]))
  b.slope.push(Math.atan(Math.hypot((u-a)/s,(v-a)/s))*180/Math.PI)
  b.delta.push(Math.abs(a-original.heights[k]))
  if(bank<=2.5||path<=3)assert.equal(a,original.heights[k],'protected feature vertex changed')
 }
 return Object.fromEntries(Object.entries(bins).map(([id,b])=>[id,{diagonal95:q(b.diagonal,.95),diagonalMax:q(b.diagonal,1),slope95:q(b.slope,.95),delta95:q(b.delta,.95),deltaMax:q(b.delta,1)}]))
}
test('same Selva seed reduces extreme hillside discontinuities while keeping real steep banks, water, landmarks and mesh budget',()=>{
 const before=world(234890,0),after=world(),a=metrics(before,before),b=metrics(after,before)
 assert.equal(before.heights.length,after.heights.length)
 assert(b.hills.diagonalMax<a.hills.diagonalMax*.55&&b.rim.diagonal95<a.rim.diagonal95)
 assert(b.hills.deltaMax<.75&&b.path.deltaMax===0&&b.water.deltaMax===0)
 assert(b.bank.slope95>70&&Math.abs(b.bank.slope95-a.bank.slope95)<.5)
 assert.equal(before.crossing,after.crossing)
 for(let z=-56;z<=56;z+=.25){
  assert.equal(before.path(z),after.path(z))
  assert.equal(before.height(before.path(z),z),after.height(after.path(z),z))
 }
 for(let x=-56;x<=56;x+=.5){
  assert.equal(before.radius(x),after.radius(x));assert.equal(before.river(x),after.river(x))
  for(let offset=-2;offset<=2;offset+=.5){
   const z=before.river(x)+offset
   assert.equal(before.bed(x,z),after.bed(x,z));assert.equal(before.depth(x,z),after.depth(x,z))
  }
 }
 for(let z=before.crossing-8;z<=before.crossing+8;z+=.25)
  for(let x=-4.85;x<=4.85;x+=.35)assert.equal(before.height(x,z),after.height(x,z))
 const mouths=[before,after].map(f=>campaignChapterField(f,0))
 for(let z=-72;z<=-43;z+=.5)for(let x=-3;x<=3;x+=.5)assert.equal(mouths[0].height(x,z),mouths[1].height(x,z))
 const geo=finishSteps(terrainSurfaceSteps({field:after,extent:72,maskAt:(_x,_z,_n,s)=>{s[0]=0;s[1]=s[2]=1}}))
 try{assert.equal(geo.index.count,192*192*6);assert.equal(geo.attributes.position.count,after.heights.length)
 for(let i=0;i<after.heights.length;i++)assert.equal(geo.attributes.position.getY(i),after.heights[i])}finally{geo.dispose()}
 console.log('rounded valley actual metrics',{before:a,after:b})
})
function march(w,f,x,z,dx,dz,frames=76){
 const speed=gameSpec.rules.walk,step=speed/60,b={x,z,y:0,support:0,vy:0,r:gameSpec.character.radius,grounded:true}
 let grounded=0,transitions=0,noSupport=0,arcs=[],steps=[],lastN=null,previous=true,path=0,lastH=f.height(x,z)
 for(let i=0;i<frames;i++){
  const px=b.x,pz=b.z;let normal
  w.step(b,1/60,{dx:dx*step,dz:dz*step,onSupport:n=>normal=n})
  assert([b.x,b.z,b.y,b.support,b.vy].every(Number.isFinite))
  path+=Math.hypot(b.x-px,b.z-pz);grounded+=+b.grounded;if(previous!==b.grounded)transitions++;previous=b.grounded
  if(normal&&lastN)arcs.push(angle([normal.x,normal.y,normal.z],[lastN.x,lastN.y,lastN.z]))
  if(!normal)noSupport++;lastN=normal
  const h=f.height(b.x,b.z)+b.y+(b.support||0);steps.push(Math.abs(h-lastH));lastH=h
 }
 return{advance:(b.x-x)*dx+(b.z-z)*dz,path,grounded,transitions,noSupport,normal95:q(arcs,.95)??null,normalMax:q(arcs,1)??null,stepMax:q(steps,1)}
}
test('actual Rapier KCC traverses same 24 hill routes without changing slope cap, and retains exact protected path/steep-bank response',async()=>{
 await prepareCharacters()
 const fields=[world(234890,0),world()],motions=fields.map(f=>characterController(gameSpec,f,{resolution:gameSpec.rules.collisionResolution}))
 try{
  const routes=[]
  for(const [x,z] of [[30.75,43.5],[-40.5,21],[-48,-5.25]])for(let k=0;k<8;k++){
   const a=k*Math.PI/4,dx=Math.cos(a),dz=Math.sin(a),sx=x-dx*3,sz=z-dz*3
   const [before,after]=motions.map((w,j)=>march(w,fields[j],sx,sz,dx,dz))
   routes.push({center:[x,z],heading:k*45,before,after})
   assert(after.advance>=before.advance-.15,JSON.stringify(routes.at(-1)))
   assert(after.grounded>=75&&after.transitions<=2,JSON.stringify(routes.at(-1)))
  }
  const sum=(name,field)=>routes.reduce((v,r)=>v+r[field][name],0)
  assert(sum('advance','after')>sum('advance','before')*1.10)
  assert(sum('noSupport','after')<sum('noSupport','before')*.80)
  const crest=routes.find(r=>r.center[0]===30.75&&r.heading===270)
  assert(crest.after.advance>crest.before.advance+2.5&&crest.after.noSupport<crest.before.noSupport)
  const smooth=routes.find(r=>r.center[0]===-40.5&&r.heading===0)
  assert(smooth.after.normalMax<smooth.before.normalMax*.7)
  // The main path is deliberately protected, including its support response.
  const z=36,x=fields[0].path(z),common=motions.map((w,j)=>march(w,fields[j],x,z,0,-1))
  assert.deepEqual(common[0],common[1])
  console.log('native KCC 24 route matrix',{intended:76*gameSpec.rules.walk/60,beforeAdvance:sum('advance','before'),afterAdvance:sum('advance','after'),beforeUnsupported:sum('noSupport','before'),afterUnsupported:sum('noSupport','after'),crest,smooth,protected:common[0]})
 }finally{motions.forEach(w=>w.dispose())}
})
test('Rapier collider samples the same authoritative field at exact native grid points; subcell discrepancy is not worsened',async()=>{
 await prepareCharacters()
 const fields=[world(234890,0),world()],results=[]
 for(const f of fields){
  const w=new R.World({x:0,y:-9.81,z:0}),exact=[],near=[],between=[],exactMiss=[]
  try{
   w.createCollider(rapierTerrain(f,72,gameSpec.rules.collisionResolution));w.step()
   for(let x=-52;x<=52;x+=4)for(let z=-52;z<=52;z+=4){
    if(Math.abs(x)<7&&Math.abs(z-f.crossing)<14)continue
    for(const offset of [0,.0001,.25]){
     const px=x+offset,pz=z+offset,hit=w.castRay(new R.Ray({x:px,y:100,z:pz},{x:0,y:-1,z:0}),200,true)
     if(!hit){if(offset===0){exactMiss.push([px,pz]);continue}throw Error('native ray missed a cell interior')}
     const error=Math.abs(100-hit.timeOfImpact-f.height(px,pz))
     ;(offset===0?exact:offset<.001?near:between).push(error)
    }
   }
   results.push({exactMax:q(exact,1),nearMax:q(near,1),between95:q(between,.95),betweenMax:q(between,1),exactMiss})
  }finally{w.free()}
 }
 assert(results.every(r=>r.exactMax<.001&&r.nearMax<.001),JSON.stringify(results))
 // Existing Rapier point rays can miss a precisely shared triangle edge.
 // The same locations miss in both recipes; epsilon inside actual native
 // cells proves support rather than masking a new miss. KCC uses a shape.
 assert.deepEqual(results[0].exactMiss,results[1].exactMiss)
 assert(results[1].between95<=results[0].between95+.005&&results[1].betweenMax<=results[0].betweenMax+.01,JSON.stringify(results))
 console.log('Rapier existing nonnested collider sampling error',results.map(r=>({...r,exactMiss:r.exactMiss.length})))
})
