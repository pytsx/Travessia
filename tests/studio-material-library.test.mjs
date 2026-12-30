import test from 'node:test'
import assert from 'node:assert/strict'
import biomes from '../engine/assets/materials/biomes-v1.json' with {type:'json'}
import finishes from '../engine/assets/materials/distinct-finishes-v1.json' with {type:'json'}
import structures from '../engine/assets/materials/structure-v2.json' with {type:'json'}
import wood from '../engine/assets/materials/wood-bark-v1.json' with {type:'json'}
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {surfaceRecipe} from '@travessia/engine/pbr-surfaces'
import {studioMaterialAssets,materialAsset,materialDraftKey,applySurfaceSelection} from '../studio/material-library.js'
import {compileLibrary,saveRecipe} from '../studio/authoring/library.js'
import {blank,validate} from '../studio/world.js'
import {history} from '../studio/history.js'
const object=(id,kind='block')=>({id,kind,solid:true,x:id,y:0,z:3,yaw:0,scale:1})
test('the original ten recipes and new bark recipe are in the existing content catalogue',()=>{
 const source=[...biomes.items,...finishes.items,...wood.items,...structures.items]
 assert.equal(studioMaterialAssets.length,18);assert.equal(new Set(studioMaterialAssets.map(e=>e.type)).size,18)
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
 const compiled=compileLibrary(JSON.parse(JSON.stringify(doc)));assert.equal(compiled.bindings.length,structural?7:11)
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
