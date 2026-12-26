import test from 'node:test'
import assert from 'node:assert/strict'
import { streakBatch } from '../engine/src/streaks.js'
import { Color, Vector3, AdditiveBlending, NormalBlending } from 'three'

test('Rastros têm limite fixo e só enviam os registros usados neste quadro', () => {
  assert.throws(() => streakBatch(0), RangeError)
  const fx = streakBatch(2)
  const start = new Vector3(1, 2, 3),
    end = new Vector3(4, 5, 6),
    color = new Color(1, 0, 0)
  const geo = fx.mesh.geometry
  const buffer = geo.attributes.startRadius.data
  fx.begin()
  fx.segment(start, end, 0.25, color, 1, 0.125)
  fx.point(end, 1, color)
  assert.equal(fx.point(start, 2, color), false)
  fx.end()
  assert.equal(geo.instanceCount, 2)
  assert.equal(fx.stats.dropped, 1)
  assert.deepEqual([...buffer.array.slice(0, 12)], [1, 2, 3, 0.25, 4, 5, 6, 0.125, 1, 0, 0, 1])
  fx.begin()
  fx.point(end, 1, color)
  fx.end()
  assert.equal(fx.stats.dropped, 0)
  assert.equal(geo.instanceCount, 1)
  assert.deepEqual(buffer.updateRanges, [{ start: 0, count: 12 }])
  fx.begin()
  fx.end()
  assert.equal(geo.instanceCount, 0)
  assert.equal(geo.attributes.endRadius.data, buffer)
})

test('non-emissive particles share bounded world streak geometry with alpha blending',()=>{
  const old=streakBatch(1),drops=streakBatch(2,{mode:'alpha'})
  assert.equal(old.mesh.material.blending,AdditiveBlending)
  assert.equal(drops.mesh.material.blending,NormalBlending)
  assert.match(drops.mesh.material.fragmentShader,/vec4\(shade.rgb,shade.a/)
  assert.equal(drops.mesh.material.depthWrite,false)
  assert.equal(drops.mesh.userData.excludeReflection,true)
  assert.throws(()=>streakBatch(2,{mode:'invented'}),RangeError)
  const point=new Vector3(1,2,3),color=new Color(0x5a1017)
  drops.begin();assert.equal(drops.point(point,.01,color,.7),true);assert.equal(drops.point(point,.01,color,.7),true)
  assert.equal(drops.point(point,.01,color,.7),false);drops.end()
  assert.equal(drops.mesh.geometry.instanceCount,2)
  drops.begin();drops.end();assert.equal(drops.mesh.geometry.instanceCount,0)
})
