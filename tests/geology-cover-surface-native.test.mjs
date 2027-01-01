import test from 'node:test'
import assert from 'node:assert/strict'
import {layout,layoutSteps} from '../games/divina-comedia/src/mundo.js'
import {createGeologyCover,geologyCoverMetadata,copyGeologyCoverWeights,sliceGeologyCover} from '../engine/src/geology-surface.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {materialAffinity} from '../engine/src/material-relations.js'
import {terrainSurfaceSteps,stageTerrainSurfaceEdit} from '../engine/src/terrain-surface.js'
import {terrainSectorSteps} from '../engine/src/terrain-sector.js'
import {finishSteps} from '@travessia/engine'
import {genesisCheckpoint} from '@travessia/engine/world-genesis'
const seed=234890,base={version:3,key:'selva-630-cover/3/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,historyDetail:'transport-cover-v1'}
const material=key=>{const c=materialCatalogue[key].recipe,m=c.morphology;return {key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}
const maskAt=(x,z,ny,o)=>{o[0]=.22+.5*(1-ny);o[1]=1;o[2]=1}
const array=(g,k)=>g.attributes[k].array
test('actual native v3 family cover uses one normalized scalar, exact native seams and unchanged physical and generic terrain geometry',()=>{
 for(const [family,key] of [['shale','split-shale'],['tuff','porous-tuff']]){
   const recipe={...base,key:base.key+'/'+family,family,material:material(key)},map=layout(0,seed,1,630,seed,recipe),field=map.field,n=field.resolution,extent=n*field.step/2,stride=n+1
   const baseline=field.heights.slice(),off=finishSteps(terrainSurfaceSteps({field:{...field,geologyCover:undefined},extent,maskAt,obstacles:map.obstacles}))
   const start=performance.now(),token=createGeologyCover(field),elapsed=performance.now()-start,weights=copyGeologyCoverWeights(token,n,field.heights),expected=weights.slice()
   assert.deepEqual(field.heights,baseline);assert.equal(field.geologyCover,token);assert.ok(weights instanceof Uint8Array)
   const cold=finishSteps(layoutSteps(0,seed,1,630,seed,structuredClone(genesisCheckpoint(field.genesis,map.formation)),recipe)).field
   assert.notEqual(cold.geologyCover,token);assert.deepEqual(cold.geologyCover.metadata,token.metadata);assert.equal(cold.genesis.restored,true)
   assert.deepEqual(copyGeologyCoverWeights(cold.geologyCover,cold.resolution,cold.heights,cold),expected)
   assert.equal(token.metadata.identity,map.formation);assert.equal(token.metadata.familyKey,key);assert.equal(token.metadata.coverLedgerVersion,1)
   const count=weights.reduce((s,v)=>s+(v>0),0);assert.ok(count>0&&count<300)
   weights.fill(255);assert.deepEqual(copyGeologyCoverWeights(token,n,field.heights),expected)
   assert.throws(()=>geologyCoverMetadata(token,n,field.heights.slice()),/foreign/i)
   assert.throws(()=>createGeologyCover({...field}),/foreign/i)
   assert.throws(()=>finishSteps(terrainSurfaceSteps({field:{...field,geologyCover:token},extent,maskAt})),/foreign/i)
   const on=finishSteps(terrainSurfaceSteps({field,extent,maskAt,obstacles:map.obstacles}))
   try{
     for(const k of Object.keys(off.attributes))assert.deepEqual(array(off,k),array(on,k))
     assert.deepEqual(on.index.array,off.index.array);assert.equal(on.attributes.geologyCoverWeight.normalized,true);assert.equal(on.attributes.geologyCoverWeight.itemSize,1);assert.deepEqual(array(on,'geologyCoverWeight'),expected);assert.equal(on.userData.geologyCover,token.metadata)
     const depth=materialAffinity(materialCatalogue[key].recipe).w
     function raw(x,z){const q=field.geologyExposure.sampleOpticalAt(x,z);return q&&q.residualCoverM>0?(q.underlyingCandidate?.weights?.[2]??0)*Math.max(0,1-q.residualCoverM/depth):0}
     let measured=0,over=0,nonzero=0,max=0,mean=0
     for(let j=53*8;j<=75*8;j++)for(let i=33*8;i<=51*8;i++){
       const u=i/8,v=j/8,k=Math.floor(v)*stride+Math.floor(u),a=u-Math.floor(u),b=v-Math.floor(v)
       const value=(a+b<=1?(1-a-b)*expected[k]+a*expected[k+1]+b*expected[k+stride]:(1-a)*expected[k+stride]+(1-b)*expected[k+1]+(a+b-1)*expected[k+stride+1])/255
       const limit=raw(u*field.step-extent,v*field.step-extent)
       if(value>limit+1e-9)over++;if(value>0)nonzero++
       max=Math.max(max,value);mean+=value;measured++
     }
     assert.equal(over,0,'sampled native triangle upper envelope, not continuous warranty')
     for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)if(expected[j*stride+i])assert.ok(raw(i*field.step-extent,j*field.step-extent)>=expected[j*stride+i]/255-1e-9)
     const cells=96
     for(const [x,z] of [[0,0],[1,0],[0,1],[1,1]]){
       const tile=finishSteps(terrainSectorSteps({field,x,z,cells,maskAt}))
       try{assert.equal(tile.geometry.userData.geologyCover,token.metadata);const bytes=array(tile.geometry,'geologyCoverWeight');for(let j=0;j<=cells;j++)assert.deepEqual(bytes.subarray(j*(cells+1),(j+1)*(cells+1)),expected.subarray((z*cells+j)*stride+x*cells,(z*cells+j)*stride+x*cells+cells+1))}finally{tile.geometry.dispose()}
     }
     // Nonzero shared border proof directly slices two neighboring native
     // local grids around an actual nonzero vertex without changing terrain.
     const nonzeroIndex=expected.findIndex(v=>v>0),gx=nonzeroIndex%stride,gz=Math.floor(nonzeroIndex/stride),size=8,left=gx-size,top=gz-4
     const leftHeights=new Float32Array((size+1)**2),rightHeights=new Float32Array((size+1)**2)
     const one=sliceGeologyCover(token,n,field.heights,left,top,size,leftHeights,field),two=sliceGeologyCover(token,n,field.heights,gx,top,size,rightHeights,field)
     const bytesA=copyGeologyCoverWeights(one,size,leftHeights),bytesB=copyGeologyCoverWeights(two,size,rightHeights)
     for(let j=0;j<=size;j++)assert.equal(bytesA[j*(size+1)+size],bytesB[j*(size+1)])
     assert.ok(bytesA[4*(size+1)+size]>0)
     assert.throws(()=>stageTerrainSurfaceEdit({mesh:{geometry:on},field,extent,maskAt,sector:{refreshPositions(){}},horizon:{refreshHeights(){}}}),/Read-only/)
     const history=field.genesis;field.genesis={...history}
     try{assert.throws(()=>copyGeologyCoverWeights(token,n,field.heights),/Stale/);assert.throws(()=>finishSteps(terrainSurfaceSteps({field,extent,maskAt})),/Stale/)}finally{field.genesis=history}
     assert.deepEqual(field.heights,baseline)
     console.log('native apparent cover',JSON.stringify({family,depth,count,measured,over,nonzero,max,mean:mean/measured,cachedAccessMs:elapsed}))
   }finally{off.dispose();on.dispose()}
 }
})
