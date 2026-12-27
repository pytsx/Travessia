import { readFileSync,writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { actorMeshes } from './optimize-actors.mjs'
import { chromium } from 'playwright-core'
import { mkdir,mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const root=process.env.CAMERA_PROOF_DIR??await mkdtemp(join(tmpdir(),'studio-camera-contact-'))
await mkdir(root,{recursive:true})
// Actual standalone Studio runtime with observation-only pose snapshot in the proof bundle.
const {outputFiles}=await build({entryPoints:['studio/entry.js'],bundle:true,define:{__TEST__:'true'},minify:true,write:false,loader:{'.gz':'binary','.webp':'dataurl'},plugins:[{name:'observe-camera-only',setup(b){b.onLoad({filter:/studio\/viewport\.js$/},args=>{const source=readFileSync(args.path,'utf8');assert(source.includes('showArms(!external)'));return {contents:source.replace('showArms(!external)','globalThis.__cameraProof={position:cam.position.toArray(),quaternion:cam.quaternion.toArray()};showArms(!external)'),loader:'js'}})}},actorMeshes],target:'es2022'})
const styles=readFileSync('studio/index.html','utf8').split('</head>')[0].replace('/* LAB STYLES */',readFileSync('studio/lab.css','utf8'))
const entities=[
 {id:1,kind:'block',x:0,y:0,z:4.5,yaw:0,scale:1.1,solid:true},
 {id:2,kind:'actor',x:-1.8,y:0,z:4.8,yaw:180,scale:1,solid:true,model:'man',action:'idle'},
 {id:3,kind:'block',x:2.3,y:0,z:2.5,yaw:20,scale:1.25,solid:true},
]
const world={version:1,world:'travessia-studio',relief:'flat',movementProfile:'action',seed:42,amplitude:3,entities,models:{}}
const html=styles+'</head><body><header id="studio-bar"><strong>Travessia</strong><button id="lab-exit-player" hidden>Sair do jogador · Esc</button><button id="lab-menu" aria-controls="lab-tools" aria-expanded="true">Mod menu · M</button></header>'+readFileSync('studio/lab.html','utf8')+'<script type="application/json" id="travessia-world">'+JSON.stringify(world)+'</script><script id="studio-runtime">'+outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script></body></html>'
writeFileSync(root+'/studio.html',html)
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const report={}
try{
 for(const [label,query,reducedMotion] of [['base','?contactCamera=0','no-preference'],['enabled','','no-preference'],['reduced','','reduce']]){
   const page=await browser.newPage({offline:true,viewport:{width:800,height:550},reducedMotion,deviceScaleFactor:1})
   page.setDefaultTimeout(60000)
   const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
   await page.addInitScript(()=>{
     let manual=false,queue=new Map(),counter=1,now=0
     const raf=window.requestAnimationFrame.bind(window)
     window.requestAnimationFrame=fn=>{const id=counter++; if(manual) queue.set(id,fn); else raf(t=>{if(manual)queue.set(id,fn);else{now=t;fn(t)}});return id}
     window.cancelAnimationFrame=id=>queue.delete(id)
     window.__capture={freeze(){manual=true},get pending(){return queue.size},advance(){const jobs=[...queue.values()];queue.clear();now+=1000/30;for(const fn of jobs)fn(now)}}
   })
   await page.goto(pathToFileURL(root+'/studio.html').href+query,{waitUntil:'domcontentloaded'})
   await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
   await page.waitForFunction(()=>document.querySelector('#lab-player-motion').dataset.tick!==undefined)
   await page.locator('#lab-canvas').focus()
   await page.evaluate(()=>window.__capture.freeze())
   await page.waitForFunction(()=>window.__capture.pending>0,undefined,{polling:50})
   const metrics=()=>page.locator('#lab-player-motion').evaluate(o=>Object.fromEntries(['tick','speed','x','z','dashCount','dashSteps'].map(k=>[k,Number(o.dataset[k])])))
   const initial=await metrics()
   const records=[],hashes=[],cameras=[]
   async function frame(i){
     await page.evaluate(()=>window.__capture.advance())
     records.push(await metrics());cameras.push(await page.evaluate(()=>globalThis.__cameraProof))
     const data=await page.screenshot({clip:{x:4,y:4,width:792,height:396}})
     hashes.push(createHash('sha256').update(data).digest('hex'))
     if(i===7)writeFileSync(root+'/'+label+'.png',data)
   }
   for(let i=0;i<3;i++)await frame(i)
   const cdp=await page.context().newCDPSession(page)
   const key={code:'KeyW',key:'w',windowsVirtualKeyCode:87}
   await Promise.all(['rawKeyDown','keyUp','rawKeyDown','keyUp'].map(type=>cdp.send('Input.dispatchKeyEvent',{...key,type})))
   for(let i=3;i<25;i++)await frame(i)
   assert.equal(records.at(-1).dashCount,1)
   assert(records.at(-1).z>5&&records.at(-1).z<6.8)
   assert.deepEqual(errors,[])
   report[label]={initial,records,hashes,cameras,errors}
   await page.close();console.log(label,records.at(-1))
 }
 let delta=0
 for(const mode of ['enabled','reduced'])for(let i=0;i<25;i++)delta=Math.max(delta,Math.hypot(report.base.records[i].x-report[mode].records[i].x,report.base.records[i].z-report[mode].records[i].z))
 assert(delta<.002)
 let peak=0,reducedPeak=0,aimDelta=0
 for(let i=0;i<25;i++){
   const b=report.base.cameras[i],a=report.enabled.cameras[i],r=report.reduced.cameras[i]
   const dist=(x,y)=>Math.hypot(...x.map((v,j)=>v-y[j]))
   peak=Math.max(peak,dist(a.position,b.position))
   reducedPeak=Math.max(reducedPeak,dist(r.position,b.position))
   aimDelta=Math.max(aimDelta,dist(a.quaternion,b.quaternion),dist(r.quaternion,b.quaternion))
 }
 console.log({delta,peak,reducedPeak,aimDelta,proof:root})
 assert(peak>.04&&peak<=.100001)
 assert(reducedPeak<.002);assert(aimDelta<1e-10)
 writeFileSync(root+'/report.json',JSON.stringify({...report,delta,peak,reducedPeak,aimDelta},null,2))

}finally{await browser.close()}
