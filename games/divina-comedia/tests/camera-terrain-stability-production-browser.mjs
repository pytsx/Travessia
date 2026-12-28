// Ordinary production HTML, actual native menu and input. No lab, no player,
// camera, gameplay-time or renderer mutation. Read-only native GL observer
// proves movement and existing HDR render path, not a deterministic route
// comparison (that is the independent fixed-tick native test build).
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.TERRAIN_PRODUCTION_OUT??'dist/terrain-production-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const data={...fresh('Camera normal',true),chapter:0,seeds:{0:234890}},results={}
try{
 for(const mode of ['default','rollback']){
  const page=await newNativeAudioPage(browser,{viewport:{width:768,height:432},offline:true})
  page.setDefaultTimeout(120000)
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(({data,slot})=>{
   localStorage.setItem(slot,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
   localStorage.setItem('comedia.settings',JSON.stringify({quality:0,motion:true,third:false,postprocessing:true,vol:0,music:0,voices:false}))
   // Native headless focus fallback; physical pointer lock is not asserted.
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
   window.terrainKeys=[];for(const type of ['keydown','keyup'])document.addEventListener(type,e=>terrainKeys.push({type,code:e.code,trusted:e.isTrusted,target:e.target.id,time:e.timeStamp}),true)
   const proto=WebGL2RenderingContext.prototype,locations=new WeakMap(),programs=new WeakMap(),states=new WeakMap()
   let observedGL=null
   const world=gl=>gl.canvas.id==='world',prog=p=>{let r=programs.get(p);if(!r){r={};programs.set(p,r)}return r}
   const state=gl=>{let r=states.get(gl);if(!r){r={program:null,postDraws:0,position:null};states.set(gl,r)}return r}
   const wrap=(n,observe)=>{const f=proto[n];proto[n]=function(...args){const v=f.apply(this,args);if(world(this)){observedGL=this;observe(this,args,v)}return v}}
   wrap('getUniformLocation',(gl,[p,name],loc)=>{if(loc&&['viewMatrix','projectionMatrix','manualFocus'].includes(name)){locations.set(loc,{p,name});if(name==='manualFocus')prog(p).post=true}})
   wrap('uniformMatrix4fv',(gl,[loc,transpose,values])=>{const m=locations.get(loc);if(m)prog(m.p)[m.name]=Array.from(values).slice(0,16)})
   wrap('useProgram',(gl,[p])=>state(gl).program=p)
   const draw=gl=>{const s=state(gl),p=s.program&&programs.get(s.program);if(!p)return
     if(p.viewMatrix?.length===16&&p.projectionMatrix?.[11]===-1){const m=p.viewMatrix,t=[m[12],m[13],m[14]];s.position=[0,4,8].map(i=>-(m[i]*t[0]+m[i+1]*t[1]+m[i+2]*t[2]))}
     if(p.post)s.postDraws++
   }
   for(const n of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced'])wrap(n,draw)
   window.terrainNormalReceipt=()=>{const gl=observedGL,c=gl?.canvas,s=gl&&states.get(gl);return s?{position:s.position,postDraws:s.postDraws,canvas:[c.width,c.height],context:gl.getContextAttributes(),focus:document.activeElement.id,hud:!document.getElementById('hud').hidden}:null}
  },{data,slot:key(data.name,data.free)})
  await page.goto(pathToFileURL(resolve(process.env.TERRAIN_PRODUCTION_HTML??'dist/index.html')).href+(mode==='rollback'?'?cameraStability=0':''))
  assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.getByRole('button',{name:'Abrir atlas de Camera normal',exact:true}).click()
  await page.locator('.card').first().click()
  await page.waitForFunction(()=>{const s=terrainNormalReceipt();return s?.hud&&s.position&&s.postDraws>0&&s.focus==='world'})
  const start=await page.evaluate(()=>terrainNormalReceipt())
  // Three r186's WebGL context explicitly requests alpha:true even for an opaque renderer background.
  assert.equal(start.context.antialias,true);assert.equal(start.context.alpha,true)
  const travel=async(code,from,distance,run=false)=>{
    if(run)await page.keyboard.down('ShiftLeft')
    await page.keyboard.down(code)
    try{await page.waitForFunction(({from,distance})=>{const s=terrainNormalReceipt();return s?.position&&Math.hypot(s.position[0]-from[0],s.position[2]-from[2])>=distance},{from,distance},{timeout:20000})}
    finally{await page.keyboard.up(code);if(run)await page.keyboard.up('ShiftLeft')}
    return page.evaluate(()=>terrainNormalReceipt())
  }
  const walk=await travel('KeyW',start.position,1.2)
  const run=await travel('KeyW',walk.position,1.2,true)
  await page.keyboard.press('KeyP')
  await page.waitForFunction(()=>!document.querySelector('#overlay').hidden&&document.querySelector('#panel h2').textContent==='Pausa')
  await page.getByRole('button',{name:'Continuar',exact:true}).click()
  await page.waitForFunction(()=>{const s=terrainNormalReceipt();return s?.hud&&s.focus==='world'})
  const resumed=await page.evaluate(()=>terrainNormalReceipt())
  await page.screenshot({path:join(out,mode+'.png'),animations:'disabled'})
  const keys=await page.evaluate(()=>terrainKeys)
  assert.ok(keys.every(k=>k.trusted));assert.ok(keys.some(k=>k.code==='ShiftLeft'&&k.type==='keydown'))
  assert.equal(resumed.hud,true);assert.ok(resumed.postDraws>start.postDraws)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results[mode]={start,walk,run,resumed,keys,errors,network,normalEntry:true,query:mode==='rollback'?'cameraStability=0':''}
  writeFileSync(join(out,'receipts.json'),JSON.stringify(results,null,2))
  console.log(mode,'production actual menu + W / Shift-W / pause-resume HDR nonzero draws PASS',start.position,walk.position,run.position)
  await page.close()
 }
}finally{await browser.close()}
