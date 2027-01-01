// Exercise the exact downloadable HTML, independently of Studio or Python.
// A slow screenshot must not erase the evidence from the simulation.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../native-browser-audio.mjs'
import {trainingFingerprint} from '@travessia/engine/training-domain'

const software=process.env.BODY_GPU==='software'
export const openMotorBrowser=()=>launchNativeAudioBrowser(chromium,{
  executablePath:process.env.CHROME_BIN,
  ignoreDefaultArgs:software&&process.platform==='linux'?['--disable-dev-shm-usage']:[],
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    ...(software?['--disable-gpu-watchdog','--disable-hang-monitor','--disable-gpu-shader-disk-cache']:[])],
})

export async function verifyOffline(b,file,out,expected){
 const bytes=readFileSync(file)
 const match=/<script type="application\/json" id="travessia-motor-session">([\s\S]*?)<\/script>/.exec(bytes.toString('utf8'))
 assert.ok(match)
 const session=JSON.parse(match[1])
 assert.equal(session.fingerprint,trainingFingerprint(session.policy))
 if(expected)assert.deepEqual(session,expected)
 const version='R'+session.policy.contract.schema.split('/').at(-1)
 const offlineRequests=[],errors=[]
 const offline=await newNativeAudioPage(b,{offline:true,isMobile:software,hasTouch:software,viewport:{width:960,height:600},deviceScaleFactor:1})
 offline.on('pageerror',error=>errors.push(error.message))
 offline.once('crash',()=>{errors.push('O processo de renderização encerrou durante a visita');void offline.close().catch(()=>{})})
 offline.on('request',r=>{if(/^https?:/.test(r.url()))offlineRequests.push(r.url())})
 offline.setDefaultTimeout(420000)
 // Avoid pointer-lock event queues on software-only, headless Chromium.
 // Use the regular touch UI and the game’s own presentation preferences.
 if(software)await offline.addInitScript(()=>localStorage.setItem('comedia.settings',
   JSON.stringify({quality:0,cloudDetail:0,postprocessing:false,voices:false})))
 await offline.goto(pathToFileURL(file).href,{waitUntil:'load'})
 const input=software?await offline.context().newCDPSession(offline):null
 let firstImpactFrame=null
 await offline.exposeBinding('nativeDizimoShot',async(_source,observed)=>{
   if(firstImpactFrame)return
   firstImpactFrame=observed
   if(input){
     const {x,y}=observed.ctrl
     await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1,radiusX:2,radiusY:2,force:1}]})
     await offline.waitForTimeout(400)
     await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
   }else{
     await offline.mouse.down();await offline.mouse.up()
   }
 })
 await offline.evaluate(touch=>{
   const n=document.querySelector('#dizimoPreviewHud'),frames=[];let armed=false
   const obs=new MutationObserver(()=>{
     if(n.hidden||!n.dataset.rows)return
     const raw=n.dataset,r={...raw,tick:+raw.tick,rows:JSON.parse(raw.rows),stats:JSON.parse(raw.stats)}
     if(frames.length<4096&&r.tick!==frames.at(-1)?.tick)frames.push(r)
     if(armed||document.getElementById('loading').hidden===false||document.getElementById('hud').hidden||
        document.getElementById('enemy').hidden||!document.querySelector('#enemy span')?.textContent.includes('guarda')||
        r.owner!=='kcc'||r.tick<(touch?5:16)||+r.guardHp!==90||r.stats.resident!==r.stats.eligible||r.stats.eligible<1)return
     const bounds=touch&&document.querySelector('.travessia-touch button[data-pad="7"]')?.getBoundingClientRect()
     if(touch&&(!bounds?.width||!bounds.height))return
     armed=true
     window.nativeDizimoShot({...r,ctrl:touch?{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}:null})
   })
   obs.observe(n,{attributes:true,attributeFilter:['data-tick','data-rows','data-stats']})
   window.dizimoRenderedProof={frames,dispose(){obs.disconnect()}}
 },software)
 const start=offline.getByRole('button',{name:/Ensaio seco · Dízimos/})
 if(software)await start.tap()
 else await start.click({noWaitAfter:true})
 await offline.waitForFunction(()=>{const n=document.querySelector('#dizimoPreviewHud');return n&&!n.hidden&&!!n.dataset.rows})
 await offline.locator('#dizimoPreviewState').filter({hasText:session.fingerprint+' · '+version}).waitFor()
 console.log('Aqueronte ·',version,session.fingerprint)
 // The encounter supplies its own aim. No game command or force is injected.
 await offline.waitForFunction(()=>window.dizimoRenderedProof.frames.some(f=>f.rows.some(r=>r.body?.impacts>0)),null,{timeout:300000})
 assert.ok(firstImpactFrame&&firstImpactFrame.tick<=36,'trusted shot from first eligible frame')
 const hit=await offline.evaluate(()=>window.dizimoRenderedProof.frames.find(f=>f.rows.some(r=>r.body?.impacts>0)))
 const actual=hit.rows
 assert.ok(actual.some(r=>r.id===0&&r.hp===54&&r.body?.policy===session.fingerprint&&r.body.impacts===1&&r.body.owner==='rapier'&&r.body.joints>0))
 const result={source:'automated-test-only',gameSHA256:createHash('sha256').update(bytes).digest('hex'),
   software,input:software?'touch':'mouse',version,selected:session.fingerprint,firstImpactFrame,hitTick:hit.tick,offlineImpact:actual,offlineRequests,errors}
 assert.deepEqual(offlineRequests,[]);assert.deepEqual(errors,[])
 mkdirSync(out,{recursive:true})
 writeFileSync(out+'/offline-proof.json',JSON.stringify(result,null,2))
 console.log('Brasa ·',firstImpactFrame.tick,'→',hit.tick,'·',session.fingerprint)
 if(process.env.MOTOR_CAPTURE!=='0'){
   await offline.screenshot({path:out+'/10-offline-impact.png',timeout:180000})
 }
 await offline.close()
 assert.deepEqual(offlineRequests,[]);assert.deepEqual(errors,[])
 return result
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.argv[2]
 if(!file)throw Error('Informe o HTML exportado pelo Studio.')
 const b=await openMotorBrowser()
 try{await verifyOffline(b,file,process.env.OUT??'dist/r5/offline')}
 finally{await b.close()}
}
