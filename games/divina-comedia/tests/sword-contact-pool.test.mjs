import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

test('actual free-mode chapter 6 cast rejects unreserved actor and reuses the existing contact target',async()=>{
  const {outputFiles}=await build({
    stdin:{resolveDir:'games/divina-comedia/src',contents:`
      import {Cast} from './elenco.js'
      import {Game} from './jogo.js'
      import {Art} from './arte.js'
      import {fresh} from './memoria.js'
      import {actors} from './corpo.js'
      import {prepareContactArena} from '../tests/sword-contact-browser.mjs'
      import * as T from '@travessia/engine/three'
      export async function check(){
        const g=new Game({...fresh('Teste',true),chapter:6,seeds:{6:2526027686}})
        g.mode='play'
        const roster=g.mobs.slice(),original=roster.find(a=>a.kind==='arauto')
        const tiles=Array.from({length:7},()=>new T.Texture())
        const art=new Art({tiles,actors:await actors(),armor:tiles,light:tiles[0],cast:tiles})
        const cast=new Cast(new T.Scene(),art,g)
        for(const job of cast.preparation())job()
        cast.create=()=>{throw Error('unexpected dynamic rig construction')}
        const cam=new T.PerspectiveCamera(75,1,.1,100)
        cam.position.set(0,g.field.height(0,43)+1.6,44)
        cam.lookAt(0,g.field.height(0,41)+1,41);cam.updateMatrixWorld()
        g.mobs=[g.enemy('guarda',0,41,9000)]
        let oldError
        try{cast.draw(1,cam,true,-1,0)}catch(e){oldError=e.message}
        g.mobs=roster
        globalThis.lab={game:g}
        try{
          const hits=[]
          await g.prepareMotion()
          for(const [outside,wall] of [[false,false],[true,false],[true,true]]){
            const id=prepareContactArena({walled:wall})
            cast.draw(2+g.time,cam,outside,-1,0)
            const slot=cast.slots.find(s=>s.actor===original)
            if(!slot?.group.parent||id!==original.id||g.mobs[0]!==original)throw Error('lost reserved actor')
            const events=[],start=g.time
            g.onCombatEffect=e=>{if(e.action==='sword'&&e.target===original)events.push(Math.round((e.time-start)*1000))}
            g.action('primary')
            const immediate=original.hp
            for(let i=0;i<24;i++){g.tick(1/60);cast.draw(2+g.time,cam,outside,-1,0)}
            hits.push({wall,immediate,hp:original.hp,events})
          }
          return {oldError,kind:original.kind,retained:g.friends.length===cast.friends.length,hits}
        }finally{delete globalThis.lab;g.disposeMotion()}
      }`},
    loader:{'.gz':'binary','.webp':'dataurl','.mp3':'dataurl'},
    bundle:true,write:false,platform:'node',format:'esm',
  })
  const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
  assert.deepEqual(await mod.check(),{oldError:'Unreserved actor: guarda',kind:'arauto',retained:true,hits:[
    {wall:false,immediate:500,hp:466,events:[200]},
    {wall:false,immediate:500,hp:466,events:[200]},
    {wall:true,immediate:500,hp:500,events:[]}
  ]})
})
