import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignFormation} from '../src/campaign-genesis.js'
import {soilSteps} from '../src/paisagem.js'
import {campaignWaterBedOptics} from '../src/water-presentation.js'
import {waterBedLight} from '../../../engine/src/water-bed-light.js'
import {materialCatalogue} from '../../../engine/src/material-catalogue.js'
import {finishSteps} from '../../../engine/src/preparation.js'
import {dispose} from '../../../engine/src/meshes.js'
const seed=234890,base={version:3,key:'selva-630-cover/3/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,historyDetail:'transport-cover-v1'}
const material=key=>{const c=materialCatalogue[key].recipe,m=c.morphology;return {key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}
const recipe=(family,key)=>({...base,key:base.key+'/'+family,family,material:material(key)})
const compile=m=>{const s={uniforms:{},vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};m.onBeforeCompile(s,{capabilities:{maxTextures:16}});return s}
const sky={starDir:{value:new T.Vector3(.4,.8,.2).normalize()},rain:{value:0},overcast:{value:0},night:{value:0}}
function mount(g){
 const scene=new T.Scene(),placeholder=new T.Texture(),a={tex:{tiles:Array(7).fill(placeholder)},mesh(s,geo,material){const m=new T.Mesh(geo,material);s.add(m);return m}}
 const bed=waterBedLight(campaignWaterBedOptics(g.i),sky)
 try{
   const draw=finishSteps(soilSteps(scene,a,g,{intersectsBox:()=>false},0,bed))
   const root=scene.children[0],strips=scene.children.filter(m=>m.name==='Visual river bank continuation')
   const cam=new T.PerspectiveCamera(64,1.6,.05,280);cam.position.set(-37,8,-16);cam.lookAt(-40,0,-24);cam.updateMatrixWorld()
   draw(cam)
   return {scene,root,strips,draw,cam,release(){dispose(scene,new Set([placeholder]));placeholder.dispose()}}
 }catch(error){dispose(scene,new Set([placeholder]));placeholder.dispose();throw error}
}
test('real native A/B/C study uses same Selva terrain/bed/moisture host, one scalar and shared lease across sectors and bank continuations',()=>{
 const old={location:globalThis.location,preview:globalThis.__RESEARCH_PREVIEW__,test:globalThis.__TEST__}
 const games=[],views=[]
 try{
  globalThis.__RESEARCH_PREVIEW__=true;globalThis.__TEST__=false;globalThis.location={search:'?matter=2&relations=1'}
  for(const form of [undefined,recipe('shale','split-shale'),recipe('tuff','porous-tuff')]){
    const data={...fresh('Dante · geology host',false),...campaignFormation(seed,630),origin:'fire'}
    const g=new Game(data,()=>{}, {geologyStudy:true,geologyFormation:form});games.push(g)
    assert.equal(g.i,0);const field=g.field,cover=field.geologyCover,m=mount(g);views.push(m)
    assert.equal(m.strips.length,2);assert.equal(m.scene.children.length,3)
    assert.equal(m.root.geometry.attributes.position.count,37249)
    const s=compile(m.root.material[0]),outside=compile(m.root.material[1]),u=s.uniforms
    assert.equal(u.terrainMaterialColors.value.image.depth,form?4:3)
    assert.equal(u.spatialMossSignals.value.image.depth,form?8:6)
    assert.equal(u.relationProfiles.value.length,form?4:3)
    assert.equal(u.terrainMoistureGrid.value.format,T.RGFormat)
    assert(u.terrainDepositColor&&u.bedLightClock&&u.bedLightOptics)
    assert.equal(outside.uniforms.terrainMaterialColors.value,u.terrainMaterialColors.value)
    assert.equal(outside.uniforms.spatialMossSignals.value,u.spatialMossSignals.value)
    assert.equal(outside.uniforms.terrainMoistureGrid.value,u.terrainMoistureGrid.value)
    if(form){
      assert.equal(m.root.geometry.userData.geologyCover,cover.metadata)
      const weights=m.root.geometry.attributes.geologyCoverWeight
      assert(weights.normalized&&weights.array.some(v=>v>0))
      assert.equal(weights.array.reduce((n,v)=>n+(v>0),0),form.family==='shale'?34:31)
      for(let j=0;j<=192;j++){assert.equal(weights.array[j*193],0);assert.equal(weights.array[j*193+192],0)}
      assert.match(s.fragmentShader,/speciesWeight/)
      assert.match(outside.fragmentShader,/speciesWeight/)
      assert.match(s.vertexShader,/waterBedDepth/)
    }else{assert.equal(cover,undefined);assert(!m.root.geometry.attributes.geologyCoverWeight);assert.doesNotMatch(s.fragmentShader,/speciesWeight/)}
    for(const strip of m.strips){
      const a=strip.geometry.attributes,sh=compile(strip.material)
      assert.equal(strip.material,m.root.material[1]);assert(a.waterBedDepth)
      assert.equal(sh.uniforms.terrainMaterialColors.value,u.terrainMaterialColors.value)
      assert.equal(sh.uniforms.spatialMossSignals.value,u.spatialMossSignals.value)
      assert.equal(sh.uniforms.terrainMoistureGrid.value,u.terrainMoistureGrid.value)
      if(form){assert.equal(strip.geometry.userData.geologyCover,cover.metadata);assert(a.geologyCoverWeight.normalized);assert.equal(a.geologyCoverWeight.count,a.position.count);assert(a.geologyCoverWeight.array.every(v=>v===0))}
      else assert(!a.geologyCoverWeight)
    }
    const resources=new Set([u.terrainMaterialColors.value,u.spatialMossSignals.value,u.terrainMoistureGrid.value,u.terrainDepositColor.value,u.terrainDepositNormal.value])
    const retired=new Map([...resources].map(v=>[v,0]))
    for(const v of retired.keys())v.addEventListener('dispose',()=>retired.set(v,retired.get(v)+1))
    m.release();views.pop();assert([...retired.values()].every(v=>v===1))
    if(form){globalThis.location={search:'?proceduralTerrain=0&matter=2&relations=1'};assert.throws(()=>mount(g),/requires the native generated/);globalThis.location={search:'?matter=2'};assert.throws(()=>mount(g),/Unsupported native geology cover material authority/);globalThis.location={search:'?matter=2&relations=1'}}
  }
 }finally{for(const v of views)v.release();for(const g of games){g.disposeForestVisit();g.disposeMotion()}for(const [k,v] of [['location',old.location],['__RESEARCH_PREVIEW__',old.preview],['__TEST__',old.test]])if(v===undefined)delete globalThis[k];else globalThis[k]=v}
})

test('v3 material preparation cancellation releases unmounted continuation geometry before scene retirement',()=>{
 const old={location:globalThis.location,preview:globalThis.__RESEARCH_PREVIEW__,test:globalThis.__TEST__}
 const original=T.BufferGeometry.prototype.dispose,retired=[]
 const scene=new T.Scene(),placeholder=new T.Texture(),a={tex:{tiles:Array(7).fill(placeholder)},mesh(s,geo,material){const m=new T.Mesh(geo,material);s.add(m);return m}}
 let game,iterator
 try{
   globalThis.__RESEARCH_PREVIEW__=true;globalThis.__TEST__=false;globalThis.location={search:'?matter=2&relations=1'}
   const data={...fresh('Dante · cover cancel',false),...campaignFormation(seed,630),origin:'fire'}
   game=new Game(data,()=>{},{geologyStudy:true,geologyFormation:recipe('shale','split-shale')})
   T.BufferGeometry.prototype.dispose=function(){if(this.userData.geologyCover)retired.push(this);return original.call(this)}
   iterator=soilSteps(scene,a,game,{intersectsBox:()=>false},0)
   while(!scene.children.length){const r=iterator.next();assert(!r.done)}
   assert.equal(scene.children.length,1)
   const root=scene.children[0].geometry
   iterator.return()
   assert.equal(retired.length,2);assert(retired.every(g=>g!==root&&g.attributes.geologyCoverWeight.array.every(v=>v===0)))
   assert.equal(new Set(retired).size,2)
   dispose(scene,new Set([placeholder]))
   assert.equal(retired.length,3);assert.equal(retired[2],root)
 }finally{
   iterator?.return();T.BufferGeometry.prototype.dispose=original
   if(scene.children.length)dispose(scene,new Set([placeholder]))
   placeholder.dispose();game?.disposeForestVisit();game?.disposeMotion()
   for(const [k,v] of [['location',old.location],['__RESEARCH_PREVIEW__',old.preview],['__TEST__',old.test]])if(v===undefined)delete globalThis[k];else globalThis[k]=v
 }
})
