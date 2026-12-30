import test from 'node:test'
import assert from 'node:assert/strict'
import {createFloorPlan,compileFloorPlan,floorSession,editFloorPlan} from '@travessia/engine/floor-plan'
import {constructionCatalogue,catalogueDrag} from '../src/construction-catalogue.js'

test('catalogue previews are actual compiler geometry and finishes with no document mutation',()=>{
 const doc=createFloorPlan({grid:1.5,storey:2.4,seed:4172}),roots=[],before=structuredClone(doc)
 const entries=constructionCatalogue(doc,root=>{
  const meshes=[];root.traverse(m=>{if(m.isMesh)meshes.push({name:m.name,color:'#'+m.material.color.getHexString(),triangles:(m.geometry.index?.count??m.geometry.attributes.position.count)/3})})
  assert(meshes.length&&meshes.every(m=>m.triangles>0))
  roots.push({root,meshes})
  return 'sample-'+roots.length
 })
 assert.deepEqual(doc,before);assert.equal(compileFloorPlan(doc).length,0)
 assert.deepEqual(Object.keys(entries).sort(),['room','floor','wall','door','window','roof','stairs'].sort())
 // Each shown sample has exactly the real parts/material slots, not an icon.
 for(const e of Object.values(entries)){
  const {root,meshes}=roots[Number(e.image.slice(7))-1]
  assert.equal(root.children.length,0,'temporary geometry disposed after preview')
  assert(e.finishes.length>0)
  for(const f of e.finishes)assert(meshes.some(m=>m.name===f.slot&&m.color===f.color))
 }
 const actual=editFloorPlan(floorSession(doc),{kind:'room',from:{x:.75,z:.75}},{height:()=>1})
 assert.equal(roots[0].meshes.reduce((n,m)=>n+m.triangles,0),actual.added.reduce((n,p)=>n+p.triangles,0))
 assert(entries.window.finishes.some(f=>f.slot==='glass'))
 assert(entries.floor.finishes.some(f=>f.slot==='wood'))
})

test('catalogue pointer identity: click is not drag; drag has one selected preview and one drop',()=>{
 const trace=[],drag=catalogueDrag({select:k=>trace.push(['select',k]),preview:e=>trace.push(['preview',e.clientX]),leave:()=>trace.push(['leave']),drop:e=>trace.push(['drop',e.clientX])})
 const e=(x,id=1)=>({pointerId:id,button:0,clientX:x,clientY:10})
 assert(drag.begin('floor',e(10)));assert(!drag.end(e(12),true));assert.deepEqual(trace,[])
 assert(!drag.begin('erase',e(10)));assert(drag.begin('floor',e(10)))
 assert(!drag.move(e(50,2),true));assert(drag.move(e(20),false));assert(drag.move(e(30),true))
 assert(drag.end(e(35),true));assert(!drag.end(e(35),true))
 assert.deepEqual(trace,[['select','floor'],['leave'],['preview',30],['preview',35],['drop',35]])
})
test('catalogue cancel, dropping over HUD, and foreign pointers cannot commit',()=>{
 const trace=[],drag=catalogueDrag({select:k=>trace.push(k),preview:()=>trace.push('preview'),leave:()=>trace.push('leave'),drop:()=>trace.push('drop')})
 const e=(x,id=1)=>({pointerId:id,button:0,clientX:x,clientY:10})
 assert(drag.begin('wall',e(1)));drag.move(e(40),true);assert(!drag.cancel(7));assert(drag.cancel(1));assert(!drag.end(e(40),true))
 assert(drag.begin('roof',e(1)));drag.move(e(50),true);assert(drag.end(e(50),false))
 assert(!trace.includes('drop'));assert.equal(trace.filter(x=>x==='leave').length,3)
})
