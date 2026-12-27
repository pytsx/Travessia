import test from 'node:test'
import assert from 'node:assert/strict'
import { worldStream } from '@travessia/engine'
import { resolution } from '../engine/src/resolution.js'
import { alloy } from '@travessia/engine/graphics'
test('Travessia por terra e mar mantém janela limitada e preserva alterações por chave', async () => {
  for (const size of [8, 24]) {
    let loads = 0,
      releases = 0
    const state = new Map()
    const w = worldStream({
      size,
      seed: 1912,
      radius: 2,
      budget: 5,
      state,
      sampleTerrain: (x, z) => x - z,
      loadSector(key, { seed, state, lod }) {
        loads++
        return { key, seed, state, lod }
      },
      unloadSector() {
        releases++
      },
    })
    async function move(x) {
      for (let j = 0; j < 6; j++) {
        const n = loads
        w.update({ x, z: -1 })
        await new Promise(setImmediate)
        assert.ok(loads - n <= 5)
        assert.equal(loads - releases, w.count)
      }
      assert.equal(w.count, 25)
      return [...w.values()].find((v) => v.lod === 0 && v.key === '0,-1')
    }
    const origin = await move(0)
    state.set(origin.key, 'colhido')
    for (let j = 1; j <= 100; j++) await move(j * size)
    assert.deepEqual(await move(0), { ...origin, state: 'colhido' })
    assert.equal(w.sampleTerrain(3, 5), -2)
    w.dispose()
    w.dispose()
    assert.equal(loads, releases)
  }
})
test('LOD anterior fica ativo até a troca e carga atrasada é descartada', async () => {
  const released = []
  let finish, signal
  const w = worldStream({
    size: 1,
    radius: 1,
    budget: 9,
    loadSector: (key, o) => {
      if (key === '1,0' && !o.lod) {
        signal = o.signal
        return new Promise((r) => (finish = r))
      }
      return key
    },
    unloadSector: (k, v) => released.push(v),
  })
  w.update({ x: 0, z: 0 })
  await new Promise(setImmediate)
  w.update({ x: 1, z: 0 })
  await new Promise(setImmediate)
  assert.ok([...w.values()].includes('1,0'))
  w.dispose()
  assert.ok(signal.aborted)
  finish('late')
  await new Promise(setImmediate)
  assert.ok(released.includes('late'))
  assert.equal(w.count, 0)
})
test('Erro síncrono só repete no próximo quadro', async () => {
  let failures = 0
  const w = worldStream({
    size: 1,
    radius: 0,
    loadSector() {
      throw Error()
    },
    onError() {
      failures++
    },
  })
  w.update({ x: 0, z: 0 })
  await new Promise(setImmediate)
  assert.equal(failures, 1)
  w.dispose()
})
test('Resolução tem piso, recuperação gradual e ignora pausa', () => {
  const step = resolution()
  let now = 0
  step(now)
  function frames(n, dt) {
    let scale
    while (n--) scale = step((now += dt))
    return scale
  }
  assert.equal(frames(4, 30), 1)
  assert.equal(frames(1, 900), 1)
  assert.equal(frames(300, 32), 0.75)
  assert.equal(frames(89, 16), 0.75)
  assert.equal(frames(1, 16), 0.8125)
  assert.equal(frames(600, 16), 1)
  assert.ok(alloy(0xffffff).isMeshStandardMaterial)
})

test('explicit bounded physical pin set retains matching sector, releases only omitted keys and restores default window',async()=>{
  const released=[],loaded=[]
  const w=worldStream({size:64,radius:1,budget:2,lodFor:()=>0,loadSector(key){loaded.push(key);return key},unloadSector(key){released.push(key)}})
  try{
    const at={x:0,z:0}
    w.update(at,['0,0','1,0']);await new Promise(setImmediate)
    assert.deepEqual([...w.values()].sort(),['0,0','1,0'])
    w.update(at,['0,0','1,0','2,0']);await new Promise(setImmediate)
    assert.deepEqual(loaded,['0,0','1,0','2,0']);assert.deepEqual(released,[])
    w.update({x:64,z:0},['1,0','2,0']);await new Promise(setImmediate)
    assert.deepEqual(released,['0,0']);assert.deepEqual([...w.values()].sort(),['1,0','2,0'])
    assert.throws(()=>w.update(at,['1,0','1,0']),/keys/)
    assert.throws(()=>w.update(at,['bad']),/key/)
    for(let i=0;i<6;i++){w.update({x:64,z:0});await new Promise(setImmediate)}
    assert.equal(w.count,9);assert.ok([...w.values()].includes('1,0'))
  }finally{w.dispose()}
})
