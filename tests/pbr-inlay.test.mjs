import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {surfacePool,surfaceRecipe,surfaceBytes} from '../engine/src/pbr-surfaces.js'
const base={version:1,preset:'stone',seed:42,color:'#9ca4b2',accent:'#e0e3e7',roughness:.72,detail:{version:1,meso:.55,contrast:.8,meters:1}}
const inlay={pattern:'orbit',color:'#bc9448',strength:.91,width:.014,roughness:.67,depth:.024}
const hash=maps=>createHash('sha256').update(Buffer.concat(maps.map(t=>Buffer.from(t.image.data)))).digest('hex')
function maps(m){return [m.map,m.normalMap,m.roughnessMap]}
test('optional mineral inlay is bounded, deterministic, distinct and correlates all native PBR maps without another asset',()=>{
  assert.equal(Object.hasOwn(surfaceRecipe(base).detail,'inlay'),false)
  const r=surfaceRecipe({...base,detail:{...base.detail,inlay}})
  assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(r))),r)
  assert.throws(()=>surfaceRecipe({...base,detail:{...base.detail,inlay:{...inlay,width:.2}}}))
  assert.throws(()=>surfaceRecipe({...base,detail:{...base.detail,inlay:{...inlay,pattern:'url'}}}))
  assert.throws(()=>surfaceRecipe({...base,metalness:.2,detail:{...base.detail,inlay}}))
  assert.throws(()=>surfaceRecipe({...base,preset:'wood',detail:{...base.detail,inlay}}))
  const pool=surfacePool({budgetBytes:surfaceBytes(1)*3}),leases=[]
  try{
    for(const recipe of [base,r,{...r,detail:{...r.detail,inlay:{...r.detail.inlay,pattern:'rosette'}}}])leases.push(pool.acquire(recipe,1))
    const [a,b,c]=leases.map(l=>maps(l.material))
    const data=a.map(t=>t.image.data),overlay=b.map(t=>t.image.data),n=b[0].image.width
    assert.equal(new Set([a,b,c].map(hash)).size,3)
    let color=0,normal=0,rough=0,shared=0
    const diff=(a,b,k)=>Math.abs(a[k]-b[k])+Math.abs(a[k+1]-b[k+1])+Math.abs(a[k+2]-b[k+2])>4
    for(let k=0;k<n*n*4;k+=4){
      const col=diff(data[0],overlay[0],k),norm=diff(data[1],overlay[1],k),rgh=Math.abs(data[2][k+1]-overlay[2][k+1])>3
      color+=Number(col);normal+=Number(norm);rough+=Number(rgh);shared+=Number(col&&norm&&rgh);assert.equal(overlay[2][k+2],0)
    }
    assert.ok(color>n*n*.04&&color<n*n*.65&&normal>n*n*.01&&rough>n*n*.02&&shared>n*n*.005)
    // Tile wrap seams must be on the order of ordinary adjacent texels.
    for(const tex of b){
      const d=tex.image.data;let seam=0,inside=0
      for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(const [xx,yy] of [[(x+1)%n,y],[x,(y+1)%n]])for(let j=0;j<3;j++){
        const delta=Math.abs(d[(y*n+x)*4+j]-d[(yy*n+xx)*4+j]);if(xx<x||yy<y)seam+=delta;else inside+=delta
      }
      assert.ok(seam*(n-1)<inside*6+1)
    }
    console.log({color,normal,rough,shared})
    assert.equal(pool.stats.bytes,surfaceBytes(1)*3)
    for(const l of leases)l.release()
    assert.equal(pool.stats.bytes,0)
    const replay=pool.acquire(r,1);assert.equal(hash(maps(replay.material)),hash(b));replay.release()
  }finally{for(const l of leases)l.release();pool.dispose()}
})
