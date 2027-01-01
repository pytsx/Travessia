import test from 'node:test'
import assert from 'node:assert/strict'
import { createVoxelPages } from '../engine/src/voxel-world.js'
import { prototypePhysicalMaterials as profiles } from '../engine/src/physical-materials.js'

const options = {seed:11, generatorKey:'test-cosine-v1', cellSize:.75, materials:Object.keys(profiles),profiles,
  heightAt:(x,z)=>3.22+.2*Math.cos(z*.3+x*.4),materialAt:x=>Number(x>0),deepMaterial:2}
test('identical sampler source cannot stand in for a versioned generator identity',()=>{
  const captured=i=>()=>i
  const sand=captured(0),loam=captured(1)
  assert.equal(String(sand),String(loam))
  for(const generatorKey of [undefined,null,'','flat','flat-v0',{},9])
    assert.throws(()=>createVoxelPages({...options,materialAt:sand,generatorKey}),/generatorKey/)
  const page=createVoxelPages({...options,materialAt:sand,generatorKey:'flat-sand-v1'})
  const lot=page.prepare({mode:'dig',revision:0,center:[0,4,3],workBudget:1e6}).commit()
  const save=page.snapshot()
  assert.equal(lot.massKg,675)
  assert.equal(createVoxelPages({...options,materialAt:loam,generatorKey:'flat-loam-v1'}).read([0,4,3]).massKg,653.90625)
  assert.throws(()=>createVoxelPages({...options,materialAt:loam,generatorKey:'flat-sand-v2'},save))
  assert.throws(()=>createVoxelPages({...options,materialAt:loam,generatorKey:undefined},save))
  assert.deepEqual(createVoxelPages({...options,materialAt:sand,generatorKey:'flat-sand-v1',mesher:'dual'},save).carried(),[lot])
})
function border(mesh,x) {
  const seen = new Set()
  for (let i=0;i<mesh.vertices.length;i+=3) if(mesh.vertices[i]===x)
    seen.add([mesh.vertices[i+1],mesh.vertices[i+2],...mesh.normals.slice(i,i+3)].join(','))
  assert.ok(seen.size>0)
  return seen
}
test('negative pages share boundary and stencil even across LOD, eviction and deposit',()=>{
  const world=createVoxelPages(options)
  const before=world.mesh(0,0)
  assert.deepEqual(border(before,0),border(world.mesh(-1,0,1),0))
  const dig={mode:'dig',revision:0,center:[0,4,3],workBudget:1e6}
  assert.equal(world.prepare({...dig,workBudget:0}).denied,true)
  const tx=world.prepare(dig),stale=world.prepare(dig)
  const accepted=tx.mesh(0,0)
  const token=tx.commit()
  assert.throws(()=>stale.commit())
  assert.notDeepEqual(accepted.vertices,before.vertices)
  assert.deepEqual(border(accepted,0),border(world.mesh(-1,0,1),0))
  for(let i=1;i<=15;i++)world.mesh(i,-i)
  assert.equal(world.cached,12)
  assert.deepEqual(world.mesh(0,0),accepted)
  const saved=world.snapshot()
  const copy=createVoxelPages(options,saved)
  const target=[802,6,-9]
  const fill={mode:'fill',revision:1,center:target,workBudget:1e6,ticket:token.ticket}
  copy.prepare(fill).commit()
  assert.deepEqual(copy.read(target),world.read([0,4,3])??createVoxelPages(options).read([0,4,3]))
  assert.throws(()=>copy.prepare({...fill,revision:2,center:[4,6,3]}))
  const again=createVoxelPages(options,copy.snapshot())
  const back=again.prepare({...dig,center:target,revision:2}).commit()
  again.prepare({...fill,center:dig.center,revision:3,ticket:back.ticket}).commit()
  assert.deepEqual(again.mesh(0,0),before)
  assert.deepEqual(again.snapshot().deltas,[])
  assert.throws(()=>createVoxelPages(options,{...saved,carried:[]}))
  assert.throws(()=>createVoxelPages(options,{...saved,revision:4,carried:[...saved.carried,[3,token.home]]}))
})

// The existing Veredas landscape is the actual generator used by the public
// game. Its default profiles are frozen; mutable inputs are valid when a
// host authors a fresh recipe and must be captured by the engine.
import { landscape } from '../games/veredas/src/land.js'
import { gameSpec } from '../games/veredas/game.js'

test('paged matter captures mechanical identity despite later edits to the caller catalogue',()=>{
  const land=landscape(gameSpec.world.seed)
  const reference=createVoxelPages(land),origin=[4,4,4],destination=[22,6,4]
  const material=land.materials[1]
  const dig={mode:'dig',revision:0,center:origin,workBudget:1e9}
  const expectedLot=reference.prepare(dig).commit()
  assert.equal(expectedLot.material,material)
  assert.equal(expectedLot.massKg,653.90625)
  const before=reference.snapshot()
  const fill={mode:'fill',revision:1,center:destination,ticket:expectedLot.ticket,workBudget:1e9}
  const expectedFill=reference.prepare(fill)
  assert.equal(expectedFill.effort.requiredJ,548.4375)
  const expectedReceipt=expectedFill.commit()
  const expectedFilled=reference.snapshot()

  for(const change of ['coefficients','palette']){
    const materials=[...land.materials],profiles=structuredClone(land.profiles)
    const owned={...land,materials,profiles}
    const pages=createVoxelPages(owned)
    // Creating a page uses the canonical snapshot even before another
    // source page has been materialized.
    assert.equal(pages.read(origin).massKg,expectedLot.massKg)
    assert.deepEqual(pages.prepare(dig).commit(),expectedLot)
    assert.deepEqual(pages.snapshot(),before)
    if(change==='coefficients'){
      profiles[material].densityKgM3=2635
      profiles[material].placementJPerM3=3900
      profiles[material].excavationJPerM3=9100
    }else{
      // Same array object, changed order; must not relabel a material ID.
      materials.push(materials.shift())
    }
    assert.deepEqual(pages.carried(),[expectedLot])
    // Warm source before eviction; then load >12 unrelated cold pages.
    assert.deepEqual(pages.read([4,4,5]),reference.read([4,4,5]))
    for(let i=1;i<=15;i++)pages.read([i*8,4,-i*8])
    assert.equal(pages.cached,12)
    assert.deepEqual(pages.read([4,4,5]),reference.read([4,4,5]))
    const prepared=pages.prepare(fill)
    assert.equal(prepared.effort.requiredJ,expectedFill.effort.requiredJ)
    assert.deepEqual(prepared.commit(),expectedReceipt)
    assert.deepEqual(pages.read(destination),reference.read(destination))
    assert.equal(pages.read(destination).massKg,expectedLot.massKg)
    assert.deepEqual(pages.snapshot(),expectedFilled)
    const saved=JSON.parse(JSON.stringify(pages.snapshot()))
    const restored=createVoxelPages(land,saved)
    assert.deepEqual(restored.read(destination),pages.read(destination))
    assert.deepEqual(restored.snapshot(),saved)
    assert.throws(()=>createVoxelPages(owned,saved),/Invalid paged voxel state/)
    const moved=restored.prepare({...dig,center:destination,revision:2})
    assert.equal(moved.effort.requiredJ,1771.875)
    const token=moved.commit()
    restored.prepare({...fill,center:origin,revision:3,ticket:token.ticket}).commit()
    assert.deepEqual(restored.snapshot().deltas,[])
    assert.deepEqual(restored.snapshot().carried,[])
    assert.equal(restored.read(origin).massKg,expectedLot.massKg)
  }
})
