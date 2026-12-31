// CPU-only. Never infer GPU throughput from this benchmark.
import {readFile,writeFile} from 'node:fs/promises'
import {makeWorld} from '../world.js'
import {livingEnvironment,regionalOrigin} from '@travessia/engine/living-environment'
import {worldClimate} from '@travessia/engine'
import {landscape,riverSurfaceAt} from '../../games/veredas/src/land.js'
import {relief} from '../../games/divina-comedia/src/relevo.js'
import assert from 'node:assert/strict'
const out='dist/ecology/'
const project=JSON.parse(await readFile(out+'Vale-das-Aguas.json','utf8'))
const mark=(n,run)=>{
 const values=[]
 for(let i=0;i<n;i++){
  const t=performance.now();run();values.push(performance.now()-t)
 }
 const sorted=values.slice().sort((a,b)=>a-b)
 const q=n=>+sorted[Math.ceil(n*sorted.length)-1].toFixed(4)
 return {p50:q(.5),p95:q(.95),p99:q(.99),samples:n}
}
const report={node:process.version,unit:'ms',seed:project.ecology.seed}
const t=performance.now(),scene=makeWorld(project),env=scene.field.ecology
report.first=performance.now()-t
report.instances=Object.fromEntries([...new Set(env.points.map(o=>o.kind))].map(k=>[k,env.points.filter(o=>o.kind===k).length]))
report.chunks=env.chunks.size
report.cells=env.map.n**2
report.fieldBytes=Object.values(env.map.fields).reduce((s,x)=>s+x.byteLength,0)
report.budget=env.budget
report.terrainVertices=scene.field.heights.length
report.corridors=env.river.courses.map(c=>({length:c.path.length,head:c.path[0],mouth:c.path.at(-1)}))
report.worldBytes=JSON.stringify(project).length
const snap=env.checkpoint()
report.saveBytes=JSON.stringify(snap).length
assert.deepEqual(makeWorld(project,snap).field.ecology.checkpoint(),snap)
report.generation=mark(25,()=>makeWorld(project))
report.restore=mark(25,()=>makeWorld(project,snap))
report.save=mark(40,()=>env.checkpoint())
report.visit=mark(500,()=>env.visit(0,7,20,()=>{}))
report.stamps=project.ecology.history.map((period,i)=>{
 const {field:{ecology:e}}=makeWorld({...project,ecology:{...project.ecology,history:project.ecology.history.slice(0,i+1)}})
 return {day:e.day,regime:period.regime,...Object.fromEntries(['moisture','cover','moss','sediment'].map(k=>[k,e.map.fields[k].reduce((a,b)=>a+b,0)/report.cells]))}
})
const control=structuredClone(project);control.ecology.strokes=[]
report.control=mark(25,()=>makeWorld(control))
report.slot=mark(600,()=>{
 for(let i=0;i<120;i++)env.step(scene.climate.sampleAt)
})
// Identical strokes over two actual game sources; native water is already present.
const d={...project.ecology,strokes:project.ecology.strokes.filter(s=>s.kind!=='river')}
const selva=relief(0,d.seed),land=landscape(d.seed,'regional-v1')
const sky=worldClimate(selva.spec,{spatial:{seed:d.seed,cell:26,frontProfile:'air-mass-v2'}})
const local=regionalOrigin(d)
const fields={
 selva:{field:selva,climatology:{sampleAt(x,z,out){local.sampleAt(x,z,out);out.humidity=sky.field.habitatHumidity(x,z);return out}}},
 veredas:{climatology:land.climatology,field:{height:land.heightAt,surfaceMaterialAt:(x,z)=>land.materials[land.materialAt(x,z)],
  submerged:({x,z})=>Math.max(0,(riverSurfaceAt(land,x,z)??-Infinity)-land.heightAt(x,z))}},
}
for(const [name,s] of Object.entries(fields)){
 const before=selva.heights.slice()
 const e=livingEnvironment({recipe:d,extent:32,readOnlyBed:true,...s})
 assert.deepEqual(selva.heights,before)
 assert.ok(e.points.every(o=>o.y===s.field.height(o.x,o.z)))
 report[name]={points:e.points.length,trees:e.points.filter(o=>o.layer===0).length,day:e.day}
}
await writeFile(out+'cpu.json',JSON.stringify(report,null,2))
console.log(JSON.stringify(report))
