import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Texture,Vector3} from 'three'
import {compileVfx,createVfx} from '../engine/src/vfx.js'

const recipe=compileVfx({version:2,id:'prepared-resource-set',components:[
 {id:'chips',type:'fragments',burst:5,life:.2,speed:1,size:.05,color:'#ff9833',duration:.05},
 {id:'mark',type:'decal',size:.5,color:'#ff9833',duration:1,blend:'alpha'},
 {id:'card',type:'sprite',size:.2,color:'#ff9833',duration:1},
 {id:'halo',type:'textureHalo',texture:'light',size:.5,color:'#ff9833',duration:1},
]})
test('prepare warms only declared native geometry/halo groups, before clocks and no runtime global RNG/allocations',()=>{
 const scene=new Scene(),tex=new Texture(),fx=createVfx(scene,{particles:32,effects:2,segments:64,spheres:2,instances:16,halos:2,textures:{light:tex}})
 const prepared=fx.prepare([recipe]);assert.deepEqual(prepared,{geometryBatches:3,haloSlots:2});const children=scene.children.length
 assert.ok(scene.children.every(o=>!o.visible));assert.deepEqual(fx.prepare([recipe]),prepared);assert.equal(scene.children.length,children)
 const old=Math.random;let draws=0
 try{Math.random=()=>{draws++;return .5};const id=fx.play(recipe,{position:new Vector3(0,1,-3)});assert.ok(id);fx.update(.1,new Vector3());assert.ok(fx.stats.instances>0);assert.equal(fx.stats.halos,1);assert.equal(scene.children.length,children);assert.equal(draws,0);assert.throws(()=>fx.prepare([recipe]),/before playback/)}finally{Math.random=old;fx.dispose();tex.dispose()}
 assert.equal(scene.children.length,0)
})
test('prepare validates full declared resource set atomically, no arbitrary object or missing texture',()=>{
 const scene=new Scene(),fx=createVfx(scene,{particles:8,effects:1,segments:16,spheres:1,instances:1})
 const count=scene.children.length;assert.throws(()=>fx.prepare([recipe]),/Missing VFX halo resource/);assert.equal(scene.children.length,count)
 assert.throws(()=>fx.prepare([{}]),/before playback/);assert.equal(scene.children.length,count);fx.dispose()
})
