import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.BRASA_OUT??'proof-brasa-cost');mkdirSync(out,{recursive:true})
const data={...fresh('Brasa real'),seeds:{0:234890}},browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts={},pages={}
try{
 for(const [label,html] of [['new','dist/test-index.html'],['old','../brasa-baseline-private/dist/test-index.html']]){
  const p=pages[label]=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true}),errors=[],network=[]
  p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|VALIDATE_STATUS false/i.test(m.text())){errors.push(m.text());console.error(m.text().slice(0,1500))}});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail:0}))}
   const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.costFrozen)raf(tick);else fn(t)})
   document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
  },{data,k:key(data.name,false)})
  const start=Date.now();await p.goto(pathToFileURL(resolve(html)).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
  await p.waitForFunction(()=>document.querySelector('#loading').hidden);await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
  const startup=Date.now()-start
  const r=await p.evaluate(()=>{
   window.costFrozen=true
   const g=lab.game,v=lab.view,d=v.display,gl=d.gl,ctx=gl.getContext(),ext=ctx.getExtension('EXT_disjoint_timer_query_webgl2'),dt=1/60
   d.adapt=()=>1;d.scale=1;d.resize(1);g.equip('fire');g.climate.set('clear');let n=Math.round(((0-g.climate.state.hour+24)%24)/6)%4;for(let i=0;i<n;i++)g.climate.advance()
   const remaining=Math.max(192,Math.round((4-g.time)/dt));for(let i=0;i<remaining;i++){g.tick(dt,{});v.age+=dt;v.camera(dt,null);v.cast.draw(v.age,v.cam,v.outside);v.effects(dt)}
   const native=gl.render,trace=[],queries=[]
   gl.render=function(...args){const name=this.getRenderTarget()?.texture?.name??'screen';const r=native.apply(this,args);trace.push({name,draws:this.info.render.calls,triangles:this.info.render.triangles});return r}
   function frame(tag=null){trace.length=0;let q=null;if(tag&&ext){q=ctx.createQuery();ctx.beginQuery(ext.TIME_ELAPSED_EXT,q)}const t=performance.now();v.draw(0,null);const submit=performance.now()-t;if(q){ctx.endQuery(ext.TIME_ELAPSED_EXT);queries.push({q,tag})}ctx.finish();const pixel=new Uint8Array(4);ctx.readPixels(0,0,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel);return {tag,submit,ms:performance.now()-t,trace:structuredClone(trace),gl:ctx.getError()}}
   function gpu(discard=false){const done=[],keep=[];for(const {q,tag} of queries){const ready=ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE),disjoint=ctx.getParameter(ext.GPU_DISJOINT_EXT);if(ready&&!disjoint){done.push({tag,ms:ctx.getQueryParameter(q,ctx.QUERY_RESULT)/1e6});ctx.deleteQuery(q)}else if(disjoint||discard)ctx.deleteQuery(q);else keep.push({q,tag})}queries.splice(0,queries.length,...keep);return {done,pending:keep.length}}
   frame();frame();frame();
   let lights=0,active=0,shadows=0;v.scene.traverse(o=>{if(o.isPointLight){lights++;if(o.intensity>0)active++;if(o.castShadow)shadows++}})
   window.cost={frame,gpu}
   return {png:gl.domElement.toDataURL('image/png'),camera:[...v.cam.position,...v.cam.quaternion],day:g.climate.state.day,position:[g.p.x,g.p.y,g.p.z],time:g.time,lights,active,shadows,programs:gl.info.programs.length,timer:!!ext}
  })
  writeFileSync(join(out,label+'.png'),Buffer.from(r.png.split(',')[1],'base64'));delete r.png;receipts[label]={startup,...r,frames:[],gpu:[],errors,network};console.log(label,JSON.stringify(r))
 }
 for(const k of ['camera','position'])assert.ok(receipts.old[k].every((x,i)=>Math.abs(x-receipts.new[k][i])<1e-6),k);for(const k of ['day','time'])assert.ok(Math.abs(receipts.old[k]-receipts.new[k])<1e-8,k)
 for(const [i,label] of ['old','new','new','old','new','old','old','new'].entries()){
  const page=pages[label],r=await page.evaluate(t=>cost.frame(t),label+i);assert.equal(r.gl,0);receipts[label].frames.push(r)
  for(let j=0;j<20;j++){const q=await page.evaluate(()=>cost.gpu());receipts[label].gpu.push(...q.done);if(!q.pending)break;await page.waitForTimeout(20)}
  console.log('sample',label,i,r.ms,receipts[label].gpu.at(-1))
 }
 for(const label of ['old','new']){assert.deepEqual(receipts[label].errors,[]);assert.deepEqual(receipts[label].network,[])}
 writeFileSync(join(out,'receipt.json'),JSON.stringify(receipts,null,2));console.log('matched native Brasa A/B cost PASS')
}finally{await browser.close()}
