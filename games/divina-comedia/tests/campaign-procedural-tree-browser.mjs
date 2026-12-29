// Controlled real campaign A/B, native geometry/lighting/terrain/collision.
// No change to game authority. Default candidate uses no query parameter.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.TREE_PROOF_DIR??'dist/campaign-procedural-tree-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{for(const chapter of [0,5])for(const mode of ['original','default']){
 const page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true});page.setDefaultTimeout(150000);const errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{if(!window.treeFixtureFrozen)f(t)})})
 const url=new URL(pathToFileURL('dist/test-index.html'));if(mode==='original')url.search='proceduralTree=original';await page.goto(url.href);await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.evaluate(data=>{lab.settings.quality=1;lab.settings.depthOfField=false;lab.settings.motionBlur=false;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova árvores',true),chapter,seeds:{[chapter]:234890}})
 await page.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,chapter)
 console.log('Native campaign loaded',chapter,mode);const frames=await page.evaluate(async()=>{
  window.treeFixtureFrozen=true;const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext();d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.postprocessing)throw Error('HDR required');const solid=g.scenery.filter(o=>g.obstacles.includes(o)&&(o.kind==='tree'||o.kind==='cypress'));
  const candidates=solid.filter(o=>o.x>15&&o.x<20&&o.z>-1&&o.z<4&&o.h>6&&o.h<12).sort((a,b)=>Math.abs(a.z-1)-Math.abs(b.z-1));
  const tree=candidates[0]??solid.slice().sort((a,b)=>Math.hypot(a.x-18,a.z-1)-Math.hypot(b.x-18,b.z-1))[0];if(!tree)throw Error('Native tree fixture missing');
  const from={x:tree.x-tree.r-.35,y:tree.y+1,z:tree.z},to={x:tree.x+tree.r+.35,y:tree.y+1,z:tree.z};
  const collision={blocked:!g.character.clearSegment(from,to),isolated:g.character.clearSegment(from,to,tree)};
  if(!collision.blocked||!collision.isolated)throw Error('Native tree cylinder not isolated: '+JSON.stringify(collision));
  const roster=JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h,o.spin,g.obstacles.includes(o)]));
  const groups=[];v.scene.traverse(o=>{if(o.userData.campaignTree&&!o.userData.campaignTree.shadow)groups.push(o.userData.campaignTree.id)})
  const variants=[...new Set(groups)].sort();
  const facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts(),frames=[]
  let counts=[];const orig=gl.render;gl.render=function(root,eye){const actual=root===v.scene&&gl.getRenderTarget()?.texture?.name==='Linear HDR';const r=orig.call(this,root,eye);if(actual)counts.push({...gl.info.render});return r}
  for(const weather of ['clear','storm']){
   g.climate.set(weather);g.climate.update(g.climate.state.time+3);g.environment.update(60,weather==='storm'?1:0)
   for(const distance of [8,18]){
    const x=tree.x-distance*.78,z=tree.z+distance*.62,y=g.field.height(x,z)+1.65
    cam.position.set(x,y,z);cam.lookAt(tree.x,tree.y+tree.h*.55,tree.z);cam.updateMatrixWorld(true)
    v.age=3.1;v.animateLevel(3.1,0,cam);d.post.reset();d.present(v.scene,undefined,undefined,cam);d.present(v.scene,undefined,undefined,cam);counts=[];d.present(v.scene,undefined,undefined,cam)
    const png=gl.domElement.toDataURL('image/png'),meshes=[];v.scene.traverse(o=>{if(o.isInstancedMesh&&o.material?.userData.vertexDaylight&&o.count>0)meshes.push([o.geometry.attributes.position.count,o.geometry.index.count/3,o.count])})
    frames.push({weather,distance,png,roster,collision,variants,tree:[tree.x,tree.y,tree.z,tree.h],camera:[...cam.position,...cam.quaternion],counts:counts[0],meshes,textureCount:gl.info.memory.textures,gameplaySame:facts()===before,gl:ctx.getError()})
   }
  }
  gl.render=orig;return frames
 });for(const f of frames){writeFileSync(out+'/'+chapter+'-'+mode+'-'+f.weather+'-'+f.distance+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.gl,0);assert.ok(f.gameplaySame)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({chapter,mode,frames});writeFileSync(out+'/campaign-metrics.json',JSON.stringify(results,null,2));await page.close()
 }
 for(const chapter of [0,5]){
  const base=results.find(o=>o.chapter===chapter&&o.mode==='original'),candidate=results.find(o=>o.chapter===chapter&&o.mode==='default')
  for(const [i,f] of candidate.frames.entries()){
   const old=base.frames[i];assert.deepEqual(f.tree,old.tree);assert.deepEqual(f.camera,old.camera);assert.equal(f.roster,old.roster);assert.deepEqual(f.collision,old.collision);assert.equal(f.textureCount,old.textureCount)
   assert.deepEqual(old.variants,[]);assert.deepEqual(f.variants,['forest_oak_mature','forest_oak_young']);assert.equal(f.counts.points,old.counts.points);assert.equal(f.counts.lines,old.counts.lines)
   // Two variant instanced groups may add at most one extra group per
   // wood/leaf+LOD+inside/outside pass (12). Geometry still bounded by the
   // prior accepted whole-frame 15% triangle budget. Actual measured values
   // and frame screenshots remain in the receipt even if this gate fails.
   console.log('Tree A/B',chapter,f.weather,f.distance,{calls:[old.counts.calls,f.counts.calls],triangles:[old.counts.triangles,f.counts.triangles],textures:f.textureCount})
   assert.ok(f.counts.calls<=old.counts.calls+12,'instanced draw budget');assert.ok(f.counts.triangles<=old.counts.triangles*1.15,'triangle budget')
  }
 }
 console.log('Native Selva/Garden default trees A/B same authored scenery, native trunk LOS, HDR, weather, bounded draws/triangles, textures PASS')
}finally{await browser.close()}
