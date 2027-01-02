import { test } from 'node:test'
import { humanCredits } from '@travessia/engine/credits'
import assert from 'node:assert/strict'
import { createLoop, buoyancy, waves, indexObstacles, nearby, moveBody } from '@travessia/engine'
import { instance, hullGeometry, waterSurface, atmosphereDome } from '@travessia/engine/graphics'
import * as T from '@travessia/engine/three'
import { boundaries } from '../tools/boundaries.mjs'
import { resolve } from 'node:path'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { pbrEmbedding, voxelFarEmbedding, embedsVoxelFarWorker, assertResearchReleaseFence } from '../games/divina-comedia/build.mjs'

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
    assert.equal(u.count.value, frozen ? 0 : 1)
    w.update(11.25, undefined, [{ x: 3, z: 7, strength: 1 }])
    assert.equal(u.count.value, frozen ? 0 : 2)
    if (!frozen) assert.deepEqual(u.impulses.value[0].toArray(), [1, 2, 0.25, 0.4])
    w.update(13)
    assert.equal(u.count.value, 0)
    w.update(14, null, Array(20).fill({ x: 0, z: 0, strength: 1 }))
    assert.equal(u.count.value, frozen ? 0 : 16)
    w.update(0)
    assert.equal(u.count.value, 0)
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
  for (const file of [
    'core',
    'runtime',
    'contacts',
    'awareness',
    'stream',
    'resolution',
    'acoustics',
    'environment',
  ])
    for (const path of ['three', './physics.js', './index.js']) {
      assert.ok(check({ path, importer: resolve('engine/src/' + file + '.js') }).errors)
    }
  await assert.rejects(import('@travessia/engine/src/physics.js'), {
    code: 'ERR_PACKAGE_PATH_NOT_EXPORTED',
  })
})
for (const id of ['titanic', 'divina-comedia']) {
  test(id + ' usa o pacote local, a mesma água e somente os próprios assets', async () => {
    const dir = 'games/' + id
    const manifest = JSON.parse(readFileSync(dir + '/package.json'))
    assert.equal(manifest.dependencies['@travessia/engine'], '^1.9.0')
    const { metafile } = await build({
      entryPoints: [dir + '/src/main.js'],
      bundle: true,
      metafile: true,
      write: false,
      minify:true,
      define:{__TEST__:'false',__RESEARCH_PREVIEW__:'false',__MOTOR_TRAINING_PREVIEW__:'false'},
      loader: { '.gz': 'binary', '.mp3': 'dataurl', '.webp': 'dataurl' },
      external: ['voz-local'],
      plugins: [
        // Ordinary PBR inline worker; far terrain worker is excluded from release.
        ...(id === 'divina-comedia' ? [await voxelFarEmbedding(async (entry,options) => {
          const result=await build({entryPoints:[entry],...options,bundle:true,write:false,minify:true,plugins:[boundaries(id)]})
          return result.outputFiles[0].text
        }, embedsVoxelFarWorker([])),await pbrEmbedding(async (entry,options)=>{
          const result=await build({entryPoints:[entry],...options,bundle:true,write:false,minify:true,plugins:[boundaries(id)]})
          assert.ok(result.outputFiles[0].text.length>0);return result.outputFiles[0].text
        })] : []),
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
    if (id === 'divina-comedia') {
      const retained=assertResearchReleaseFence(metafile)
      assert.ok(!retained.has('voxel-far-embedded:worker'))
      assert.ok(!inputs.includes('engine/src/voxel-far.worker.js'))
      assert.ok(retained.has('games/divina-comedia/src/campaign-heightfield-visit.js'))
      assert.ok(retained.has('engine/src/heightfield-impact.js'))
      assert.ok(inputs.includes('pbr-embedded:worker'))
      assert.ok(!inputs.includes('engine/src/pbr.worker.js'))
    }
    for (const part of [
      'post',
      'stream',
      'resolution',
      'environment',
      'acoustics',
      'surface',
      'climate',
      'weather',
      'runtime',
      'core',
      'look',
      'water',
      'physics',
      'contacts',
      'awareness',
      'sky',
      'waves',
      'humans',
      'locomotion',
      'upper-body',
      'pose-layer',
      'reflection',
      'ripples',
    ])
      assert.ok(inputs.includes('engine/src/' + part + '.js'))
    for(const file of ['humano-f.gz','humano-m.gz','rostos.webp'])
      assert.ok(!inputs.includes('engine/assets/'+file))
    for(const module of ['body-factory','body-cast','procedural-human'])
      assert.ok(inputs.includes('engine/src/'+module+'.js'))
    for (const file of [
      ...(id === 'titanic' ? [] : ['mocap.gz']),
      id === 'titanic' ? 'water-motion.gz' : 'movimentos.gz',
    ])
      assert.ok(inputs.includes('engine/assets/' + file))
    assert.ok(!inputs.some((p) => p.startsWith('games/') && !p.startsWith(dir + '/')))
  })
}

test('Flutuação amortecida converge sem depender da taxa de desenho', () => {
  const sea = waves([[0.25, 0.3, 0, 0.9]], 0.2),
    body = { x: 2, z: 0, yaw: 1 }
  const expected = sea.float(body, 0, 4, 2)
  const result = (hz) => {
    const pose = { height: 0, pitch: 0, roll: 0 }
    for (let i = 0; i < 2 * hz; i++) buoyancy(pose, sea, body, i / hz, 1 / hz, 4, 2)
    return pose
  }
  for (const k of ['height', 'pitch', 'roll']) {
    assert.ok(Math.abs(result(30)[k] - expected[k]) < 0.0001)
    assert.ok(Math.abs(result(30)[k] - result(120)[k]) < 1e-10)
  }
  const loaded = { height: 0, pitch: 0, roll: 0 }
  for (let i = 0; i < 240; i++) buoyancy(loaded, sea, body, i / 60, 1 / 60, 4, 2, 7, 0.12)
  assert.ok(Math.abs(loaded.height - expected.height + 0.12) < 1e-5)
  assert.throws(() => waves([], 0.9))
})
test('Peças instanciadas usam coordenadas locais do casco', () => {
  const parent = new T.Group(),
    boat = new T.Group(),
    geo = hullGeometry(5, 1, 0.2, 1),
    mat = new T.MeshBasicMaterial()
  parent.add(boat)
  parent.rotation.y = 1
  boat.position.set(3, 2, 1)
  for (const x of [-2, 2]) {
    const obj = new T.Mesh(geo, mat)
    obj.position.x = x
    boat.add(obj)
  }
  instance(boat)
  const m = new T.Matrix4()
  boat.children[0].getMatrixAt(1, m)
  assert.ok(new T.Vector3().setFromMatrixPosition(m).distanceTo(new T.Vector3(2, 0, 0)) < 1e-6)
})

test('Créditos compartilhados incluem a origem dos corpos e as alterações da malha facial', () => {
  assert.match(humanCredits, /Copyright The MediaPipe Authors/)
  assert.match(humanCredits, /novos mapas UV/)
  assert.match(humanCredits, /Quaternius/)
})
