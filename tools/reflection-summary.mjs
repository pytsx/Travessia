// A missing/disjoint query is never a zero-time capture. Report amortized
// costs only for runs with a complete set of issued capture queries.
import {readFileSync, writeFileSync, readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'

const dir=resolve(process.argv[2]??'dist/reflections')
const sum=a=>a.reduce((x,y)=>x+y,0)
const round=n=>Math.round(n*10000)/10000
function distribution(values,timing=true){
  const a=values.filter(Number.isFinite).sort((a,b)=>a-b)
  const at=p=>a.length?round(a[Math.ceil(p*a.length)-1]):null
  return {n:a.length,p50:at(.5),p95:at(.95),p99:at(.99),total:a.length?round(sum(a)):null,
    ...(timing?{above16_67:a.length?a.filter(ms=>ms>16.67).length:null,
    above33_33:a.length?a.filter(ms=>ms>33.33).length:null}:{})}
}
function summarize(rows){
  const passes={}
  for(const stage of new Set(rows.flatMap(f=>Object.keys(f.passes)))){
    const samples=rows.map(f=>f.passes[stage]).filter(Boolean)
    const issued=samples.filter(p=>!p.skipped&&p.draws.length)
    const draws=issued.flatMap(p=>p.draws)
    const gpu=distribution(issued.map(s=>s.gpu)), cpu=distribution(issued.map(s=>s.cpu))
    passes[stage]={issued:issued.length,cpu,gpu,submitAll:distribution(samples.map(s=>s.cpu)),
      gpuMsPerFrame:gpu.n&&gpu.n===issued.length ? round(gpu.total/rows.length) : null,
      draws:sum(draws.map(d=>d.calls)),triangles:sum(draws.map(d=>d.triangles)),
      pixels:sum(draws.map(d=>d.area??d.w*d.h))}
  }
  // The split scopes are nested in lighting or HDR, not additional passes.
  // Combine only disjoint times belonging to the same frame.
  const parts={}
  const complete=(draws,field)=>draws.length&&draws.every(d=>Number.isFinite(d[field]))
    ? sum(draws.map(d=>d[field])) : null
  if(rows[0].passes.lighting?.split) {
    for(const part of ['static','seed','moving','shadows','volume','meter','bloom']){
      const samples=rows.map(f=>Object.values(f.passes).flatMap(s=>s.draws).filter(d=>
        part==='shadows'?['static','seed','moving'].includes(d.part):d.part===part))
      const issued=samples.filter(a=>a.length)
      const draws=issued.flat()
      const cpu=distribution(issued.map(a=>complete(a,'cpu')))
      const gpu=distribution(issued.map(a=>complete(a,'gpu')))
      parts[part]={issued:issued.length,cpu,gpu,draws:sum(draws.map(d=>d.calls)),
        triangles:sum(draws.map(d=>d.triangles)),pixels:sum(draws.map(d=>d.area)),
        cpuMsPerFrame:cpu.n&&cpu.n===issued.length?round(cpu.total/rows.length):null,
        gpuMsPerFrame:gpu.n&&gpu.n===issued.length?round(gpu.total/rows.length):null}
    }
    for(const stage of ['lighting','hdrMeterBloom'])
      if (passes[stage]) passes[stage].preparation=distribution(rows.map(f=>f.passes[stage]?.prepare))
  }
  const timerCovered=distribution(rows.map(f=>complete(Object.values(f.passes)
    .filter(p=>!p.skipped&&p.draws.length),'gpu')))
  const memory={}
  for(const metric of Object.keys(rows[0].memory)){
    const values=rows.map(f=>f.memory[metric])
    memory[metric]=[Math.min(...values),Math.max(...values)]
  }
  return {frame:distribution(rows.map(f=>f.ms)),submit:distribution(rows.map(f=>f.submit)),
    draws:sum(rows.map(f=>f.calls)),triangles:sum(rows.map(f=>f.triangles)),memory,passes,parts,timerCovered}
}
function compare(rows){
  const [a,b]=rows.map(summarize)
  const reduction=(x,y)=>x>0&&Number.isFinite(y)?round(100*(1-y/x)):null
  const r=a.passes.reflection,s=b.passes.reflection
  return {a,b,reductionPercent:{
    worldTriangles:reduction(a.passes.world.triangles,b.passes.world.triangles),
    worldTimer:reduction(a.passes.world.gpuMsPerFrame,b.passes.world.gpuMsPerFrame),
    frameP95:reduction(a.frame.p95,b.frame.p95),captures:reduction(r.issued,s.issued),
    capturePixels:reduction(r.pixels,s.pixels),captureDraws:reduction(r.draws,s.draws),
    captureTriangles:reduction(r.triangles,s.triangles),captureTimerPerFrame:reduction(r.gpuMsPerFrame,s.gpuMsPerFrame),
    issuedCaptureTimerMedian:reduction(r.gpu.p50,s.gpu.p50)}}
}
// Lossless decoded RGB, independent of PNG encoding. Quantify temporal
// differences as well as single-frame error. All readback is outside timing.
function imageComparison(key,w,h,count){
  const bytes=w*h*3
  const [a,b]=[0,1].map(i=>execFileSync('ffmpeg',['-v','error','-threads','1','-i',resolve(dir,key+'-'+i+'-%03d.png'),
    '-frames:v',String(count),'-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{maxBuffer:bytes*(count+1)}))
  assert.equal(a.length,bytes*count)
  assert.equal(b.length,a.length)
  const errors=[],temporal=[],lower=[]
  let peak=0,maxMAE=-1,worst=0
  for(let i=0;i<a.length;i+=bytes){
    let sum=0,velocity=0,river=0
    for(let j=i;j<i+bytes;j++){
      const diff=a[j]-b[j],abs=Math.abs(diff)
      peak=Math.max(peak,abs)
      sum+=abs
      if(j>=i+bytes/2)river+=abs
      if(i)velocity+=Math.abs(diff-(a[j-bytes]-b[j-bytes]))
    }
    if(sum/bytes>maxMAE){maxMAE=sum/bytes;worst=i/bytes}
    errors.push(sum/bytes)
    lower.push(2*river/bytes)
    if(i)temporal.push(velocity/bytes)
  }
  return {mae:distribution(errors,false),lowerHalfMae:distribution(lower,false),frameDeltaMae:distribution(temporal,false),peak,worst}
}

const scenes={},all=[[],[]]
for(const file of readdirSync(dir).filter(x=>/^(jardim|selva|titanic|studio)-(clear|day|canopy|rain|storm|editor|turn)\.json$/.test(x)).sort()){
  const group=JSON.parse(readFileSync(resolve(dir,file),'utf8')), key=file.slice(0,-5)
  const {rows,meta,targets,block,repeats}=group
  for(const i of [0,1])all[i].push(...rows[i])
  const volume=targets.map(list=>list.some(t=>t.unknownColorAttachments)?null:sum(list.map(t=>t.colorBytes+t.depthNominalBytes+t.separateMultisampleNominalBytes)))
  const image=imageComparison(key,meta.width,meta.height,block*repeats)
  const reasons={}
  for(const frame of rows[1]){
    const reason=frame.plan.reason
    reasons[reason]=(reasons[reason]??0)+1
  }
  const r=scenes[key]={...compare(rows),meta,block,repeats,volume,image,reasons,coverage:distribution(rows[1].map(f=>f.plan.coverage),false)}
  console.log(key,r.a.passes.reflection.issued,r.b.passes.reflection.issued,'timer%',r.reductionPercent.captureTimerPerFrame,
    'frame P95%',r.reductionPercent.frameP95,'MAE',image.mae.p50,'max MAE',image.mae.p99)
}
const total=compare(all)
const medianReduction=distribution(Object.values(scenes).map(x=>x.reductionPercent.captureTimerPerFrame)).p50
writeFileSync(resolve(dir,'summary.json'),JSON.stringify({scenes,total,medianReduction},null,2))
console.log('Median reduction across scenarios',medianReduction,'aggregate',total.reductionPercent)

// Flat table for independent review. Nested rows are constituents, never
// summed again with their parents. Costs per issued draw omit skipped views.
if (total.a.parts.shadows) {
  const csv=[['scenario','side','scope','part','resolutions','frames','issued','calls','triangles','pixels',
    'msN','msP50','msP95','msP99','msPerFrame','timerN','timerP50','timerP95','timerP99','timerPerFrame',
    'above16_67','above33_33','observedTargetBytes']]
  for (const [key,d] of Object.entries(scenes)) {
    const {rows}=JSON.parse(readFileSync(resolve(dir,key+'.json'),'utf8'))
    for (const [i,side] of ['a','b'].entries()) {
      const report=d[side], n=report.frame.n
      const stats=s=>[s.n,s.p50,s.p95,s.p99]
      const emit=(scope,part,res,issued,counts,cpu,timer,amortized)=>{
        csv.push([key,side,scope,part,res,n,issued,...counts,...stats(cpu),
          cpu.n===issued&&issued>0?round(cpu.total/n):null,
          ...stats(timer),amortized,cpu.above16_67,cpu.above33_33,d.volume[i]])
      }
      const coverage=report.timerCovered
      const frame=[report.draws,report.triangles,null]
      emit('frame','sync',d.meta.width+'x'+d.meta.height,n,frame,report.frame,coverage,
        coverage.n===n?round(coverage.total/n):null)
      emit('frame','submission',null,n,frame,report.submit,distribution([]),null)
      for(const map of ['passes','parts'])for(const [key,p] of Object.entries(report[map])){
        const draws=rows[i].flatMap(f=>map==='passes'?f.passes[key]?.draws??[]:
          Object.values(f.passes).flatMap(s=>s.draws).filter(draw=>
            key==='shadows'?['seed','moving','static'].includes(draw.part):draw.part===key))
        const sizes=[...new Set(draws.map(d=>d.w+'x'+d.h))].join('|')
        emit(map,key,sizes,p.issued,[p.draws,p.triangles,p.pixels],p.cpu,p.gpu,p.gpuMsPerFrame)
        if(p.submitAll)emit('submission',key,sizes,p.submitAll.n,[null,null,null],p.submitAll,distribution([]),null)
      }
    }
  }
  writeFileSync(resolve(dir,'medidas.csv'),csv.map(row=>row.join(',')).join('\n')+'\n')
}
