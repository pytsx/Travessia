import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,layoutSteps} from '../src/mundo.js'
import {formationId,campaignFormation} from '../src/campaign-genesis.js'
import {fresh} from '../src/memoria.js'
import {Game} from '../src/jogo.js'
import {genesisCheckpoint} from '@travessia/engine/world-genesis'
import {finishSteps} from '@travessia/engine'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
const seed=234890,shale={version:1,key:'selva-630-shale-incision/B/1/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5}
function material(key){const c=materialCatalogue[key].recipe,m=c.morphology;return {key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}
const tuff={...shale,version:2,key:'selva-630-tuff-incision/B/2/234890',family:'tuff',material:material('porous-tuff')}
const versions=[shale,tuff]
const v3=versions.map((old,i)=>({...old,version:3,key:'selva-630-'+(i?'tuff':'shale')+'-cover/3/234890',family:i?'tuff':'shale',material:material(i?'porous-tuff':'split-shale'),historyDetail:'transport-cover-v1'}))
const sites=[];for(let z=-31.5;z<=-16.5;z+=.375)for(let x=-46.5;x<=-34.5;x+=.375)sites.push([x,z])
test('versioned actual Selva cover detail adds only native diagnostic, own cold history, and an opt-in optical candidate',async()=>{
 const previous=globalThis.__RESEARCH_PREVIEW__,testing=globalThis.__TEST__
 const visits=[]
 try{
  globalThis.__RESEARCH_PREVIEW__=true;globalThis.__TEST__=false
  const normal=layout(0,seed,1,630,seed)
  assert.equal(normal.field.genesis.coverLedger,undefined)
  for(let arm=0;arm<2;arm++){
    const prior=versions[arm],recipe=v3[arm],a=layout(0,seed,1,630,seed,prior)
    const b=layout(0,seed,1,630,seed,recipe),h=b.field.genesis,exposure=b.field.geologyExposure
    assert.equal(a.field.genesis.coverLedger,undefined);assert.equal(a.field.geologyExposure.sampleOpticalAt,undefined)
    assert.ok(b.formation.startsWith('divina/geology/3/'));assert.notEqual(a.formation,b.formation)
    assert.deepEqual(a.field.heights,b.field.heights);assert.deepEqual(a.scenery,b.scenery);assert.deepEqual(a.obstacles,b.obstacles)
    assert.deepEqual(a.field.genesis.grid,h.grid)
    assert.equal(h.coverLedger.version,1);assert.ok(h.coverLedger.maximumUnknownDepthM instanceof Float64Array)
    const samples=sites.map(([x,z])=>exposure.sampleOpticalAt(x,z)).filter(Boolean)
    assert.equal(samples.length,1008);let candidate=0,min=Infinity,max=0
    for(const [x,z] of sites){
      const p=exposure.sampleOpticalAt(x,z),physical=exposure.sampleAt(x,z);if(!p){assert.equal(physical,null);continue}
      assert.equal(p.known,false);assert.equal(physical.known,false)
      assert.equal(p.familyKey,recipe.material.key);assert.equal(p.identity,b.formation)
      assert.equal(p.residualCoverM,h.sampleUnknownCoverAt(x,z));assert.equal(p.coverUnits,'model-equivalent-m')
      assert.ok(p.residualCoverM>0);min=Math.min(min,p.residualCoverM);max=Math.max(max,p.residualCoverM)
      if(p.underlyingCandidate){candidate++;assert.ok(Math.abs(p.underlyingCandidate.weights.reduce((a,b)=>a+b,0)-1)<1e-9)}
    }
    assert.ok(candidate>500);console.log('native cover',recipe.family,{candidate,min,max,bytes:h.coverLedger.maximumUnknownDepthM.byteLength})
    assert.equal(exposure.sampleOpticalAt(0,43),null)
    const checkpoint=genesisCheckpoint(h,b.formation),own=finishSteps(layoutSteps(0,seed,1,630,seed,structuredClone(checkpoint),recipe))
    assert.equal(own.field.genesis.restored,true);assert.deepEqual(own.field.heights,b.field.heights)
    assert.deepEqual(own.field.genesis.coverLedger.maximumUnknownDepthM,h.coverLedger.maximumUnknownDepthM)
    assert.deepEqual(sites.map(([x,z])=>own.field.geologyExposure.sampleOpticalAt(x,z)).filter(Boolean),samples)
    assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,genesisCheckpoint(a.field.genesis,a.formation),recipe)),/outra formação/)
    assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,checkpoint,prior)),/outra formação/)
    const missing=structuredClone(checkpoint);delete missing.coverLedger
    assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,missing,recipe)),/inválido/)
    const corrupt=structuredClone(checkpoint);corrupt.coverLedger.maximumUnknownDepthM[100]+=.01
    assert.throws(()=>finishSteps(layoutSteps(0,seed,1,630,seed,corrupt,recipe)),/inválido/)
    b.field.genesis=own.field.genesis
    try{assert.throws(()=>exposure.sampleOpticalAt(...recipe.center),/Stale/)}finally{b.field.genesis=h}
    const d={...fresh('Dante · cover',false),...campaignFormation(seed,630),origin:'fire'},saved=[]
    const game=new Game(d,type=>{if(type==='save')saved.push(type)},{geologyStudy:true,geologyFormation:recipe})
    visits.push(game);assert.equal(game.field.genesis.coverLedger.version,1);assert.equal(game.field.geologyExposure.sampleOpticalAt(...recipe.center).identity,b.formation)
    game.save();assert.deepEqual(saved,[]);assert.equal(d.formed,undefined)
    assert.throws(()=>formationId(0,seed,630,seed,{...recipe,historyDetail:'foreign'}),/history detail/)
   }
 }finally{for(const game of visits){game.disposeForestVisit();game.disposeMotion()}if(previous===undefined)delete globalThis.__RESEARCH_PREVIEW__;else globalThis.__RESEARCH_PREVIEW__=previous;if(testing===undefined)delete globalThis.__TEST__;else globalThis.__TEST__=testing}
})
