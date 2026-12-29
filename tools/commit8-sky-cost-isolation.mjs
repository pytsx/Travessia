// Diagnostic only: same real normal candidate scene/camera/material state,
// alternate the existing directional-sky uniform branch; no gameplay steps,
// no screenshot/readback/compression during measurement. Native software
// gl.finish includes waiting and is not hardware FPS or GPU timer.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR??'dist/commit8-sky-cost-isolation');mkdirSync(out,{recursive:true})
const data={...fresh('Custo céu'),origin:'fire',difficulty:.57,seeds:{0:41,1:42}}
const fixture=new Game(data);fixture.mode='play';fixture.time=52;fixture.climate.update(52,fixture.p.x,fixture.p.z,52);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:780,height:500},offline:true}),errors=[],requests=[]
page.setDefaultTimeout(180000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
try{
 await page.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.skyCostFrozen)fn(t)})
 },{data,k:key(data.name,false)})
 await page.goto(pathToFileURL(resolve('dist/test-index.html')).href)
 await page.getByRole('button',{name:'Campanha',exact:true}).click();await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden);await page.keyboard.press('Space')
 await page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 // Approach the actual river in the same normal rainy corridor. This admits
 // the native reflection path at a real camera, not a synthetic render scene.
 await page.keyboard.down('KeyW')
 try{await page.waitForFunction(()=>lab.game.p.z<25)}finally{await page.keyboard.up('KeyW')}
 await page.waitForFunction(()=>Math.hypot(lab.game.p.vx,lab.game.p.vz)<.025)
 const result=await page.evaluate(()=>{
  window.skyCostFrozen=true
  const {game:g,view:v}=lab,s=v.scene,d=v.display,cam=v.cam,renderer=d.gl,ctx=renderer.getContext(),sky=s.getObjectByName('Firmamento'),u=sky.material.uniforms
  if(!u.spatialSkyEnabled||u.spatialSkyEnabled.value!==1||!d.post)throw Error('Actual spatial sky required')
  const f=()=>JSON.stringify({time:g.time,p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],climate:g.climate.state,material:g.materialState.checkpoint()})
  const before=f();d.adapt=()=>1;d.scale=1;d.resize(1)
  // Same actual initial eye, no change to field or camera. The shared uniform
  // is used by real water reflection and sky. Clear temporal history equally.
  const render=renderer.render.bind(renderer);let calls=[]
  renderer.render=function(root,camera){const target=renderer.getRenderTarget()?.texture?.name??'screen',t=performance.now(),r=render(root,camera);calls.push({target,scene:root===s,ms:performance.now()-t,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles});return r}
  const rows=[]
  try{
   const block=20 // equal multiples of steady quality0 reflection cadence 4/5
   for(const mode of [0,1,1,0]){
    u.spatialSkyEnabled.value=mode;d.post.reset()
    // Five frames warm branch/temporal state; 20 timed same-camera native draws.
    for(let j=0;j<5;j++){d.render(s,cam);ctx.finish()}
    for(let j=0;j<block;j++){calls=[];const start=performance.now();d.render(s,cam);const submit=performance.now()-start;ctx.finish();rows.push({mode,submit,finished:performance.now()-start,calls:structuredClone(calls),gl:ctx.getError()})}
   }
  }finally{renderer.render=render;u.spatialSkyEnabled.value=1}
  return {rows,sameState:f()===before,camera:[...cam.position,...cam.quaternion],size:[d.post.world.width,d.post.world.height],rain:g.climate.state.rain,resources:{geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,programs:renderer.info.programs.length}}
 })
 assert.ok(result.sameState);assert.ok(result.rows.every(r=>r.gl===0));assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 const q=a=>{a.sort((x,y)=>x-y);const at=p=>a[Math.ceil(p*a.length)-1];return {n:a.length,p50:at(.5),p95:at(.95),p99:at(.99)}}
 const summary=[0,1].map(mode=>{const rows=result.rows.filter(r=>r.mode===mode);return {mode,submit:q(rows.map(r=>r.submit)),finished:q(rows.map(r=>r.finished)),draws:rows.map(r=>r.calls.reduce((s,c)=>s+c.draws,0)),reflectionCaptures:rows.map(r=>r.calls.filter(c=>c.scene&&c.target!=='Linear HDR').length)}})
 const captures=summary.map(r=>r.reflectionCaptures.reduce((a,b)=>a+b,0));assert.ok(captures.every(n=>n>0)&&captures[0]===captures[1],JSON.stringify(captures))
 writeFileSync(join(out,'proof.json'),JSON.stringify({software:true,diagnosticOnly:true,result,summary,errors,requests},null,2))
 console.log('Causal sky branch native diagnostic',JSON.stringify(summary.map(({draws,reflectionCaptures,...x})=>({...x,drawRange:[Math.min(...draws),Math.max(...draws)],captures:reflectionCaptures.reduce((a,b)=>a+b,0)}))))
}finally{await browser.close()}
