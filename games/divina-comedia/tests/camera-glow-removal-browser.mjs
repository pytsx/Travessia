// Native causal visual A/B on the actual seeded game. Restore only the old
// invisible camera light in the disposable test page. No production toggle.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve(process.env.GLOW_PROOF_DIR??'dist/camera-glow-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
try{
 for(const chapter of [0,1]){
  const page=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.glowFixtureFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false});void lab.begin(data)},{...fresh('Prova luz invisível',true),chapter,seeds:{[chapter]:234890+chapter}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const setup=await page.evaluate(()=>{
   window.glowFixtureFrozen=true
   const g=lab.game,v=lab.view,s=v.scene,d=v.display,gl=d.gl,cam=v.cam
   d.adapt=()=>1;d.scale=1;d.resize(1)
   const pointLights=()=>{const rows=[];s.traverse(o=>{if(o.isPointLight)rows.push(o)});return rows}
   const original=pointLights()
   const hidden=o=>o.color.getHex()===0xffbf74&&o.intensity===4.3&&o.distance===5
   if(original.some(hidden))throw Error('Original invisible camera light remains')
   const spell=original.find(o=>o.distance===5&&o.intensity===0)
   const torches=original.filter(o=>o.distance===10&&o.intensity>0)
   if(!spell||torches.length!==2)throw Error('Expected actual spell and two torch lights')
   const old=new spell.constructor(0xffbf74,4.3,5)
   const state=()=>JSON.stringify({time:g.time,seed:g.seed,x:g.p.x,y:g.p.y,z:g.p.z,hp:g.p.hp,mana:g.p.mana,charge:g.p.charge,shots:g.shots.length,climate:g.climate.state})
   const before=state(),reflect=new Set(),target=gl.setRenderTarget.bind(gl)
   gl.setRenderTarget=function(t,...args){if(t?.texture?.name)reflect.add(t.texture.name);return target(t,...args)}
   const pbr=new Set(),shadows=[];s.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat())if(m?.isMeshStandardMaterial&&m.normalMap&&m.roughnessMap)pbr.add(m.name||m.type);if(o.isDirectionalLight)shadows.push(o)})
   const positions=()=>original.map(o=>({id:o.id,color:o.color.getHex(),position:o.position.toArray(),intensity:o.intensity,distance:o.distance}))
   let pos=cam.position.clone(),rot=cam.quaternion.clone()
   function place(index){
     if(index===0){cam.position.copy(pos);cam.quaternion.copy(rot)}
     else if(g.i===0){const t=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0];cam.position.set(t.x-1.45,g.field.height(t.x-1.45,t.z+2.15)+1.55,t.z+2.15);cam.lookAt(t.x,g.field.height(t.x,t.z)+1.28,t.z)}
     else {const x=0,z=g.field.river(x);cam.position.set(x+3,g.field.height(x+3,z+8)+2.2,z+8);cam.lookAt(x,g.field.surface(x),z)}
     cam.updateMatrixWorld()
   }
   function render(index,legacy){
    old.removeFromParent();place(index)
    if(legacy){old.position.copy(cam.position);old.position.y-=.42;s.add(old)}
    // The old light was present when the scenario classified point-light volumes.
    v.animateLevel(v.age,0,cam)
    const actual=positions();reflect.clear()
    const rig=v.animateLevel.daylight,priorCaptures=rig.captures;rig.invalidate()
    d.post?.reset();for(let i=0;i<4;i++)d.render(s,cam)
    const proof={index,legacy,gameUnchanged:before===state(),camera:[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov],actualLights:positions(),lights:pointLights().length,
      originalLightsUnchanged:JSON.stringify(actual)===JSON.stringify(positions()),cameraGlow:pointLights().filter(hidden).length,lightPos:legacy?old.position.toArray():null,
      dimensions:[gl.domElement.width,gl.domElement.height,d.post?.world.width,d.post?.world.height],hdr:!!d.post,quality:d.quality,
      shadow:{captures:rig.captures-priorCaptures,depth:!!rig.map.depthTexture,size:[rig.map.width,rig.map.height]},targets:[...reflect],resources:{...gl.info.memory,programs:gl.info.programs.length},
      gl:gl.getContext().getError(),lost:gl.getContext().isContextLost(),png:gl.domElement.toDataURL('image/png')}
    old.removeFromParent();return proof
   }
   window.glowProbe={render,resume(){old.removeFromParent();old.dispose?.();gl.setRenderTarget=target;cam.position.copy(pos);cam.quaternion.copy(rot);v.follow.reset();d.post?.reset();window.glowFixtureFrozen=false},live(readError=true){return {position:[g.p.x,g.p.y,g.p.z],equipped:g.p.equipped,charge:g.p.charge,mana:g.p.mana,spells:g.data.spells,shots:g.shots.length,spellIntensity:spell.intensity,spellPosition:spell.position.toArray(),count:pointLights().length,glow:pointLights().filter(hidden).length,gl:readError?gl.getContext().getError():null}}}
   return {seed:g.seed,chapter:g.i,hdr:!!d.post,pbr:[...pbr],nativeLights:original.length,torches:torches.length,magicIdle:spell.intensity}
  })
  assert.equal(setup.chapter,chapter);assert.equal(setup.seed,234890+chapter);assert.equal(setup.magicIdle,0);assert.ok(setup.hdr&&setup.pbr.length)
  const pairs=[]
  for(const index of [0,1]){
   const pair=[]
   for(const legacy of [true,false]){const {png,...r}=await page.evaluate(({index,legacy})=>glowProbe.render(index,legacy),{index,legacy});writeFileSync(join(out,`chapter-${chapter}-pose-${index}-${legacy?'before':'after'}.png`),Buffer.from(png.split(',')[1],'base64'));pair.push(r)}
   const [a,b]=pair;assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.actualLights,b.actualLights);assert.deepEqual(a.dimensions,b.dimensions);assert.equal(a.lights,b.lights+1);assert.equal(a.cameraGlow,1);assert.equal(b.cameraGlow,0)
   for(const r of pair){assert.ok(r.gameUnchanged&&r.originalLightsUnchanged&&r.hdr&&!r.lost);assert.equal(r.gl,0);assert.ok(r.shadow.captures>0&&r.shadow.depth&&r.targets.includes('Daylight depth pass'))}
   if(chapter===1&&index===1)assert.ok(pair.every(r=>r.targets.includes('Water reflection')),'actual water reflection in matched views')
   pairs.push(pair)
  }
  await page.evaluate(()=>glowProbe.resume())
  const start=await page.evaluate(()=>glowProbe.live())
  await page.keyboard.down('KeyW');try{await page.waitForFunction(start=>{const p=glowProbe.live(false).position;return Math.hypot(p[0]-start[0],p[2]-start[2])>1.25},start.position,{timeout:40000})}finally{await page.keyboard.up('KeyW')}
  const moved=await page.evaluate(()=>glowProbe.live());assert.equal(moved.glow,0);assert.equal(moved.gl,0)
  let magic=null
  writeFileSync(join(out,`chapter-${chapter}-before-magic.json`),JSON.stringify({setup,pairs,start,moved,errors,network},null,2))
  if(chapter===0){
   await page.keyboard.press('Digit2');await page.waitForFunction(()=>glowProbe.live(false).equipped==='fire',null,{timeout:30000})
   // Actual trusted button edge, normal Brasa hold; no game mutation.
   await page.mouse.move(480,300);await page.mouse.down({button:'right'})
   try{await page.waitForFunction(()=>{const r=glowProbe.live(false);return r.charge>0&&r.spellIntensity>0},null,{timeout:30000});magic=await page.evaluate(()=>glowProbe.live())}finally{await page.mouse.up({button:'right'})}
   assert.ok(magic.spellIntensity>0&&magic.charge>0);assert.equal(magic.glow,0);assert.equal(magic.gl,0)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results.push({setup,pairs,start,moved,magic,errors,network});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));console.log('PASS camera glow native A/B and trusted travel',chapter,setup,moved,magic)
  await page.close()
 }
}finally{await browser.close()}
