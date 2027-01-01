import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createHash} from 'node:crypto'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {materialCatalogue} from '../engine/src/material-catalogue.js'
import {terrainSurfaceSteps} from '../engine/src/terrain-surface.js'
import {finishSteps} from '../engine/src/preparation.js'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {forestMaterialProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
import {spatialTerrainArrays} from '../engine/src/spatial-material.js'
const seed=234890,base={version:3,key:'selva-630-cover/3/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,historyDetail:'transport-cover-v1'}
const material=key=>{const c=materialCatalogue[key].recipe,m=c.morphology;return {key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}
const maskAt=(x,z,ny,o)=>{o[0]=.22+.5*(1-ny);o[1]=o[2]=1}
const options={recipe:{seed,...forestMaterialProfile({}, {spatial:true})},quality:0,regionalWetness:{bounds:{minX:-72,maxX:72,minZ:-72,maxZ:72},formationAt:()=>.4,relations:true},depositMaterial:'river-sand'}
const compile=(m,cap=16)=>{const shader={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};m.onBeforeCompile(shader,{capabilities:{maxTextures:cap}});return shader}
const digest=(s)=>{const h=createHash('sha256');for(const x of s.maps)h.update(x.image.data);const shader=compile(s.material);return h.update(shader.vertexShader).update(shader.fragmentShader).update(s.material.customProgramCacheKey()).digest('hex')}
test('native opt-in cover uses fourth pooled recipe and same two arrays, unchanged original layers and deposit',()=>{
 const off=proceduralTerrainMaterial(options)
 try{
   assert.equal(digest(off),'3aa296a813819bb55a07f1cf877e9260b3ff6ebdbcf090f22bcf401e37a7e48f')
   const old=compile(off.material),bytes=128*128*4
   for(const [family,key] of [['shale','split-shale'],['tuff','porous-tuff']]){
     const map=layout(0,seed,1,630,seed,{...base,key:base.key+'/'+family,family,material:material(key)}),field=map.field,token=field.geologyCover,n=field.resolution,extent=n*field.step/2
     assert.ok(token);assert.equal(token.metadata.familyKey,key)
     const opts={...options,geologyCover:{field,token}}
     const geometry=finishSteps(terrainSurfaceSteps({field,extent,maskAt,obstacles:map.obstacles}))
     const events=[]
     const m=proceduralTerrainMaterial(opts)
     const disposed=new Map(m.maps.map(t=>[t,0]))
     for(const t of disposed.keys())t.addEventListener('dispose',()=>disposed.set(t,disposed.get(t)+1))
     try{
       assert(m.validateGeologyCoverGeometry(geometry))
       const s=compile(m.material),u=s.uniforms,prev=old.uniforms
       assert.equal(u.relationProfiles.value.length,4)
       assert.equal(u.terrainMaterialColors.value.image.depth,4)
       assert.equal(u.spatialMossSignals.value.image.depth,8)
       assert.equal(u.geologyCoverFrequency.value,5/materialCatalogue[key].recipe.detail.meters)
       assert.deepEqual(m.material.userData.spatialTerrain.layers,[4,8])
       assert.equal(m.material.userData.spatialTerrain.textureBytes,1048560)
       assert.equal(m.material.userData.spatialTerrain.copyBytes,786432)
       assert.equal(Object.keys(u).filter(k=>u[k].value?.isTexture).length,Object.keys(prev).filter(k=>prev[k].value?.isTexture).length)
       assert.equal(u.terrainDepositColor.value,m.maps[9])
       assert.equal(u.terrainDepositNormal.value,m.maps[10])
       for(let i=0;i<12;i++)assert.deepEqual(m.maps[i].image.data,off.maps[i].image.data)
       assert.deepEqual(u.terrainMaterialColors.value.image.data.subarray(0,3*bytes),prev.terrainMaterialColors.value.image.data)
       assert.deepEqual(u.spatialMossSignals.value.image.data.subarray(0,3*bytes),prev.spatialMossSignals.value.image.data.subarray(0,3*bytes))
       assert.deepEqual(u.spatialMossSignals.value.image.data.subarray(4*bytes,7*bytes),prev.spatialMossSignals.value.image.data.subarray(3*bytes,6*bytes))
       assert.deepEqual(u.terrainMaterialColors.value.image.data.subarray(3*bytes),m.maps[12].image.data)
       assert.deepEqual(u.spatialMossSignals.value.image.data.subarray(3*bytes,4*bytes),m.maps[13].image.data)
       assert.notEqual(m.material.customProgramCacheKey(),off.material.customProgramCacheKey())
       assert.match(s.vertexShader,/attribute float geologyCoverWeight/)
       assert(!s.vertexShader.includes('\\\\n'));assert(!s.fragmentShader.includes('\\\\n'))
       assert.match(s.fragmentShader,/relationProfiles\[4\]/)
       assert.match(s.fragmentShader,/terrainBlend\*=1\.-possibility;/)
       assert.match(s.fragmentShader,/terrainBlend.x\+=possibility\*cavity/)
       assert.match(s.fragmentShader,/speciesWeight=possibility\*\(1\.-cavity\)/)
       assert.match(s.fragmentShader,/speciesDx=dFdx\(speciesUV\),speciesDy=dFdy\(speciesUV\);[\s\S]*if\(possibility>0\.\)[\s\S]*textureGrad\(terrainMaterialColors/)
       assert.match(s.fragmentShader,/terrainLayer\(3,speciesUV,7\.,speciesWeight/)
       assert.match(s.fragmentShader,/mapN = normalize\([^;]+speciesWeight\)/)
       assert.match(s.fragmentShader,/dryRoughness=[^;]+speciesN.a\*speciesWeight/)
       assert.match(s.fragmentShader,/visibility=[^;]+speciesBase.a\*speciesWeight/)
       assert.match(s.fragmentShader,/spatialCoatHeight\*=1\.-terrainDepositBlend/)
       assert.throws(()=>compile(m.material,15),/sampler budget/)
       assert.throws(()=>m.setMaterialResponse(false),/requires native material relations/)
       assert.throws(()=>m.validateGeologyCoverGeometry(new T.BufferGeometry()),/Foreign/)
       const history=field.genesis;field.genesis={...history}
       try{assert.throws(()=>m.validateGeologyCoverGeometry(geometry),/Stale/)}finally{field.genesis=history}
       console.log('cover',JSON.stringify({family,bytes:m.bytes,baseline:off.bytes,samplerUniforms:Object.keys(u).filter(k=>u[k].value?.isTexture).length,geometryVertices:geometry.attributes.position.count}))
     }finally{geometry.dispose();m.release();m.release()}
     assert([...disposed.values()].every(v=>v===1))
     assert.throws(()=>m.validateGeologyCoverGeometry(geometry),/released/)
     let marks=0
     const reject=(o)=>assert.throws(()=>proceduralTerrainMaterial({...opts,...o,preparationMark:()=>marks++}),/geology cover/i)
     reject({geologyCover:{field:{...field},token}});reject({geologyCover:{field,token:{metadata:token.metadata}}})
     reject({regionalWetness:{...opts.regionalWetness,living:true}});reject({regionalWetness:{...opts.regionalWetness,relations:false}});reject({regionalWetness:{...opts.regionalWetness,uvMeters:4}});reject({pool:{}})
     assert.equal(marks,0,'admission before any bake')
     const iterator=proceduralTerrainMaterialSteps({...opts,preparationMark:k=>{events.push(k);if(k==='pbr-geology-cover')throw Error('cover bake stop')}})
     assert.throws(()=>finishSteps(iterator),/cover bake stop/);assert(events.includes('pbr-geology-cover'))
     const history=field.genesis
     try{assert.throws(()=>proceduralTerrainMaterial({...opts,preparationMark:k=>{if(k==='pbr-geology-cover')field.genesis={...history}}}),/Stale/)}finally{field.genesis=history}
   }
   assert.throws(()=>spatialTerrainArrays([...Array(4)].map(()=>off.maps[0]),[...Array(4)].map(()=>off.maps[1]),old.uniforms.spatialMossSignals.value),/inputs/)
 }finally{off.release()}
})
