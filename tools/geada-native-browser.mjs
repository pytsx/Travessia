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
const out=resolve(process.env.SNAP_DIR??'dist/geada-native-proof');mkdirSync(out,{recursive:true})
const input=resolve(process.env.NATIVE_HTML??'dist/test-index.html'),mode=process.env.STRUCTURAL_EXPECT??'candidate',repeats=+(process.env.REPEATS??2),W=+(process.env.WIDTH??640),H=+(process.env.HEIGHT??400)
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const norm=v=>Math.hypot(...v),wrap=x=>Math.atan2(Math.sin(x),Math.cos(x)),results=[]
async function run(cooled){
 const label=cooled?'resfriado':'controle',p=await newNativeAudioPage(browser,{viewport:{width:W,height:H},offline:true,deviceScaleFactor:1})
 p.setDefaultTimeout(120000)
 const errors=[],network=[],data={...fresh('Prova termica',false),chapter:1,origin:'fire',seeds:{0:41,1:42},difficulty:.57,gifts:{ranks:{ice:1}}}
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
 await p.getByRole('button',{name:'Continuar · '+regions[1].name,exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading')?.hidden&&lab.game&&lab.game.materialRegion,null,{polling:100})
 console.log('NATIVE INITIALIZED',label,await p.evaluate(()=>({mode:lab.game.mode,film:!!lab.film,tick:lab.game.materialState.thermal.tick})))
 if(await p.evaluate(()=>!!lab.film)){try{await p.locator('#skip').click({timeout:5000})}catch(e){if(await p.evaluate(()=>!!lab.film))throw e}}
 try{await p.waitForFunction(()=>window.structureReady(),null,{polling:100})}catch(e){const diagnostic=await p.evaluate(()=>({raf:window.structureDebug(),mode:window.lab?.game?.mode,film:!!window.lab?.film,loading:document.querySelector('#loading')?.hidden,hud:document.querySelector('#hud')?.hidden,movie:document.querySelector('#movie')?.hidden,menu:document.querySelector('#menu')?.hidden,tick:window.lab?.game?.materialState?.thermal.tick,visibility:document.visibilityState}));writeFileSync(join(out,label+'-lock-failure.json'),JSON.stringify({diagnostic,errors,network},null,2));console.error('NATIVE LOCK FAILED',label,JSON.stringify({diagnostic,errors,network}));throw e}
 console.log('NATIVE LOCKED',label,await p.evaluate(()=>window.structureDebug()))
 await p.waitForTimeout(1000) // normal intro input gesture gate (performance.now)
 const sample=()=>p.evaluate(()=>{const g=lab.game,o=g.p,c=g.crate,solid=g.motionSolid(c),r=g.materialState;return {tick:r.thermal.tick,pose:[o.x,o.z,o.yaw,o.pitch],eye:g.eye(o)-.1,mana:o.mana,hp:o.hp,spells:g.data.spells,kills:g.data.kills,equipped:o.equipped,switchTime:o.switchTime,wait:o.wait,cooldown:g.book.remaining(o.equipped,g.time),shot:g.shots.some(b=>b.from===o),crate:{x:c.x,z:c.z,y:(solid.bottom+solid.top)/2,heat:c.heat,strength:c.strength},sample:r.thermal.sample(g.materialRegion.receiverId),receipts:r.receipts,gl:lab.view.gl.getContext().getError(),trusted:window.trusted}})
 const step=async(n=1,snap=null)=>{const png=await p.evaluate(({n,snap})=>{for(let i=0;i<n;i++)window.structureStep();return snap?document.querySelector('#world').toDataURL('image/png'):null},{n,snap});const v=await sample();if(png)writeFileSync(join(out,label+'-'+snap+'.png'),Buffer.from(png.split(',')[1],'base64'));return v}
 const until=async(fn,max=200)=>{let v=await sample();for(let i=0;i<max&&!fn(v);i++)v=await step();assert(fn(v),JSON.stringify(v));return v}
 const screen={x:W/2,y:H/2};let mouse={...screen};await p.mouse.move(mouse.x,mouse.y)
 async function axis(field,desired){const pos=field===2?'ArrowRight':'ArrowUp',neg=field===2?'ArrowLeft':'ArrowDown',inc=field===2?2.15/60:1.5/60,diff=s=>field===2?wrap(desired-s.pose[field]):desired-s.pose[field];let s=await sample(),delta=diff(s),n=Math.floor(Math.abs(delta)/inc);if(n>0){const k=delta>0?pos:neg;await p.keyboard.down(k);try{await step(n)}finally{await p.keyboard.up(k)}}for(let i=0;i<5;i++){s=await sample();delta=diff(s);if(Math.abs(delta)<=.00125)return;const px=Math.round(delta/.0023);if(field===2)mouse.x+=px;else mouse.y-=px;assert(mouse.x>W*.15&&mouse.x<W*.85&&mouse.y>H*.15&&mouse.y<H*.85);await p.mouse.move(mouse.x,mouse.y)}assert(Math.abs(diff(await sample()))<=.003)}
 const initial=await sample();assert(initial.crate.strength>0&&initial.sample.heatJ===0&&initial.spells===0)
 const aim=async()=>{const s=await sample(),c=s.crate;await axis(2,Math.atan2(c.x-s.pose[0],-(c.z-s.pose[1])));await axis(3,Math.atan2(c.y-s.eye,Math.hypot(c.x-s.pose[0],c.z-s.pose[1])))}
 await aim();const beforeWalk=await sample();await p.keyboard.down('KeyW');try{await until(s=>Math.hypot(s.pose[0]-s.crate.x,s.pose[1]-s.crate.z)<2.3,120)}finally{await p.keyboard.up('KeyW')};await step(20);await aim();await p.keyboard.press('Digit2');await until(s=>s.equipped==='fire'&&s.switchTime===0&&s.wait<=0&&s.cooldown===0);await step(1,'01-caixa-fria')
 const fire=async()=>{const prior=await sample();await p.mouse.down();await p.mouse.up();const hit=await until(s=>s.receipts.length>prior.receipts.length,90);assert.equal(hit.spells,prior.spells+1);const r=hit.receipts.at(-1);assert.equal(r.status,'committed');assert.equal(r.inputJ,600);assert.equal(r.retainedJ,600);return hit}
 const first=await fire();console.log('NATIVE FIRST',label,JSON.stringify({tick:first.tick,receipt:first.receipts.at(-1),pose:first.pose}));await step(2,'02-brasa')
 await p.keyboard.press('Digit3');await until(s=>s.equipped==='ice'&&s.switchTime===0&&s.wait<=0&&s.cooldown===0);const before=await sample();let after=before
 if(cooled){await p.mouse.down();await p.mouse.up();after=await step(1,'03-geada');const r=after.receipts.at(-1);assert.equal(after.spells,before.spells+1);assert.equal(r.inputJ,450);assert(r.extractedJ>0);assert(Math.abs(r.inputJ-r.extractedJ-r.rejectedJ)<1e-7);assert.equal(after.crate.heat,before.crate.heat)}else await step()
 await step(6);await p.keyboard.press('Digit2');await until(s=>s.equipped==='fire'&&s.switchTime===0&&s.wait<=0&&s.cooldown===0);const later=await fire();await step(1,'04-brasa-novamente');assert.equal(later.crate.heat,1);assert.equal(later.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);const result={cooled,initial,beforeWalk,first,before,after,later,errors,network};writeFileSync(join(out,label+'.json'),JSON.stringify(result,null,2));console.log('NATIVE THERMAL',JSON.stringify({cooled,last:later.receipts.at(-1),sample:later.sample,legacy:later.crate,cast:later.spells}));await p.close();return result
}
try{const a=await run(false),b=await run(true);assert.deepEqual(a.first.pose,b.first.pose);assert.equal(a.first.tick,b.first.tick);assert.equal(a.later.tick,b.later.tick);assert.equal(a.later.receipts.at(-1).retainedJ,600);assert.equal(b.later.receipts.at(-1).retainedJ,600);assert.deepEqual(a.later.crate,b.later.crate);assert(b.later.sample.heatJ<a.later.sample.heatJ);writeFileSync(join(out,'summary.json'),JSON.stringify({a,b},null,2))}finally{await browser.close()}
