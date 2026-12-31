// Compare production Studio and its exported game, offline. Uses the real
// editor, existing renderer and authored entities. No mesh/material swaps.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blank,validate} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {applySurfaceSelection} from '../studio/material-library.js'
import {materialCatalogue} from '@travessia/engine/material-catalogue'
const [base,candidate,directory='temp/studio-proof',extra]=process.argv.slice(2)
const path=resolve(directory)
mkdirSync(path,{recursive:true})
const ids=['split-oak','split-shale','porous-earth']
const doc={...blank(),seed:142,environment:{...environmentDefaults,mode:'outdoor',hour:14,weather:'rain',ground:0x626548},
 entities:ids.map((id,i)=>({id:i+1,kind:'ball',solid:true,x:(i-1)*2.46,y:0,z:1.8,yaw:0,scale:2.25}))}
ids.forEach((id,i)=>applySurfaceSelection(doc,id,materialCatalogue[id].recipe,i+1))
if(extra)Object.assign(doc,JSON.parse(readFileSync(extra)))
else validate(doc)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
 args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[]
async function open(html){
 const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1240,height:800}})
 page.setDefaultTimeout(180000)
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text())){
  errors.push(m.text());console.log(m.text().slice(0,480))}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(t=>{if(!window.freeze)fn(t)})
   window.__THREE_DEVTOOLS__=new EventTarget()
   __THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
    if(!r.isWebGLRenderer)return
    const render=r.render
    r.render=function(scene,cam){
      if(r.domElement.id==='lab-canvas'&&cam.isPerspectiveCamera&&scene.isScene){
        let count=0
        scene.traverse(o=>{if(o.material?.userData?.heightRangeM&&[1,2,3].includes(o.parent?.userData.id))count++})
        if(count>=3)window.world={r,scene,cam}
      }
      return render.call(this,scene,cam)
    }
   })
 })
 await page.goto(pathToFileURL(resolve(html)).href)
 return page
}
async function download(page,id){
 const [file]=await Promise.all([page.waitForEvent('download'),page.click('#'+id)])
 return file.path()
}
async function load(page,doc){
 await page.setInputFiles('#lab-file',{name:'mundo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
 await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
 const error=await page.locator('#lab-status').getAttribute('data-error')
 assert.equal(error,null,await page.locator('#lab-status').textContent())
 await page.waitForFunction(()=>!!window.world)
}
async function setup(revision,html){
 const page=await open(html)
 await page.waitForSelector('#ws:not([inert])')
 await page.click('#ws-panels')
 await load(page,doc)
 await page.click('#ws-world')
 if(!await page.locator('#lab-env-mode').isVisible())await page.getByText('Ambiente e iluminação',{exact:true}).click()
 console.log('Loaded',revision)
 if(revision==='B'){
  await page.check('#lab-env-materialResponse')
  await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo editado. Simulação pronta para repetir o teste.')
 }
 const snapshot=JSON.parse(readFileSync(await download(page,'lab-save')))
 if(revision==='B'){
   assert.equal(snapshot.environment.materialResponse,true)
   writeFileSync(join(path,'Materia-viva.json'),JSON.stringify(snapshot,null,2))
   await load(page,snapshot)
   const reopened=JSON.parse(readFileSync(await download(page,'lab-save')))
   assert.deepEqual(reopened,snapshot)
   const html=await download(page,'lab-publish')
   writeFileSync(join(path,'Materia-viva.html'),readFileSync(html))
   await page.screenshot({path:join(path,'studio.png')})
   console.log('Reopened and published',revision)
 }
 await page.waitForFunction(({on,habitat})=>{
   const objects=[]
   world.scene.traverse(o=>{if(o.material?.userData?.heightRangeM&&[1,2,3].includes(o.parent?.userData.id))objects.push(o.material.customProgramCacheKey())})
   return objects.length===3&&objects.every(k=>k.includes('|relations-v1')===on&&(!on||!habitat||k.includes('|colonists')))
 },{on:revision==='B',habitat:!!extra})
 await page.evaluate(()=>{
  // Keep the other page from animating during timed native draws.
  window.freeze=true
  const {r,scene,cam}=world,gl=r.getContext(),pixel=new Uint8Array(4)
  window.draw=i=>{
    const control=cam.clone(),reset=r.info.autoReset,target=r.getRenderTarget()
    // Studio's adaptive resolution can differ after authoring/reopen. Fix the
    // diagnostic draw buffer and camera aspect; never change the product's UI.
    r.setPixelRatio(1);r.setSize(720,450,false);cam.aspect=720/450
    r.setRenderTarget(null);r.info.autoReset=false;r.info.reset()
    const f=Math.max(0,i)%4
    cam.position.set(f?(f-2)*2.46:0,1.32,f?3.98:8.9)
    cam.lookAt(cam.position.x,1.125,1.8)
    cam.fov=42;cam.updateProjectionMatrix();cam.updateMatrixWorld()
    r.clear()
    const start=performance.now()
    r.render(scene,cam)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    const ms=performance.now()-start
    const result={ms,width:r.domElement.width,height:r.domElement.height,...r.info.render,...r.info.memory,
      error:gl.getError(),camera:[...cam.position,...cam.quaternion,cam.fov],shot:i>=0&&i<4?r.domElement.toDataURL('image/png'):null}
    cam.copy(control);cam.updateMatrixWorld();r.setRenderTarget(target);r.info.autoReset=reset
    return result
  }
  window.budget=()=>r.info.programs.map(p=>{
    const id=p.program,names=[]
    for(let i=0;i<gl.getProgramParameter(id,gl.ACTIVE_UNIFORMS);i++){
      const u=gl.getActiveUniform(id,i)
      if([gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_CUBE_SHADOW].includes(u.type))for(let j=0;j<u.size;j++)names.push(u.name)
    }
    return {linked:gl.getProgramParameter(id,gl.LINK_STATUS),names,attributes:gl.getProgramParameter(id,gl.ACTIVE_ATTRIBUTES)}
  })
 })
 return {page,revision,snapshot,rows:[]}
}
try{
 const a=await setup('A',base),b=await setup('B',candidate)
 const expected=structuredClone(a.snapshot);expected.environment.materialResponse=true
 assert.deepEqual(b.snapshot,expected)
 for(let i=-3;i<16;i++){
  for(const item of i%2?[a,b]:[b,a]){
    const {shot,...row}=await item.page.evaluate(i=>draw(i),i)
    assert.equal(row.error,0)
    if(shot)writeFileSync(join(path,item.revision+i+'.png'),Buffer.from(shot.split(',')[1],'base64'))
    if(i>=0)item.rows.push(row)
    if(i===0)console.log(item.revision,row)
  }
  if(i>=0)for(const k of ['width','height','calls','triangles','camera'])assert.deepEqual(a.rows[i][k],b.rows[i][k],k)
 }
 for(const item of [a,b]){
  const programs=await item.page.evaluate(()=>budget())
  writeFileSync(join(path,item.revision+'.json'),JSON.stringify({programs,rows:item.rows},null,2))
  assert.ok(programs.length&&programs.every(p=>p.linked&&p.names.length<=16&&p.attributes<=16))
  await item.page.close()
 }
 const play=await open(join(path,'Materia-viva.html'))
 await play.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X'))
 assert.deepEqual(await play.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent)),b.snapshot)
 await play.waitForFunction(()=>!!window.world)
 await play.screenshot({path:join(path,'runtime.png')})
 assert.deepEqual(errors,[])
 console.log('Production Studio, 16 matched draws, save, reopen, publication and offline game passed')
}finally{await browser.close()}
