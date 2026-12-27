import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {defineDigitalPose,defineHandGesture,standardHandCatalog,createHandPoseCatalog,extendHandPoseCatalog,composeHandGestures,mirrorHandGesture} from '../engine/src/hand-poses.js'
const ref=(name)=>({hands:['r'],phases:[0,1].map(at=>({at,hands:{r:{pose:name}}}))})
test('catalog validated, immutable, versioned, custom inline and composed with exact marker timeline',()=>{
 assert.equal(standardHandCatalog.version,'1.0.0')
 const catalog=extendHandPoseCatalog(standardHandCatalog,{version:'1.1.0',poses:{custom:{source:{clip:'talk',phase:.5},joints:{'index-1':{clip:'prepare',phase:1}}}},gestures:{custom:ref('custom')}})
 assert.ok(Object.isFrozen(catalog.poses.custom.joints['index-1']))
 assert.throws(()=>extendHandPoseCatalog(catalog,{version:'1.1.0'}))
 assert.throws(()=>extendHandPoseCatalog(catalog,{version:'2.0.0',poses:{custom:{source:{clip:'idle',phase:0}}}}))
 assert.throws(()=>createHandPoseCatalog({version:'1.0.0',gestures:{wrong:ref('missing')}}))
 assert.throws(()=>defineDigitalPose({source:{clip:'idle',phase:2}}))
 assert.throws(()=>defineDigitalPose({source:{clip:'idle',phase:0},joints:{'index-4':{clip:'idle',phase:0}}}))
 assert.throws(()=>defineHandGesture({...ref('point'),mask:{r:['finger']}}))
 const c=composeHandGestures(catalog,[{gesture:'point-r',duration:1},{gesture:'custom',duration:1,transition:.5},{gesture:{...ref('palm'),markers:{held:.5}},duration:1,transition:.5}])
 assert.equal(c.duration,4);assert.equal(c.gesture.markers['s2-held'],.875)
 assert.equal(c.gesture.phases[0].at,0);assert.equal(c.gesture.phases.at(-1).at,1)
 assert.throws(()=>composeHandGestures(catalog,[{gesture:'point-r',duration:1},{gesture:'palm-r',duration:1}]))
 assert.throws(()=>composeHandGestures(catalog,[{gesture:'point-r',duration:1},{gesture:'palm-l',duration:1,transition:.5}]))
 const socket=defineHandGesture({hands:['r'],phases:[0,1].map(at=>({at,hands:{r:{pose:'palm',target:{space:'socket',socket:'handle-right',position:[.1,.2,.3],orientation:[0,0,0,1]}}}}))})
 assert.throws(()=>mirrorHandGesture(socket))
 const mirrored=mirrorHandGesture(socket,{sockets:{'handle-right':'handle-left'}})
 assert.deepEqual(mirrored.hands,['l']);assert.deepEqual(mirrored.phases[0].hands.l.target.position,[-.1,.2,.3])
 assert.equal(mirrored.phases[0].hands.l.target.socket,'handle-left')
})
test('native rigs: selected joint/digit masks preserve other joints, occupied grip, bimanual layers and exact 1P/3P digit poses',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three'
 import {actors,humanRig,humanMotion,firstPersonViewmodel,fittedOutfit} from './engine/src/humans.js'
 import {createHandGestureSampler,createHandGestureLayers,standardHandCatalog} from './engine/src/hand-poses.js'
 import {experimentCatalog,experimentPipeline,indexOverlay,experimentLayers} from './games/divina-comedia/experiments/hand-pipeline.js'
 const assets=await actors(),rows=[]
 for(const model of ['man','woman']){
  const source=assets[model],rig=humanRig(new T.Group(),source)
  const mesh=fittedOutfit(rig,source,{coat:new T.Color(0x305a69),trousers:new T.Color(0x262e40),skin:new T.Color(0xb78364),shoes:new T.Color(0x29252b)})
  const motion=humanMotion(rig,assets.clips,{keys:['idle']})
  const view=firstPersonViewmodel(rig,assets.clips),gait={speed:0,move:0,run:0,phase:0,bank:0}
  const base=()=>{motion.sample({idle:1},0,null);rig.root.updateWorldMatrix(true,true)}
  const copy=b=>Object.fromEntries(Object.entries(b).map(([n,j])=>[n,[...j.position.toArray(),...j.scale.toArray(),...j.quaternion.toArray()]]))
  for(const side of ['l','r']){
    const g={hands:[side],mask:{[side]:['index-1']},phases:[0,1].map(at=>({at,hands:{[side]:{pose:'point'}}}))}
    const a=createHandGestureSampler(rig.bones,assets.clips,standardHandCatalog,g)
    base();const before=copy(rig.bones);a(.5,{occupied:[side]});const occupied=JSON.stringify(copy(rig.bones))===JSON.stringify(before)
    a(.5);const after=copy(rig.bones),changed=Object.keys(before).filter(n=>JSON.stringify(before[n])!==JSON.stringify(after[n]))
    rows.push({model,side,occupied,changed})
  }
  const socket=new T.Object3D();rig.root.add(socket);socket.position.set(-.14,1.5,.33)
  const socketGesture={hands:['r'],mask:{r:['wrist']},phases:[0,1].map(at=>({at,hands:{r:{pose:'palm',target:{space:'socket',socket:'item-handle',position:[0,0,0],orientation:[0,1,0,0]}}}}))}
  base();const priorSocket=copy(rig.bones)
  const missing=createHandGestureSampler(rig.bones,assets.clips,standardHandCatalog,socketGesture)
  const unavailable=missing(.5);if(unavailable.missing[0]!=='r'||JSON.stringify(priorSocket)!==JSON.stringify(copy(rig.bones)))throw Error('Missing socket mutated pose')
  const contact=createHandGestureSampler(rig.bones,assets.clips,standardHandCatalog,socketGesture,{resolveSocket:id=>id==='item-handle'?socket:null})
  if(contact(.5).missing.length)throw Error('Approved socket not resolved')
  const afterSocket=copy(rig.bones);if(JSON.stringify(priorSocket.hand_r)===JSON.stringify(afterSocket.hand_r))throw Error('Socket failed to articulate wrist')
  if(Object.keys(priorSocket).some(n=>/^(index|middle|ring|pinky|thumb)_/.test(n)&&JSON.stringify(priorSocket[n])!==JSON.stringify(afterSocket[n])))throw Error('Wrist-only mask mutated digits')
  const current=experimentPipeline.gesture,baseApply=createHandGestureSampler(rig.bones,assets.clips,experimentCatalog,current)
  const layers=[{id:'base',priority:0,gesture:current},{id:'indicators',priority:1,gesture:indexOverlay}]
  const stacked=createHandGestureLayers(rig.bones,assets.clips,experimentCatalog,layers)
  let rejected=false;try{createHandGestureLayers(rig.bones,assets.clips,experimentCatalog,[layers[0],{...layers[1],priority:0}])}catch{rejected=true}
  const first=createHandGestureLayers(view.bones,assets.clips,experimentCatalog,layers)
  const digit=/^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/
  let max=0,posed=0,other=0,geometry=true,minGap=Infinity
  const groups={l:[],r:[]}
  for(let i=0;i<source.points.length/3;i++){
   let side=null,w=0
   for(let k=0;k<4;k++){const n=rig.skeleton.bones[source.joints[i*4+k]]?.name??'',v=source.weights[i*4+k];if(v>w){w=v;side=/^(hand|index|middle|ring|pinky|thumb)_.*_[lr]$/.test(n)||/^hand_[lr]$/.test(n)?n.at(-1):null}}
   if(side)groups[side].push(i)
  }
  const spacing=(side,mesh)=>{const p=new T.Vector3(),vals=[];for(const i of groups[side]){p.fromBufferAttribute(mesh.geometry.attributes.position,i);mesh.applyBoneTransform(i,p);mesh.localToWorld(p);vals.push(p.x)}return [Math.min(...vals),Math.max(...vals)]}
  const viewMesh=view.root.children.find(n=>n.isSkinnedMesh)
  for(let i=0;i<=60;i++){
    const phase=i/60
    base();baseApply(phase);const expected=copy(rig.bones)
    base();const before=copy(rig.bones);view.capture(1/60,gait,{},false)
    stacked(phase,experimentLayers(phase));first(phase,experimentLayers(phase))
    rig.root.updateWorldMatrix(true,true);rig.skeleton.update()
    view.root.updateWorldMatrix(true,true);viewMesh.skeleton.update()
    const final=copy(rig.bones)
    for(const [name,bone] of Object.entries(rig.bones)){
      geometry &&= before[name].slice(0,6).every((v,j)=>v===final[name][j])
      if(digit.test(name))max=Math.max(max,bone.quaternion.angleTo(view.bones[name].quaternion))
      if(!name.startsWith('index_'))other=Math.max(other,bone.quaternion.clone().normalize().angleTo(new T.Quaternion(...expected[name].slice(6)).normalize()))
      else posed=Math.max(posed,bone.quaternion.clone().normalize().angleTo(new T.Quaternion(...expected[name].slice(6)).normalize()))
    }
    minGap=Math.min(minGap,spacing('l',mesh)[0]-spacing('r',mesh)[1],spacing('l',viewMesh)[0]-spacing('r',viewMesh)[1])
  }
  rows.push({model,rejected,max,posed,other,geometry,minGap})
  view.dispose()
 }
 export {rows}
 `},alias:{'@travessia/engine/hand-poses':'./engine/src/hand-poses.js'},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 for(const r of rows){
  if(r.side){assert.ok(r.occupied);assert.deepEqual(r.changed,['index_01_'+r.side])}
  else{
    assert.ok(r.rejected&&r.geometry,JSON.stringify(r));assert.ok(r.max<1e-6&&r.other<1e-6&&r.posed>.1,JSON.stringify(r))
    assert.ok(r.minGap>0,JSON.stringify(r))
  }
 }
 console.log('Native measurements:',JSON.stringify(rows))
})
