import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {surfacePool,surfaceBytes,surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {RepeatWrapping,SRGBColorSpace,NoColorSpace} from '@travessia/engine/three'

const recipe=materialCatalogue['forest-bark'].recipe
const maps=m=>[m.map,m.normalMap,m.roughnessMap]
const sig=m=>{const h=createHash('sha256');for(const t of maps(m))h.update(t.image.data);return h.digest('hex')}
const luma=(bytes,i)=>.2126*bytes[i]+.7152*bytes[i+1]+.0722*bytes[i+2]

test('bark is optional on wood, authorable by the existing versioned PBR catalogue, and v1 bare wood still exact',()=>{
  assert.equal(recipe.preset,'wood');assert.equal(recipe.detail.bark,1)
  assert.equal(recipe.opacity,1);assert.equal(recipe.metalness,0)
  assert.equal(recipe.detail.direction,0);assert.equal(recipe.scale/recipe.detail.meters,1)
  assert.ok(Object.isFrozen(recipe)&&Object.isFrozen(recipe.detail))
  assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(recipe))),recipe)
  for(const bark of [-1,Infinity,NaN,null,'1',{},1.1])assert.throws(()=>surfaceRecipe({...recipe,detail:{...recipe.detail,bark}}),RangeError)
  for(const change of [{preset:'stone'},{blend:'metal',amount:.5},{metalness:.01},{opacity:.5}])
    assert.throws(()=>surfaceRecipe({...recipe,...change}),RangeError)
  const {bark,...oldDetail}=recipe.detail,pool=surfacePool()
  const a=pool.acquire({...recipe,detail:oldDetail},0),b=pool.acquire({...recipe,detail:{...oldDetail,bark:0}},0)
  assert.equal(Object.hasOwn(a.recipe.detail,'bark'),false)
  assert.equal(sig(a.material),sig(b.material))
  assert.notEqual(sig(a.material),sig(pool.acquire(recipe,0).material))
  pool.dispose()
})

test('factory reuses the same bark textures across consumers, different seeds/strength differ and lease ownership is unchanged',()=>{
  const cost=surfaceBytes(1),pool=surfacePool({budgetBytes:2*cost})
  const a=pool.acquire(recipe,1),b=pool.acquire(surfaceRecipe(recipe),1),m=a.material
  assert.equal(a.material,b.material);assert.equal(m.map.colorSpace,SRGBColorSpace)
  assert.equal(m.normalMap.colorSpace,NoColorSpace);assert.equal(m.roughnessMap.colorSpace,NoColorSpace)
  assert.equal(m.roughnessMap,m.metalnessMap)
  assert.equal(m.transparent,false);assert.equal(m.depthWrite,true)
  for(const t of maps(m)){assert.equal(t.wrapS,RepeatWrapping);assert.equal(t.wrapT,RepeatWrapping);assert.equal(t.repeat.x,1);assert.equal(t.repeat.y,1);assert.equal(t.generateMipmaps,true)}
  assert.deepEqual(pool.stats,{materials:1,textures:3,bytes:cost,budgetBytes:2*cost})
  const signature=sig(m),different=pool.acquire({...recipe,seed:recipe.seed+1},1)
  assert.notEqual(signature,sig(different.material))
  assert.throws(()=>pool.acquire({...recipe,detail:{...recipe.detail,bark:.5}},1),/Orçamento/)
  different.release()
  const half=pool.acquire({...recipe,detail:{...recipe.detail,bark:.5}},1)
  assert.notEqual(signature,sig(half.material));half.release()
  const events=[];for(const resource of [m,...maps(m)])resource.addEventListener('dispose',()=>events.push(resource))
  a.release();assert.equal(events.length,0);b.release();b.release()
  assert.equal(events.length,4);assert.equal(new Set(events).size,4);assert.equal(pool.stats.bytes,0)
  const again=pool.acquire(recipe,1);assert.equal(signature,sig(again.material));again.release()
  pool.dispose()
})

function periodicRatios(bytes,n){
  let xSeam=0,ySeam=0,xInterior=0,yInterior=0
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(let c=0;c<3;c++){
    const i=4*(y*n+x)+c,dx=Math.abs(bytes[i]-bytes[4*(y*n+(x+1)%n)+c]),dy=Math.abs(bytes[i]-bytes[4*(((y+1)%n)*n+x)+c])
    if(x===n-1)xSeam+=dx;else xInterior+=dx
    if(y===n-1)ySeam+=dy;else yInterior+=dy
  }
  return [xSeam*(n-1)/xInterior,ySeam*(n-1)/yInterior]
}
test('longitudinal multiscale cracks have measured relief, correlated roughness, dielectric channels and periodic UV seam',()=>{
  const pool=surfacePool()
  const mat=pool.acquire(recipe,1).material,m=mat.map.image.data,n=mat.map.image.width,r=mat.roughnessMap.image.data,normals=mat.normalMap.image.data
  const plain=pool.acquire({...recipe,detail:{...recipe.detail,bark:0}},1).material.normalMap.image.data
  let sx=0,sy=0,lightTotal=0,roughTotal=0,tilt=0,plainTilt=0
  const samples=[]
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x),l=luma(m,i)
    samples.push([l,r[i+1]])
    lightTotal+=l;roughTotal+=r[i+1]
    assert.equal(r[i],255);assert.equal(r[i+2],0);assert.equal(m[i+3],255)
    assert.equal(normals[i+3],255);assert.ok(normals[i+2]>=128)
    tilt+=Math.hypot(normals[i]-127.5,normals[i+1]-127.5)
    plainTilt+=Math.hypot(plain[i]-127.5,plain[i+1]-127.5)
    if(x<n-1)sx+=Math.abs(l-luma(m,i+4))
    if(y<n-1)sy+=Math.abs(l-luma(m,i+4*n))
  }
  const count=n*n,lMean=lightTotal/count,rMean=roughTotal/count
  let cov=0,vl=0,vr=0
  for(const [l,r] of samples){cov+=(l-lMean)*(r-rMean);vl+=(l-lMean)**2;vr+=(r-rMean)**2}
  const corr=cov/Math.sqrt(vl*vr)
  assert.ok(Math.sqrt(vl/count)>15,'heterogeneous albedo; not flat')
  assert.ok(Math.sqrt(vr/count)>8,'heterogeneous roughness')
  assert.ok(rMean>185,'dry bark is matte')
  assert.ok(corr<-.3,'fissures/pores that darken the bark are rougher, not independent random channels: '+corr)
  assert.ok(tilt>1.25*plainTilt,'physical-looking normal contrast exceeds plain wood')
  assert.ok(sx>1.12*sy,'growth along V instead of homogeneous cells/horizontal grain')
  for(const t of maps(mat))for(const ratio of periodicRatios(t.image.data,n))assert.ok(ratio<2,'no UV seam discontinuity: '+ratio)
  pool.dispose()
})
