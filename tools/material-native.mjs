// Native scene captures with the test build's public campaign harness and
// Three's renderer observation hook. No changes to meshes or simulation saves.
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const [game,mode,first,folder,number='100',candidate]=process.argv.slice(2)
const selva=game==='selva',n=Number(number),relations=process.argv.includes('--relations')
assert.ok(['selva','veredas'].includes(game)&&['A','B','AB'].includes(mode)&&Number.isInteger(n)&&n>=4)
// Separate processes may be used on memory-limited machines. Always
// compare the two complete runs, including the exact camera and owner.
const percentile=(xs,p)=>xs.toSorted((a,b)=>a-b)[Math.ceil(p*xs.length)-1]
function compare(a,b){
  assert.deepEqual(a.meta,b.meta,'camera fixture / player / seed / weather / GPU / collisions')
  assert.equal(a.rows.length,n);assert.equal(b.rows.length,n)
  for(let i=0;i<n;i++)for(const key of ['camera','sun','owner','calls','triangles','width','height'])
    assert.deepEqual(a.rows[i][key],b.rows[i][key],game+' '+key+' '+i)
  // Also check the PNGs when comparing captures made by an older tool
  // that did not record drawingBufferWidth/Height in its receipt.
  for(let i=0;i<n;i++){
    const dims=['A','B'].map(k=>{
      const png=readFileSync(join(folder,game+'-'+k,String(i).padStart(3,'0')+'.png'))
      return [png.readUInt32BE(16),png.readUInt32BE(20)]
    })
    assert.deepEqual(dims[0],dims[1],'render resolution '+i)
    if(a.rows[i].width)assert.deepEqual(dims[0],[a.rows[i].width,a.rows[i].height])
  }
  const summary=[a,b].map(r=>Object.fromEntries(['ms','calls','triangles','textures'].map(k=>[k,[.5,.95,.99].map(q=>percentile(r.rows.map(row=>row[k]),q))])))
  writeFileSync(join(folder,game+'-pairs.json'),JSON.stringify(summary,null,2))
  console.log('Matched pairs',n,summary)
}
if(process.argv.includes('--compare')){
  const read=k=>JSON.parse(readFileSync(join(folder,game+'-'+k,'proof.json')))
  const a=read('A'),b=read('B')
  for(const p of [a,b]){
   assert.deepEqual(p.errors,[])
   assert.ok(p.programs.length&&p.programs.every(q=>q.slots<=16&&q.fragmentSamplers<=16))
  }
  assert.equal(a.programs.some(p=>p.relation),false)
  assert.equal(b.programs.some(p=>p.relation),relations)
  compare(a,b)
  process.exit(0)
}
// Settle the same Veredas save on a wet regional site. Read moisture through
// the game's own oracle at its committed tick, never by editing a texture.
let wetSave
if(!selva&&relations&&process.argv.includes('--wet')){
  const {landscape}=await import('../games/veredas/src/land.js')
  const {generate}=await import('../games/veredas/src/world.js')
  const {farm}=await import('../games/veredas/src/farming.js')
  const x=365,z=5,land=landscape(4172,'regional-v1')
  const data=generate(4172,{climatologyKey:'regional-v1'})
  data.player={x,z,y:land.heightAt(x,z)+.1,vy:0,grounded:false}
  const host=await farm(data)
  try{
    await host.settle()
    for(let i=0;i<1800;i++)host.world.step(0,0)
    assert.ok(host.world.player.grounded)
    wetSave=host.world.snapshot()
  }finally{host.world.dispose()}
}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
async function setup(revision,html){
  const errors=[],rows=[]
  const out=resolve(folder,game+'-'+revision)
  mkdirSync(out,{recursive:true})
  const page=await newNativeAudioPage(browser,{viewport:{width:720,height:450},offline:true})
  page.setDefaultTimeout(480000)
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/.test(m.text())){
    errors.push(m.text());console.log(m.text().slice(0,800))}})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.addInitScript(({selva,relations})=>{
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>raf(t=>{
      if(window.still)return
      const ready=!selva&&!!window.veredas
      // Do not advance film, wind or simulation between loading and the
      // fixed inspection trajectory. The progressive bake uses real time.
      fn(ready||selva&&relations?0:t)
      if(ready&&window.worldRender&&veredas.state().pending===0)window.still=true
      if(selva&&window.arm&&!lab.film&&lab.game?.mode==='play'&&document.querySelector('#loading').hidden)window.still=true
    })
    window.__THREE_DEVTOOLS__=new EventTarget()
    __THREE_DEVTOOLS__.addEventListener('observe',({detail:renderer})=>{
      if(!renderer.isWebGLRenderer||selva)return
      const render=renderer.render
      renderer.render=function(scene,camera){
        if(renderer.domElement.id==='world'&&scene.isScene&&camera.isPerspectiveCamera)
          window.worldRender={renderer,scene,camera}
        return render.call(renderer,scene,camera)
      }
    })
    Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  },{selva,relations})
  const url=pathToFileURL(resolve(html))
  if(revision==='B'||relations)url.searchParams.set('matter','2')
  if(relations&&revision==='B')url.searchParams.set('relations','1')
  if(!selva){url.searchParams.set('seed','4172');url.searchParams.set('climatology','regional-v1')}
  if(wetSave)await page.addInitScript(save=>localStorage.setItem('travessia:veredas:3:4172:regional-v1',JSON.stringify(save)),wetSave)
  const start=performance.now()
  await page.goto(url.href)
  console.log('Opened',game,revision)
  if(selva){
    await page.getByRole('button',{name:'Campanha',exact:true}).click()
    await page.evaluate(data=>{
      Object.assign(lab.settings,{quality:2,third:false,postprocessing:true,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false})
      window.arm=true
      void lab.begin(data).then(()=>window.began=true)
    },{...fresh('Perfis'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
    await page.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:100}).catch(async error=>{
      console.log(await page.evaluate(()=>[!!lab.game,!!lab.view,lab.game?.mode,window.began,document.body.innerText.slice(-350)]))
      throw error
    })
    if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space')
  }
  await page.waitForFunction(()=>window.still,null,{polling:100})
  const loadMs=performance.now()-start
  const meta=await page.evaluate(({selva,relations,wetSite})=>{
    const game=selva?lab.game:veredas.state(),v=selva?lab.view:null,d=v?.display
    const {renderer:r,scene,camera:cam}=selva?{renderer:d.gl,scene:v.scene,camera:v.cam}:worldRender
    const ctx=r.getContext(),pixel=new Uint8Array(4)
    const tree=selva?game.scenery.find(o=>['tree','cypress'].includes(o.kind)&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001):null
    if(selva&&!tree)throw Error('Missing original tree')
    let weather
    if(selva){
      d.adapt=()=>1;d.scale=1;d.resize(1)
      d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
      game.climate.set('clear')
      const phase=((12-(game.field.spec.hour??9)+24)%24)*(game.field.spec.daySeconds??360)/24
      weather=game.climate.update(phase)
      game.environment.update(60,0)
      if(relations)game.environment.update(6,.88) // same preceding shower, clear inspection light
      weather.windTravel=6;v.age=6
    }else weather=game.weather
    r.info.autoReset=false
    const backend=ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    const limits=[ctx.getParameter(ctx.MAX_TEXTURE_IMAGE_UNITS),ctx.getParameter(ctx.MAX_VERTEX_ATTRIBS)]
    function programs(){
      const result=[]
      for(const p of r.info.programs){
        const obj=p.program
        if(!ctx.getProgramParameter(obj,ctx.LINK_STATUS))throw Error('Shader failed')
        let samplers=0,slots=0
        const names=[],counts={}
        for(let i=0;i<ctx.getProgramParameter(obj,ctx.ACTIVE_UNIFORMS);i++){
          const u=ctx.getActiveUniform(obj,i)
          if([ctx.SAMPLER_2D,ctx.SAMPLER_3D,ctx.SAMPLER_CUBE,ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_2D_SHADOW,ctx.SAMPLER_CUBE_SHADOW,ctx.INT_SAMPLER_2D,ctx.UNSIGNED_INT_SAMPLER_2D].includes(u.type)){
            samplers+=u.size;names.push(u.name);counts[u.name]=u.size
          }
        }
        for(let i=0;i<ctx.getProgramParameter(obj,ctx.ACTIVE_ATTRIBUTES);i++){
          const a=ctx.getActiveAttrib(obj,i)
          if(ctx.getAttribLocation(obj,a.name)>=0)slots+=a.size*(a.type===ctx.FLOAT_MAT4?4:a.type===ctx.FLOAT_MAT3?3:1)
        }
        const sources=ctx.getAttachedShaders(obj).map(shader=>({stage:ctx.getShaderParameter(shader,ctx.SHADER_TYPE),src:ctx.getShaderSource(shader)}))
        const fragment=sources.find(s=>s.stage===ctx.FRAGMENT_SHADER)?.src
        if(!fragment)throw Error('No fragment source')
        const fragmentNames=names.filter(name=>new RegExp('\\b'+name.split('[')[0]+'\\b').test(fragment))
        const relation=fragment.includes('surfaceCavity(')
        result.push({slots,samplers,names,fragmentNames,fragmentSamplers:fragmentNames.reduce((n,k)=>n+counts[k],0),relation})
      }
      return result
    }
    window.frameAt=async(t,shot)=>{
      cam.fov=58
      cam.updateProjectionMatrix()
      if(selva&&t<.625){
        const a=(144+49*t)*Math.PI/180,rad=tree.r+.327+1.14*t
        cam.position.set(tree.x+rad*Math.cos(a),tree.y+1.19+.4*t,tree.z+rad*Math.sin(a))
        cam.lookAt(tree.x,tree.y+1.23+.6*t,tree.z)
      }else{
        const f=selva?(t-.625)/.375:t
        const x=selva?1.05+.84*f:(wetSite?363.6:1.6)+1.03*f,z=selva?40-1.14*f:(wetSite?4.5:2.5)-.92*f
        const h=selva?game.field.height(x,z):veredas.height(x,z)
        if(!Number.isFinite(h))throw Error('Missing terrain')
        cam.position.set(x,h+.44+.72*f,z+.26+.53*f)
        cam.lookAt(x+.12,h,z-.12)
      }
      cam.updateMatrixWorld(true)
      if(selva){
        // High quality ground cover requests up to 9 × 9 sectors, ten
        // per update. Resolve both async boundaries in worldStream before
        // the timed draw. No elapsed simulation, no change of LOD policy.
        if(relations)for(let batch=0;batch<10;batch++){
          v.animateLevel(6,0,cam,false)
          await Promise.resolve()
          await Promise.resolve()
        }
        v.animateLevel(6,1/30,cam,false)
        v.animateLevel.daylight.invalidate()
        d.post.reset()
      }
      r.info.reset()
      const start=performance.now()
      if(selva)d.render(scene,cam)
      else {r.clear();r.render(scene,cam)}
      ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel)
      const ms=performance.now()-start
      if(ctx.getError()!==ctx.NO_ERROR)throw Error('GL invalid')
      return {t,ms,width:ctx.drawingBufferWidth,height:ctx.drawingBufferHeight,camera:[...cam.position,...cam.quaternion,cam.fov],...r.info.render,...r.info.memory,
        sun:selva?v.animateLevel.daylight.sun.intensity:scene.children.find(o=>o.isDirectionalLight)?.intensity,
        owner:v?.animateLevel.ultraDetail?.receipt,shot:shot?r.domElement.toDataURL('image/png'):null}
    }
    window.readPrograms=programs
    const bed=wetSite?veredas.materialHabitat(365,5).sample:null
    if(wetSite&&(!bed.resident||bed.moisture<.6||game.tick!==1800))throw Error('Unmatched wet ground')
    return {...(wetSite?{bed}:{}),...(relations&&selva?{wet:game.environment.wet}:{}),tree:tree&&[tree.x,tree.y,tree.z,tree.r],backend,limits,seed:game.seed,
      tick:game.tick,weather:[weather.hour,weather.rain,weather.wind,weather.cloud],climate:!selva?veredas.ecology().climatology:null,
      player:selva?[game.p.x,game.p.y,game.p.z]:[game.player.x,game.player.y,game.player.z],colliders:game.colliders}
  },{selva,relations,wetSite:!!wetSave})
  console.log(game,revision,loadMs,meta)
  async function step(i){
    const {shot,...row}=await page.evaluate(([t,shot])=>frameAt(t,shot),[Math.max(i,0)/(n-1),i>=0])
    if(i>=0){
      rows.push(row)
      writeFileSync(join(out,String(i).padStart(3,'0')+'.png'),Buffer.from(shot.split(',')[1],'base64'))
      if(i%10===0)console.log(i,row.ms,row.calls,row.triangles,row.owner?.distance)
    }
    assert.deepEqual(errors,[])
  }
  async function finish(){
    const programs=await page.evaluate(()=>readPrograms())
    writeFileSync(join(out,'proof.json'),JSON.stringify({loadMs,meta,programs,rows,errors},null,2))
    if(relations){
      const matched=programs.filter(p=>p.relation)
      console.log(game,revision,'responsive programs',matched.length,'peak slots / fragment / combined',...['slots','fragmentSamplers','samplers'].map(k=>Math.max(...programs.map(p=>p[k]))))
      assert.equal(!!matched.length,revision==='B')
    }
    assert.ok(programs.length>0&&programs.every(p=>p.slots<=16&&p.fragmentSamplers<=16))
    if(!selva&&revision==='B'){
      const ground=programs.filter(p=>p.names.includes('loamN'))
      assert.ok(ground.length>0&&ground.every(p=>p.names.includes('sandN')&&p.names.includes('rockN')&&!p.names.includes('normalMap')))
    }
    assert.deepEqual(errors,[])
  }
  return {step,finish,meta,rows}
}
try{
  const a=await setup(mode[0],first),b=mode==='AB'?await setup('B',candidate):null
  if(b)assert.deepEqual(a.meta,b.meta,'camera fixture / player / seed / weather / GPU / collisions')
  for(let i=relations?-4:-8;i<n;i++){
    // Alternate AB and BA so slow host periods do not hit just one side.
    const order=b?i%2?[b,a]:[a,b]:[a]
    for(const run of order)await run.step(i)
  }
  for(const run of b?[a,b]:[a])await run.finish()
  if(b)compare(a,b)
}finally{await browser.close()}
