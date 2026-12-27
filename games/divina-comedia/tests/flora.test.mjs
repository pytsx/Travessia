import test from 'node:test'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
const plants = JSON.parse(gunzipSync(readFileSync(new URL('../../../engine/assets/vegetation.gz', import.meta.url))))

test('Modelos de vegetação e rochas têm texturas locais e detalhe decrescente', () => {
  for (const [kind, count] of Object.entries({ wood: 3, leaf: 3, grass: 1, bush: 3, stone: 2 })) {
    const { tex, lods } = plants[kind]
    assert.equal(Buffer.from(tex, 'base64').toString('ascii', 8, 12), 'WEBP')
    assert.equal(lods.length, count)
    let budget = 24000
    for (const [v, t] of lods) {
      assert.equal(v.length % 5, 0)
      assert.ok(v.every(Number.isFinite))
      assert.equal(t.length % 3, 0)
      assert.ok(t.length > 0 && t.length < budget)
      assert.ok(t.every((i) => Number.isInteger(i) && i >= 0 && i < v.length / 5))
      budget = t.length
    }
  }
})
