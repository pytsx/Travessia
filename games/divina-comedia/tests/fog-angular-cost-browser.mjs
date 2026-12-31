// Actual normal campaign release-equivalent test bundle A/B/C6 matched
// offline software renderer timing. Only presentation/time frozen; each
// measured sample advances the original sky drift, ensuring actual source
// invalidation without fake workload or artificially invalidating shadows.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdirSync,writeFileSync } from 'node:fs'
import { fresh,key } from '../src/memoria.js'
import { launchNativeAudioBrowser,newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.FOG_COST_DIR??'proof-c4-cost');mkdirSync(out,{recursive:true})
const input=path=>path?resolve(path):null
const assets={A:input(process.env.FOG_BASELINE_HTML),B:input(process.env.FOG_V9_HTML),C6:resolve('dist/test-index.html')}
const sequence=(process.env.FOG_COST_ARMS??'A,B,C6,C6,B,A').split(',');assert(sequence.every(a=>assets[a]),'Provide FOG_BASELINE_HTML and FOG_V9_HTML for the exact matched A/B test builds, or choose C6 only')
const samples=Number(process.env.FOG_COST_SAMPLES??6),cloudDetail=Number(process.env.FOG_CLOUD_DETAIL??0)
assert(Number.isInteger(samples)&&samples>=3&&samples<=20);assert([0,1,2,3].includes(cloudDetail))
const data={...fresh('Atmosfera real'),chapter:0,origin:'fire',seeds:{0:234890,1:234890}}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts=[]
try{
 for(const label of sequence){
  const p=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true}),errors=[],network=[]
  p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.addInitScript(({data,k,old,cloudDetail})=>{
   window.__fogAirlightOriginal=old;if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail,postprocessing:true,vol:0,music:0,voices:false}))}
   const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.fogCostFrozen)raf(tick);else fn(t)})
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  },{data,k:key(data.name,false),old:label==='B',cloudDetail})
  await p.goto(pathToFileURL(assets[label]).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:/Continuar ·/}).click()
  await p.waitForFunction(()=>document.querySelector('#loading').hidden)
  for(let i=0;i<5;i++){if(await p.evaluate(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden))break;await p.keyboard.press('Space');await p.waitForTimeout(500)}
  await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
  const res=await p.evaluate(async({samples})=>{
   window.fogCostFrozen=true;const g=lab.game,v=lab.view,d=v.display,s=v.scene,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight,sky=s.getObjectByName('Firmamento'),ctx=gl.getContext(),timer=ctx.getExtension('EXT_disjoint_timer_query_webgl2')
   if(g.data.free||g.i!==0||!d.post)throw Error('Expected normal campaign HDR')
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false});d.setPostprocessing(true)
   const z=-23,x=g.field.path(z),h=g.field.height(x,z)+1.72;cam.position.set(x,h,z);cam.lookAt(x,h+2,z-12);cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);v.age=3.1
   const trace=[],native=gl.render
   gl.render=function(...args){const rt=this.getRenderTarget(),name=rt?.texture?.name??'screen',start=performance.now(),result=native.apply(this,args);trace.push({name,ms:performance.now()-start,draws:this.info.render.calls,triangles:this.info.render.triangles,width:rt?.width??null,height:rt?.height??null});return result}
   const sleep=()=>new Promise(r=>setTimeout(r,0)),rows=[]
   async function frame(measure){
    trace.length=0;let q=null
    if(measure&&timer&&!ctx.getQuery(timer.TIME_ELAPSED_EXT,ctx.CURRENT_QUERY)){q=ctx.createQuery();ctx.beginQuery(timer.TIME_ELAPSED_EXT,q)}
    const start=performance.now();d.render(s,cam);const submit=performance.now()-start
    if(q)ctx.endQuery(timer.TIME_ELAPSED_EXT)
    ctx.finish();const ms=performance.now()-start
    let gpu=null,disjoint=null
    if(q){for(let n=0;n<24&&!ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE);n++)await sleep();disjoint=ctx.getParameter(timer.GPU_DISJOINT_EXT);if(!disjoint&&ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE))gpu=ctx.getQueryParameter(q,ctx.QUERY_RESULT)/1e6;ctx.deleteQuery(q)}
    return {ms,submit,gpu,disjoint,trace:structuredClone(trace),gl:ctx.getError(),textures:gl.info.memory.textures,geometries:gl.info.memory.geometries}
   }
   for(const [mode,start] of [['clear',1080],['rain',1120],['storm',1160]]){
    g.climate.set(mode);let q=g.climate.update(start+3.5,g.p.x,g.p.z,g.weatherEpoch+start+3.5)
    for(let t=start+4;t<start+18;t+=.1){q=g.climate.update(t,g.p.x,g.p.z,g.weatherEpoch+t);if(q.flash<.001&&(mode==='clear'?q.rain<.01:mode==='storm'?q.storm>.95:q.rain>.38&&q.storm<.1))break}
    g.environment.update(60,q.rain);v.animateLevel(v.age,0,cam);rig.invalidate();d.post.reset();const drift=sky.material.uniforms.drift.value
    // Rain joins the exact weather timeline but only clear/storm timed.
    if(mode==='rain')continue
    const warm=[],measured=[]
    for(let i=0;i<3+samples;i++){sky.material.uniforms.drift.value=drift+(i+1)*.00001;const f=await frame(i>=3);(i<3?warm:measured).push(f)}
    rows.push({mode,state:[q.hour,q.rain,q.storm,q.flash,q.fog],density:s.fog.density,fog:s.fog.color.toArray(),warm,measured})
   }
   const samplers=gl.info.programs.map(program=>{
    const native=program.program;if(!native||!ctx.getProgramParameter(native,ctx.LINK_STATUS))return null
    const types=new Set([ctx.SAMPLER_2D,ctx.SAMPLER_CUBE,ctx.SAMPLER_3D,ctx.SAMPLER_2D_SHADOW,ctx.SAMPLER_2D_ARRAY,ctx.SAMPLER_2D_ARRAY_SHADOW,ctx.INT_SAMPLER_2D,ctx.UNSIGNED_INT_SAMPLER_2D].filter(Boolean)),list=[]
    for(let i=0;i<ctx.getProgramParameter(native,ctx.ACTIVE_UNIFORMS);i++){const u=ctx.getActiveUniform(native,i);if(u&&types.has(u.type))list.push([u.name.split('[')[0],u.size])}
    const stage=source=>{const names=new Set();for(const m of (source??'').matchAll(/uniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g))for(const n of m[1].split(','))names.add(n.trim().split('[')[0]);return list.filter(([n])=>names.has(n)).reduce((a,[,k])=>a+k,0)}
    return {name:program.name,fragment:stage(ctx.getShaderSource(program.fragmentShader)),vertex:stage(ctx.getShaderSource(program.vertexShader)),combined:list.reduce((a,[,k])=>a+k,0),list}
   }).filter(Boolean)
   gl.render=native
   return {camera:[...cam.position,...cam.quaternion,cam.fov],rows,timer:!!timer,samplers,limits:[ctx.getParameter(ctx.MAX_TEXTURE_IMAGE_UNITS),ctx.getParameter(ctx.MAX_VERTEX_TEXTURE_IMAGE_UNITS),ctx.getParameter(ctx.MAX_COMBINED_TEXTURE_IMAGE_UNITS)],gl:ctx.getError()}
  },{samples})
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(res.gl,0)
  for(const row of res.rows)for(const frame of [...row.warm,...row.measured])assert.equal(frame.gl,0)
  for(const prg of res.samplers){assert(prg.fragment<=16&&prg.vertex<=16&&prg.combined<=32,JSON.stringify(prg))}
  receipts.push({label,...res});writeFileSync(resolve(out,'proof.json'),JSON.stringify(receipts,null,2));console.log(label,res.rows.map(r=>({mode:r.mode,ms:r.measured.map(f=>f.ms),gpu:r.measured.map(f=>f.gpu)})))
  await p.close()
 }
 for(const r of receipts.slice(1)){assert.deepEqual(r.camera,receipts[0].camera);for(let i=0;i<r.rows.length;i++)for(const k of ['mode','state','density','fog'])assert.deepEqual(r.rows[i][k],receipts[0].rows[i][k])}
 console.log('C6 matched software timing PASS')
}finally{await browser.close()}
