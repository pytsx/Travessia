// Normal Veredas entry, replay a real previously saved campaign checkpoint.
// Compare the native renderer's own pass frusta, never hide roots manually.
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
const source=process.env.VEREDAS_CULL_CHECKPOINT;assert(source,'prior actual Veredas save receipt required')
const evidence=JSON.parse(readFileSync(source,'utf8')),save=evidence.checkpoint;assert(save?.player?.grounded&&save.tick>0);assert.deepEqual(evidence.errors,[]);assert.deepEqual(evidence.network,[])
const key=save.version===3?'travessia:veredas:3:'+save.seed+':'+save.climatologyKey:'travessia:veredas:2:'+save.seed,order=(process.env.VEREDAS_CULL_ORDER??'A,B').split(',')
assert(order.length===2&&order.includes('A')&&order.includes('B'))
const html=pathToFileURL(resolve('dist/test-veredas.html')).href,out=resolve(process.env.VEREDAS_CULL_PROOF??'dist/veredas-cull-proof'),id='0:0:3';mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],network=[],rows=[],stat=x=>{x=[...x].sort((a,b)=>a-b);return {p50:x[Math.floor(x.length*.5)],p95:x[Math.floor(x.length*.95)]}}
async function settleFrames(p,n=20){const start=await p.evaluate(()=>veredas.metrics().frames.length);await p.waitForFunction(v=>veredas.metrics().frames.length>=v,start+n);return p.evaluate(n=>{const m=veredas.metrics();return {frames:m.frames.slice(-n),times:m.times.slice(-n),renderer:m.renderer,heap:m.heap}},n)}
try{
 for(const mode of order){
  const ctx=await browser.newContext({viewport:{width:1280,height:800},offline:true}),p=await ctx.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL|Shader Error/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  try{
   await ctx.addInitScript(({key,save})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(save))},{key,save})
   await p.goto(html+(mode==='A'?'?vegetationCull=0':''));await p.waitForFunction(()=>window.veredas?.state().player.grounded&&veredas.woodPresentation('0:0:3')&&veredas.state().pending===0)
   const loaded=await p.evaluate(()=>veredas.loaded());for(const k of ['seed','tick','bag','matter','removed','player'])assert.deepEqual(loaded[k],save[k],k)
   await p.mouse.move(4,4)
   const poses=[]
   for(const shot of ['wide','close','other-angle']){
    if(shot==='close'){await p.keyboard.press('KeyV');await p.mouse.move(640,400);await p.mouse.wheel(0,-1000);await p.mouse.move(4,4)}
    if(shot==='other-angle'){await p.mouse.move(640,400);await p.mouse.down({button:'right'});await p.mouse.move(840,400,{steps:4});await p.mouse.up({button:'right'});await p.mouse.move(4,4)}
    const steady=await settleFrames(p),state=await p.evaluate(()=>veredas.state()),visibility=await p.evaluate(()=>veredas.visibility()),wood=await p.evaluate(id=>veredas.woodPresentation(id),id),culling=await p.evaluate(()=>veredas.vegetationCulling())
    assert(visibility.trees,'global root visibility changed');assert(culling.rows.length>0);assert(culling.rows.every(r=>r.cull===(mode==='B')))
    await p.screenshot({path:out+'/'+mode+'-'+shot+'.png'})
    const metrics={calls:stat(steady.frames.map(f=>f.calls)),triangles:stat(steady.frames.map(f=>f.triangles)),cpu:stat(steady.frames.map(f=>f.cpu)),dt:stat(steady.frames.map(f=>f.dt)),gpu:steady.times.length?stat(steady.times):null,renderer:steady.renderer,heap:steady.heap}
    poses.push({shot,state:{tick:state.tick,player:state.player,weather:state.weather},camera:visibility.position,wood,culling,metrics});console.log('Actual native culling',mode,shot,{metrics,parts:culling.rows.length,main:culling.main,shadow:culling.shadow})
   }
   rows.push({mode,poses})
  }finally{await ctx.close()}
 }
 const a=rows.find(r=>r.mode==='A'),b=rows.find(r=>r.mode==='B');let savedCalls=0,offscreenShadow=0
 for(let i=0;i<a.poses.length;i++){const x=a.poses[i],y=b.poses[i];for(const k of ['positions','indices','bend','matrix','lod'])assert.deepEqual(x.wood[k],y.wood[k],k);assert(Math.hypot(...x.camera.map((v,k)=>v-y.camera[k]))<.12,'camera mismatch');assert.deepEqual(x.culling.rows.map(({id,lod,tri})=>[id,lod,tri]),y.culling.rows.map(({id,lod,tri})=>[id,lod,tri]));assert(y.culling.main<x.culling.main);assert(y.culling.shadow<=x.culling.shadow);offscreenShadow+=y.culling.rows.filter(r=>!r.main&&r.shadow).length
  assert(y.metrics.calls.p50<x.metrics.calls.p50,'native render did not reduce draw calls');assert(y.metrics.triangles.p50<x.metrics.triangles.p50,'native render did not reduce submitted triangles');savedCalls+=x.metrics.calls.p50-y.metrics.calls.p50
  console.log('A/B',x.shot,{mainParts:[x.culling.main,y.culling.main],shadowParts:[x.culling.shadow,y.culling.shadow],calls:[x.metrics.calls.p50,y.metrics.calls.p50],triangles:[x.metrics.triangles.p50,y.metrics.triangles.p50],dtPct:100*(y.metrics.dt.p50/x.metrics.dt.p50-1),cpuPct:100*(y.metrics.cpu.p50/x.metrics.cpu.p50-1)})
 }
 assert(savedCalls>0&&offscreenShadow>0,'off-camera caster must remain eligible for its own native pass')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);writeFileSync(out+'/receipt.json',JSON.stringify({checkpoint:save,order,rows,errors,network,savedCalls,offscreenShadow},null,2));console.log('PASS native draw/triangle reduction, exact geometry, off-camera shadow eligibility; visual review required')
}finally{await browser.close()}
