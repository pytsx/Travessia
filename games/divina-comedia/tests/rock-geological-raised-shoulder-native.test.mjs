import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,layoutSteps,exit,start} from '../src/mundo.js'
import {regions} from '../src/adventure-content.js'
import {relief} from '../src/relevo.js'
import {Game} from '../src/jogo.js'
import {gameSpec} from '../game.js'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {advanceAgent} from '@travessia/engine/navigation'
import {spawnCharacter,finishSteps} from '@travessia/engine'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {genesisCheckpoint} from '@travessia/engine/world-genesis'
import {stageInitialLithologicExposure,copyGeologyCoverWeights} from '@travessia/engine/geology-surface'
import {terrainSurfaceSteps} from '../../../engine/src/terrain-surface.js'
import {materialAffinity} from '../../../engine/src/material-relations.js'
import {createCampaignForestVisit} from '../src/campaign-forest-visit.js'
import {prepareCampaignWoodContact} from '../src/campaign-wood-contact.js'

const seed=234890,base={version:4,key:'selva-630-common-shoulder/4/234890',
  center:[-40.5,-24],strike:Math.PI/2,halfLength:10.5,halfWidth:7.5,incisionM:1.05,
  soilM:.12,soilVariationM:.04,weatheredM:.1,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,
  historyDetail:'transport-cover-v1',formationKind:'bedrock-shoulder-common-grid-v1',upliftM:2.6}
const material=key=>{const c=materialCatalogue[key].recipe,m=c.morphology;return {key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}
const recipes=['shale','tuff'].map(family=>({...base,key:base.key+'/'+family,family,upliftM:family==='shale'?2.6:3.2,material:material(family==='shale'?'split-shale':'porous-tuff')}))
const descriptor=o=>[o.kind,o.x,o.z,o.r,o.h,o.spin].join('/')
const maskAt=(x,z,ny,o)=>{o[0]=.25+.5*(1-ny);o[1]=1;o[2]=1}

test('new shoulder initial contribution follows common native triangle control lattice before Gênese, without changing unsupported input',()=>{
  for(const recipe of recipes){
    const field=relief(0,seed),before=field.heights.slice(),catalog=materialCatalogue[recipe.material.key].recipe,n=field.resolution,stride=n+1
    assert.throws(()=>stageInitialLithologicExposure(field,{...recipe,formationKind:'bedrock-shoulder-v1'},()=>false,catalog),/shoulder/)
    assert.throws(()=>stageInitialLithologicExposure(field,{...recipe,strike:Math.PI/3},()=>false,catalog),/Unaligned/)
    assert.deepEqual(field.heights,before)
    const stage=stageInitialLithologicExposure(field,recipe,()=>false,catalog);stage.commit()
    assert.ok(stage.receipt.maxRise>1&&stage.receipt.maxUplift>stage.receipt.maxIncision)
    const delta=Float64Array.from(field.heights,(v,k)=>v-before[k])
    let maxResidual=0
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const x=Math.min(n-2,Math.floor(i/2)*2),z=Math.min(n-2,Math.floor(j/2)*2),u=(i-x)/2,v=(j-z)/2,k=z*stride+x
      const d=u+v<=1?delta[k]*(1-u-v)+delta[k+2]*u+delta[k+2*stride]*v:
        delta[k+2*stride]*(1-u)+delta[k+2]*(1-v)+delta[k+2*stride+2]*(u+v-1)
      maxResidual=Math.max(maxResidual,Math.abs(delta[j*stride+i]-d))
    }
    // Initial added shape shares triangles; native history remains free to
    // evolve slopes, so this is not a claim about final exact collision.
    assert.ok(maxResidual<5e-6)
    console.log('initial common shoulder contribution',recipe.family,maxResidual)
  }
})

function forestProof(map,footprint){
  const visit=createCampaignForestVisit({...map,i:0,mossEvolutionEnabled:false})
  try{
    assert.ok(visit.grounding&&!visit.groundingFallback)
    const native=prepareCampaignWoodContact(visit),ids=[],local=[]
    for(const row of visit.manifest.trees){
      const {descriptor:d,model}=visit.tree(row.index)
      assert.ok(model.rootGroundAnchors&&d.rootGrounding)
      if(row.obstacle)assert.equal(native.rows.get(row.obstacle).rootOffsets,d.rootGrounding.offsets)
      ids.push([row.id,descriptor(row.source),row.variant,row.leaf])
      if(footprint?.intersectsFootprint(row.source.x,row.source.z,row.source.r))local.push({id:row.id,maxAbs:d.rootGrounding.maxAbs})
    }
    return {ids,local,maxAbs:visit.grounding.maxAbs}
  }finally{visit.dispose()}
}
function hostMotion(map,solids){
  const host=Object.assign(Object.create(Game.prototype),{field:map.field,obstacles:solids?map.obstacles:[],voxelMode:false})
  host.createMotion();return host
}
function paths(middle){
  const pairs=[]
  for(const z of middle)for(const x of middle){
    if(x<middle.at(-1))pairs.push([[x,z],[x+3,z]])
    if(z<middle.at(-1))pairs.push([[x,z],[x,z+3]])
  }
  return pairs
}
const fixedPaths=paths([-12,-9,-6,-3,0,3,6,9,12]),shiftedPaths=paths([-10.5,-7.5,-4.5,-1.5,1.5,4.5,7.5,10.5])
function walk(map,solids,pairs){
  const host=hostMotion(map,solids),[cx,cz]=base.center
  try{return pairs.map(([u,v])=>{
    const from={x:u[0]+cx,z:u[1]+cz},to={x:v[0]+cx,z:v[1]+cz},actor=spawnCharacter(gameSpec,from);actor.y=0;actor.grounded=true
    let tick=0
    for(;tick<600&&Math.hypot(actor.x-to.x,actor.z-to.z)>.15;tick++)advanceAgent(host.character,actor,to,1/60,{speed:2.35,range:0,index:0,urgent:true})
    return Math.hypot(actor.x-to.x,actor.z-to.z)
  })}finally{host.disposeMotion()}
}
function contactProof(map,positions){
  const host=hostMotion(map,false),errors=[],high=[]
  try{
    for(const [x,z] of positions){
      const f=map.field,y=f.height(x,z),hit=host.character.sweepHeightfieldContact({x,z,y:y+1},{x,z,y:y-1},.01)
      assert.ok(hit?.contactPoint,'actual native Game contact')
      const error=Math.abs(hit.contactPoint.y-f.bed(hit.contactPoint.x,hit.contactPoint.z))
      errors.push(error);if(error>.05)high.push([x,z])
    }
    let maxSupport=0
    for(const [x,z] of high){
      const actor=spawnCharacter(gameSpec,{x,z});actor.y=0;actor.grounded=true
      for(let i=0;i<45;i++)host.character.step(actor,1/60,{dx:0,dz:0})
      assert.ok(actor.grounded&&Math.hypot(actor.x-x,actor.z-z)<.1)
      maxSupport=Math.max(maxSupport,Math.abs(actor.support))
    }
    errors.sort((a,b)=>a-b)
    return {n:errors.length,max:errors.at(-1),p95:errors[Math.floor(errors.length*.95)],over05:high.length,maxSupport}
  }finally{host.disposeMotion()}
}

test('raised shale and tuff actual native Selva preserve old accepted routes, terrain owners, water and cover replay',async()=>{
  const a=layout(0,seed,1,630,seed)
  const old={...base,version:3,key:'selva-630-old-cover/3/234890',halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,family:'shale',material:material('split-shale')}
  delete old.formationKind;delete old.upliftM
  const oldMap=layout(0,seed,1,630,seed,old),oldCover=copyGeologyCoverWeights(oldMap.field.geologyCover,oldMap.field.resolution,oldMap.field.heights,oldMap.field)
  const maps=recipes.map(r=>layout(0,seed,1,630,seed,r))
  const beforeForest=forestProof(a),baselineGeometry=finishSteps(terrainSurfaceSteps({field:a.field,extent:72,maskAt,obstacles:a.obstacles}))
  const fixed=[exit,{x:0,z:start},regions[0].guideAt??{x:-1.45,z:start-3.2},...a.items,...a.spawns.map(([,x,z])=>({x,z})),a.star,...a.scenery.filter(o=>o.kind==='gate'||o.kind==='torch'||o.spin===0)]
  await prepareCharacters()
  try{
    for(let arm=0;arm<2;arm++){
      const b=maps[arm],f=b.field,recipe=recipes[arm],n=f.resolution,step=f.step,extent=n*step/2,stride=n+1,w=copyGeologyCoverWeights(f.geologyCover,n,f.heights,f)
      assert.deepEqual(a.items,b.items);assert.deepEqual(a.star,b.star);assert.deepEqual(a.spawns,b.spawns)
      assert.ok(b.formation.startsWith('divina/geology/4/'))
      const forest=forestProof(b,f.geologyExposure)
      assert.deepEqual(forest.ids,beforeForest.ids);assert.equal(forest.maxAbs,beforeForest.maxAbs)
      assert.ok(forest.local.length>0)
      let locked=0,wet=0,raise=0,minMineral=Infinity,maxMineral=0,weighted=0,weightSum=0,changed=0,affected=[Infinity,Infinity,-Infinity,-Infinity]
      for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
        const k=j*stride+i,x=i*step-extent,z=j*step-extent,d=f.heights[k]-a.field.heights[k]
        if(f.bank(x,z)<1.9||Math.abs(x)<6||Math.abs(x-f.path(z))<4||Math.max(Math.abs(x),Math.abs(z))>51||fixed.some(p=>Math.hypot(x-p.x,z-p.z)<4+(p.r??0))){
          locked++;assert.equal(f.heights[k],a.field.heights[k])
        }
        if(d){changed++;affected=[Math.min(affected[0],x),Math.min(affected[1],z),Math.max(affected[2],x),Math.max(affected[3],z)];if(f.bank(x,z)<1.9)wet++}
        if(w[k]){
          assert.ok(d>0,'apparent mineral must belong to raised native terrain, not a cut-colored depression')
          raise++;minMineral=Math.min(minMineral,d);maxMineral=Math.max(maxMineral,d);weighted+=d*w[k]/255;weightSum+=w[k]/255
        }
      }
      assert.ok(locked>20000&&wet===0&&raise>100&&minMineral>0)
      assert.ok(weightSum>3*oldCover.reduce((s,v)=>s+v/255,0),'more actual optical coverage, not alpha adjustment')
      assert.deepEqual(a.scenery.filter(o=>!f.geologyExposure.intersectsFootprint(o.x,o.z,o.r)).map(descriptor),b.scenery.filter(o=>!f.geologyExposure.intersectsFootprint(o.x,o.z,o.r)).map(descriptor))
      assert.ok(!b.scenery.some(o=>o.kind==='rock'&&f.geologyExposure.intersectsFootprint(o.x,o.z,o.r)))
      assert.ok(!b.obstacles.some(o=>o.kind==='rock'&&f.geologyExposure.intersectsFootprint(o.x,o.z,o.r)))
      const geo=finishSteps(terrainSurfaceSteps({field:f,extent,maskAt,obstacles:b.obstacles}))
      try{assert.deepEqual(geo.index.array,baselineGeometry.index.array);assert.equal(geo.attributes.position.count,baselineGeometry.attributes.position.count);assert.deepEqual(geo.attributes.geologyCoverWeight.array,w)}finally{geo.dispose()}
      const depth=materialAffinity(materialCatalogue[recipe.material.key].recipe).w
      let samples=0,over=0,positive=0,speciesKnown=0
      for(let jj=49*8;jj<=79*8;jj++)for(let ii=29*8;ii<=55*8;ii++){
        const u=ii/8,v=jj/8,i=Math.floor(u),j=Math.floor(v),x=u*step-extent,z=v*step-extent,k=j*stride+i,du=u-i,dv=v-j
        const value=(du+dv<=1?(1-du-dv)*w[k]+du*w[k+1]+dv*w[k+stride]:(1-du)*w[k+stride]+(1-dv)*w[k+1]+(du+dv-1)*w[k+stride+1])/255
        const q=f.geologyExposure.sampleOpticalAt(x,z),raw=q&&q.residualCoverM>0?(q.underlyingCandidate?.weights?.[2]??0)*Math.max(0,1-q.residualCoverM/depth):0
        if(value>raw+1e-9)over++
        if(value>0)positive++
        if(f.geologyExposure.sampleAt(x,z)?.known)speciesKnown++
        samples++
      }
      assert.equal(over,0);assert.equal(speciesKnown,0)
      let waterSamples=0
      for(let z=-72;z<=72;z+=.375)for(let x=-72;x<=72;x+=.375)if(f.bank(x,z)<2.5){
        assert.equal(f.bed(x,z),a.field.bed(x,z));assert.equal(f.height(x,z),a.field.height(x,z));assert.equal(f.depth(x,z),a.field.depth(x,z));assert.equal(f.surface(x),a.field.surface(x));waterSamples++
      }
      const cp=genesisCheckpoint(f.genesis,b.formation),cold=finishSteps(layoutSteps(0,seed,1,630,seed,structuredClone(cp),recipe))
      assert.equal(cold.field.genesis.restored,true);assert.deepEqual(cold.field.heights,f.heights);assert.deepEqual(cold.scenery,b.scenery);assert.deepEqual(copyGeologyCoverWeights(cold.field.geologyCover,n,cold.field.heights,cold.field),w)
      assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,cp,recipes[1-arm])),/outra formação/)
      assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,cp,old)),/outra formação/)
      console.log('native raised shoulder',JSON.stringify({family:recipe.family,receipt:f.geologyExposure.receipt,changed,affected,locked,wet,raise,minMineral,maxMineral,meanMineral:weighted/weightSum,opticalArea:weightSum*step*step,triangles:baselineGeometry.index.count/3,samples,over,positive,speciesKnown,waterSamples,localRoots:forest.local}))
    }
    const [b,c]=maps.map(m=>m.field.heights)
    assert.ok(b.reduce((s,v,i)=>s+(v!==c[i]),0)>100&&Math.max(...b.map((v,i)=>Math.abs(v-c[i])))>.1)
    for(const pairs of [fixedPaths,shiftedPaths]){
      const prior=walk(a,true,pairs)
      for(const m of maps){
        const terrain=walk(m,false,pairs),scene=walk(m,true,pairs)
        assert.ok(terrain.every(e=>e<=.15))
        assert.ok(prior.every((e,i)=>e>.15||scene[i]<=.15),'must not lose an accepted official native scene route')
        console.log('native path proof',m.field.geologyExposure.recipe.family,pairs.length,prior.filter(e=>e<=.15).length,scene.filter(e=>e<=.15).length)
      }
    }
    const groups={interior:[],vertices:[],diagonal:[]}
    for(let z=-33.75;z<-14;z+=.75)for(let x=-48.75;x<-32;x+=.75){
      groups.vertices.push([x,z])
      for(const [u,v] of [[.12,.13],[.25,.64],[.47,.47],[.73,.58],[.83,.11]])groups.interior.push([x+u*.75,z+v*.75])
      for(const e of [-.02,0,.02])groups.diagonal.push([x+.375,z+.375+e])
    }
    for(const [group,points] of Object.entries(groups)){
      const prior=contactProof(a,points)
      for(const m of maps){
        const after=contactProof(m,points)
        // Existing render192/game288 resampling is not exact. Compare the
        // same measured support domain and retain a disclosed p95/count.
        if(group!=='diagonal')assert.ok(after.max<=prior.max+.0001)
        else assert.ok(after.max<.035)
        assert.ok(after.maxSupport<=prior.maxSupport+.01||group==='interior')
        console.log('native contact proof',m.field.geologyExposure.recipe.family,group,JSON.stringify({prior,after}))
      }
    }
    const aa=layout(0,seed,1,630,seed),oo=layout(0,seed,1,630,seed,old)
    assert.deepEqual(aa.field.heights,a.field.heights);assert.deepEqual(aa.scenery,a.scenery);assert.equal(aa.field.geologyCover,undefined)
    assert.deepEqual(oo.field.heights,oldMap.field.heights);assert.deepEqual(oo.scenery,oldMap.scenery);assert.deepEqual(copyGeologyCoverWeights(oo.field.geologyCover,oo.field.resolution,oo.field.heights,oo.field),oldCover)
  }finally{baselineGeometry.dispose()}
})
