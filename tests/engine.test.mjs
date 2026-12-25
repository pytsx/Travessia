import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLoop, waves, indexObstacles, nearby, moveBody } from '@travessia/engine'
import { waterSurface, atmosphereDome } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import { boundaries } from '../tools/boundaries.mjs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

test('Contrato de execução recusa versões incompatíveis e pausa sem acumular tempo', () => {
  assert.throws(() => createLoop({ apiVersion: 2 }), /API/)
  assert.throws(() => createLoop({ apiVersion: 1 }), /prepare/)
  let active = true,
    steps = 0,
    frames = 0
  const frame = createLoop({
    apiVersion: 1,
    prepare: () => active,
    step: (dt) => {
      assert.equal(dt, 1 / 60)
      steps++
    },
    render: () => frames++,
  })
  frame(0)
  frame(50)
  assert.equal(steps, 4)
  active = false
  frame(5000)
  active = true
  frame(5017)
  assert.equal(steps, 5)
  assert.equal(frames, 4)
})
test('Ondas compartilham coeficientes com a GPU, permitem flutuação e congelamento', () => {
  const field = waves([
    [1, 0, 2, 0.25],
    [0, 1, 1, 0.12],
  ])
  const scene = new T.Scene(),
    sky = atmosphereDome(scene, { clouds: new T.Data3DTexture(), starDir: [0, 1, 0] }).uniforms
  assert.throws(() => waves([[0, NaN, 1, 1]]))
  for (const frozen of [false, true]) {
    const geometry = new T.PlaneGeometry()
    geometry.setAttribute('depth', new T.Float32BufferAttribute([1, 1, 1, 1], 1))
    const w = waterSurface(scene, { geometry, sky, field, frozen, ripples: new T.Texture() })
    const u = w.mesh.material.uniforms
    w.update(11, { x: 1, z: 2, strength: 0.4 })
    assert.equal(u.clock.value, frozen ? 0 : 11)
    assert.equal(u.wake.value.z, frozen ? 0 : 0.4)
    assert.equal(u.ice.value, Number(frozen))
    assert.equal(u.starDir, sky.starDir)
    assert.deepEqual(u.spectrum.value, field.coefficients())
    assert.ok(Math.abs(field.at(Math.PI / 2, 0, 0) - 0.25) < 1e-6)
    assert.ok(field.float({ x: 0, z: 0, yaw: 0 }, 0, 1, 1).roll > 0)
    w.dispose()
    assert.equal(scene.getObjectByName('Water'), undefined)
  }
})
test('Grade espacial cobre o mar fora dos limites de um mapa pequeno', () => {
  const obs = [
    { x: 96, z: 0, r: 3 },
    { x: 1, z: 1, r: 4 },
  ]
  indexObstacles(obs, 133)
  const p = { x: 88, z: 0, r: 1.7 }
  assert.deepEqual(nearby(obs, p, 5), [obs[0]])
  moveBody(obs, p, 15, 0, { x: 130, z: 100 })
  assert.ok(p.x <= 91.31)
})
test('O build rejeita imports cruzados, caminhos internos e dependências invertidas', async () => {
  const plugin = boundaries('titanic')
  let check
  plugin.setup({
    onResolve: (_, fn) => {
      check = fn
    },
  })
  for (const [from, path] of [
    ['games/titanic/src', '../../divina-comedia/assets/capa.webp'],
    ['engine/src', '../../games/titanic/src/main.js'],
    ['games/titanic/src', '../../../engine/src/runtime.js'],
    ['games/titanic/src', 'three'],
  ]) {
    assert.ok(check({ path, importer: resolve(from, 'probe.js') }).errors)
  }
  await assert.rejects(import('@travessia/engine/src/physics.js'), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  })
})
for (const id of ['titanic', 'divina-comedia']) {
  test(id + ' usa o pacote local, a mesma água e somente os próprios assets', async () => {
    const dir = 'games/' + id
    const manifest = JSON.parse(readFileSync(dir + '/package.json'))
    assert.equal(manifest.dependencies['@travessia/engine'], '^1.0.0')
    const { metafile } = await build({
      entryPoints: [dir + '/src/main.js'],
      bundle: true,
      metafile: true,
      write: false,
      loader: { '.gz': 'binary', '.mp3': 'dataurl', '.webp': 'dataurl' },
      external: ['voz-local'],
      plugins: [
        {
          name: 'test-voice',
          setup(b) {
            b.onResolve({ filter: /^voz-local$/ }, () => ({ path: 'voz-local', external: true }))
          },
        },
        boundaries(id),
      ],
    })
    const inputs = Object.keys(metafile.inputs)
    for (const part of ['runtime', 'water', 'physics', 'sky', 'waves'])
      assert.ok(inputs.includes('engine/src/' + part + '.js'))
    assert.ok(!inputs.some((p) => p.startsWith('games/') && !p.startsWith(dir + '/')))
  })
}
