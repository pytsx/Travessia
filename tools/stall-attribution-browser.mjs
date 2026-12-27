// Native controlled diagnostic; run after building baseline/test-index.html and
// candidate/test-index.html from the same game revision. Injected wait is
// test-only positive control, never a claim about a real GPU/driver.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
const out=resolve(process.env.OUT??'dist/stall-attribution')
const baseline=resolve(process.argv[2]??'dist/baseline-test-index.html')
const candidate=resolve(process.argv[3]??'dist/test-index.html')
const viewport={width:860,height:520}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const q=(a,p)=>[...a].sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*p)-1)]??null
await mkdir(out,{recursive:true})
const results=[]
try{
 for(const [label,path] of [['baseline',baseline],['candidate',candidate]]){
  const page=await browser.newPage({viewport,offline:true,acceptDownloads:true})
  await installNativeSilentSink(page);page.setDefaultTimeout(120000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
   const real=requestAnimationFrame.bind(window);let held=null
   window.__halt=false
   window.requestAnimationFrame=fn=>real(t=>{if(window.__halt)held=fn;else fn(t)})
   window.__hasHeld=()=>!!held
   window.__resume=()=>{window.__halt=false;if(held){const cb=held;held=null;real(cb)}}
  })
  console.log(label,'loading')
  await page.goto(pathToFileURL(path).href+'?fps=1')
  await page.waitForFunction(()=>window.lab,null,{polling:100})
  await page.evaluate(()=>Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,motion:false,depthOfField:false,motionBlur:false}))
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{void lab.begin(data)},{...fresh('Stall diagnosis',true),chapter:0,seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,null,{polling:100})
  await page.evaluate(()=>{window.__halt=true})
  await page.waitForFunction(()=>__hasHeld(),null,{polling:100})
  const before=await page.evaluate(()=>{
   const {game:g,view:v}=lab,display=v.display
   const dispatch=g.send;g.send=()=>{};g.data.seeds[0]=234890;g.load(0);g.send=dispatch;g.mode='play';g.time=0
   // Freeze authoritative time only for this static presentation control.
   // The actual native scene, character rigs, shadow/reflection and post
   // pipeline are unchanged. This is not a full gameplay throughput test.
   Object.assign(g.p,{x:0,z:43,y:0,yaw:0,pitch:0,vy:0,vx:0,vz:0,support:0,deck:0,grounded:true,moving:0})
   g.tick=()=>{};v.build(g);display.adapt=()=>1;display.scale=1;v.resize();v.age=0;v.camera(1)
   const gl=v.gl,world=display.post.world,scene=v.scene
   let mode='none',limit=0,k=0,inPresent=false,injected=false,frameCosts=[],frameStarts=[],controlCounts=[],image
   const draw=v.draw,present=display.present,binder=gl.setRenderTarget,matrices=scene.updateMatrixWorld
   const delay=()=>{const start=performance.now();while(performance.now()-start<45){};injected=true}
   gl.setRenderTarget=function(target,...args){if(inPresent&&!injected&&mode==='bind'&&target===world)delay();return binder.call(this,target,...args)}
   scene.updateMatrixWorld=function(...args){if(inPresent&&!injected&&mode==='tree')delay();return matrices.apply(this,args)}
   display.present=function(...args){inPresent=true;injected=false;try{return present.apply(this,args)}finally{inPresent=false}}
   v.draw=function(_dt,...args){
    const start=performance.now();const result=draw.call(this,0,...args);frameCosts.push(performance.now()-start);frameStarts.push(start);controlCounts.push(Number(injected))
    if(++k>=limit){image=gl.domElement.toDataURL('image/png');window.__halt=true}
    return result
   }
   const snap=()=>({time:g.time,seed:g.seed,chapter:g.i,p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],mobs:g.mobs.map(m=>[m.id,m.x,m.y,m.z,m.hp]),
      rain:g.climate.state.rain,day:g.climate.state.day,camera:[...v.cam.position.toArray(),...v.cam.quaternion.toArray(),v.cam.fov],
      size:[gl.domElement.width,gl.domElement.height],internal:[world.width,world.height],quality:display.quality,backend:display.backend})
   window.__stallFixture={
     start(next,frames){mode=next;limit=frames;k=0;frameCosts=[];frameStarts=[];controlCounts=[];image=null;display.post.reset();window.__resume()},
     end(){return {image,snapshot:snap(),costs:frameCosts.slice(0,-1),controls:controlCounts.slice(0,-1),start:frameStarts.slice(0,-1),glError:gl.getContext().getError(),programs:gl.info.programs.length,draws:gl.info.render.calls}}
   }
   return snap()
  })
  console.log(label,'fixture ready',before)
  // Warm caches with genuine draws, then compare the same warmed scene.
  await page.evaluate(()=>__stallFixture.start('none',8))
  await page.waitForFunction(()=>__hasHeld(),null,{polling:100})
  for(const [phase,mode] of [['normal','none'],['fbo-control','bind'],['tree-control','tree'],['restored','none']]){
   await page.keyboard.press('F8')
   await page.evaluate(mode=>__stallFixture.start(mode,7),mode)
   await page.waitForFunction(()=>__hasHeld(),null,{polling:100})
   const state=await page.evaluate(()=>__stallFixture.end())
   const download=page.waitForEvent('download')
   await page.keyboard.press('F9');const file=await download
   const report=JSON.parse(await readFile(await file.path(),'utf8'))
   assert.equal(state.glError,0);assert.equal(state.snapshot.time,before.time);assert.deepEqual(state.snapshot.p,before.p);assert.deepEqual(state.snapshot.mobs,before.mobs)
   assert.equal(state.snapshot.quality,1);assert.deepEqual(state.snapshot.size,[viewport.width,viewport.height])
   assert.equal(report.frames,6)
   assert.deepEqual(state.controls,new Array(6).fill(mode==='none'?0:1),'native delay control executed on every measured frame')
   const stages=Object.fromEntries(Object.entries(report.totalsMs).map(([k,v])=>[k,+(v/report.frames).toFixed(3)]))
   const row={label,phase,state:state.snapshot,programs:state.programs,frames:report.frames,frameMean:report.elapsedMs/report.frames,
      frameP95:report.p95FrameMs,frameP99:report.p99FrameMs??(report.frames<=20?report.p95FrameMs:null),drawCPU:{p50:q(state.costs,.5),p95:q(state.costs,.95),p99:q(state.costs,.99)},stages,
      events:report.last.events,internalWidth:report.last.internalWidth??null,hdrPasses:report.last.hdrPasses??null,programsDelta:report.last.programsDelta??null,
      gpu:report.stalls.map(f=>f.gpuMs).filter(v=>v!==null)}
   results.push(row);console.log(label,phase,JSON.stringify({frameMean:row.frameMean,cpu:row.drawCPU,matrices:stages.matrizes,fbo:stages['HDR: vincular mundo'],passes:row.hdrPasses}))
   await writeFile(resolve(out,label+'-'+phase+'.png'),Buffer.from(state.image.split(',')[1],'base64'))
   await writeFile(resolve(out,'report.json'),JSON.stringify(results,null,2))
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 const pick=(l,p,k)=>results.find(r=>r.label===l&&r.phase===p).stages[k]??0
 // Positive controls: both delays used to appear in matrices. Candidate
 // should distinguish their real call sites. Restoring must remove the delay.
 assert.ok(pick('baseline','fbo-control','matrizes')-pick('baseline','normal','matrizes')>30)
 assert.ok(pick('candidate','fbo-control','HDR: vincular mundo')-pick('candidate','normal','HDR: vincular mundo')>30)
 assert.ok(pick('candidate','tree-control','matrizes')-pick('candidate','normal','matrizes')>30)
 // Same static native scene/camera/clock and same actual framebuffer
 // across both revisions, both injected controls, and restoration.
 for(const row of results)assert.deepEqual(row.state,results[0].state)
 const png=await readFile(resolve(out,'baseline-normal.png'))
 for(const row of results)assert.ok(png.equals(await readFile(resolve(out,row.label+'-'+row.phase+'.png'))),'native framebuffer parity '+row.label+' '+row.phase)
 console.log('Native attribution controls PASS')
}finally{await browser.close()}
