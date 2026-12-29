// Compare two complete offline --test builds. Only the harness freezes the
// scheduling clock and waits for the framebuffer. No changes to game shaders.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { estimateRenderTargetStorage } from '../engine/src/diagnostic-resources.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { launchNativeAudioBrowser, newNativeAudioPage } from './native-browser-audio.mjs'

const [base, next = 'dist', dest = 'dist/reflections'] = process.argv.slice(2)
assert(base, 'Pass the baseline --test dist directory')
const width = Number(process.env.WIDTH ?? 512), height = Math.round(width * 9 / 16)
const block = Number(process.env.BLOCK ?? 4), repeats = Number(process.env.REPEATS ?? 6)
assert([block,repeats,width].every(n=>Number.isSafeInteger(n)&&n>0))
const out = resolve(dest), errors = []
mkdirSync(out, {recursive:true})
const browser = await launchNativeAudioBrowser(chromium, {
  executablePath: process.env.CHROME_BIN,
  args: ['--disable-dev-shm-usage', ...(process.env.NATIVE_GPU ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'])],
})
async function start(dir, chapter) {
  const sea = chapter === -1
  console.log('loading',dir,chapter)
  const page = await newNativeAudioPage(browser, {offline:true, viewport:{width,height}})
  page.setDefaultTimeout(180000)
  page.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
  page.on('console', m => {
    if (m.type()==='error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) {
      console.error(m.text().slice(0,400)); errors.push(m.text())
    }
  })
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  await page.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window)
    window.requestAnimationFrame = fn => raf(t => { if (!window.frozen) fn(t) })
    Element.prototype.requestPointerLock = undefined
    let seed = 234890
    Math.random = () => ((seed = Math.imul(1664525,seed)+1013904223 >>> 0)/4294967296)
  })
  await page.goto(pathToFileURL(resolve(dir, sea?'test-titanic.html':'test-index.html')).href)
  if (sea) {
    await page.waitForFunction(()=>lab.sea.ready && !document.querySelector('#primary').disabled,null,{polling:100})
    await page.evaluate(()=>{ window.frozen=true; document.querySelector('#primary').click() })
  } else {
    await page.evaluate(async data=>{
      Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,motion:false,vol:0,music:0,voices:false})
      await lab.begin(data)
      window.frozen=true
      lab.endFilm()
    }, {...fresh('Reflexos'),origin:'fire',seeds:{0:234890,1:234891,5:234895,6:234896},chapter})
  }
  const meta = await page.evaluate(({sea,chapter})=>{
    const v=sea?lab.sea:lab.view, g=lab.game, d=v.display, r=d.gl, gl=r.getContext()
    if (!sea && (g.i!==chapter || !d.post || g.data.free)) throw Error('Expected native HDR campaign')
    d.scale=1; d.adapt=()=>1; d.resize(1)
    const water=v.scene.getObjectByName('Water'), u=water.material.uniforms
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2'), debug=gl.getExtension('WEBGL_debug_renderer_info')
    const pixel=new Uint8Array(4), render=r.render
    let stage, frame, index=0
    const queries=[], targets=new Set()
    let releases=0
    function released(event) {
      releases++
      targets.delete(event.target)
    }
    window.storage=()=>{
      const describe=t=>t&&({type:t.type,format:t.format,internalFormat:t.internalFormat,
        generateMipmaps:t.generateMipmaps,minFilter:t.minFilter})
      return [...targets].map(t=>({name:t.texture.name || 'Unnamed depth pass',width:t.width,
        height:t.height,depth:t.depth,texture:describe(t.texture),depthBuffer:t.depthBuffer,
        depthTexture:describe(t.depthTexture),samples:t.samples}))
    }
    r.info.autoReset=false
    r.render=function(root,eye){
      const target=r.getRenderTarget(), info=r.info.render
      if(target&&!targets.has(target)) {
        targets.add(target)
        target.addEventListener('dispose',released)
      }
      const calls=info.calls, triangles=info.triangles
      const result=render.call(r,root,eye)
      if(stage)stage.draws.push({name:target?.texture.name??'screen',w:target?.width??r.domElement.width,
        h:target?.height??r.domElement.height, calls:info.calls-calls, triangles:info.triangles-triangles})
      return result
    }
    // Non-overlapping native scopes, asynchronous read only after completion.
    d.profile={begin(){},end(){},stages:{pass(name,fn,issued){
      stage=frame.passes[name]={draws:[],gpu:null}
      const q=timer?gl.createQuery():null
      if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
      const t=performance.now(), result=fn()
      stage.cpu=performance.now()-t
      if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({q,stage})}
      if(issued && !issued(result))stage.skipped=true
      stage=null
      return result
    }}}
    const memory=()=>({...r.info.memory,programs:r.info.programs.length,targets:targets.size,releases})
    window.scenario=mode=>{
      g.climate.set(mode)
      index+=180
      d.post?.reset()
      v.follow.reset()
      if(!sea)v.age=index/60
    }
    window.measure=async ({motion,step,photo})=>{
      const t=++index/60, distance=motion ? step*.055 : 0, yaw=motion ? .23*Math.sin(step*.075) : 0
      if(!sea){
        const x=7+distance,z=g.field.river(x)+1.25
        Object.assign(g.p,{x,z,y:0,yaw:-.78+yaw,pitch:-.25,moving:motion?3.3:0,vy:0})
        g.time=t
        g.climate.update(t,x,z,t)
      }else{
        g.boat.z=72-distance
        g.climate.update(t)
      }
      r.info.reset()
      frame={passes:{},t}
      const begin=performance.now()
      if(sea)v.draw(g,t,false,{yaw,pitch:.026},false)
      else v.draw(1/60,null)
      frame.submit=performance.now()-begin
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      frame.ms=performance.now()-begin
      frame.camera=[...d.cam.matrixWorld.elements,...d.cam.projectionMatrix.elements]
      frame.sky=[u.rain.value,u.night.value,u.waterLight.value,...u.starDir.value,...u.glow.value,...u.horizon.value]
      frame.visibleIndices=water.geometry.drawRange.count
      frame.active=u.mirrorActive.value
      frame.plan=water.userData.reflectionStats
      frame.calls=r.info.render.calls;frame.triangles=r.info.render.triangles
      frame.memory=memory()
      const image=photo?r.domElement.toDataURL():null
      if(timer){
        let valid=true
        for(let i=0;i<40&&queries.some(({q})=>!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE));i++)
          await new Promise(resolve=>setTimeout(resolve,1))
        valid=!gl.getParameter(timer.GPU_DISJOINT_EXT)
        for(const {q,stage} of queries){
          if(valid&&!stage.skipped&&gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
            stage.gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6
          gl.deleteQuery(q)
        }
        queries.length=0
      }
      if(gl.getError() || gl.isContextLost())throw Error('WebGL failure')
      return {frame,image}
    }
    return {renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,timer:!!timer,
      width:r.domElement.width,height:r.domElement.height,quality:d.quality,hdr:!!d.post,
      transparent:water.material.transparent,seed:sea?1912:g.seed}
  },{sea,chapter})
  return {page,meta}
}

try {
  for(const [name,chapter] of [['selva',0],['jardim',5],['titanic',-1]]){
    if(process.env.SCENE && process.env.SCENE!==name)continue
    const pair=[]
    for(const dir of [base,next])pair.push(await start(dir,chapter))
    assert.deepEqual(pair[0].meta,pair[1].meta)
    console.log(name,pair[0].meta)
    for(const [mode,motion] of [['clear',false],['rain',true],['storm',false]]){
      const rows=[[],[]], key=name+'-'+mode
      for(const {page} of pair)await page.evaluate(mode=>scenario(mode),mode)
      const take=async (j,step,keep)=>{
        const photo=keep
        const {frame,image}=await pair[j].page.evaluate(o=>measure(o),{motion,step,photo})
        if(keep)rows[j].push(frame)
        if(image)writeFileSync(join(out,key+'-'+j+'-'+String(step).padStart(3,'0')+'.png'),Buffer.from(image.split(',')[1],'base64'))
      }
      for(let i=0;i<6;i++)for(const j of [0,1])await take(j,0,false)
      for(let b=0;b<repeats;b++)for(const j of (b%2?[1,0]:[0,1]))
        for(let i=0;i<block;i++)await take(j,b*block+i,true)
      const targets=[]
      for(const {page} of pair) {
        const raw=await page.evaluate(()=>storage())
        targets.push(raw.map(t=>({name:t.name,...estimateRenderTargetStorage(t)})))
      }
      writeFileSync(join(out,key+'.json'),JSON.stringify({meta:pair[0].meta,mode,motion,block,repeats,targets,rows}))
      console.log(key,rows.map(list=>({captures:list.filter(f=>f.passes.reflection?.draws.length).length,
        ms:Math.round(list.reduce((a,f)=>a+f.ms,0)/list.length),sky:list[0].sky.slice(0,2)})))
      for(const field of ['camera','sky','visibleIndices'])for(let i=0;i<rows[0].length;i++)assert.deepEqual(rows[0][i][field],rows[1][i][field],key+' '+field)
      for(const list of rows) {
        for(const f of list){
          assert.equal(f.active,1,'unexpected planar fade: '+key)
          assert.equal(f.memory.releases,list[0].memory.releases,key+' target churn')
          const draws=Object.values(f.passes).flatMap(p=>p.draws)
          for(const metric of ['calls','triangles'])assert.equal(draws.reduce((s,d)=>s+d[metric],0),f[metric])
        }
      }
      assert.deepEqual(errors,[])
      if(process.env.SMOKE)break
    }
    for(const {page} of pair)await page.close()
  }
}finally{await browser.close()}
