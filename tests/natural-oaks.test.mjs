import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {sampleOak,oakProfiles,oakVersion} from '@travessia/engine/natural-oaks'
import {generateGenesis,genesisRecipe,regionalGenesis} from '@travessia/engine/world-genesis'
import {livingEnvironment,territory} from '@travessia/engine/living-environment'
import {terrainGrid} from '../engine/src/terrain.js'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {campaignFormation,formationId} from '../games/divina-comedia/src/campaign-genesis.js'
import {generate,openWorld} from '../games/veredas/src/world.js'
import {landscape} from '../games/veredas/src/land.js'
import {veredasTreeAxes,veredasTreeScale} from '../games/veredas/src/tree-wood-contact.js'
import {Vector3} from '@travessia/engine/three'
import {vegetationDescriptor} from '@travessia/engine/graphics'
import {solveCrownGrowth,crownSpherePadding,growPoint} from '@travessia/engine/crown-growth'
import {campaignTreeModel,campaignTreeScale,campaignTreeVariants} from '../games/divina-comedia/src/campaign-tree-visual.js'

const read=p=>readFileSync(new URL('../'+p,import.meta.url))
const habitat={rain:.6,moisture:.55,soil:.74,temperature:.65,canopy:.62,exposure:.52,windLoad:.42,reserve:0}
test('tight growth margin contains every LOD and sector, including the slope correction',()=>{
  const field={height:(x,z)=>Math.max(0,1.6*x+.4*z)}
  const descriptor=vegetationDescriptor(),point=[]
  for(const key of campaignTreeVariants){
    const model=campaignTreeModel(key,'directional','weathered',true,{ownerGrounding:true,approvedBark:true})
    for(const [r,h] of [[.32,14],[.62,8]]){
      const m=descriptor(0,0,0,...campaignTreeScale(model,{r,h}),1.72,h*.86).m.elements
      const crown=solveCrownGrowth(model,m,field,sampleOak(17,0,0,habitat))
      const padding=crownSpherePadding(model,m,crown)
      const {min,max}=model.box,mid=(min.y+max.y)/2,sx=Math.hypot(m[0],m[2])
      const bound=Math.hypot(sx*model.radial,m[5]*(max.y-mid))+padding
      assert(padding<=crown.padding&&crown.deficit<.001)
      for(const [v] of [...model.wood,...model.leaf,...model.sectors])for(let i=0;i<v.length;i+=5){
        growPoint(crown.data,v[i],v[i+1],v[i+2],point)
        assert(Math.hypot(sx*point[0],m[5]*(point[1]-mid),sx*point[2])<=bound+1e-5)
      }
    }
  }
})
test('offline oak artifact and provenance agree without the external dataset',()=>{
  const bytes=read('engine/src/oak-profiles.json'),report=JSON.parse(read('science/oaks/manifest.json'))
  const sources=JSON.parse(read('science/oaks/sources.json')),schema=JSON.parse(read('science/oaks/schema.json'))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),report.sha256)
  assert.equal(bytes.length,report.bytes)
  assert(bytes.length<3072)
  assert.equal(report.version,oakVersion)
  assert.deepEqual(Object.keys(sources.aliases),Object.keys(oakProfiles))
  assert.deepEqual(Object.values(sources.sources).map(s=>s.license),['CC-BY-4.0','CC0-1.0','CC0-1.0','US-PD'])
  assert.equal(Object.values(report.records).reduce((n,r)=>n+r.completeTrees,0),1040)
  for(const [id,p] of Object.entries(oakProfiles)){
    assert(report.records[id].completeTrees>=schema.minSamples)
    assert.deepEqual(Object.keys(p).sort(),Object.keys(schema.fields).sort())
    for(const [key,[,,count,lo,hi]] of Object.entries(schema.fields)){
      const values=[p[key]].flat()
      assert.equal(values.length,count)
      assert(values.every(v=>Number.isFinite(v)&&v>=lo&&v<=hi))
      if(schema.ordered.includes(key))assert.deepEqual(values,[...values].sort((a,b)=>a-b))
    }
    assert(p.residual[0]>0&&p.residual[2]>0)
    assert(Object.isFrozen(p)&&Object.isFrozen(p.logFit))
  }
  assert.equal(oakProfiles['Quercus macrocarpa'].greenMoeMPa,6100)
  assert.equal(oakProfiles['Quercus alba'].basicKgM3,600)
})
test('joint draws remain in species support and rank dry and flooded sites differently',()=>{
  const draws=new Set(),species=new Set()
  let wetScore=0,dryScore=0
  for(let seed=0;seed<4096;seed++){
    const at=site=>sampleOak(seed,-11,9,site)
    const a=at(habitat),p=oakProfiles[a.species]
    assert.deepEqual(at(habitat),a)
    draws.add(a.heightM);species.add(a.species)
    for(const k of ['diameterM','heightM','radiusM','aspect'])
      assert(a[k]>=p[k][0]-1e-12&&a[k]<=p[k].at(-1)+1e-12)
    const wet=oakProfiles[at({...habitat,rain:1,moisture:1}).species]
    const dry=oakProfiles[at({...habitat,rain:0,moisture:0}).species]
    wetScore+=wet.tolerance[2]-dry.tolerance[2]
    dryScore+=dry.tolerance[1]-wet.tolerance[1]
  }
  assert.equal(species.size,5)
  assert(draws.size>3900&&wetScore>1000&&dryScore>500)
  assert.equal(sampleOak(0,1,1,{...habitat,reserve:1}),null)
  assert.throws(()=>sampleOak(0,1,1,{...habitat,moisture:NaN}))
  assert.throws(()=>sampleOak(-1,1,1,habitat))
})
test('the same spatial address reproduces across tile borders and eviction',()=>{
  const options={seed:542,recipe:genesisRecipe(),cells:16,step:1,heightAt:(x,z)=>Math.sin(x*.07+z*.12)}
  const wide=generateGenesis({...options,cells:48,x0:-24,z0:-24})
  const tiles=regionalGenesis(options,{capacity:1})
  for(const x of [7.95,-8,8,-8.1,17,8]){
    const oak=field=>sampleOak(options.seed,x,8,field.sampleAt(x,8))
    assert.deepEqual(oak(tiles),oak(wide))
    assert.equal(tiles.resident,1)
  }
})
test('only generated oak owners borrow local profiles, never legacy worlds or reserved trees',()=>{
  const seed=234890
  const campaign=layout(0,seed,1,100000,seed,undefined,1),legacy=layout(0,seed,1,100000)
  const trees=campaign.scenery.filter(o=>o.oak)
  assert(trees.length>60&&!legacy.scenery.some(o=>o.oak))
  for(const o of trees){
    assert.equal(o.kind,'tree')
    assert.deepEqual(o.oak,sampleOak(seed,o.x,o.z,campaign.field.genesis.sampleAt(o.x,o.z)))
  }
  const field=terrainGrid(32,128,()=>0)
  const recipe={...territory(seed),genesis:genesisRecipe({...genesisRecipe(),oakProfileVersion:1}),strokes:[
    {kind:'forest',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false}]}
  const env=livingEnvironment({field,extent:32,recipe})
  const studio=env.points.filter(o=>o.oak)
  assert(studio.length>0)
  for(const o of studio){
    assert(o.layer===0&&o.kind!=='riparian')
    assert.deepEqual(o.oak,sampleOak(seed,o.x,o.z,field.genesis.sampleAt(o.x,o.z)))
  }
  const valley=landscape(seed,'regional-v1',true,1)
  assert(!valley.entities(0,0).some(o=>o.oak))
  const valleyTrees=Array.from({length:16},(_,i)=>valley.entities(i-8,-2)).flat().filter(q=>q.oak)
  assert(valleyTrees.length>0)
  for(const q of valleyTrees){
    assert.deepEqual(q.oak,sampleOak(seed,q.x,q.z,valley.history.sampleAt(q.x,q.z)))
    const axes=veredasTreeAxes(q,new Vector3()),s=veredasTreeScale(q)
    assert.deepEqual(axes.toArray(),[s,s*q.oak.stretch,s])
  }
})

test('legacy formation identity and physical tree geometry remain pinned across new scientific profiles',async()=>{
  const seed=234890,age=100000
  const before=layout(0,seed,1,age)
  const newer=layout(0,seed,1,age,seed,undefined,1)
  const after=layout(0,seed,1,age)
  assert.equal(before.formation,['divina/2',0,seed,age,seed].join('/'))
  assert.equal(newer.formation,formationId(0,seed,age,seed,undefined,1))
  assert.notEqual(before.formation,newer.formation)
  assert.deepEqual(before.scenery,after.scenery)
  assert(!after.scenery.some(o=>o.oak)&&newer.scenery.some(o=>o.oak))
  assert.deepEqual(before.scenery,newer.scenery.map(({oak,...o})=>o))
  assert.equal(campaignFormation(seed,age).oakProfileVersion,1)
  assert.throws(()=>layout(0,seed,1,age,seed,undefined,2))
  assert.throws(()=>genesisRecipe({...genesisRecipe(),oakProfileVersion:2}))
  const oldLand=landscape(seed,'regional-v1',true),newLand=landscape(seed,'regional-v1',true,1)
  for(const [x,z] of [[0,0],[-8,-2],[1,-2],[4,-2]]){
    assert.deepEqual(oldLand.entities(x,z),newLand.entities(x,z).map(({oak,...q})=>q))
  }
  const newSave=generate(seed,{genesis:true}),oldSave=structuredClone(newSave)
  assert.equal(newSave.oakProfileVersion,1)
  let parts=JSON.parse(oldSave.recipe);assert.equal(parts.pop(),1)
  oldSave.recipe=JSON.stringify(parts);delete oldSave.oakProfileVersion
  for(const saved of [oldSave,newSave]){
    const world=await openWorld(saved)
    try{
      assert.equal(world.snapshot().oakProfileVersion,saved.oakProfileVersion)
      assert.equal(world.snapshot().recipe,saved.recipe)
      assert.deepEqual(world.land.entities(1,-2),(saved.oakProfileVersion?newLand:oldLand).entities(1,-2))
    }finally{world.dispose()}
  }
  await assert.rejects(openWorld({...newSave,oakProfileVersion:2}))
  const recipe={...territory(seed),genesis:genesisRecipe(),strokes:[
    {kind:'forest',points:[[0,0]],radius:21,strength:1,softness:.4,erase:false}]}
  const make=genesis=>livingEnvironment({field:terrainGrid(32,128,()=>0),extent:32,recipe:{...recipe,genesis}})
  const first=make(recipe.genesis),v1=make(genesisRecipe({...recipe.genesis,oakProfileVersion:1})),again=make(recipe.genesis)
  assert.deepEqual(first.points,again.points)
  assert(!first.points.some(o=>o.oak)&&v1.points.some(o=>o.oak))
  assert.deepEqual(first.points,v1.points.map(({oak,...o})=>o))
})
