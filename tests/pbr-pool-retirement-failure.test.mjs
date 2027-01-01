import { test } from 'node:test'
import assert from 'node:assert/strict'
import { surfacePool, surfaceBytes } from '@travessia/engine/pbr-surfaces'

const recipe = seed => ({version:1,preset:'wood',seed})
const cost = surfaceBytes(0)
function monitor(handle,events,label){
  const mat=handle.material
  return [mat,mat.map,mat.normalMap,mat.roughnessMap].map((r,i)=>{
    r.addEventListener('dispose',()=>events.push(label+i))
    return r
  })
}
function empty(pool){
  assert.deepEqual(pool.stats,{materials:0,textures:0,bytes:0,budgetBytes:3*cost})
  assert.deepEqual(pool.preparationStats,{pending:0,reservedBytes:0})
}
test('closing pool isolates failed native material retirement from all independent maps and leases',()=>{
  const pool=surfacePool({budgetBytes:3*cost}), events=[]
  const first=pool.acquire(recipe(1),0),second=pool.acquire(recipe(2),0),third=pool.acquire(recipe(3),0)
  const shared=pool.acquire(recipe(2),0)
  assert.ok(shared.material===second.material)
  const m=monitor(first,events,'a'),n=monitor(second,events,'b')
  monitor(third,events,'c')
  const failure=new Error('native material dispose listener')
  m[0].addEventListener('dispose',()=>{pool.dispose();shared.release();second.release();throw failure})
  assert.throws(()=>pool.dispose(),e=>e===failure)
  empty(pool)
  assert.deepEqual(events.slice().sort(),['a0','a1','a2','a3','b0','b1','b2','b3','c0','c1','c2','c3'])
  pool.dispose();first.release();third.release();shared.release()
  assert.equal(events.length,12)
  assert.throws(()=>pool.acquire(recipe(1),0),/Pool encerrado/)
  assert.ok(n[0]===shared.material)
})
test('worker cancellation failure never strands another pending task or native live material',()=>{
  const events=[], failure=new Error('worker cancellation')
  const pool=surfacePool({budgetBytes:3*cost,workerFactory:({recipe, onResult})=>({
    cancel(){events.push('worker'+recipe.seed);if(recipe.seed===1)throw failure}
  })})
  const live=pool.acquire(recipe(3),0);monitor(live,events,'live')
  const a=pool.acquireSteps(recipe(1),0),b=pool.acquireSteps(recipe(2),0)
  assert.equal(a.next().done,false);assert.equal(b.next().done,false)
  assert.deepEqual(pool.preparationStats,{pending:2,reservedBytes:2*cost})
  assert.throws(()=>pool.dispose(),e=>e===failure)
  empty(pool)
  assert.deepEqual(events,['worker1','worker2','live0','live1','live2','live3'])
  assert.throws(()=>a.next(),/Pool encerrado/)
  b.return();live.release();pool.dispose()
  assert.equal(events.length,6)
})
test('multiple disposal failures are ordered and observable while independent resources retire exactly once',()=>{
  const pool=surfacePool({budgetBytes:3*cost}),events=[]
  const a=pool.acquire(recipe(1),0),b=pool.acquire(recipe(2),0)
  const ma=monitor(a,events,'a'),mb=monitor(b,events,'b')
  const e1=new Error('material'),e2=new Error('normal'),e3=new Error('second map')
  ma[0].addEventListener('dispose',()=>{throw e1})
  ma[2].addEventListener('dispose',()=>{throw e2})
  mb[1].addEventListener('dispose',()=>{throw e3})
  assert.throws(()=>pool.dispose(),e=>e instanceof AggregateError&&e.errors.length===3&&e.errors.every((x,i)=>x===[e1,e2,e3][i]))
  empty(pool);assert.deepEqual(events,['a0','a1','a2','a3','b0','b1','b2','b3'])
  a.release();b.release();pool.dispose();assert.equal(events.length,8)
})
test('last shared lease failure retires all its maps, not an unrelated live recipe',()=>{
  const pool=surfacePool({budgetBytes:3*cost}),events=[]
  const a=pool.acquire(recipe(1),0),b=pool.acquire(recipe(1),0),c=pool.acquire(recipe(3),0)
  const ma=monitor(a,events,'a');monitor(c,events,'c')
  const e=new Error('map');ma[1].addEventListener('dispose',()=>{throw e})
  a.release();assert.deepEqual(events,[])
  assert.throws(()=>b.release(),x=>x===e)
  assert.deepEqual(events,['a0','a1','a2','a3'])
  assert.equal(pool.stats.bytes,cost)
  b.release();pool.dispose();c.release();empty(pool)
  assert.deepEqual(events,['a0','a1','a2','a3','c0','c1','c2','c3'])
})
