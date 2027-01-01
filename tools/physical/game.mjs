// Replay the same table as R5/R6 via the official pilot. Substitute only
// the explicit activeControl flag at Game creation before Cast is bound.
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const outfile=resolve(process.env.OUT??'dist/physical/game','game.mjs')
process.env.OUT??='dist/physical/game'
process.env.PILOT='1'
const host={
  name:'physical-ab',
  setup(build){
    build.onLoad({filter:/field-r5\.mjs$/},({path})=>{
      let source=readFileSync(path,'utf8')
      // Preserve the original nine visits. Extra campaign inputs are
      // opt-in, with identical approach and shot across the new seeds.
      const extras=[['campaign',234903],...[410267,518843,632149,785071].map(seed=>['field-'+seed,seed])]
        .filter(([name])=>process.argv.includes(name))
      if(extras.length){
        const table='const visits=['
        if(!source.includes(table))throw Error('Changed visit table')
        const witness='const r=g.dizimoPilot.receipts.find(r=>r.id===a.id)'
        if(!source.includes(witness))throw Error('Changed Dízimo observer')
        const inputs=extras.map(([name,seed])=>JSON.stringify([name,seed,5.65,0,21])).join(',')
        source=source.replace(table,table+inputs+',')
          .replace(witness,witness+`
            if(r?.phase==='controlled'||(r?.returns&&!rows.at(-1)?.returns)){
              const bone=cast.pool.get(a).run.articulated.rig.bones.pelvis
              r.pelvis={
                at:bone.getWorldPosition(bone.position.clone()).toArray(),
                q:bone.getWorldQuaternion(bone.quaternion.clone()).toArray()
              }
            }`)
      }
      const mark='g.researchRuntime=runtime'
      if(!source.includes(mark))throw Error('Changed field harness')
      return {contents:source.replace(mark,mark+';g.activeControl='+String(process.env.ACTIVE==='1'))}
    })
  }
}
await build({entryPoints:['tools/motor/field-r5.mjs'],bundle:true,platform:'node',format:'esm',
  define:{__TEST__:'true'},plugins:[actorMeshes,host],loader:{'.webp':'empty','.gz':'binary'},outfile})
await import(pathToFileURL(outfile))
