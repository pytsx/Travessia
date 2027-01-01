import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignFormation} from '../src/campaign-genesis.js'
import {researchAccess} from '../src/research-access.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {createGeologyCover,geologyCoverMetadata,copyGeologyCoverWeights} from '@travessia/engine/geology-surface'
import {createHash} from 'node:crypto'
const data=()=>({...fresh('Dante · estudo',false),...campaignFormation(234890,630),origin:'fire'})
const shale={version:4,key:'selva-630-common-shoulder/4/234890/shale',center:[-40.5,-24],strike:Math.PI/2,halfLength:10.5,halfWidth:7.5,incisionM:1.05,soilM:.12,soilVariationM:.04,weatheredM:.1,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,family:'shale',material:{key:'split-shale',seed:17113,version:1,morphologyVersion:2,porosity:.34,fissility:.71,strata:.89},historyDetail:'transport-cover-v1',formationKind:'bedrock-shoulder-common-grid-v1',upliftM:2.6}
const tuff={...shale,key:'selva-630-common-shoulder/4/234890/tuff',family:'tuff',upliftM:3.2,material:{key:'porous-tuff',seed:49337,version:1,morphologyVersion:2,porosity:.92,fissility:.26,strata:.16}}
test('actual Game geological study is research-only, ephemeral and restricted to Selva',async()=>{
 const beforeTest=globalThis.__TEST__,beforePreview=globalThis.__RESEARCH_PREVIEW__,beforeLocation=globalThis.location,visits=[]
 try{
  globalThis.__TEST__=false;globalThis.__RESEARCH_PREVIEW__=false
  assert.equal(researchAccess('?geology=1').enabled,false)
  assert.throws(()=>new Game(data(),undefined,{geologyStudy:true,geologyFormation:shale}),/pesquisa sem save/)
  assert.throws(()=>new Game(data(),undefined,{geologyFormation:shale}),/research admission/)
  globalThis.__RESEARCH_PREVIEW__=true
  assert.equal(researchAccess('',{preview:true}).enabled,true)
  assert.throws(()=>new Game({...data(),formed:{}},undefined,{geologyStudy:true}),/pesquisa sem save/)
  assert.throws(()=>new Game({...data(),chapter:1},undefined,{geologyStudy:true}),/pesquisa sem save/)
  const hashes=[]
  for(const formation of [undefined,shale,tuff]){
    const d=data(),events=[],g=new Game(d,(type,value)=>events.push({type,value}),{geologyStudy:true,geologyFormation:formation,heightfieldImpact:true,physicalBrasa:true})
    visits.push(g)
    assert.equal(g.i,0);assert.equal(g.geologyStudy,true);assert.equal(g.heightfieldMutationAllowed,false);assert.equal(g.physicalBrasa,false)
    if(formation){
      const field=g.field,token=field.geologyCover
      assert.ok(field.geologyExposure&&g.formation.startsWith('divina/geology/4/'))
      assert.equal(field.genesis.coverLedger.version,1)
      assert.equal(createGeologyCover(field),token)
      assert.equal(geologyCoverMetadata(token,field.resolution,field.heights,field).identity,g.formation)
      assert.equal(token.metadata.familyKey,formation.material.key)
      const weights=copyGeologyCoverWeights(token,field.resolution,field.heights,field)
      assert.ok(weights instanceof Uint8Array&&weights.some(v=>v>0))
    }else{
      assert.equal(g.field.geologyExposure,undefined)
      assert.equal(g.field.geologyCover,undefined)
      assert.equal(g.field.genesis.coverLedger,undefined)
    }
    assert.ok(!events.some(e=>e.type==='save'));assert.equal(d.formed,undefined)
    const state=JSON.stringify(d),field=g.field,initial={x:g.p.x,z:g.p.z,y:g.p.y}
    g.save();assert.equal(JSON.stringify(d),state);assert.ok(!events.some(e=>e.type==='save'))
    await g.prepareMotion();const forest=g.prepareForestVisit();assert.ok(g.character&&forest?.grounding&&!forest.groundingFallback)
    const character=g.character
    assert.throws(()=>g.load(1),/restrito/);assert.equal(g.character,character);assert.equal(g.field,field);assert.equal(g.i,0)
    assert.equal(g.advance(),false);assert.equal(g.i,0);assert.equal(g.mode,'play');assert.equal(g.field,field);assert.equal(g.data.done,false)
    hashes.push({formation:g.formation,hash:createHash('sha256').update(Buffer.from(g.field.heights.buffer)).digest('hex'),initial,trees:forest.manifest.trees.length})
    assert.ok(!events.some(e=>e.type==='save'));assert.equal(g.data.weatherFieldCheckpoint,undefined)
    g.disposeForestVisit();g.disposeMotion()
  }
  assert.equal(new Set(hashes.map(h=>h.hash)).size,3)
  assert.deepEqual(hashes[0].initial,hashes[1].initial);assert.deepEqual(hashes[0].initial,hashes[2].initial)
  assert.equal(materialCatalogue['porous-tuff'].recipe.seed,49337)
  console.log('actual geological visits',JSON.stringify(hashes))
  globalThis.__RESEARCH_PREVIEW__=false
  const normalEvents=[],normal=new Game(data(),type=>normalEvents.push(type));visits.push(normal)
  assert.equal(normal.geologyStudy,undefined);assert.equal(normal.field.geologyExposure,undefined);assert.equal(normal.field.geologyCover,undefined);assert.equal(normal.field.genesis.coverLedger,undefined)
  normal.save();assert.ok(normalEvents.includes('save'))
 }finally{
  for(const g of visits){g.disposeForestVisit();g.disposeMotion()}
  for(const [key,value] of Object.entries({__TEST__:beforeTest,__RESEARCH_PREVIEW__:beforePreview,location:beforeLocation}))if(value===undefined)delete globalThis[key];else globalThis[key]=value
 }
})
