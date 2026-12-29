import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
const out=process.env.SMOKE_OUT??'dist/smoke-lab';await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({viewport:{width:480,height:270},offline:true,deviceScaleFactor:1})
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|feedback loop/.test(m.text()))errors.push(m.text())})
 const b=await build({entryPoints:['tests/vfx-billow.fixture.js'],bundle:true,format:'iife',globalName:'fixture',write:false});await page.addScriptTag({content:b.outputFiles[0].text})
 const {frames,...r}=await page.evaluate(()=>fixture.probe())
 for(const [mode,arr] of Object.entries(frames)){await mkdir(out+'/'+mode,{recursive:true});for(let i=0;i<arr.length;i++)await writeFile(out+'/'+mode+'/'+String(i).padStart(3,'0')+'.png',Buffer.from(arr[i].split(',')[1],'base64'))}
 await writeFile(out+'/proof.json',JSON.stringify({...r,errors},null,2));console.log(JSON.stringify({...r,errors}))
 assert.equal(r.error,0);assert.deepEqual(errors,[]);assert(r.stable)
 assert(r.metrics.every(m=>m.rawChanged>100&&m.foreground>100&&m.foregroundChanged===0&&m.depthDiff===0&&m.repeatChanged===0&&m.calls.join(',')==='0,1,0'&&m.drawDelta===1&&m.triangleDelta===2*m.puffs))
 assert(r.perf.every(p=>p.calls===Number(p.on)))
}finally{await browser.close()}
