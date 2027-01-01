// Play the ordinary campaign through the paid, unmodified field visits.
// Extend the existing receipt only in this test bundle. No pose writes.
import {build} from 'esbuild'
import {actorMeshes} from '../optimize-actors.mjs'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const env=process.env
env.OUT??='dist/fi-co'
env.PILOT='1'
const outfile=resolve(env.OUT,'game.mjs')
function change(source,needle,value){
  if(source.split(needle).length!==2)throw Error('Expected one witness for '+needle)
  return source.replace(needle,value)
}
const witness={name:'fixed-contacts',setup(b){
  b.onLoad({filter:/field-r5\.mjs$/},({path})=>{
    let s=readFileSync(path,'utf8')
    const table='const visits=['
    const extra=[['campaign',234903],...[410267,518843,632149,785071].map(seed=>['field-'+seed,seed])]
    s=change(s,table,table+extra.map(([name,seed])=>JSON.stringify([name,seed,5.65,0,21])).join(',')+',')
    s=change(s,'let kcc=0',`let kcc=0,probes=0
      globalThis.acts=[]
      const probe=g.character.probeAdoption.bind(g.character)
      g.character.probeAdoption=(b,...args)=>{if(b.kind===a.kind&&b.id===a.id)probes++;return probe(b,...args)}`)
    s=change(s,'kcc=0\n   const movement','kcc=probes=0\n   const movement')
    s=change(s,'rows.push({j,kcc,',`let pelvis
     if(r&&(r.joints||r.returns)){
       const bone=cast.pool.get(a).run.articulated.rig.bones.pelvis
       pelvis={at:bone.getWorldPosition(bone.position.clone()).toArray(),q:bone.getWorldQuaternion(bone.quaternion.clone()).normalize().toArray()}
     }
     rows.push({j,kcc,probes,pelvis,actuation:globalThis.acts.splice(0),water:g.field.depth(a.x,a.z),`)
    s=change(s,'console.log(JSON.stringify(summary))',`delete summary.strict
    delete summary.accepted
    console.log(JSON.stringify(summary))`)
    return {contents:s}
  })
  b.onLoad({filter:/dizimo-pilot\.js$/},({path})=>{
    const s=readFileSync(path,'utf8')
    const key='Object.assign(last,{penetration:model.frame?.penetration,deepest:model.frame?.deepest})'
    return {contents:change(s,key,`Object.assign(last,{penetration:model.frame?.penetration,deepest:model.frame?.deepest,
      comMargin:model.frame?.base?.margin,reactions:model.frame?.reactions,
      supportPatches:model.frame?.loaded?[...model.frame.loaded.values()]:undefined,
      angles:model.frame?.joints?.map(j=>[j.id,j.angle,j.effort]),volumes:model.dynamic&&model.frame?.volumes?.map(p=>[p.id,...p.center.toArray()])})`)}
  })
  // Observe actual native calls, including the initial gameplay impulse.
  // Scope is the test process and its dynamic leases, never the release.
  b.onLoad({filter:/articulation\/dynamics\.js$/},({path})=>{
    let s=readFileSync(path,'utf8')
    const tag='p.collider=world.createCollider(shape,body)'
    s=change(s,tag,tag+`
      for(const name of ['applyImpulse','applyImpulseAtPoint','applyTorqueImpulse','addForce',
        'addForceAtPoint','addTorque','setTranslation','setRotation','setLinvel','setAngvel']){
        const original=body[name].bind(body)
        body[name]=(...args)=>{
          const {x,y,z}=args[0]
          globalThis.acts.push([id,p.s.id,name,Math.hypot(x,y,z)])
          return original(...args)
        }
      }`)
    if(env.NO_ASSIST==='1')s=change(s,"if((!response||state!=='rising') && frame","if(!response && frame")
    return {contents:s}
  })
  if(env.NO_ASSIST==='1'){
    b.onLoad({filter:/articulation\/response\.js$/},({path})=>{
      const s=readFileSync(path,'utf8')
      return {contents:change(s,'if(!active.length)return','return')}
    })
  }
}}
await build({entryPoints:['tools/motor/field-r5.mjs'],bundle:true,platform:'node',format:'esm',
  define:{__TEST__:'true'},plugins:[actorMeshes,witness],loader:{'.webp':'empty','.gz':'binary'},outfile})
await import(pathToFileURL(outfile))
