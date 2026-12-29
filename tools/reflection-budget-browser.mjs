// Compare two complete offline --test builds. Only the harness freezes the
// scheduling clock and waits for the framebuffer. No changes to game shaders.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { estimateRenderTargetStorage } from '../engine/src/diagnostic-resources.js'
import { studioPane } from './studio-workspace-test.mjs'
import { blank, defaultBasin } from '../studio/world.js'
import { environmentDefaults } from '../studio/environment.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { launchNativeAudioBrowser, newNativeAudioPage } from './native-browser-audio.mjs'

// RENDER_AUDIT adds a full-renderer trajectory and per-draw shadow/optics
// receipts. Keep the original reflection experiment as the default.
const audit = process.env.RENDER_AUDIT === '1'
// Turn through 360° while walking along the bank. Water can leave the view.
// Separate from the original straight-line trajectories and their budgets.
const turn = process.env.WORLD_TURN === '1'
if (turn) assert.ok(audit && ['selva','jardim'].includes(process.env.SCENE))
const [base, next = 'dist', dest = 'dist/reflections'] = process.argv.slice(2)
assert(base, 'Pass the baseline --test dist directory')
const width = Number(process.env.WIDTH ?? 512), height = Math.round(width * 9 / 16)
const block = Number(process.env.BLOCK ?? 4), repeats = Number(process.env.REPEATS ?? 6)
assert([block,repeats,width].every(n=>Number.isSafeInteger(n)&&n>0))
if (turn) assert.ok(block*repeats >= 12)
const out = resolve(dest), errors = []
mkdirSync(out, {recursive:true})
const browser = await launchNativeAudioBrowser(chromium, {
  executablePath: process.env.CHROME_BIN,
  args: ['--disable-dev-shm-usage', ...(process.env.NATIVE_GPU ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader'])],
})
async function start(dir, chapter) {
  const sea = chapter === -1, studio = chapter === -2
  console.log('loading',dir,chapter)
  const page = await newNativeAudioPage(browser, {offline:true, viewport:studio?{width:960,height:600}:{width,height}})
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
  if (studio) {
    // Identical inspection port in disposable copies of both --test bundles.
    // The installed editor and the published runtime are never rewritten.
    const tmp=mkdtempSync(join(tmpdir(),'studio-render-'))
    try {
      const src=readFileSync(resolve(dir,'test-workspace.html'),'utf8')
      const hook='"__atmosphereProof",{configurable:!0,value:Object.freeze({'
      assert.equal(src.split(hook).length,2,'Unexpected Studio test port')
      const file=join(tmp,'studio.html')
      writeFileSync(file,src.replace(hook,hook+'display:this,'))
      await page.goto(pathToFileURL(file).href+'?vfxProof=1')
      await page.waitForSelector('#ws:not([inert])')
      await studioPane(page,'world')
      const doc={...blank(),seed:234890,movementProfile:'explore',entities:[
        {id:1,kind:'block',x:2,z:1,y:.25,yaw:0,scale:1,solid:true,dynamic:false},
        {id:2,kind:'ball',x:-2,z:1,y:0,yaw:0,scale:1,solid:true}],
        environment:{...environmentDefaults,mode:'outdoor',weather:'storm',hdr:true},water:defaultBasin}
      await page.locator('#lab-file').setInputFiles({name:'paired.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
      await page.getByText('Mundo carregado.',{exact:true}).waitFor()
      await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioEnvironmentTest().water?.reflection===1)
      await page.evaluate(async ()=>{
        const c=document.querySelector('#lab-canvas'), d=c.__atmosphereProof.display, present=d.present
        await new Promise(resolve=>{
          d.present=function(...args){
            d.present=present
            present.apply(d,args)
            window.editor={scene:args[0],display:d,draw:()=>d.present(...args)}
            window.frozen=true
            resolve()
          }
        })
      })
    } finally {rmSync(tmp,{recursive:true,force:true})}
  } else await page.goto(pathToFileURL(resolve(dir, sea?'test-titanic.html':'test-index.html')).href)
  if (sea) {
    await page.waitForFunction(()=>lab.sea.ready && !document.querySelector('#primary').disabled,null,{polling:100})
    await page.evaluate(()=>{ window.frozen=true; document.querySelector('#primary').click() })
  } else if (!studio) {
    await page.evaluate(async ({data,audit})=>{
      Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,motion:audit,...(audit?{depthOfField:true,motionBlur:true}:{}),vol:0,music:0,voices:false})
      await lab.begin(data)
      window.frozen=true
      lab.endFilm()
    }, {audit,data:{...fresh('Reflexos'),origin:'fire',seeds:{0:234890,1:234891,5:234895,6:234896},chapter}})
  }
  const meta = await page.evaluate(({sea,chapter,audit,studio})=>{
    const v=studio?window.editor:sea?lab.sea:lab.view, g=studio?null:lab.game, d=v.display, r=d.gl, gl=r.getContext()
    if (!studio && !sea && (g.i!==chapter || !d.post || g.data.free)) throw Error('Expected native HDR campaign')
    d.scale=1; d.adapt=()=>1; d.resize(studio?d.quality:1)
    const water=v.scene.getObjectByName('Water'), u=water.material.uniforms
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2'), debug=gl.getExtension('WEBGL_debug_renderer_info')
    const pixel=new Uint8Array(4), render=r.render
    // Freeze only the simulation/optical clock. Timings use the original
    // monotonic clock. No synchronous read is added to a production draw.
    const now=performance.now.bind(performance)
    const epoch=now()
    let stage, frame, index=0, pose=''
    if(audit)performance.now=()=>epoch+index*1000/60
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
      const row={name:target?.texture.name??'screen', w:target?.width??r.domElement.width,
        h:target?.height??r.domElement.height}
      const split=stage?.split
      const q=split&&timer?gl.createQuery():null
      if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
      const start=audit?now():0
      const result=render.call(r,root,eye)
      if(audit)row.cpu=now()-start
      if(split){
        row.gpu=null
        if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({q,stage:row})}
        if(row.name==='Daylight depth pass')row.part=root.isScene?'moving':'seed'
        else if(row.name==='Scattered light')row.part='volume'
        else if(stage===frame.passes.lighting)row.part='static'
        else row.part=row.name.startsWith('Exposure')?'meter':'bloom'
        row.area=target?.scissorTest ? target.scissor.z*target.scissor.w : row.w*row.h
      }
      row.calls=info.calls-calls;row.triangles=info.triangles-triangles
      if(stage)stage.draws.push(row)
      return result
    }
    // Non-overlapping native scopes, asynchronous read only after completion.
    d.profile={begin(){},end(){},stages:{pass(name,fn,issued){
      stage=frame.passes[name]={draws:[],gpu:null}
      if(audit && (name==='lighting'||name==='hdrMeterBloom'))stage.split=true
      const q=timer&&!stage.split?gl.createQuery():null
      if(q)gl.beginQuery(timer.TIME_ELAPSED_EXT,q)
      const t=now(), result=fn()
      stage.cpu=now()-t
      if(q){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({q,stage})}
      if(issued && !issued(result))stage.skipped=true
      stage=null
      return result
    }}}
    const memory=()=>({...r.info.memory,programs:r.info.programs.length,targets:targets.size,releases})
    window.scenario=({mode,kind})=>{
      if(studio){ u.mirrorActive.value=0;d.post?.reset();return }
      pose=kind
      if(kind==='day' && g.climate.state.day<.6){g.climate.advance();g.climate.advance()}
      g.climate.set(mode)
      index+=180
      d.post?.reset()
      v.follow.reset()
      if(!sea)v.age=index/60
    }
    window.measure=async ({motion,step,photo,angle})=>{
      const t=++index/60, distance=motion ? step*.055 : 0, yaw=angle ?? (motion ? .23*Math.sin(step*.075) : 0)
      if(!sea&&!studio){
        const inland=pose==='canopy'
        const x=inland?g.field.path(28-distance):7+distance
        const z=inland?28-distance:g.field.river(x)+1.25
        Object.assign(g.p,{x,z,y:0,yaw:(inland?.1:-.78)+yaw,pitch:inland?.06:-.25,moving:motion?3.3:0,vy:0})
        g.time=t
        g.climate.update(t,x,z,t)
      }else if(sea){
        g.boat.z=72-distance
        g.climate.update(t)
      }
      r.info.reset()
      frame={passes:{},t}
      const begin=now()
      if(studio)v.draw()
      else if(sea)v.draw(g,t,false,{yaw,pitch:.026},false)
      else v.draw(1/60,null)
      frame.submit=now()-begin
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      frame.ms=now()-begin
      if(audit){
        frame.weather=studio?[10,1,u.rain.value]:[g.climate.state.hour,g.climate.state.day,g.climate.state.rain,g.climate.state.flash]
        frame.optics=d.post?.u.optics.value.toArray()??null
      }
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
      if(audit)for(const s of Object.values(frame.passes))if(s.split){
        // Sum the measured disjoint intervals of ONE frame, never percentiles.
        if(s.draws.length&&s.draws.every(d=>Number.isFinite(d.gpu)))s.gpu=s.draws.reduce((n,d)=>n+d.gpu,0)
        s.prepare=s.cpu-s.draws.reduce((n,d)=>n+d.cpu,0)
      }
      if(gl.getError() || gl.isContextLost())throw Error('WebGL failure')
      return {frame,image}
    }
    return {renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):null,timer:!!timer,
      width:r.domElement.width,height:r.domElement.height,quality:d.quality,hdr:!!d.post,
      transparent:water.material.transparent,seed:studio?234890:sea?1912:g.seed}
  },{sea,chapter,audit,studio})
  return {page,meta}
}

try {
  for(const [name,chapter] of [['selva',0],['jardim',5],['titanic',-1],...(audit?[['studio',-2]]:[])]){
    if(process.env.SCENE && process.env.SCENE!==name)continue
    const pair=[]
    for(const dir of [base,next])pair.push(await start(dir,chapter))
    assert.deepEqual(pair[0].meta,pair[1].meta)
    console.log(name,pair[0].meta)
    const cases=turn ? [['clear',true,'turn']] : chapter===-2?[['storm',false,'editor']]:audit ? [
      ['clear',false,'clear'],
      ...(chapter===0?[['clear',false,'day'],['clear',true,'canopy']]:
        chapter===5?[['clear',true,'canopy']]:[]),
      ['rain',true,'rain'],['storm',true,'storm']
    ] : [['clear',false,'clear'],['rain',true,'rain'],['storm',false,'storm']]
    for(const [mode,motion,kind] of cases){
      const rows=[[],[]], key=name+'-'+kind
      for(const {page} of pair)await page.evaluate(o=>scenario(o),{mode,kind})
      const take=async (j,step,keep)=>{
        const photo=keep
        const angle=turn ? 2*Math.PI*step/(block*repeats-1) : undefined
        const {frame,image}=await pair[j].page.evaluate(o=>measure(o),{motion,step,photo,angle})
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
      writeFileSync(join(out,key+'.json'),JSON.stringify({meta:pair[0].meta,mode,kind,motion,block,repeats,targets,rows}))
      console.log(key,rows.map(list=>({captures:list.filter(f=>f.passes.reflection?.draws.length).length,
        ms:Math.round(list.reduce((a,f)=>a+f.ms,0)/list.length),sky:list[0].sky.slice(0,2)})))
      for(const field of ['camera','sky','visibleIndices',...(audit?['weather','optics']:[])])for(let i=0;i<rows[0].length;i++)assert.deepEqual(rows[0][i][field],rows[1][i][field],key+' '+field)
      if(turn)for(let i=0;i<rows[0].length;i++){
        const [a,b]=rows.map(r=>r[i])
        assert.equal(a.active,b.active)
        for(const field of ['visible','coverage','state','reason','pixels'])assert.equal(a.plan[field],b.plan[field])
      }
      for(const list of rows) {
        for(const f of list){
          if(!turn)assert.equal(f.active,1,'unexpected planar fade: '+key)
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
