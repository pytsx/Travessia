// Real offline consumers of the opt-in F9 submission sampler. The paired
// draws are a test-only frozen same-callback image check, not a benchmark.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'

const dir=resolve(process.env.DRAW_SUBMISSION_HTML_DIR??'dist')
const out=resolve(process.env.DRAW_SUBMISSION_OUT??'dist/draw-submission-proof')
await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const reports=[]
try{
 for(const gameName of ['divina-comedia','titanic']){
  const page=await newNativeAudioPage(browser,{viewport:{width:760,height:500},offline:true,acceptDownloads:true})
  page.setDefaultTimeout(120000)
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const url=new URL(pathToFileURL(join(dir,gameName==='titanic'?'test-titanic.html':'test-index.html')))
  url.search='fps=1&profile=1&gpuPasses=1&drawCategories=1'
  await page.goto(url.href)
  if(gameName==='divina-comedia'){
   await page.getByRole('button',{name:'Modo livre',exact:true}).click()
   await page.evaluate(data=>{lab.settings.quality=1;lab.settings.depthOfField=false;lab.settings.postprocessing=true;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova de submissões local',true),chapter:2,seeds:{2:234890}})
   await page.waitForFunction(()=>lab.game?.i===2&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})
   await page.evaluate(()=>{const g=lab.game;g.p.x=g.field.path(22);g.p.z=22;g.p.y=0;g.p.yaw=0;g.p.pitch=.03;g.climate.set('clear');lab.view.follow.reset()})
  }else{
   await page.evaluate(()=>{document.getElementById('sea').requestPointerLock=undefined})
   await page.waitForFunction(()=>lab.sea.ready&&!document.querySelector('#primary').disabled,null,{polling:100})
   await page.locator('#primary').evaluate(el=>el.click())
   await page.waitForFunction(()=>lab.game.time>0&&lab.sea.scene.getObjectByName('Water')?.material.uniforms.clock.value>0,null,{polling:100})
  }
  console.log(gameName,'actual native scene ready')
  const paired=await page.evaluate(gameName=>new Promise((resolve,reject)=>{
   const g=lab.game,d=gameName==='titanic'?lab.sea.display:lab.view.display
   const previous=d.present,renderer=d.gl,post=d.post,index=post?.index
   const snapshot=()=>JSON.stringify(gameName==='titanic'?
    {time:g.time,people:g.people,integrity:g.integrity,boat:g.boat,objectives:g.objectiveState,camera:[...d.cam.position.toArray(),...d.cam.quaternion.toArray()]}:
    {time:g.time,player:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],save:g.data,mobs:g.mobs.map(m=>[m.id,m.x,m.z,m.hp]),camera:[...d.cam.position.toArray(),...d.cam.quaternion.toArray()]})
   // Both draws use the same native scene and presentation clock. Reset F8
   // now so the first actual draw is eligible; the second is inside <2 s.
   dispatchEvent(new KeyboardEvent('keydown',{code:'F8'}))
   d.present=function(...args){
    d.present=previous
    const before=snapshot(),profile=d.profile,direct=renderer.renderBufferDirect
    let calls
    function spy(...args){
     // Native diagnostic temporarily wraps this test-only observer; the
     // second same-callback presentation must leave it untouched.
     if(renderer.renderBufferDirect===spy)calls.unwrapped++
     else calls.wrapped++
     return direct.apply(this,args)
    }
    renderer.renderBufferDirect=spy
    try{
     // Avoid misleading second GPU timing receipt; no effect on renderer.
     d.profile=null
     function capture(){
      calls={wrapped:0,unwrapped:0}
      post?.reset();if(post)post.index=index
      previous.apply(d,args)
      const gl=renderer.getContext(),width=renderer.domElement.width,height=renderer.domElement.height
      if(renderer.getRenderTarget()!==null)throw Error('native output not bound')
      const bytes=new Uint8Array(width*height*4)
      // Synchronous immediate capture: asynchronous readback of the default
      // non-preserved drawing buffer can be black even when rendering worked.
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
      let lo=255,hi=0,nonzero=0
      for(let i=0;i<bytes.length;i+=4){const lum=(bytes[i]+bytes[i+1]+bytes[i+2])/3;lo=Math.min(lo,lum);hi=Math.max(hi,lum);if(lum>7)nonzero++}
      if(hi-lo<8||nonzero<width*height*.01)throw Error('blank native framebuffer')
      return {png:renderer.domElement.toDataURL('image/png'),lo,hi,nonzero,calls:{...calls},gl:gl.getError()}
     }
     const a=capture(),b=capture()
     resolve({same:a.png===b.png,stateSame:before===snapshot(),a,b,time:g.time})
    }catch(e){reject(e)}finally{renderer.renderBufferDirect=direct;d.profile=profile}
   }
  }),gameName)
  assert.equal(paired.a.gl,0);assert.equal(paired.b.gl,0);assert.ok(paired.same,'draw sampler altered native output')
  assert.ok(paired.stateSame,'draw sampler altered world state')
  assert.ok(paired.a.calls.wrapped>0,'first native presentation must activate opt-in sampler')
  assert.equal(paired.b.calls.wrapped,0,'second same-callback presentation must remain unwrapped')
  assert.ok(paired.b.calls.unwrapped>0)
  for(const [suffix,frame] of Object.entries({sampled:paired.a,unwrapped:paired.b}))
   await writeFile(join(out,gameName+'-'+suffix+'.png'),Buffer.from(frame.png.split(',')[1],'base64'))
  // One more actual presented frame closes the original sampled interval.
  await page.waitForFunction(t=>lab.game.time>t,paired.time,{polling:100,timeout:120000})
  const download=page.waitForEvent('download');await page.keyboard.press('F9')
  const report=JSON.parse(await readFile(await (await download).path(),'utf8'))
  await writeFile(join(out,gameName+'-f9.json'),JSON.stringify(report))
  assert.equal(report.revision,4)
  const sample=report.drawSubmissions,mapped=report.renderGroups.filter(g=>g.drawSubmissions)
  assert.ok(sample?.completeFrames>0&&sample.phases.world.calls>0)
  assert.ok(sample.methodCalls>=paired.a.calls.wrapped,'F9 native receipt count missing')
  assert.ok(mapped.length>0)
  for(const phase of Object.values(sample.phases)){
   assert.ok(phase.samples>0);assert.equal(phase.calls,Object.values(phase.categories).reduce((n,k)=>n+k.calls,0))
   assert.equal(phase.triangles,Object.values(phase.categories).reduce((n,k)=>n+k.triangles,0))
  }
  assert.ok(Object.keys(sample.phases.world.categories).some(k=>k.endsWith('/water')),'native world water submission absent')
  if(gameName==='divina-comedia')assert.ok(sample.phases.hands?.calls>0,'actual 1P hands absent')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  const summary={gameName,sampleFrames:sample.sampledFrames,complete:sample.completeFrames,pixelsSame:paired.same,stateSame:paired.stateSame,
   nonblank:[paired.a,paired.b].map(({lo,hi,nonzero,calls})=>({lo,hi,nonzero,calls})),phases:Object.fromEntries(Object.entries(sample.phases).map(([k,v])=>[k,{calls:v.calls,triangles:v.triangles,categories:v.categories}]))}
  reports.push(summary);console.log(gameName,'actual F9 draw category proof',JSON.stringify(summary))
  await page.close()
 }
 await writeFile(join(out,'proof.json'),JSON.stringify(reports,null,2))
 console.log('Native draw categories: both consumers PASS')
}finally{await browser.close()}
