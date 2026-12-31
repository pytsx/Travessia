// Fail closed on mismatched cameras, environment, cadence or backend.
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const root=process.argv[2]??'temp/revision'
const read=name=>JSON.parse(readFileSync(join(root,name+'.json')))
const motion=read('motion')
const paths=['reference','shale','tuff']
const [base,...candidates]=paths.map(path=>read(path+'/proof'))
function match(a,b){
 for(const key of ['backend','limits','seed','quality','weather','player','o','revision'])
  assert.deepEqual(a.meta[key],b.meta[key],key)
 const select=p=>p.rows.map(({index,label,camera,width,height,hour,rain,sun,wet})=>({index,label,camera,width,height,hour,rain,sun,wet}))
 assert.deepEqual(select(a),select(b))
}
const round=n=>Number(n.toFixed(3))
const mean=values=>round(values.reduce((a,b)=>a+b,0)/values.length)
function stats(input){
 const times=[...input].sort((a,b)=>a-b)
 assert.ok(times.length&&times.every(n=>Number.isFinite(n)&&n>=0))
 const p=q=>round(times[Math.ceil(q*times.length)-1])
 return {n:times.length,mean:mean(times),p50:p(.5),p95:p(.95),p99:p(.99),max:p(1)}
}
function frames(rows){
 const ms=stats(rows.map(r=>r.ms))
 return {ms,fps:round(1000/ms.mean),calls:mean(rows.map(r=>r.calls)),
   triangles:mean(rows.map(r=>r.triangles)),textures:Math.max(...rows.map(r=>r.textures)),
   geometries:Math.max(...rows.map(r=>r.geometries))}
}
function stage(rows,kind){
 // Outermost renderer entries only. Avoid counting nested renderer work twice.
 const groups=rows.map(r=>r.passes.filter(p=>p.depth===0&&p.kind===kind)).filter(l=>l.length)
 const sum=key=>groups.map(a=>a.reduce((s,p)=>s+p[key],0))
 return groups.length?{frames:groups.length,submit:stats(sum('submitMs')),
  calls:mean(sum('calls')),triangles:mean(sum('triangles'))}:null
}
const summary={backend:base.meta.backend,seed:base.meta.seed,revision:base.meta.revision,expeditions:{}}
for(const sample of [base,...candidates]){
 match(base,sample)
 const {meta,rows,programs,type,errors}=sample
 assert.deepEqual(errors,[])
 assert.equal(meta.quality,2)
 assert.ok(rows.every(r=>r.width===800&&r.height===500))
 const stone=programs.filter(p=>p.names.includes('stoneMap'))
 assert.equal(!!stone.length,type!=='reference')
 assert.ok(stone.every(p=>p.slots<=16&&p.samplers<=16))
 const run=rows.filter(r=>r.label==='run')
 assert.ok(run.length>=10)
 const metrics=motion.runs.find(r=>r.type===type)
 const bakes=motion.bakes.filter(b=>b.type===type)
 const peak=run.reduce((a,b)=>a.ms>b.ms?a:b)
 const stages={}
 for(const kind of ['world','shadow','reflection','post']){
  stages[kind]={run:stage(run,kind),inspection:stage(rows.filter(r=>r.label==='inspect'),kind)}
 }
 summary.expeditions[type]={...frames(run),stages,loadMs:round(sample.loadMs),
  peakIndex:peak.index,peakDistance:round(peak.distance),
  heapPeak:Math.max(...run.map(r=>r.heap)),resources:meta.stats,
  stoneSamplers:stone[0]?.samplers,stoneSlots:stone[0]?.slots,
  centerRay:metrics.centerRay.map(round),simulation:stats(metrics.rows.map(r=>r.ms)),
  finalRadius:round(metrics.rows.at(-1).range),speed:round(Math.max(...metrics.rows.map(r=>r.speed))),
  cookMs:round(metrics.motionMs),...(bakes.length?{cold:round(bakes[0].ms),warm:stats(bakes.slice(1).map(b=>b.ms))}:{})}
}
const veredas=read('veredas/proof')
summary.veredas=veredas.map(row=>frames(row.rows.slice(1)))
summary.studio=frames(read('studio/time').slice(1))
writeFileSync(join(root,'audit.json'),JSON.stringify(summary,null,2))
console.log('Matched',summary.seed,summary.backend)
for(const [id,d] of Object.entries(summary.expeditions))console.log(id,d.ms,d.fps,d.calls,d.triangles)
