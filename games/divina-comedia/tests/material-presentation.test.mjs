import test from 'node:test'
import assert from 'node:assert/strict'
import {resolveDivinaMaterialPresentation,divinaMaterialPresentation} from '../src/material-presentation.js'

const cases=[
 ['normal release',0,'',true,true,true],
 ['approved original explicit URL',0,'?matter=2&relations=1',true,true,true],
 ['explicit full legacy',0,'?matter=1',true,false,false],
 ['explicit relations disabled',0,'?relations=0',true,true,false],
 ['original structural-only bookmark',0,'?matter=2',true,true,false],
 ['explicit structural-only arm',0,'?matter=2&relations=0',true,true,false],
 ['legacy override dominates relations',0,'?matter=1&relations=1',true,false,false],
 ['release explicit relations with implicit matter',0,'?relations=1',true,true,true],
 ['legacy invalid matter stays off',0,'?matter=unknown&relations=1',true,false,false],
 ['other chapter unchanged',1,'?matter=2&relations=1',true,false,false],
 ['test no query unchanged',0,'',false,false,false],
 ['test original approved URL',0,'?matter=2&relations=1',false,true,true],
 ['test relation flag without structural',0,'?relations=1',false,false,false],
 ['test structural-only bookmark',0,'?matter=2',false,true,false],
]
for(const [name,chapter,search,official,structural,relations] of cases)test(name,()=>{
  assert.deepEqual(resolveDivinaMaterialPresentation(chapter,new URLSearchParams(search),official),{structural,relations})
})
test('actual host release defaults, study/preview gates and explicit override',()=>{
 const prev={test:globalThis.__TEST__,research:globalThis.__RESEARCH_PREVIEW__,motor:globalThis.__MOTOR_TRAINING_PREVIEW__,document:globalThis.document}
 const game={i:0}
 const resolved=(search='')=>divinaMaterialPresentation(game,new URLSearchParams(search))
 try{
  globalThis.__TEST__=false
  assert.deepEqual(resolved(),resolved('?matter=2&relations=1'))
  globalThis.__TEST__=true
  assert.deepEqual(resolved(),{structural:false,relations:false})
  globalThis.__TEST__=false
  globalThis.__RESEARCH_PREVIEW__=true
  assert.deepEqual(resolved(),{structural:false,relations:false})
  game.geologyStudy=true
  assert.deepEqual(resolved(),{structural:true,relations:true})
  assert.deepEqual(resolved('?matter=2'),{structural:true,relations:false})
  assert.deepEqual(resolved('?matter=1&relations=1'),{structural:false,relations:false})
  assert.deepEqual(resolved('?relations=0'),{structural:true,relations:false})
  delete game.geologyStudy
  globalThis.__RESEARCH_PREVIEW__=false
  globalThis.__MOTOR_TRAINING_PREVIEW__=true
  assert.deepEqual(resolved(),{structural:false,relations:false})
  globalThis.__MOTOR_TRAINING_PREVIEW__=false
  globalThis.document={getElementById:id=>id==='travessia-studio-start'?{}:null}
  assert.deepEqual(resolved(),{structural:false,relations:false})
  assert.deepEqual(resolved('?matter=2&relations=1'),{structural:true,relations:true})
  delete globalThis.document;game.voxelMode=true
  assert.deepEqual(resolved(),{structural:false,relations:false})
 }finally{
  for(const [key,value] of Object.entries({__TEST__:prev.test,__RESEARCH_PREVIEW__:prev.research,__MOTOR_TRAINING_PREVIEW__:prev.motor,document:prev.document}))
   if(value===undefined)delete globalThis[key];else globalThis[key]=value
 }
})

import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {campaignFormation} from '../src/campaign-genesis.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
import {soilSteps} from '../src/paisagem.js'
import {finishSteps} from '@travessia/engine'
import {dispose} from '@travessia/engine/graphics'

test('actual soil preparation: release default is exact approved shader/maps, explicit OFF is legacy',()=>{
 const prev={test:globalThis.__TEST__,location:globalThis.location,research:globalThis.__RESEARCH_PREVIEW__}
 const digest=data=>createHash('sha256').update(data).digest('hex')
 function render(release,query,study){
  globalThis.__TEST__=!release
  if(study)globalThis.__RESEARCH_PREVIEW__=true
  globalThis.location=new URL('https://test.invalid/'+query)
  const game=study?new Game({...fresh('Material default',false),...campaignFormation(234890,630),origin:'fire'},()=>{},{geologyStudy:true,geologyFormation:study.formation}):new Game({...fresh('Material default'),seeds:{0:234890,1:234891}}),scene=new T.Scene(),tile=new T.Texture()
  const assets={tex:{tiles:Array(7).fill(tile)},mesh(scene,geo,material){const m=new T.Mesh(geo,material);scene.add(m);return m}}
  try{
   finishSteps(soilSteps(scene,assets,game,{intersectsBox:()=>false},0))
   return scene.children.filter(o=>o.isMesh).map(mesh=>({
     geometry:Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([name,a])=>[name,digest(Buffer.from(a.array.buffer,a.array.byteOffset,a.array.byteLength))])),
     materials:[].concat(mesh.material).map(m=>{
      const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader,uniforms:{}}
      m.onBeforeCompile(shader)
      const texture=(v)=>v?.image?.data?digest(v.image.data):null
      return {key:m.customProgramCacheKey(),vertex:shader.vertexShader,fragment:shader.fragmentShader,
       maps:['map','normalMap','roughnessMap','aoMap','displacementMap'].map(k=>texture(m[k])),
       textures:Object.fromEntries(Object.entries(shader.uniforms).filter(([,u])=>u.value?.isDataTexture||u.value?.isDataArrayTexture).map(([k,u])=>[k,texture(u.value)]))}
     })
   }))
  }finally{dispose(scene,new Set([tile]));tile.dispose();game.disposeForestVisit();game.disposeMotion()}
 }
 try{
  const approved=render(false,'?matter=2&relations=1'),normal=render(true,''),legacy=render(false,''),optOut=render(true,'?matter=1')
  assert.equal(normal.length,3)
  assert(approved.some(mesh=>mesh.materials.some(mat=>mat.key.includes('relations-v1'))),'must exercise real responsive soil shader')
  assert.deepEqual(normal,approved)
  assert.deepEqual(optOut,legacy)
  assert.notDeepEqual(normal,legacy)
  const base={version:3,key:'selva-630-policy/3/234890',center:[-40.5,-24],strike:Math.PI/2,halfLength:7.5,halfWidth:6,incisionM:1.25,soilM:.24,soilVariationM:.1,weatheredM:.12,jointSpacingM:3.75,foldWavelengthM:9,phase:.5,historyDetail:'transport-cover-v1'}
  const form=(family,key)=>{const c=materialCatalogue[key].recipe,m=c.morphology;return {...base,key:base.key+'/'+family,family,material:{key,seed:c.seed,version:c.version,morphologyVersion:m.version,porosity:m.porosity,fissility:m.fissility,strata:m.strata}}}
  for(const formation of [undefined,form('shale','split-shale'),form('tuff','porous-tuff')]){
    const study={formation},approvedStudy=render(true,'?matter=2&relations=1',study),defaultStudy=render(true,'',study)
    assert.deepEqual(defaultStudy,approvedStudy)
    assert(defaultStudy.every(mesh=>mesh.materials.every(m=>m.key.includes('relations-v1'))))
    assert.equal(defaultStudy[0].materials[0].key.includes('geology-cover-v1'),!!formation)
    if(formation)assert.throws(()=>render(true,'?matter=1',study),/Unsupported native geology cover material authority/)
  }
 }finally{
  if(prev.test===undefined)delete globalThis.__TEST__;else globalThis.__TEST__=prev.test
  if(prev.research===undefined)delete globalThis.__RESEARCH_PREVIEW__;else globalThis.__RESEARCH_PREVIEW__=prev.research
  if(prev.location===undefined)delete globalThis.location;else globalThis.location=prev.location
 }
})
