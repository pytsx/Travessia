// Replay actual campaign poses outside WebGL. Isolate the cost of selecting
// and compacting the three terrain grids. No light split, GL uploads or draw.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { Mesh, PerspectiveCamera } from '@travessia/engine/three'
import { finishSteps } from '@travessia/engine'
import { sectors, terrainHorizon, terrainSurfaceSteps } from '@travessia/engine/graphics'
import { riverContinuationLand } from '@travessia/engine/river-continuation'
import { extent, relief, resolution as n } from '../games/divina-comedia/src/relevo.js'
import { continuationFor } from '../games/divina-comedia/src/paisagem.js'

const dir = process.argv[2]
const maskAt = () => {}
const rounds = 24

function selection(field, enabled) {
  const geo = finishSteps(terrainSurfaceSteps({field, extent, maskAt}))
  const surface = new Mesh(geo)
  const horizon = enabled && terrainHorizon(surface, n)
  const cull = sectors(surface, n, n, 4, 4, false, .06)
  const profile = continuationFor({i:field.i, field})
  const strips = riverContinuationLand(geo, profile, maskAt)
  const extra = strips.map(g => sectors(new Mesh(g), profile.recipe.columns, n, 6, 12))
  return camera => {
    const hidden = horizon && horizon(camera)
    cull(camera, null, hidden || null)
    let count = geo.drawRange.count
    for (let i = 0; i < extra.length; i++) {
      extra[i](camera, null, hidden || null)
      count += strips[i].drawRange.count
    }
    return count/3
  }
}
function pose({camera: m}) {
  const c = new PerspectiveCamera()
  c.matrixWorld.fromArray(m)
  c.matrixWorldInverse.copy(c.matrixWorld).invert()
  c.projectionMatrix.fromArray(m,16)
  c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
  const p = c.projectionMatrix.elements
  c.near = p[14]/(p[10]-1)
  return c
}
function stats(values) {
  values.sort((a,b)=>a-b)
  return [.5,.95,.99].map(q=>values[Math.ceil(q*values.length)-1])
}
const results = {}
for (const file of readdirSync(dir).filter(f=>/^(selva|jardim)-.+\.json$/.test(f)).sort()) {
  const {meta,rows} = JSON.parse(readFileSync(join(dir,file)))
  const field = relief(file.startsWith('selva') ? 0 : 5,meta.seed)
  const run = [selection(field,false), selection(field,true)]
  const cameras = rows[0].map(pose)
  const timings = [[],[]], triangles = run.map(f=>cameras.map(f))
  for (let i = 0; i < cameras.length; i++) assert.ok(triangles[0][i] >= triangles[1][i])
  for (let k = -6; k < rounds; k++) for (const side of (k%2 ? [0,1] : [1,0])) {
    const select = run[side]
    for (let i = 0; i < cameras.length; i++) {
      const start = performance.now()
      const count = select(cameras[i])
      const elapsed = performance.now()-start
      assert.equal(count,triangles[side][i])
      if (k >= 0) timings[side].push(elapsed)
    }
  }
  results[file] = {samples:timings[0].length, cpuMs:timings.map(stats),
    triangles:triangles.map(list=>list.reduce((sum,x)=>sum+x,0)/list.length)}
}
console.log(JSON.stringify(results,null,2))
