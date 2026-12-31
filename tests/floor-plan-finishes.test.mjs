import test from 'node:test'
import assert from 'node:assert/strict'
import {createFloorPlan,compileFloorPlan,editFloorPlan,readFloorPlan,floorSession} from '@travessia/engine/floor-plan'
import {surfaceRecipe,surfacePool,surfaceBytes} from '@travessia/engine/pbr-surfaces'
import {materialCatalogue} from '@travessia/engine/material-catalogue'

const env={height:()=>2}
const room=()=>editFloorPlan(floorSession(createFloorPlan({seed:41})),{kind:'room',from:{x:.75,z:.75}},env).session
const recipe=materialCatalogue['polished-walnut'].recipe
const choose=(s,kind)=>compileFloorPlan(s.doc).find(p=>p.kind===kind)
const paint=(s,p,slot,value=recipe,ports=env)=>editFloorPlan(s,{kind:'finish',key:p.key,level:p.level,slot,recipe:value},ports)
const planSignature=doc=>compileFloorPlan(doc).map(({key,kind,x,y,z,level,source,colliders,triangles})=>({key,kind,x,y,z,level,source,colliders,triangles}))
const geometrySignature=instance=>instance.root.children.map(m=>({name:m.name,attributes:Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,a])=>[k,Array.from(a.array)])),index:Array.from(m.geometry.index.array)}))

test('unpainted v1 bytes stay unchanged; first optical command upgrades lazily and never touches structural permit, foundation or cost delta',()=>{
 const s=room(),legacy=JSON.stringify(s.doc),floor=choose(s,'floor'),wall=choose(s,'wall'),slot=floor.finishSlots.includes('wood')?'wood':floor.finishSlots[0]
 assert.equal(s.doc.version,1);assert.equal(JSON.stringify(readFloorPlan(JSON.parse(legacy))),legacy)
 assert(!Object.hasOwn(s.doc,'surfaces'));assert.equal(JSON.stringify(s.doc.parts[0]),JSON.stringify(JSON.parse(legacy).parts[0]))
 let receipts=0
 const guarded={height(){throw Error('paint must not sample terrain')},permit(){throw Error('paint must not check collision')},permitFinish(p){receipts++;assert.equal(p.key,floor.key);assert.deepEqual(p.finishRecipes[slot],recipe)}}
 const r=paint(s,floor,slot,recipe,guarded),next=r.session
 assert.equal(receipts,1);assert.equal(next.doc.version,2);assert.equal(r.added.length,0);assert.equal(r.removed.length,0);assert.equal(r.updated.length,0);assert.equal(r.repainted.length,1)
 assert.deepEqual(planSignature(next.doc),planSignature(s.doc))
 assert.equal(JSON.stringify(s.doc),legacy)
 assert(Object.isFrozen(next.doc.surfaces)&&Object.isFrozen(next.doc.parts.find(p=>p.finish).finish))
 const saved=JSON.stringify(next.doc),restored=readFloorPlan(JSON.parse(saved));assert.equal(JSON.stringify(restored),saved)
 assert.deepEqual(compileFloorPlan(restored).find(p=>p.key===floor.key).finishRecipes[slot],recipe)
 assert.deepEqual(choose(next,'wall').finishRecipes,wall.finishRecipes)
 const same=paint(next,floor,slot,recipe,guarded);assert.equal(same.session,next);assert.equal(same.repainted.length,0)
 const undo=editFloorPlan(next,{kind:'undo'},{...guarded,permitFinish:p=>{assert.deepEqual(p.finishRecipes,{})}})
 assert.equal(JSON.stringify(undo.session.doc),legacy);assert.equal(undo.repainted.length,1);assert.equal(undo.added.length+undo.removed.length,0)
 const redo=editFloorPlan(undo.session,{kind:'redo'},guarded);assert.equal(JSON.stringify(redo.session.doc),saved)
})

test('real compiled architecture borrows exact procedural recipe, retains every geometry byte and collider, and releases only the lease owner',()=>{
 const s=room(),floor=choose(s,'floor'),slot=floor.finishSlots.includes('wood')?'wood':floor.finishSlots[0]
 const next=paint(s,floor,slot).session,painted=compileFloorPlan(next.doc).find(p=>p.key===floor.key)
 const pool=surfacePool({budgetBytes:surfaceBytes(0)}),lease=pool.acquire(painted.finishRecipes[slot],0)
 let disposed=0;lease.material.addEventListener('dispose',()=>disposed++)
 const base=floor.instantiate(),candidate=painted.instantiate({materials:{[slot]:lease.material}})
 try{
  assert.deepEqual(geometrySignature(candidate),geometrySignature(base))
  assert.deepEqual(painted.colliders,floor.colliders);assert.equal(painted.triangles,floor.triangles)
  assert(candidate.root.children.filter(m=>m.name===slot).every(m=>m.material===lease.material))
  assert(candidate.root.children.some(m=>m.name===slot&&m.material.map.isTexture&&m.material.normalMap.isTexture))
  assert.deepEqual(lease.recipe,recipe)
  candidate.dispose();candidate.dispose();assert.equal(disposed,0)
  lease.release();assert.equal(disposed,1);assert.equal(pool.stats.bytes,0)
 }finally{base.dispose();candidate.dispose();lease.release();pool.dispose()}
})

test('shared exact recipes, clear/erase/undo and replacement keep finish history coherent and prune orphan recipes',()=>{
 let s=room();const wall=choose(s,'wall'),floor=choose(s,'floor'),a=wall.finishSlots[0],b=floor.finishSlots[0]
 s=paint(s,wall,a).session;s=paint(s,floor,b).session
 assert.equal(Object.keys(s.doc.surfaces).length,1)
 const before=JSON.stringify(s.doc),erase=editFloorPlan(s,{kind:'erase',from:{x:wall.x,z:wall.z},key:wall.key,level:wall.level},env)
 assert.equal(erase.removed.length,1);assert.equal(Object.keys(erase.session.doc.surfaces).length,1)
 const undo=editFloorPlan(erase.session,{kind:'undo'},env);assert.equal(JSON.stringify(undo.session.doc),before)
 const clear=paint(undo.session,floor,b,null);assert.equal(clear.added.length+clear.removed.length,0);assert.equal(Object.keys(clear.session.doc.surfaces).length,1)
 const final=paint(clear.session,wall,a,null);assert.equal(Object.keys(final.session.doc.surfaces).length,0);assert.equal(final.session.doc.version,2)
 assert(final.session.doc.parts.every(p=>!p.finish))
 const back=editFloorPlan(final.session,{kind:'undo'},env);assert.deepEqual(compileFloorPlan(back.session.doc).find(p=>p.key===wall.key).finishRecipes[a],recipe)
 assert.equal(back.repainted.length,1)
})

test('v2 validation rejects unsupported slot, opacity mismatch, dangling/orphan recipe, invalid recipe and over-budget library before structural change',()=>{
 const s=room(),wall=choose(s,'wall'),slot=wall.finishSlots[0]
 assert.throws(()=>paint(s,wall,'bogus'),/Acabamento não existe/)
 assert.throws(()=>paint(s,{...wall,level:7},slot),/Aponte/)
 assert.throws(()=>paint(s,wall,slot,{...recipe,opacity:.5}),/opaco/)
 assert.throws(()=>paint(s,wall,slot,{...recipe,seed:-1}),RangeError)
 const n=paint(s,wall,slot).session.doc,p=JSON.parse(JSON.stringify(n))
 const malformed=structuredClone(p),part=malformed.parts.find(q=>q.finish)
 part.finish[slot]='surface-32';assert.throws(()=>readFloorPlan(malformed),/sem receita/)
 const orphan=structuredClone(p);orphan.surfaces['surface-2']=surfaceRecipe({...recipe,seed:123});assert.throws(()=>readFloorPlan(orphan),/sem vínculo/)
 const wrong=structuredClone(p);wrong.parts.find(q=>q.finish).finish={glass:'surface-1'};assert.throws(()=>readFloorPlan(wrong),/não existe/)
 const oldVersion=structuredClone(p);oldVersion.version=1;assert.throws(()=>readFloorPlan(oldVersion),RangeError)
 const over=structuredClone(p);for(let i=2;i<=33;i++)over.surfaces['surface-'+i]={...recipe,seed:i};assert.throws(()=>readFloorPlan(over),/Biblioteca/)
 const old=JSON.stringify(s.doc);assert.throws(()=>paint(s,wall,slot,recipe,{permitFinish(){throw Error('Fora da obra')}}),/Fora da obra/);assert.equal(JSON.stringify(s.doc),old)
})

test('budget is bounded by live distinct visual recipes; replacing a sole-use recipe at capacity is allowed',()=>{
 let s=editFloorPlan(floorSession(createFloorPlan({seed:41})),{kind:'floor',from:{x:.75,z:.75},to:{x:8.25,z:8.25}},env).session
 const floors=compileFloorPlan(s.doc),slot=floors[0].finishSlots[0]
 assert(floors.length>=33)
 for(let i=0;i<32;i++)s=paint(s,floors[i],slot,{...recipe,seed:i+1}).session
 assert.equal(Object.keys(s.doc.surfaces).length,32)
 const before=JSON.stringify(s.doc)
 assert.throws(()=>paint(s,floors[32],slot,{...recipe,seed:100}),/Limite/)
 assert.equal(JSON.stringify(s.doc),before)
 const replaced=paint(s,floors[0],slot,{...recipe,seed:101}).session
 assert.equal(Object.keys(replaced.doc.surfaces).length,32)
 assert.equal(compileFloorPlan(replaced.doc)[0].finishRecipes[slot].seed,101)
 const old=editFloorPlan(replaced,{kind:'undo'},env);assert.equal(JSON.stringify(old.session.doc),before)
})

test('a real window glass slot may use an optical translucent recipe, replacing the window with a wall removes its finish and undo restores it',()=>{
 const s=room(),window=choose(s,'window')
 assert(window.finishSlots.includes('glass'))
 const glass=surfaceRecipe({version:1,preset:'glass',seed:7,opacity:.6})
 const next=paint(s,window,'glass',glass).session
 const {x,z,level,turn}=next.doc.parts.find(p=>p.kind==='window')
 // Same authored edge cell and orientation. Actual structural replacement
 // is still priced/validated by the original floor-plan transaction.
 const g=next.doc.grid,p={x:(x+(turn?0:.5))*g,z:(z+(turn?.5:0))*g}
 const changed=editFloorPlan(next,{kind:'wall',from:p,turn,level},env)
 assert.equal(changed.added.length,1);assert.equal(changed.removed.length,1);assert.equal(changed.repainted.length,0)
 assert.equal(Object.keys(changed.session.doc.surfaces).length,0)
 const undo=editFloorPlan(changed.session,{kind:'undo'},env)
 assert.deepEqual(compileFloorPlan(undo.session.doc).find(p=>p.key===window.key).finishRecipes.glass,glass)
})

test('structural edit may eliminate an existing piece slot (exterior door treads) without leaving dangling recipe or blocking construction',()=>{
 let s=floorSession(readFloorPlan({...createFloorPlan({seed:41}),parts:[
  {kind:'floor',level:0,turn:0,x:0,z:0,deck:2.6,base:1.95},
  {kind:'door',level:0,turn:0,x:0,z:0},
 ]}))
 const door=choose(s,'door');assert(door.finishSlots.includes('wood'),'real exterior treads')
 s=paint(s,door,'wood').session
 const r=editFloorPlan(s,{kind:'floor',from:{x:.75,z:-.75}},{height:()=>2,permitFinish(){throw Error('structural edit must not need extra optical permit')}})
 assert.equal(r.added.length,1);assert.equal(Object.keys(r.session.doc.surfaces).length,0)
 assert(!choose(r.session,'door').finishSlots.includes('wood'));assert.deepEqual(choose(r.session,'door').finishRecipes,{})
 const restored=editFloorPlan(r.session,{kind:'undo'},env)
 assert.deepEqual(choose(restored.session,'door').finishRecipes.wood,recipe)
})
