import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {riverContinuation,riverContinuationLand,riverContinuationWater,riverContinuationProfile} from '@travessia/engine/river-continuation'
import {terrainSurfaceSteps} from '@travessia/engine/graphics'
import {finishSteps} from '@travessia/engine'
import {riverSurfaceGeometry,defaultRiverCrossing} from '@travessia/engine/river-crossing'
import {relief} from '../games/divina-comedia/src/relevo.js'
const recipe={version:1,length:60,columns:24,waterColumns:30,bend:[-22,22]}
test('native Selva bounds, physical heights, geometry and seams unchanged by visual continuation',()=>{
 const f=relief(0,234890),p=riverContinuation(f,recipe),n=f.resolution,extent=p.extent
 assert.deepEqual(f.bounds,{x:56,z:56});assert.equal(extent,72);assert.equal(p.limit,132)
 const h=Buffer.from(f.heights.buffer).toString('base64'),before=f.height(55,f.river(55))
 assert.equal(p.river(72),f.river(72));assert.equal(p.offset(132),22);assert.equal(p.offset(-132),-22)
 const mask=(x,z,ny,a)=>{a[0]=Math.abs(ny);a[1]=.5;a[2]=.75}
 const geo=finishSteps(terrainSurfaceSteps({field:f,extent,resolution:n,maskAt:mask}))
 const original=Object.fromEntries(Object.entries(geo.attributes).map(([k,a])=>[k,Buffer.from(a.array.buffer).toString('base64')]))
 const sides=riverContinuationLand(geo,p,mask)
 for(const [s,side] of sides.entries()){
  assert.equal(side.index.count/3,recipe.columns*n*2);assert.ok(side.attributes.normal.array.every(Number.isFinite))
  for(let j=0;j<=n;j++){const a=j*(recipe.columns+1)+(s===0?recipe.columns:0),b=j*(n+1)+(s===0?0:n);for(const k of ['position','normal','uv','color']){const at=side.attributes[k],source=geo.attributes[k];assert.deepEqual(Array.from(at.array.slice(a*at.itemSize,(a+1)*at.itemSize)),Array.from(source.array.slice(b*source.itemSize,(b+1)*source.itemSize)),k)}}
  side.dispose()
 }
 for(const [k,a] of Object.entries(geo.attributes))assert.equal(Buffer.from(a.array.buffer).toString('base64'),original[k])
 assert.equal(Buffer.from(f.heights.buffer).toString('base64'),h);assert.equal(f.height(55,f.river(55)),before);assert.deepEqual(f.bounds,{x:56,z:56})
 geo.dispose()
})
test('one expanded water grid keeps entire original geometry/depth bit-identical and extends beyond both banks',()=>{
 const f=relief(0,234890),p=riverContinuation(f,recipe),source=riverSurfaceGeometry(f,defaultRiverCrossing).geometry
 const {geometry:g,grid}=riverContinuationWater(source,f,p,defaultRiverCrossing)
 assert.equal(grid.columns,396+60);assert.equal(grid.rows,48)
 for(let j=0;j<=48;j++)for(let i=0;i<=396;i++){const a=j*(grid.columns+1)+i+recipe.waterColumns,b=j*397+i;for(const k of ['position','uv','depth']){const ar=g.attributes[k],br=source.attributes[k];assert.deepEqual(Array.from(ar.array.slice(a*ar.itemSize,(a+1)*ar.itemSize)),Array.from(br.array.slice(b*br.itemSize,(b+1)*br.itemSize)),k)}}
 const middle=24*(grid.columns+1)
 assert.equal(g.attributes.position.getX(middle),-132);assert.equal(g.attributes.position.getX(middle+grid.columns),132)
 assert.ok(g.attributes.depth.getX(middle)>.3&&g.attributes.depth.getX(middle+grid.columns)>.3)
 assert.equal(g.index.count/3-source.index.count/3,60*48*2)
 source.dispose();g.dispose()
})
test('invalid/unbounded or missing presentation field rejected',()=>{
 assert.throws(()=>riverContinuationProfile({...recipe,length:1000}))
 assert.throws(()=>riverContinuationProfile({...recipe,waterColumns:24}))
 assert.throws(()=>riverContinuationProfile({...recipe,script:'arbitrary'}))
 assert.throws(()=>riverContinuation({},recipe))
})

test('native Rapier capsule still stops at the authoritative river boundary in both directions',async()=>{
 const {characterController}=await import('@travessia/engine/character-controller')
 const {gameSpec}=await import('../games/divina-comedia/game.js')
 const f=relief(0,234890),motion=characterController(gameSpec,f,{resolution:gameSpec.rules.collisionResolution})
 try{
  motion.sync([]);const count=motion.terrainCount
  const drive=sign=>{const x=sign*54.8,z=f.river(x),body={x,z,y:0,support:0,vy:0,r:gameSpec.character.radius,grounded:true};for(let i=0;i<40;i++)motion.step(body,1/60,{dx:sign*.075,dz:0});return body}
  const base=[drive(-1),drive(1)]
  const p=riverContinuation(f,recipe),native=riverSurfaceGeometry(f,defaultRiverCrossing).geometry,expanded=riverContinuationWater(native,f,p,defaultRiverCrossing)
  try{const actual=[drive(-1),drive(1)];assert.deepEqual(actual,base);for(const b of actual)assert.ok(Math.abs(Math.abs(b.x)-(56-gameSpec.character.radius))<1e-6);assert.equal(motion.terrainCount,count)}
  finally{native.dispose();expanded.geometry.dispose()}
 }finally{motion.dispose()}
})

test('decorative perimeter boulders clear the full river footprint and remain seated on native/extended bank',async()=>{
 const {riverFlankSilhouette}=await import('@travessia/engine/river-continuation')
 const f=relief(0,234890),p=riverContinuation(f,recipe)
 for(const x of [-76,-69,-65,65,69,76])for(const side of [-1,1]){
  const site=riverFlankSilhouette(f,p,{x,z:f.river(x)+side*.4,halfX:6,halfZ:7})
  assert.equal(site.x,x);assert.ok(site.relocated)
  for(let j=0;j<=12;j++){const u=x-6+j;assert.ok(Math.abs(site.z-p.river(u))-7>=f.radius(u)+1.25-1e-8)}
  for(const dx of [-6,0,6])for(const dz of [-7,0,7])assert.ok(site.y<p.bed(x+dx,site.z+dz))
 }
})
