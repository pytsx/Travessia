// Native ordinary campaign, seed fixture; fixed browser rAF delivery only.
// No game/physics/weather/position assignment, no direct action or tick calls.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {regions} from '../games/divina-comedia/src/mundo.js'
const out=resolve(process.env.SNAP_DIR??'dist/heightfield-native-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),mode=process.env.STRUCTURAL_EXPECT??'candidate',repeats=+(process.env.REPEATS??2),W=+(process.env.WIDTH??640),H=+(process.env.HEIGHT??400)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const norm=v=>Math.hypot(...v),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),results=[]
async function run(high){
 const label=mode+'-'+(high?'alto':'solo'),p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1})
 p.setDefaultTimeout(120000)
 const errors=[],network=[],data={...fresh('Pareado estrutural',false),chapter:0,origin:'fire',seeds:Object.fromEntries(Array.from({length:8},(_,i)=>[i,234890])),difficulty:.57}
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
  localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false,sensitivity:1}))
  Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  window.trusted=0;for(const kind of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(kind,e=>{if(e.isTrusted)window.trusted++},true)
  const native=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window),pending=new Map(),nativeIds=new Map();let seq=0,clock=performance.now(),lastReal=-1,locked=false
  window.requestAnimationFrame=cb=>{
   const id=++seq
   if(locked){pending.set(id,cb);return id}
   nativeIds.set(id,native(real=>{nativeIds.delete(id);if(locked){pending.set(id,cb);return}
    if(lastReal!==real){lastReal=real;clock+=1000/60}cb(clock)
    if(window.lab?.game?.mode==='play'&&!lab.film&&document.querySelector('#loading')?.hidden&&document.querySelector('#hud')&&!document.querySelector('#hud').hidden){locked=true;window.structureLocked=true}
   }));return id
  }
  window.cancelAnimationFrame=id=>{pending.delete(id);const n=nativeIds.get(id);if(n!==undefined){cancel(n);nativeIds.delete(id)}}
  window.structureReady=()=>locked&&pending.size>0
  window.structureDebug=()=>({locked,pending:pending.size,nativeIds:nativeIds.size,seq,clock,lastReal})
  window.structureStep=()=>{if(!locked||!pending.size)throw Error('Fixed native frame unavailable');const q=[...pending.values()];pending.clear();clock+=1000/60;for(const cb of q)cb(clock)}
 },{data,k:key(data.name,data.free)})
 await p.goto(pathToFileURL(input).href)
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · '+regions[0].name,exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game&&lab.game.vegetationResponse,null,{polling:100})
 console.log('NATIVE INITIALIZED',label,await p.evaluate(()=>({mode:lab.game.mode,film:!!lab.film,tick:lab.game.vegetationResponse.state.tick})))
 if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').click({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
 try{await p.waitForFunction(()=>window.structureReady(),null,{polling:100})}catch(e){const diagnostic=await p.evaluate(()=>({raf:window.structureDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,loading:document.querySelector('#loading')?.hidden,hud:document.querySelector('#hud')?.hidden,movie:document.querySelector('#movie')?.hidden,menu:document.querySelector('#menu')?.hidden,tick:window.lab?.game?.vegetationResponse?.state.tick,visibility:document.visibilityState}));writeFileSync(join(out,label+'-lock-failure.json'),JSON.stringify({diagnostic,errors,network},null,2));console.error('NATIVE LOCK FAILED',label,JSON.stringify({diagnostic,errors,network}));throw e}
 console.log('NATIVE LOCKED',label,await p.evaluate(()=>window.structureDebug()))
 await p.waitForTimeout(1000) // normal intro input gesture gate (performance.now)
 await p.evaluate(()=>{const g=lab.game,original=g.onProjectileEvent;window.nativeTerrainEvents=[];g.onProjectileEvent=e=>{original?.(e);window.nativeTerrainEvents.push({type:e.type,reason:e.reason,contactId:e.contactId,point:e.point,contactPoint:e.contactPoint,contactNormal:e.contactNormal,target:e.target?{kind:e.target.kind,id:e.target.id}:null,surfaceContact:e.surfaceContact})}})
 const sample=()=>p.evaluate(()=>{const g=lab.game,o=g.p,b=g.shots.find(s=>s.from===o);return {tick:g.vegetationResponse.state.tick,pose:[o.x,o.z,o.yaw,o.pitch],mana:o.mana,spells:g.data.spells,equipped:o.equipped,switchTime:o.switchTime,wait:o.wait,shot:b?{x:b.x,y:b.y,z:b.z}:null,events:window.nativeTerrainEvents,gl:lab.view.gl.getContext().getError(),trusted:window.trusted}})
 const step=async(n=1,snap=null)=>{const png=await p.evaluate(({n,snap})=>{for(let i=0;i<n;i++)window.structureStep();return snap?document.querySelector('#world').toDataURL('image/png'):null},{n,snap});if(png)writeFileSync(join(out,label+'-'+snap+'.png'),Buffer.from(png.split(',')[1],'base64'));return sample()}
 const initial=await sample();await p.mouse.move(W/2,H/2);await p.keyboard.press('Digit2');const tiltKey=high?'ArrowUp':'ArrowDown';await p.keyboard.down(tiltKey);try{await step(high?56:38)}finally{await p.keyboard.up(tiltKey)};let s=await sample();for(let i=0;i<60&&(s.switchTime!==0||s.wait>0);i++)s=await step();assert.equal(s.equipped,'fire');const aimed=await step(1,'aim');await p.mouse.down();await p.mouse.up();const launch=await step(1,'launch');assert.equal(launch.spells,aimed.spells+1);const frames=[];s=launch
 for(let i=0;i<(high?20:90);i++){s=await step(1,i%3===0?String(i).padStart(3,'0'):null);frames.push(s);if(!high&&s.events.length){await step(1,'impact');break}}
 const record={mode,high,initial,aimed,launch,end:s,frames,errors,network};writeFileSync(join(out,label+'.json'),JSON.stringify(record,null,2));console.log('NATIVE TERRAIN',JSON.stringify({mode,high,aimed:aimed.pose,events:s.events,shot:s.shot,errors,network}));assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(s.gl,0)
 if(high){assert(s.shot&&s.events.length===0)}else{assert.equal(s.events.length,1);const t=s.events[0];assert.equal(t.reason,'ground');if(mode==='candidate'){assert.equal(t.target.kind,'terrain');assert.equal(t.target.id,'heightfield');assert(t.contactId&&t.contactPoint&&t.contactNormal);assert.equal(t.surfaceContact.materialId,'soil');assert(Math.abs(Math.hypot(t.contactNormal.x,t.contactNormal.y,t.contactNormal.z)-1)<1e-5)}else{assert(!t.contactId&&!t.contactPoint)}}await p.close();return record
}
try{const low=await run(false),high=await run(true);writeFileSync(join(out,mode+'-summary.json'),JSON.stringify({low,high},null,2))}finally{await browser.close()}
