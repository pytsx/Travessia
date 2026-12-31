// Use the official Studio's existing GLB and document ports unchanged.
import assert from 'node:assert/strict'
import {publishedSnapshot} from './studio-published-test.mjs'
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {layout} from '../games/divina-comedia/src/mundo.js'
import {readRockHistory,rockSites} from '../games/divina-comedia/src/rock-study.js'
import {rockHistoryAt} from '@travessia/engine/rock-formation'
import {materialSiteAt} from '@travessia/engine/material-relations'
import {validateGLB} from '../studio/glb.js'
import {blank} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'

const [historyFile,folder='temp/studio',studio='dist/studio.html']=process.argv.slice(2)
mkdirSync(folder,{recursive:true})
const data=JSON.parse(readFileSync(historyFile))
const genesis=readRockHistory(data),world=layout(0,data.seed)
const o=rockSites(world)[0],k=world.scenery.indexOf(o)
const history=rockHistoryAt({genesis},o.x,o.z),seed=(data.seed^Math.imul(k+1,0x9e3779b9))>>>0
const site=materialSiteAt({genesis},o.x,o.z,{moisture:.12})
const base={...blank(),seed:data.seed,environment:{...environmentDefaults,mode:'outdoor',hour:13,weather:'clear',ground:0x79745c},entities:[],models:{}}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[]
async function open(){
 const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1344,height:836}})
 page.setDefaultTimeout(240000)
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){
   errors.push(m.text());console.error(m.text().slice(-800))}})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 return page
}
try{
 const painter=await open()
 const js=await build({entryPoints:['tools/rock-bake.js'],bundle:true,format:'iife',globalName:'outcrop',
    write:false,loader:{'.gz':'binary','.webp':'dataurl'},target:'es2022'})
 await painter.addScriptTag({content:js.outputFiles[0].text})
 for(const [i,type] of ['shale','tuff'].entries()){
  const model={type,history,seed,yaw:o.spin,radius:o.r,height:1.08*o.h,resolution:30}
  const asset='glb-'+(i+1),path=join(folder,type+'.glb')
  const encoded=process.argv.includes('--reuse')?readFileSync(path).toString('base64'):
   await painter.evaluate(args=>outcrop.bake(args),{model,site})
  const buf=Buffer.from(encoded,'base64')
  const parsed=validateGLB(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength))
  assert.ok(parsed.images.length>=3)
  console.log(type,buf.length,parsed.images.length)
  writeFileSync(path,buf)
  base.models[asset]=encoded
  base.entities.push({id:i+1,kind:'glb',asset,x:i?1.65:-1.65,y:0,z:1.2,scale:3,yaw:(o.spin+.48)*180/Math.PI,solid:false})
 }
 await painter.close()
 const page=await open()
 await page.addInitScript(()=>{
  window.__THREE_DEVTOOLS__=new EventTarget()
  __THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
   if(!r.isWebGLRenderer)return
   const render=r.render
   r.render=function(scene,camera){
    if(r.domElement.id==='lab-canvas'&&camera.isPerspectiveCamera&&scene.isScene){
     const items=[]
     scene.traverse(o=>{if(o.isMesh&&['shale','tuff'].includes(o.name))items.push(o.name)})
     if(items.length>=2)window.view={r,scene,camera}
    }
    return render.call(r,scene,camera)
   }
  })
 })
 await page.goto(pathToFileURL(resolve(studio)).href)
 await page.waitForSelector('#ws:not([inert])')
 await page.click('#ws-panels')
 const load=async doc=>{
  await page.setInputFiles('#lab-file',{name:'Afloramentos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await page.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'))
  const status=page.locator('#lab-status')
  assert.equal(await status.getAttribute('data-error'),null,await status.textContent())
 }
 async function download(id){
  const [file]=await Promise.all([page.waitForEvent('download'),page.click('#'+id)])
  return readFileSync(await file.path())
 }
 await load(base)
 console.log('Imported')
 const saved=JSON.parse(await download('lab-save'))
 writeFileSync(join(folder,'Afloramentos.json'),JSON.stringify(saved))
 await load(saved)
 assert.deepEqual(JSON.parse(await download('lab-save')),saved)
 const html=await download('lab-publish')
 writeFileSync(join(folder,'Afloramentos.html'),html)
 console.log('Reopened, exported',html.length)
 await page.click('#ws-world')
 await page.screenshot({path:join(folder,'studio.png')})
 await page.waitForFunction(()=>!!window.view,null,{timeout:30000})
 const receipt=await page.evaluate(()=>{
  const {r,scene,camera}=view,cam=camera.clone(),gl=r.getContext()
  const rows=[]
  r.setPixelRatio(1);r.setSize(1000,600,false)
  cam.aspect=1000/600;cam.fov=44
  cam.updateProjectionMatrix();r.setRenderTarget(null)
  for(let i=0;i<8;i++){
   cam.position.set(0,2.5,8.7);cam.lookAt(0,1.5,1.2);cam.updateMatrixWorld()
   r.clear()
   const t=performance.now()
   r.render(scene,cam)
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
   rows.push({ms:performance.now()-t,...r.info.render,...r.info.memory})
  }
  return {rows,shot:r.domElement.toDataURL('image/png')}
 })
 writeFileSync(join(folder,'studio-close.png'),Buffer.from(receipt.shot.split(',')[1],'base64'))
 writeFileSync(join(folder,'time.json'),JSON.stringify(receipt.rows))
 await page.close()
 const runtime=await open()
 await runtime.goto(pathToFileURL(resolve(folder,'Afloramentos.html')).href)
 await publishedSnapshot(runtime,saved)
 await runtime.waitForSelector('#lab-canvas')
 await runtime.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.waterDepth!=null,null,{timeout:60000})
 await runtime.screenshot({path:join(folder,'runtime.png')})
 console.log('Offline runtime')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
