import test from 'node:test'
import assert from 'node:assert/strict'
import biomes from '../engine/assets/materials/biomes-v1.json' with {type:'json'}
import finishes from '../engine/assets/materials/distinct-finishes-v1.json' with {type:'json'}
import structures from '../engine/assets/materials/structure-v2.json' with {type:'json'}
import wood from '../engine/assets/materials/wood-bark-v1.json' with {type:'json'}
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe,surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {proceduralTerrainRecipe} from '@travessia/engine/procedural-terrain'
import {paintPacked} from '../engine/src/pbr-texture.js'
import {uncoatSpatialMossRecipe} from '../engine/src/spatial-material.js'
import {materialAffinity,materialResponseAt} from '../engine/src/material-relations.js'
import {createHash} from 'node:crypto'
import {studioMaterialAssets,materialAsset,materialDraftKey,applySurfaceSelection} from '../studio/material-library.js'
import {compileLibrary,saveRecipe} from '../studio/authoring/library.js'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
const object=(id,kind='block')=>({id,kind,solid:true,x:id,y:0,z:3,yaw:0,scale:1})
test('the existing eighteen recipes and genuine porous tuff are in the existing content catalogue',()=>{
 const source=[...biomes.items,...finishes.items,...wood.items,...structures.items]
 assert.equal(studioMaterialAssets.length,19);assert.equal(new Set(studioMaterialAssets.map(e=>e.type)).size,19)
 for(const {key,label,recipe} of source){const entry=materialAsset(key);assert.equal(entry,materialCatalogue[key]);assert.equal(entry.label,label);assert.deepEqual(entry.recipe,surfaceRecipe(recipe));assert.ok(studioMaterialAssets.some(a=>a.material===key&&a.name===label));assert.ok(Object.isFrozen(entry.recipe))}
 assert.equal(materialAsset('__proto__'),null);assert.equal(materialAsset('invalid'),null)
})
test('catalogue selection does not overwrite edited project recipes; native atomic apply, undo, redo, roundtrip',()=>{
 const doc={...blank(),entities:[object(1),object(2,'ball'),object(3,'actor')]},entry=materialAsset('dry-loam')
 saveRecipe(doc,'surface',entry.key,{...entry.recipe,seed:10});const old=structuredClone(doc.studioRecipes.items[0])
 const key=materialDraftKey(doc,entry);assert.equal(key,'dry-loam-2');const edits=history(doc,{validate,load:validate})
 edits.edit(d=>applySurfaceSelection(d,key,entry.recipe,1));assert.deepEqual(edits.document.studioRecipes.items[0],old)
 assert.equal(materialDraftKey(edits.document,entry),key);assert.equal(compileLibrary(edits.document).bindings[0].target,1)
 const applied=JSON.parse(JSON.stringify(edits.document));validate(applied);assert.deepEqual(compileLibrary(applied).bindings[0].plan,entry.recipe)
 edits.undo();assert.equal(edits.document.studioRecipes.links.length,0);assert.equal(edits.document.studioRecipes.items.length,1)
 edits.redo();assert.deepEqual(edits.document,applied)
 assert.throws(()=>applySurfaceSelection(applied,key,entry.recipe,3),/Selecione/);assert.deepEqual(applied,edits.document)
 edits.edit(d=>applySurfaceSelection(d,'smoked-glass',materialAsset('smoked-glass').recipe,1));assert.equal(edits.document.studioRecipes.links.length,1);assert.equal(compileLibrary(edits.document).bindings[0].plan.opacity,.38)
})
for(const structural of [false,true])test('material library roundtrip within the twelve binding limit / structural '+structural,()=>{
 const entries=Object.values(materialCatalogue).filter(e=>!!e.recipe.morphology===structural)
 const doc={...blank(),entities:entries.map((_,i)=>object(i+1,['block','ball','target','platform'][i%4]))}
 entries.forEach((entry,i)=>applySurfaceSelection(doc,entry.key,entry.recipe,i+1));validate(doc)
 const compiled=compileLibrary(JSON.parse(JSON.stringify(doc)));assert.equal(compiled.bindings.length,structural?8:11)
 for(const b of compiled.bindings)assert.deepEqual(b.plan,materialCatalogue[b.key].recipe)
})

test('bark density survives the ordinary material authoring contract and catalogue remains immutable',()=>{
 const entry=materialAsset('forest-bark'),raw={...entry.recipe,detail:{...entry.recipe.detail,barkDensity:1.15}}
 const doc={...blank(),entities:[object(1)]}
 applySurfaceSelection(doc,entry.key,raw,1)
 const saved=JSON.parse(JSON.stringify(doc));validate(saved)
 const compiled=compileLibrary(saved),plan=compiled.bindings[0].plan
 assert.equal(plan.detail.barkDensity,1.15)
 assert.deepEqual(plan,surfaceRecipe(raw))
 assert.equal(Object.hasOwn(entry.recipe.detail,'barkDensity'),false)
})


test('porous tuff preserves the original #515 bare material, all older catalogue identities and terrain adapter bytes',()=>{
 const originalIds=['dry-loam','wet-loam','river-sand','fractured-scree','weathered-rock','polished-brass','glazed-porcelain','woven-wool','polished-walnut','smoked-glass','forest-bark','split-oak','ash-ridges','moss-bark','split-shale','moss-schist','porous-earth','moss-loam']
 assert.equal(createHash('sha256').update(JSON.stringify(originalIds.map(id=>[id,materialCatalogue[id].recipe]))).digest('hex'),'f85e06ffff772d6db60171c66f331ff330d9083b542d6a147c43498cd64adcee')
 // Exact historical raw material, not an alias. No coat in the catalogue;
 // physical density/friction are not PBR fields.
 const raw={version:1,preset:'stone',seed:49337,color:'#4a4135',accent:'#cec1a3',relief:.81,roughness:.83,variation:.91,
  detail:{version:1,meters:1,micro:1.28,chips:.16},morphology:{version:2,substrate:'stone',widthMm:139,depthMm:24,fissility:.26,strata:.16,porosity:.92,coarse:.32}}
 const entry=materialCatalogue['porous-tuff'],expected=surfaceRecipe(raw),shale=materialCatalogue['split-shale'].recipe
 assert.equal(entry.label,'Tufo poroso');assert.deepEqual(entry.recipe,expected)
 assert.deepEqual(structures.items.find(i=>i.key===entry.key).recipe,raw)
 assert.notDeepEqual(entry.recipe,materialCatalogue['weathered-rock'].recipe)
 assert.notDeepEqual(entry.recipe,shale);assert.equal(entry.recipe.morphology.coat,undefined)
 // Explicit zero gravel keeps the ordinary terrain default out. The
 // runtime adapter has distinct metadata, not a second catalogue recipe.
 const adapted=proceduralTerrainRecipe({seed:234890,frequencies:[5,5,5],layers:{rock:{...entry.recipe,detail:{...entry.recipe.detail,gravel:0}}}}).layers.rock
 assert.equal(adapted.detail.gravel,0);assert.equal(adapted.seed,expected.seed);assert.deepEqual(adapted.morphology,expected.morphology)
 const originalMaps=paintPacked(expected,128,true),adaptedMaps=paintPacked(adapted,128,true)
 assert.deepEqual(adaptedMaps,originalMaps)
 // Existing regional rock coat policy, derived only for the spatial atlas.
 // Coverage zero preserves packed colour/normal/roughness/visibility; ORM
 // height alpha changes only because its encoded range includes coat depth.
 const coated=surfaceRecipe({...expected,morphology:{...expected.morphology,coat:{kind:'moss',coverage:.62,thicknessMm:10}}})
 const maps=paintPacked(uncoatSpatialMossRecipe(coated),128,true)
 assert.deepEqual(maps[0],originalMaps[0]);assert.deepEqual(maps[1],originalMaps[1])
 for(let i=0;i<maps[2].length;i++)if(i%4!==3)assert.equal(maps[2][i],originalMaps[2][i])
 assert.notDeepEqual(maps[2],originalMaps[2]);assert.equal(entry.recipe.morphology.coat,undefined)
 const tuffProfile=materialAffinity(expected),shaleProfile=materialAffinity(shale)
 assert.ok(tuffProfile.x>shaleProfile.x)
 const dry={sediment:.1,wear:0,moisture:.1,rain:0,moss:.3},wet={...dry,moisture:.8,rain:.4,moss:.8}
 const a=materialResponseAt(tuffProfile,dry,.4,.5),b=materialResponseAt(tuffProfile,wet,.4,.5)
 assert.ok(b.diffuse<a.diffuse&&b.opportunity>a.opportunity)
})

test('porous tuff reuses the ordinary pooled lease and restores exact authored plan after persistence',()=>{
 const entry=materialAsset('porous-tuff'),doc={...blank(),entities:[object(1)]}
 applySurfaceSelection(doc,entry.key,entry.recipe,1);const saved=validate(JSON.parse(JSON.stringify(doc))),plan=compileLibrary(saved).bindings[0].plan
 assert.deepEqual(plan,entry.recipe)
 const pool=surfacePool({budgetBytes:surfaceBytes(0),packNormalRoughness:true})
 let a,b,c;try{
  a=pool.acquire(entry.recipe,0);b=pool.acquire(plan,0)
  assert.equal(a.material,b.material);assert.equal(pool.stats.materials,1)
  const texture=a.material.map,bytes=Uint8Array.from(texture.image.data);let retired=0
  texture.addEventListener('dispose',()=>retired++)
  a.release();a=null;assert.equal(retired,0);assert.equal(pool.stats.materials,1)
  b.release();b=null;assert.equal(retired,1);assert.equal(pool.stats.materials,0)
  c=pool.acquire(plan,0);assert.notEqual(c.material.map,texture);assert.deepEqual(c.material.map.image.data,bytes)
 }finally{a?.release();b?.release();c?.release();pool.dispose()}
})
