// Real scene A/B, existing renderer, no game authority writes. Test bundle only.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.TREE_PROOF_DIR??'dist/procedural-tree-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{for(const mode of ['original','forest_oak_mature']){
 const page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true});page.setDefaultTimeout(150000);const errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{if(!window.treeFixtureFrozen)f(t)})})
 const url=new URL(pathToFileURL('dist/test-index.html'));url.search='proceduralTree='+mode;await page.goto(url.href);await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.evaluate(data=>{lab.settings.quality=1;lab.settings.depthOfField=false;lab.settings.motionBlur=false;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova árvores',true),seeds:{0:234890}})
 await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 console.log('Native Selva loaded',mode);const frames=await page.evaluate(async()=>{
  window.treeFixtureFrozen=true;const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext();d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  if(!d.postprocessing)throw Error('HDR required');const candidates=g.scenery.filter(o=>o.kind==='tree'&&o.x>15&&o.x<20&&o.z>-1&&o.z<4&&o.h>6&&o.h<12).sort((a,b)=>Math.abs(a.z-1)-Math.abs(b.z-1));const tree=candidates[0];if(!tree)throw Error('Native tree fixture missing: '+JSON.stringify(g.scenery.filter(o=>o.kind==='tree').slice(0,5)))
  const facts=()=>JSON.stringify([g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h])]),before=facts(),frames=[]
  let counts=[];const orig=gl.render;gl.render=function(root,eye){const actual=root===v.scene&&gl.getRenderTarget()?.texture?.name==='Linear HDR';const r=orig.call(this,root,eye);if(actual)counts.push({...gl.info.render});return r}
  for(const weather of ['clear','storm']){
   g.climate.set(weather);g.climate.update(g.climate.state.time+3);g.environment.update(60,weather==='storm'?1:0)
   for(const distance of [8,18]){
    const x=tree.x-distance*.78,z=tree.z+distance*.62,y=g.field.height(x,z)+1.65
    cam.position.set(x,y,z);cam.lookAt(tree.x,tree.y+tree.h*.55,tree.z);cam.updateMatrixWorld(true)
    v.age=3.1;v.animateLevel(3.1,0,cam);d.post.reset();d.present(v.scene,undefined,undefined,cam);d.present(v.scene,undefined,undefined,cam);counts=[];d.present(v.scene,undefined,undefined,cam)
    const png=gl.domElement.toDataURL('image/png'),meshes=[];v.scene.traverse(o=>{if(o.isInstancedMesh&&o.material?.userData.vertexDaylight&&o.count>0)meshes.push([o.geometry.attributes.position.count,o.geometry.index.count/3,o.count])})
    frames.push({weather,distance,png,tree:[tree.x,tree.y,tree.z,tree.h],camera:[...cam.position,...cam.quaternion],counts:counts[0],meshes,textureCount:gl.info.memory.textures,gameplaySame:facts()===before,gl:ctx.getError()})
   }
  }
  gl.render=orig;return frames
 });for(const f of frames){writeFileSync(out+'/'+mode+'-'+f.weather+'-'+f.distance+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.gl,0);assert.ok(f.gameplaySame)}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({mode,frames});writeFileSync(out+'/selva-metrics.json',JSON.stringify(results,null,2));await page.close()
 }for(const [i,f] of results[1].frames.entries()){const old=results[0].frames[i];assert.deepEqual(f.tree,old.tree);assert.deepEqual(f.camera,old.camera);assert.equal(f.textureCount,old.textureCount);// Geometry bounds legitimately change the existing inside/outside light
 // volume partition. Preserve resident instance total, bound the native draw
 // delta and triangle cost rather than asserting identical partition counts.
 assert.equal(f.meshes.reduce((n,m)=>n+m[2],0),old.meshes.reduce((n,m)=>n+m[2],0));assert.equal(f.counts.points,old.counts.points);assert.equal(f.counts.lines,old.counts.lines);assert.ok(f.counts.calls<=old.counts.calls+2);assert.ok(f.counts.triangles<=old.counts.triangles*1.15)}console.log('Native Selva tree A/B same camera/tree/scenery, HDR, clear/storm, same texture count, bounded draw/triangle cost PASS')
}finally{await browser.close()}
