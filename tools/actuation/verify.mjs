import {writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {strict as assert} from 'node:assert'
import R from '@dimforge/rapier3d-compat'
import {bench,stats,cases} from './bench.mjs'
await R.init()
mkdirSync('dist/actuation',{recursive:true})
const report=[],trace={}
for(const shape of ['hinge','ball'])for(const scale of [.5,1,2])for(const trial of cases){
  if(trial==='mixed'&&shape==='hinge')continue
  const modes=trial==='release'?['current','free','brake']:trial==='contact'?['current','active','brake','work']:['current','brake']
  for(const mode of modes){
    const frames=bench(shape,mode,trial,scale)
    const key=[shape,scale,trial,mode].join('/')
    trace[key]=frames
    const s=stats(frames),first=frames.find(f=>f.normal>0)
    const contact=trial==='contact'
    report.push({shape,scale,trial,mode,...s,impact:first?.t??null,
      arrivalRate:first?frames[first.t-1].rate[0]:null,request0:frames[0].command[0],
      releaseRate:frames[0].rate[0]})
    if(!contact)assert.ok(s.drift<.00002,key)
    if(trial==='pulse'||trial==='inverted'){
      assert.ok(s.initial*(trial==='inverted'?-1:1)>0,key)
      assert.ok(Math.abs(s.end-(trial==='inverted'?-.15:.15))<.002,key)
      assert.ok(s.t90<15,key)
    }
    if(trial==='mixed'){
      for(const [i,target] of [.15,.61,-.53].entries()){
        assert.ok(frames[0].actual[i]*target>0,key)
        assert.ok(Math.abs(frames.at(-1).angle[i]-target)<.002,key)
        assert.ok(frames.every(f=>Math.abs(f.angle[i])<=[1.56,.72,.78][i]+1e-4),key)
      }
    }
    if(trial==='release'){
      const rate=frames[0].rate[0]
      assert.ok(mode==='current'?Math.abs(rate)<.001:Math.abs(rate-5)<.0001,key)
      if(mode==='brake')assert.ok(Math.abs(frames[9].rate[0]-trace[shape+'/'+scale+'/release/free'][9].rate[0])<.0001,key)
    }
    if(trial==='damping'){
      for(let i=1;i<frames.length;i++)assert.ok(frames[i].energy<=frames[i-1].energy+1e-7,key)
      assert.ok(s.lastK<1e-8,key)
    }
    if(trial==='stop')assert.ok(s.peak<1.57&&s.peak>=1.55,key)
    if(contact)assert.ok(first&&s.normal>0,key)
    if(mode==='brake'&&(contact||trial==='pulse')){
      const base=stats(trace[shape+'/'+scale+'/'+trial+'/current'])
      assert.ok(s.energy<base.energy,key)
      if(contact)assert.ok(s.depth<base.depth,key)
    }
  }
}
writeFileSync('dist/actuation/pairs.json',JSON.stringify(report,null,2))
writeFileSync('dist/actuation/axes.json.gz',gzipSync(JSON.stringify(trace)))
console.log(report.length,'paired-body trials. Contact latency and gap require separate review.')
