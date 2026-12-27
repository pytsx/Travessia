import {Session} from 'node:inspector/promises'
import {mkdir,writeFile} from 'node:fs/promises'
import {cpus} from 'node:os'
import {Color} from 'three'
import {actor,humans,data} from '../tests/body-rig.mjs'
import {characterWorld} from '../engine/src/character-controller.js'
import {bindHumanoidBody} from '../engine/src/articulation/controller.js'
import {createBodyActions,bodyClips} from '../engine/src/body-actions.js'
import {compileBodyRecipe} from '../engine/src/body-catalog.js'
import {examples} from '../studio/body-preview.js'
import {measure} from '../tests/natural-metrics.mjs'
import {falling} from '../tests/fall-metrics.mjs'

const dir='dist/motion'
await mkdir(dir,{recursive:true})
async function profile(style,support){
  const {rig,clips}=actor()
  humans.fittedOutfit(rig,data.man,{coat:new Color(),trousers:new Color(),skin:new Color(),shoes:new Color()})
  const field={step:1,resolution:16,height:()=>0}
  const world=characterWorld(field,{splitSupport:true})
  world.sync([])
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:field.height})
  const use=createBodyActions(rig,clips,motion)
  const score=compileBodyRecipe({style,version:'1.0.0',steps:examples.social.steps})
  const physical=support?bindHumanoidBody(rig,world.surfaces):null
  const body={x:0,z:0,y:0,grounded:true,yaw:Math.PI,moving:0}
  let elapsed=0
  const paint=()=>{use(1/60,body,score,elapsed)}
  const sample=i=>{
    elapsed=(i%321)/60
    if(physical)physical.sample(paint)
    else paint()
  }
  for(let i=0;i<642;i++)sample(i)
  const ticks=321*6,ms=new Float64Array(ticks)
  global.gc?.()
  const before=process.memoryUsage()
  for(let i=0;i<ticks;i++){
    const start=performance.now()
    sample(i)
    ms[i]=performance.now()-start
  }
  const after=process.memoryUsage()
  ms.sort()
  const session=new Session()
  session.connect()
  const samplingInterval=4096
  await session.post('HeapProfiler.startSampling',{samplingInterval,
    includeObjectsCollectedByMajorGC:true,includeObjectsCollectedByMinorGC:true})
  for(let i=0;i<642;i++)sample(i)
  const {profile}=await session.post('HeapProfiler.stopSampling')
  session.disconnect()
  physical?.dispose()
  world.dispose()
  return {style:style??'classic',support,ticks,p50:ms[ticks/2],p95:ms[Math.floor(.95*ticks)],
    heapDelta:after.heapUsed-before.heapUsed,rssDelta:after.rss-before.rss,samplingInterval,
    estimatedBytesPerTick:profile.samples.reduce((n,s)=>n+s.size,0)/642}
}
const report={os:process.platform,node:process.version,cpu:cpus()[0].model,profiles:[],social:[],fall:[]}
for(const support of [false,true])for(const style of [undefined,'observed']){
  const result=await profile(style,support)
  console.log(result)
  report.profiles.push(result)
}
const encode=value=>JSON.stringify(value,(k,v)=>typeof v==='number'?+v.toFixed(6):v,2)+'\n'
for(const model of ['man','woman']){
  for(const side of ['r','l'])for(const [style,intensity] of [[false,1],[true,.55],[true,1]]){
    report.social.push(measure(model,side,intensity,style))
  }
  for(const [sign,style] of [[1,false],[1,true],[-1,true]]){
    const {frames,...result}=falling(model,sign,style)
    const max=frames.reduce((a,b)=>a.depth>b.depth?a:b)
    result.deepest=[max.i,max.deep]
    result.maxSelfContacts=Math.max(...frames.map(f=>f.self))
    report.fall.push(result)
    await writeFile(dir+'/'+[model,sign,style?'b':'a'].join('_')+'.json',encode(frames))
  }
}
await writeFile(dir+'/metrics.json',encode(report))
