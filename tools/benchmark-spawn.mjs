import './test-physics.mjs'
// Run against either revision. Isolate CPU first visibility, excluding GPU and scene loading.
import { actorMeshes } from './optimize-actors.mjs'
import { build } from 'esbuild'
import { writeFile, unlink } from 'node:fs/promises'
const output = new URL('./.spawn-' + process.pid + '.mjs', import.meta.url)
try {
  const bundle = await build({
    stdin: {
      resolveDir: 'games/divina-comedia/src',
      contents: `
      import { Game } from './jogo.js'
      import { Cast } from './elenco.js'
      import { Art } from './arte.js'
      import { actors } from './corpo.js'
      import { fresh } from './memoria.js'
      import * as T from '@travessia/engine/three'
      const g = new Game({...fresh('Teste'), chapter:1, seeds:{1:42}})
      const tiles = Array.from({length:7},()=>new T.Texture())
      const actorsData = await actors()
      const cam = new T.PerspectiveCamera(75,1,.1,100)
      cam.position.set(0,1,6)
      cam.updateMatrixWorld()
      for(const kind of ['guarda','arauto']) {
        const times=[]
        for(let i=0;i<35;i++){
          const art=new Art({tiles,actors:actorsData,armor:tiles,light:tiles[0],cast:tiles})
          const cast=new Cast(new T.Scene(),art,g)
          for(const task of cast.preparation?.() ?? [])task()
          cast.frustum.setFromProjectionMatrix(cast.vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
          const m=g.enemy(kind,0,0,100)
          const start=performance.now()
          cast.visible(m,1,cam,-1,0)
          const elapsed=performance.now()-start
          if(!cast.slots.some(slot=>slot.actor===m && slot.group.parent)) throw Error('Invisible')
          if(i>=5)times.push(elapsed)
        }
        times.sort((a,b)=>a-b)
        console.log({kind,medianMs:(times[14]+times[15])/2,p95Ms:times[28]})
      }`,
    },
    loader: { '.gz': 'binary', '.webp': 'dataurl', '.mp3': 'dataurl' },
    plugins: [actorMeshes],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
  })
  await writeFile(output, bundle.outputFiles[0].contents)
  await import(output.href)
} finally {
  await unlink(output).catch(() => {})
}
