import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

test('Sete guardas, reentrada e arautos usam recursos preparados', async () => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: 'games/divina-comedia/src',
      contents: `
      import { Cast } from './elenco.js'
      import { Game } from './jogo.js'
      import { Art } from './arte.js'
      import { fresh } from './memoria.js'
      import { actors } from './corpo.js'
      import * as T from '@travessia/engine/three'
      export async function check() {
        const g = new Game({...fresh('Teste'), chapter: 1, seeds:{1:42}})
        const tiles = Array.from({length:7}, () => new T.Texture())
        const art = new Art({tiles, actors:await actors(), armor:tiles, light:tiles[0], cast:tiles})
        const cast = new Cast(new T.Scene(), art, g)
        for (const job of cast.preparation()) job()
        const cam = new T.PerspectiveCamera(75,1,.1,100)
        cam.position.set(0,1,6)
        cam.updateMatrixWorld()
        cast.create = () => {throw Error('Construção durante o desenho')}
        for(const kind of ['guarda','arauto','guarda']){
          g.mobs = Array.from({length:7}, (_,i)=>g.enemy(kind,0,0,i))
          cast.draw(1,cam,true,-1,0)
          const active = cast.slots.filter(s=>s.actor?.kind===kind && s.group.parent)
          if(active.length!==7) return false
          const bodies = active.map(s=>s.group.getObjectByProperty('isSkinnedMesh',true))
          if(new Set(bodies.map(o=>o.geometry)).size!==1 ||
             new Set(bodies.map(o=>o.skeleton)).size!==7) return false
        }
        return true
      }`,
    },
    loader: { '.gz': 'binary', '.webp': 'dataurl', '.mp3': 'dataurl' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
  })
  const result = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  )
  assert.equal(await result.check(), true)
})
