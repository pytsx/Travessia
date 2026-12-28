// Camera-only proof on real native Selva; stays inside KCC playable bounds.
// No changes to gameplay actor or world coordinates. Actual HDR/reflection.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.RIVER_PROOF_DIR??'dist/river-continuation-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const modes=process.env.RIVER_MODE==='continuation'?['continuation']:['original','continuation']
const results=modes.length===1?[JSON.parse(readFileSync(out+'/metrics.json','utf8'))[0]]:[]
try{
 for(const mode of modes){
  const page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true})
  page.setDefaultTimeout(150000);const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{if(!window.riverFixtureFrozen)f(t)})})
  const url=new URL(pathToFileURL('dist/test-index.html'));url.search='riverContinuation='+(mode==='continuation'?'1':'0');await page.goto(url.href);await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;lab.settings.depthOfField=false;lab.settings.motionBlur=false;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova horizonte',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden);console.log('Selva loaded',mode)
  const data=await page.evaluate(async()=>{
   window.riverFixtureFrozen=true
   const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext();d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   if(!d.postprocessing)throw Error('HDR required')
   const f=g.field,water=[],land=[];v.scene.traverse(o=>{if(o.name==='Water')water.push(o);if(o.name==='Visual river bank continuation')land.push(o)})
   if(water.length!==1)throw Error('Expected one native reflection surface')
   let terrain;v.scene.traverse(o=>{if(o.isMesh&&o.geometry?.attributes.position?.count===193**2&&o.geometry.attributes.color)terrain=o})
   if(!terrain)throw Error('Native terrain missing')
   const hash=a=>{let h=2166136261;for(const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^b,16777619);return h>>>0}
   const captureFacts=()=>JSON.stringify({bounds:f.bounds,heights:hash(f.heights),terrain:['position','normal','uv','color'].map(k=>hash(terrain.geometry.attributes[k].array)),colliders:g.character.terrainCount,obstacles:g.obstacles.map(({kind,x,y,z,r,h})=>[kind,x,y,z,r,h]),player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills]})
   const before=captureFacts(),frames=[],orig=gl.render;let receipts=[]
   gl.render=function(root,eye){const actual=root===v.scene&&gl.getRenderTarget()?.texture?.name==='Linear HDR';const a=orig.call(this,root,eye);if(actual)receipts.push({...gl.info.render});return a}
   const stat=o=>({vertices:o.geometry.attributes.position.count,triangles:o.geometry.index.count/3,bytes:Object.values(o.geometry.attributes).reduce((s,a)=>s+a.array.byteLength,0)+o.geometry.index.array.byteLength,mirror:!!o.material?.uniforms?.mirrorMap})
   for(const weather of ['clear','storm']){
    g.climate.set(weather);g.climate.update(g.climate.state.time+3);g.environment.update(60,weather==='storm'?1:0)
    for(const [id,sign,bank] of [['east-water',1,false],['west-water',-1,false],['east-bank',1,true]]){
     const x=sign*(bank?52:55.4),z=f.river(x)+(bank?f.radius(x)+.6:0),y=f.height(x,z)+1.67
     cam.position.set(x,y,z);cam.lookAt(sign*72,f.surface(sign*72)+.65,f.river(sign*69));cam.updateMatrixWorld(true)
     if(Math.abs(x)>=f.bounds.x||Math.abs(z)>=f.bounds.z)throw Error('Camera outside playable region')
     v.age=3.1;v.animateLevel(3.1,0,cam);d.post.reset();d.present(v.scene,undefined,undefined,cam);d.present(v.scene,undefined,undefined,cam);receipts=[];d.present(v.scene,undefined,undefined,cam)
     const png=gl.domElement.toDataURL('image/png')
     frames.push({id,weather,png,camera:[...cam.position,...cam.quaternion],factsSame:before===captureFacts(),facts:hash(new TextEncoder().encode(before)),counts:receipts[0],textures:gl.info.memory.textures,water:stat(water[0]),bank:land.map(stat),waterCaptures:water[0].userData.captures,mirrorActive:water[0].material.uniforms.mirrorActive.value,gl:ctx.getError()})
    }
   }
   gl.render=orig;return {frames,facts:JSON.parse(before)}
  });for(const f of data.frames){writeFileSync(out+'/'+mode+'-'+f.weather+'-'+f.id+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png;assert.equal(f.gl,0);assert.ok(f.factsSame);assert.equal(f.water.mirror,true);assert.equal(f.bank.length,mode==='continuation'?2:0)}
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);results.push({mode,...data});writeFileSync(out+'/metrics.json',JSON.stringify(results,null,2));await page.close()
 }
 assert.deepEqual(results[1].facts,results[0].facts)
 for(const [i,frame] of results[1].frames.entries()){const base=results[0].frames[i];assert.deepEqual(frame.camera,base.camera);assert.equal(frame.textures,base.textures);assert.ok(frame.counts.calls<=base.counts.calls+2);assert.equal(frame.water.vertices-base.water.vertices,60*49);assert.equal(frame.water.triangles-base.water.triangles,60*48*2);assert.ok(frame.waterCaptures>0)}
 console.log('Native river A/B: same player/bounds/collision terrain and scenery, six matching cameras/weather, single water reflector, bounded visual geometry PASS')
}finally{await browser.close()}
