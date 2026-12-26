import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({viewport:{width:160,height:80},offline:true}),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const result=await build({entryPoints:['tests/atmosphere-visibility.fixture.js'],bundle:true,format:'iife',globalName:'fixture',write:false})
 await page.addScriptTag({content:result.outputFiles[0].text})
 const r=await page.evaluate(()=>fixture.probe()),difference=(a,b)=>a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)
 console.log('Atmosfera óptica nativa:',JSON.stringify(r))
 assert.equal(r.base.error,0);assert.equal(r.dense.error,0);assert.equal(r.restored.error,0)
 assert.ok(difference(r.base.far,r.base.sky)>40,'distant colored landmark visible normally')
 assert.ok(difference(r.dense.far,r.dense.sky)<=5,'far geometry dissolves into actual sky fog tint')
 assert.ok(difference(r.dense.ridge,r.dense.sky)<=5,'fog-independent horizon disappears')
 assert.ok(difference(r.dense.near,r.dense.sky)>12,'near geometry still perceptible')
 assert.ok(difference(r.dense.near,r.dense.sky)<difference(r.base.near,r.base.sky),'near geometry attenuated')
 assert.deepEqual(r.base,r.restored);assert.equal(r.restoredFog,.02);assert.equal(r.restoredSky,0);assert.deepEqual(errors,[])
}finally{await browser.close()}
