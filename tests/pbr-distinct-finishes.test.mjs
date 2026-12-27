import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { surfaceBytes, surfacePool, surfaceRecipe } from '@travessia/engine/pbr-surfaces'
import { compileLibrary } from '../studio/authoring/library.js'
import finishes from '../engine/assets/materials/distinct-finishes-v1.json' with { type: 'json' }

const signature = (m) => {
  const hash = createHash('sha256')
  for (const t of [m.map, m.normalMap, m.roughnessMap]) hash.update(t.image.data)
  return hash.digest('hex')
}
const average = (map, c) => {
  const {data} = map.image
  let sum = 0
  for(let i=c; i<data.length; i+=4) sum+=data[i]
  return sum/(data.length/4)/255
}
test('finish catalog really spans five existing families and compiles through Studio', () => {
  assert.equal(finishes.version,1)
  assert.deepEqual(finishes.items.map(x=>x.recipe.preset),['metal','ceramic','fabric','wood','glass'])
  assert.equal(new Set(finishes.items.map(x=>x.key)).size,5)
  const doc={
    entities: finishes.items.map(({key})=>({id:key,kind:'block'})),
    studioRecipes:{
      version:1,
      items:finishes.items.map(({key,recipe})=>({key,kind:'surface',data:recipe})),
      links:finishes.items.map(({key})=>({key,target:key,anchor:'root',loop:false})),
    }
  }
  const compiled=compileLibrary(JSON.parse(JSON.stringify(doc)))
  for(const {key,recipe} of finishes.items){
    const r=surfaceRecipe(recipe)
    assert.deepEqual(surfaceRecipe(JSON.parse(JSON.stringify(r))),r)
    assert.deepEqual(compiled.byKey.get(key).plan,r)
  }
})

test('different actual material responses, deterministic maps, and one shared pool budget', () => {
  const cost=surfaceBytes(1)
  const pool=surfacePool({budgetBytes:5*cost})
  const digests=new Map(), stats=new Map(), handles=[]
  for (const {key,recipe} of finishes.items){
    const handle=pool.acquire(recipe,1), m=handle.material
    handles.push(handle)
    const duplicate=pool.acquire(handle.recipe,1)
    assert.equal(duplicate.material,m)
    duplicate.release()
    assert.equal(m.metalnessMap,m.roughnessMap)
    stats.set(key,{
      rough:average(m.roughnessMap,1),metal:average(m.metalnessMap,2),
      opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite
    })
    digests.set(key,signature(m))
  }
  assert.equal(new Set(digests.values()).size,5)
  assert.equal(pool.stats.bytes,5*cost)
  assert.equal(pool.stats.textures,15)
  assert.throws(()=>pool.acquire({...finishes.items[0].recipe,seed:0},1),/Orçamento/)
  const metal=stats.get('polished-brass'), porcelain=stats.get('glazed-porcelain'),
    wool=stats.get('woven-wool'), wood=stats.get('polished-walnut'), glass=stats.get('smoked-glass')
  assert.ok(metal.metal>.9 && metal.rough<.3)
  assert.ok(porcelain.rough<.24 && porcelain.metal===0)
  assert.ok(wool.rough>.9 && wool.metal===0)
  assert.ok(wood.rough>.24 && wood.rough<.4 && wood.metal===0)
  for(const item of [metal,porcelain,wool,wood])assert.ok(!item.transparent&&item.depthWrite&&item.opacity===1)
  assert.equal(glass.metal,0)
  assert.ok(glass.rough<.2 && glass.transparent && !glass.depthWrite)
  assert.equal(glass.opacity,.38)
  for(const h of handles)h.release()
  assert.equal(pool.stats.bytes,0)
  for(const {key,recipe} of finishes.items){
    const h=pool.acquire(recipe,1)
    assert.equal(signature(h.material),digests.get(key),key)
    h.release()
  }
  assert.equal(pool.stats.textures,0)
  pool.dispose()
})
