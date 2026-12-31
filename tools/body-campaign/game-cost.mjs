// Deliberate capacity stress, separate from the paid encounter. Same
// Game, Cast, AI, effects, level geometry and renderer, synthetic roster.
// Use a standard --test build with NO observe.mjs or privileged URL.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {fresh} from '../../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../native-browser-audio.mjs'
const native=process.argv.includes('--native')
const b=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle',...(native?['--use-angle=d3d11','--disable-software-rasterizer']:['--use-angle=swiftshader','--enable-unsafe-swiftshader']),'--enable-precise-memory-info']})
const result=[]
const sample=process.argv.includes('--sample')
const draw=process.argv.includes('--draw')
if(sample&&draw)throw Error('Choose continuous or sampled render')
const counts=process.env.COUNTS?.split(',').map(Number)??[1,8,32]
try{
  for(const count of counts){
    const page=await newNativeAudioPage(b,{viewport:sample?{width:800,height:500}:{width:1152,height:728},offline:true})
    const issues=[]
    if(sample)page.on('console',m=>{if(m.text().startsWith('cost '))console.log(m.text())})
    page.on('pageerror',e=>issues.push(e.message))
    page.setDefaultTimeout(150000)
    await page.addInitScript(()=>{
      const raf=requestAnimationFrame.bind(window)
      window.requestAnimationFrame=cb=>raf(t=>{
        if(window.frozen)return
        cb(t)
        if(window.lab?.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading')?.hidden)window.frozen=true
      })
    })
    await page.goto(pathToFileURL(process.env.HTML??'dist/test-index.html').href)
    await page.waitForFunction(()=>window.lab,null,{polling:100})
    await page.getByRole('button',{name:'Opções',exact:true}).click()
    await page.locator('label').filter({hasText:'Corpo físico dos Dízimos'}).locator('input').check()
    if(process.env.MOTOR){
      await page.setInputFiles('#motor-policy',process.env.MOTOR)
      await page.waitForFunction(()=>document.querySelector('#motor-policy').parentElement.textContent.includes('Neural v'))
    }
    if(sample||process.env.MOTOR)await page.getByRole('button',{name:'Voltar',exact:true}).last().click()
    await page.evaluate(({d,sample})=>{
      if(sample)document.querySelector('#world').requestPointerLock=undefined
      lab.settings.quality=sample?0:1
      lab.settings.music=0
      lab.settings.voices=false
      void lab.begin(d)
    },{sample,d:{...fresh('Orçamento',false),chapter:1,seeds:{1:234891}}})
    await page.waitForFunction(()=>lab.film,null,{polling:100})
    await page.evaluate(()=>lab.endFilm())
    await page.waitForFunction(()=>window.lab?.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})
    await page.evaluate(()=>{window.frozen=true})
    const metrics=await page.evaluate(async({count,draw,native,sample})=>{
      const g=lab.game,v=lab.view,dt=1/60
      if(sample)console.log('cost start',count)
      const guard=()=>g.mobs.find(m=>m.kind==='guarda'&&!m.boss)
      for(let i=0;i<600&&!guard();i++)g.tick(dt,{})
      const first=guard()
      if(!first||!g.guardProtection)throw Error('Missing campaign guard')
      const targets=[first],cx=first.x,cz=first.z
      Object.assign(g.p,{x:cx+5.65,z:cz,yaw:-Math.PI/2})
      for(let r=1;r<=8&&targets.length<count;r++)
        for(let row=-r;row<=r&&targets.length<count;row++)
          for(let col=-r;col<=r&&targets.length<count;col++){
            if(Math.max(Math.abs(row),Math.abs(col))!==r)continue
            const x=cx+3*col,z=cz+3*row
            if(g.field.depth(x,z)>.001||Math.hypot(x-g.p.x,z-g.p.z)<3||
               g.obstacles.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+1))continue
            const actor=g.enemy('guarda',x,z,5000+targets.length)
            v.cast.create(actor,false)
            targets.push(actor)
            g.mobs.push(actor)
          }
      if(targets.length!==count)throw Error('Dry layout incomplete')
      for(let i=0;i<24;i++)g.tick(dt,{})
      v.draw(dt,null)
      const gl=v.display.gl.getContext()
      const info=gl.getExtension('WEBGL_debug_renderer_info')
      const renderer=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):'unknown'
      if(native&&(!/Direct3D11/i.test(renderer)||/SwiftShader|Microsoft Basic|WARP|llvmpipe/i.test(renderer)))throw Error('No hardware GL: '+renderer)
      const pixel=new Uint8Array(4),drawMs=[],wait=[],wall=[]
      const size=[gl.drawingBufferWidth,gl.drawingBufferHeight]
      const host=g.dizimoPilot
      const accepted=targets.filter(a=>host.acceptsImpact(a))
      for(const a of accepted)
        g.effects.apply('brasa-impact',a,g.time,{amount:36},g.p,{direction:{x:g.p.x-a.x,z:g.p.z-a.z}})
      const heap=performance.memory?.usedJSHeapSize,raw=[],calls=[],blocks=new Set()
      const frames=[]
      let peak=0,maxWorlds=0,peakResident=0,networkTicks=0
      for(let t=0;t<(sample?540:120);t++){
        const prev=host.stats.worldSteps
        const start=performance.now()
        g.tick(dt,{})
        const step=performance.now()
        const probe=sample&&t%90===89
        if(draw||probe)v.draw(dt,null)
        const end=performance.now()
        // Optional one-pixel readback fences all submitted work. Includes
        // driver/synchronization overhead, not a pure GPU timer or display FPS.
        if((native&&draw)||probe)gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        const done=performance.now()
        if(probe)console.log('cost readback',count,t,done-start)
        if(probe)frames.push({t,step:step-start,submit:end-step,fence:done-end,total:done-start})
        if(sample)networkTicks+=host.receipts.filter(x=>x.motor?.active).length
        drawMs.push(end-step);wait.push(done-end);wall.push(done-start)
        raw.push(step-start);calls.push(end-start)
        const s=host.stats
        if(s.worldSteps-prev>1||s.segments>120||s.joints>115||s.worlds>1)throw Error('Budget violation')
        peak=Math.max(peak,s.joints/14)
        peakResident=Math.max(peakResident,s.resident)
        maxWorlds=Math.max(maxWorlds,s.worlds)
        for(const a of s.blocked)blocks.add(a.reason)
        if(t%8===7)await new Promise(r=>setTimeout(r,0))
      }
      if(gl.getError()||gl.isContextLost())throw Error('WebGL error')
      const stats=arr=>[.5,.95,.99].map(p=>arr.slice().sort((a,b)=>a-b)[Math.ceil(p*arr.length)-1])
      const endHeap=performance.memory?.usedJSHeapSize
      host.dispose()
      return {count,draw,...(sample?{frames,networkTicks,generation:g.motorPolicy?.generation}:{}),renderer,size,mobs:g.mobs.length,eligible:accepted.length,peakResident,peak,maxWorlds,
        blocked:[...blocks],released:host.stats.worlds===0&&host.stats.joints===0,
        heap,endHeap,drawMs:draw?stats(drawMs):null,fence:native&&draw?stats(wait):null,wall:stats(wall),step:stats(raw),submission:draw?stats(calls):null,raw,calls,wait,wallSamples:wall}
    },{count,draw,native,sample})
    console.log(count,JSON.stringify({...metrics,raw:undefined,calls:undefined,wait:undefined,wallSamples:undefined}))
    assert.deepEqual(issues,[])
    assert.ok(metrics.released&&metrics.peak>0&&metrics.peak<=8)
    result.push(metrics)
    writeFileSync(process.env.REPORT??'dist/'+(native?'native-':'')+'game-cost-'+(draw?'draw':'tick')+'.json',JSON.stringify({browser:b.version(),result}))
    await page.close()
  }
}finally{await b.close()}
