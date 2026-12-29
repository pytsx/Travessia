import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {barkMorphology,barkMorphologyProfile} from '@travessia/engine/bark-morphology'
import {surfaceRecipe,surfacePool} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

const approved=materialCatalogue['forest-bark'].recipe
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')

test('approved bark image survives exact extraction of the shared field; density is an optional v1 parameter',()=>{
  const pool=surfacePool(),a=pool.acquire(approved,2),m=a.material
  // Exact bytes of the three 512² maps from the first visual approval.
  assert.deepEqual([m.map,m.normalMap,m.roughnessMap].map(t=>sha(t.image.data)),[
    '8fe80dacd413cc5e8356e630aa251a50db7688fe126473c7e5e3fc90bb762c72',
    'ba2e6e5edd272ad93ec19f5e7601b3f4a27c49f371f68d67c0f7f5793258c6e2',
    '893236ff1e89e15555ab4f9f97a459fa41ea4e5b9ac1db3ec73014254c46ad89'
  ])
  assert.equal(Object.hasOwn(a.recipe.detail,'barkDensity'),false)
  a.release()
  const a1=pool.acquire(approved,0),b=pool.acquire({...approved,detail:{...approved.detail,barkDensity:1}},0),
    sparse=pool.acquire({...approved,detail:{...approved.detail,barkDensity:.85}},0),
    dense=pool.acquire({...approved,detail:{...approved.detail,barkDensity:1.15}},0)
  assert.equal(sha(a1.material.map.image.data),sha(b.material.map.image.data))
  assert.notEqual(sha(sparse.material.map.image.data),sha(dense.material.map.image.data))
  assert.notEqual(sha(sparse.material.normalMap.image.data),sha(dense.material.normalMap.image.data))
  assert.notEqual(sha(sparse.material.roughnessMap.image.data),sha(dense.material.roughnessMap.image.data))
  assert.equal(surfaceRecipe(JSON.parse(JSON.stringify(sparse.recipe))).detail.barkDensity,.85)
  for(const barkDensity of [0,.49,2.01,Infinity,NaN,'1'])assert.throws(()=>surfaceRecipe({...approved,detail:{...approved.detail,barkDensity}}))
  assert.throws(()=>surfaceRecipe({...approved,detail:{...approved.detail,bark:0,barkDensity:1}}))
  pool.dispose()
})

test('wrapped coordinates share exact deterministic IDs and crack/gap oracle, with strict input bounds',()=>{
  const m=barkMorphology(),again=barkMorphology(),other=barkMorphology({seed:m.profile.seed+1})
  assert.deepEqual(m.profile,barkMorphologyProfile({seed:approved.seed,macro:approved.detail.macro,meso:approved.detail.meso,micro:approved.detail.micro}))
  assert.ok(Object.isFrozen(m.profile))
  let differed=0,cracked=0,solid=0
  for(let y=0;y<23;y++)for(let x=0;x<41;x++){
    const u=(x+.1)/41,v=(y+.3)/23,a=m.sample(u,v)
    assert.deepEqual(a,again.sample(u,v))
    const wrapped=m.sample(u+1,v-2)
    assert.equal(a.id,wrapped.id)
    for(const k of ['edge','crack','rim','rupture','x','y','crackWidth'])assert.ok(Math.abs(a[k]-wrapped[k])<1e-9,k)
    assert.equal(m.idAt(u,v),a.id)
    const id=m.plateAt(u,v)
    assert.equal(id,a.edge>=a.crackWidth?a.id:-1)
    if(id<0){cracked++;assert.ok(a.crack>0)}else{solid++;assert.equal(a.crack,0)}
    if(other.idAt(u,v)!==a.id)differed++
    assert.ok(a.id>=0&&a.id<m.cols*m.rows)
  }
  assert.ok(cracked>60&&solid>600&&differed>50)
  for(const p of [{seed:-1},{seed:2**32},{density:.2},{macro:-1},{micro:NaN},{foo:true}])assert.throws(()=>barkMorphology(p))
  assert.throws(()=>m.outlines({resolution:4096}))
  assert.throws(()=>m.outlines({maxPoints:2}))
  assert.throws(()=>m.sample(NaN,0))
  assert.throws(()=>m.plateAt(.5,.5,-1))
})

function contains(poly,x,y){
  let inside=false
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j]
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside
  }
  return inside
}
function signedArea(poly){let sum=0;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length];sum+=a[0]*b[1]-b[0]*a[1]}return sum*.5}

test('geometry outlines trace the same optical field, including seam-crossing plates and species density',()=>{
  const seen=[]
  for(const [density,expected] of [[.85,52],[1,75],[1.15,102]]){
    const m=barkMorphology({density}),outlines=m.outlines({resolution:256,maxPoints:10})
    assert.deepEqual(outlines,m.outlines({resolution:256,maxPoints:10}),'replay exact')
    const ids=new Set(outlines.map(p=>p.id));assert.equal(ids.size,expected)
    assert.equal(ids.size,m.cols*m.rows)
    const keys=new Set();let seam=0,correct=0,insidePlate=0,total=0,measuredArea=0,approxArea=0
    for(const p of outlines){
      const key=p.id+':'+p.component;assert.ok(!keys.has(key));keys.add(key)
      assert.ok(p.center.every(v=>v>=0&&v<1));assert.equal(m.plateAt(...p.center),p.id)
      assert.ok(p.contour.length>=3&&p.contour.length<=10)
      assert.ok(contains(p.contour,...p.center))
      assert.ok(signedArea(p.contour)>0)
      if(p.contour.some(q=>q.some(v=>v<0||v>=1)))seam++
      for(const v of p.contour){
        const pixel=m.sample(...v)
        assert.equal(pixel.id,p.id)
        assert.ok(Math.abs(pixel.edge-pixel.crackWidth)<.001,'outline ends on the actual primary fracture')
      }
      measuredArea+=p.measuredArea;approxArea+=p.area
      const lo=[Math.min(...p.contour.map(v=>v[0])),Math.min(...p.contour.map(v=>v[1]))],
        hi=[Math.max(...p.contour.map(v=>v[0])),Math.max(...p.contour.map(v=>v[1]))]
      for(let y=lo[1];y<hi[1];y+=1/128)for(let x=lo[0];x<hi[0];x+=1/128){
        if(!contains(p.contour,x,y))continue
        total++
        if(m.idAt(x,y)===p.id)correct++
        if(m.plateAt(x,y)===p.id)insidePlate++
      }
    }
    assert.ok(seam>10,'actual periodic contour crosses a UV seam')
    assert.ok(correct/total>.98,'same optical ID coverage instead of independently jittered geometry')
    assert.ok(insidePlate/total>.94,'same optical plate area excluding primary cracks')
    assert.ok(approxArea/measuredArea>.95&&approxArea/measuredArea<1.04,'simplification retains measured coverage')
    seen.push(ids.size)
  }
  assert.ok(seen[0]<seen[1]&&seen[1]<seen[2])
})
