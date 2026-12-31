// Compare one persistent loose-resource owner through the two displays.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const [folder='temp/veredas',html='dist/test-veredas.html']=process.argv.slice(2)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
 args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],proof=[]
mkdirSync(folder,{recursive:true})
try{
 for(const mode of ['A','B']){
  const page=await newNativeAudioPage(browser,{viewport:{width:800,height:500},offline:true})
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){
   errors.push(m.text());console.error(m.text().slice(-700))}})
  page.setDefaultTimeout(300000)
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(t=>{
    if(window.still)return
    fn(window.veredas?0:t)
    if(window.veredas&&window.worldRender&&veredas.state().pending===0)window.still=true
   })
   window.__THREE_DEVTOOLS__=new EventTarget()
   __THREE_DEVTOOLS__.addEventListener('observe',({detail:r})=>{
    if(!r.isWebGLRenderer)return
    const draw=r.render
    r.render=function(scene,cam){
     if(r.domElement.id==='world'&&scene.isScene&&cam.isPerspectiveCamera)
      window.worldRender={r,scene,cam}
     return draw.call(this,scene,cam)
    }
   })
  })
  const url=pathToFileURL(resolve(html))
  url.search='?seed=4172&climatology=regional-v1&matter=2&relations=1&outcrops='+(mode==='A'?'0':'1')
  await page.goto(url.href)
  await page.waitForFunction(()=>window.still,null,{polling:100})
  const {shot,...row}=await page.evaluate(()=>{
   const {r,scene,cam}=worldRender,gl=r.getContext()
   const x=3.92,z=3.35,owner=scene.children.find(o=>o.position.x===x&&o.position.z===z)
   if(!owner)throw Error('Native stone owner missing')
   const y=owner.position.y
   cam.position.set(x+.32,y+.32,z+.52);cam.lookAt(x,y+.13,z)
   cam.fov=52;cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
   const state=veredas.state(),rows=[]
   r.info.autoReset=false
   for(let i=0;i<9;i++){
    r.clear();r.info.reset()
    const start=performance.now()
    r.render(scene,cam)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
    rows.push({ms:performance.now()-start,...r.info.render,...r.info.memory})
   }
   return {seed:state.seed,tick:state.tick,weather:state.weather,colliders:state.colliders,rows,
    materials:owner.children.map(o=>o.material.name),position:[...owner.position],yaw:owner.rotation.y,
    camera:[...cam.position,...cam.quaternion,cam.fov],error:gl.getError(),shot:r.domElement.toDataURL('image/png')}
  })
  assert.deepEqual(errors,[])
  assert.equal(row.error,0)
  assert.equal(row.materials.filter(m=>m.startsWith('Strata /')).length,mode==='A'?0:3)
  console.log(mode,row.position,row.rows.at(-1))
  writeFileSync(join(folder,mode+'.png'),Buffer.from(shot.split(',')[1],'base64'))
  proof.push(row)
  await page.close()
 }
 for(const key of ['seed','tick','weather','colliders','position','yaw','camera'])assert.deepEqual(proof[0][key],proof[1][key])
 writeFileSync(join(folder,'proof.json'),JSON.stringify(proof,null,2))
}finally{await browser.close()}
