// Same native owners and procedural meshes. Evaluate the old and new
// growth input on the very same field, separately from rendering and I/O.
import assert from 'node:assert/strict'
import {cpus} from 'node:os'
import {writeFileSync} from 'node:fs'
import {growPoint,solveCrownGrowth,crownSpherePadding} from '@travessia/engine/crown-growth'
import {sampleOak,oakProfiles} from '@travessia/engine/natural-oaks'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareCampaignLink} from '../games/divina-comedia/src/campaign-bridge-state.js'

const seed=234890,age=100000
const g=new Game({...fresh('Perfis'),genesis:1,oakProfileVersion:1,genesisAge:age,genesisWindSeed:seed,seeds:{0:seed,1:seed+1}})
const plan=prepareCampaignLink(g),visit=g.prepareForestVisit()
const rows=visit.manifest.trees.map(r=>visit.tree(r.index))
// The placement loop already owns these samples on both sides.
const sitesByOwner=rows.map(({row:{source:{x,z}}})=>g.field.genesis.sampleAt(x,z))
const bearings=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)])
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
const round=x=>+x.toFixed(4)
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)]
function shape(model,m,crown){
  const support=bearings.map(()=>0),p=[],sx=Math.hypot(m[0],m[2])
  let top=0
  const data=model.leaf[0][0]
  for(let i=0;i<data.length;i+=5){
    growPoint(crown.data,data[i],data[i+1],data[i+2],p)
    top=Math.max(top,p[1])
    for(let k=0;k<support.length;k++){
      const [x,z]=bearings[k]
      support[k]=Math.max(support[k],p[0]*x+p[2]*z)
    }
  }
  return 2*mean(support)*sx/(top*m[5])
}
function reference(owner,index,mode){
  if(mode==='baseline')return null
  const oak=sampleOak(seed,owner.x,owner.z,sitesByOwner[index])
  if(!oak||mode==='candidate')return oak
  const p=oakProfiles[oak.species]
  if(mode==='median')return {aspect:p.aspect[1]}
  const [a,b,c,d]=p.logFit
  const ratio=2*Math.exp(c-a+(d-b)*Math.log(oak.diameterM))
  return {aspect:Math.max(p.aspect[0],Math.min(p.aspect[2],ratio))}
}
function run(mode,measure=false){
  const ratios=[],loss=[],targets=[],coverage=[],sites={}
  const differences=[]
  let triangles=0,changed=0
  const t=performance.now()
  for(const [index,{model,descriptor:d,row:{source,leaf}}] of rows.entries()){
    const m=d.m.elements,oak=reference(source,index,mode)
    const crown=solveCrownGrowth(model,m,g.field,oak)
    const padding=oak?crownSpherePadding(model,m,crown):crown.padding
    if(!measure)continue
    if(mode==='candidate'){
      assert.deepEqual(oak,source.oak??null)
      assert.deepEqual(crown.data,d.crown.data)
      assert(padding>=0&&padding<=crown.padding)
    }
    assert(crown.deficit<.001)
    triangles+=model.wood[0][1].length/3+(leaf?model.leaf[0][1].length/3+model.stats.peakDetail:0)
    if(!source.oak)continue
    const {species,aspect}=source.oak
    sites[species]=(sites[species]??0)+1
    if(!leaf)continue
    const ratio=shape(model,m,crown),[low,mid,high]=oakProfiles[species].aspect
    differences.push(Math.abs(ratio-shape(model,m,d.crown)))
    ratios.push(ratio)
    loss.push(Math.abs(ratio-mid))
    targets.push(Math.abs(ratio-aspect))
    coverage.push(Number(ratio>=low&&ratio<=high))
    if(crown.data.some((v,i)=>v!==d.crown.data[i]))changed++
  }
  const ms=performance.now()-t
  if(!measure)return ms
  return {sites,triangles,leafy:ratios.length,differentFromCandidate:changed,
    medianAspect:round(median(ratios)),maeToCandidate:round(mean(differences)),maeToSpeciesMedian:round(mean(loss)),
    maeToSample:round(mean(targets)),withinP05P95:round(mean(coverage))}
}
try{
  const baseline=run('baseline',true),candidate=run('candidate',true)
  assert.equal(baseline.triangles,candidate.triangles)
  assert(baseline.differentFromCandidate>0&&candidate.maeToSpeciesMedian<baseline.maeToSpeciesMedian)
  const times={baseline:[],candidate:[]}
  for(let i=-3;i<11;i++){
    const order=Object.keys(times)
    for(const key of i%2?order:order.reverse()){
      const ms=run(key)
      if(i>=0)times[key].push(round(ms))
    }
  }
  for(const [name,value] of Object.entries({baseline,candidate}))value.medianMs=median(times[name])
  const report={seed,age,cpu:cpus()[0].model,node:process.version,owners:rows.length,
    scope:'Static LOD0 base leaf support / top, 16 directions. Peak triangles include sectors. Timings only sampling from existing sites + crown solve and culling margin, 3 warmups.',
    baseline,candidate,times,sensitivity:{speciesMedian:run('median',true),fitWithoutResiduals:run('fit',true)}}
  console.log(report)
  if(process.argv[2])writeFileSync(process.argv[2],JSON.stringify(report,null,2)+'\n')
}finally{
  for(const game of [g,plan.next]){game.disposeForestVisit();game.disposeMotion()}
}
