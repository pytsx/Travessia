// Run the actual published player after Studio serialization. rAF receives a
// fixed timestamp for matched lighting. Asynchronous PBR work is still real.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const [directory,...variants]=process.argv.slice(2)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:120000,
 args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function inspect(id){
 const file=resolve(directory,id+'.html')
 const page=await browser.newPage({offline:true,viewport:{width:704,height:432}})
 const errors=[]
 page.setDefaultTimeout(300000)
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|CONTEXT_LOST_WEBGL/.test(m.text())){
  errors.push(m.text());console.log(m.text().slice(0,640))}})
 page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(()=>{if(!window.still)fn(16)})
   window.__THREE_DEVTOOLS__=new EventTarget()
   __THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
    if(!r.isWebGLRenderer)return
    const render=r.render
    r.render=function(scene,cam){
     const result=render.call(this,scene,cam)
     if(r.domElement.id!=='lab-canvas'||!cam.isPerspectiveCamera||!scene.isScene)return result
     const objects=[]
     scene.traverse(o=>{if(o.material?.userData?.heightRangeM&&[1,2,3].includes(o.parent?.userData.id))objects.push(o)})
     window.progress={count:objects.length}
     // Wait for the published player and streaming actors in BOTH variants.
     if(objects.length!==3||!document.querySelector('#lab-player-motion[data-mode]'))return result
     const doc=JSON.parse(document.getElementById('travessia-world').textContent)
     const resolved=objects.some(o=>o.material.map.image.width===512)
     const moss=objects.every(o=>o.material.customProgramCacheKey().includes('|colonists'))
     window.progress={resolved,moss,count:objects.length}
     if(!doc.environment.materialResponse||resolved&&(!doc.ecology||moss)){
       window.world={r,scene,cam,objects}
       window.still=true
     }
     return result
    }
   })
 })
 await page.goto(pathToFileURL(file).href)
 await page.waitForFunction(()=>window.still,null,{polling:200}).catch(async e=>{
   console.log(await page.evaluate(()=>[window.progress,document.body.innerText.slice(-260)]));throw e
 })
 const result=await page.evaluate(()=>{
   const {r,cam,objects,scene}=world
   const gl=r.getContext(),pixel=new Uint8Array(4)
   const meta=objects.map(({material:m})=>{
     const u=r.properties.get(m).uniforms
     return {name:m.name,side:m.map.image.width,site:u?.surfaceSite?.value.toArray(),moss:u?.surfaceMoss?.value,atlas:u?.spatialMossSignals?.value.image.width}
   })
   const programs=r.info.programs.map(({program:p})=>{
     const names=[]
     for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const u=gl.getActiveUniform(p,i)
      if([gl.SAMPLER_2D,gl.SAMPLER_3D,gl.SAMPLER_CUBE,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_SHADOW,gl.SAMPLER_CUBE_SHADOW].includes(u.type))for(let j=0;j<u.size;j++)names.push(u.name)
     }
     return {names,linked:gl.getProgramParameter(p,gl.LINK_STATUS)}
   })
   const shots=[],rows=[]
   // Streaming and compilation can legitimately change the player's
   // adaptive resolution before both fixtures are ready. Draw the real
   // scene at exactly one device pixel per CSS pixel in the timed window.
   const width=r.domElement.clientWidth,height=r.domElement.clientHeight
   r.setRenderTarget(null);r.setPixelRatio(1);r.setSize(width,height,false)
   r.setViewport(0,0,width,height)
   r.info.autoReset=false
   for(let i=-2;i<8;i++){
     const j=Math.abs(i)%2
     cam.position.set(0,j?1.37:1.65,j?4.8:4.95)
     cam.lookAt(0,1.125,1.8);cam.fov=j?42:78;cam.aspect=width/height
     cam.updateProjectionMatrix();cam.updateMatrixWorld()
     r.clear();r.info.reset()
     const start=performance.now()
     r.render(scene,cam)
     gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
     const ms=performance.now()-start
     if(i>=0)rows.push({ms,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,...r.info.render,...r.info.memory,camera:[...cam.position,...cam.quaternion,cam.fov],error:gl.getError()})
     if(i===0||i===1)shots.push(r.domElement.toDataURL('image/png'))
   }
   return {meta,programs,rows,shots}
 })
 const {shots,...receipt}=result
 writeFileSync(join(directory,id+'-proof.json'),JSON.stringify(receipt,null,2))
 for(const [i,shot] of shots.entries())writeFileSync(join(directory,id+'-'+i+'.png'),Buffer.from(shot.split(',')[1],'base64'))
 await page.close()
 console.log(id,receipt.meta,receipt.rows.map(r=>Math.round(r.ms)))
 assert.deepEqual(errors,[])
 assert.ok(receipt.rows.every(r=>r.error===0&&r.width>0&&r.height>0))
 assert.ok(receipt.programs.length&&receipt.programs.every(p=>p.linked&&p.names.length<=16))
 return receipt
}
try{
 const results={}
 for(const id of variants)results[id]=await inspect(id)
 if(results.A&&results.B){
   for(let i=0;i<8;i++)for(const k of ['calls','triangles','camera','width','height'])assert.deepEqual(results.A.rows[i][k],results.B.rows[i][k],k)
   assert.ok(results.B.meta.some(o=>o.side===512)&&results.A.meta.every(o=>o.side===256))
 }
}finally{await browser.close()}
