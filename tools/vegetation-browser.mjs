import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import assert from 'node:assert/strict'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await browser.newPage({offline:true,viewport:{width:192,height:144}}),errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 const result=await build({entryPoints:['tests/vegetation.fixture.js'],bundle:true,format:'iife',globalName:'fixture',write:false})
 await page.addScriptTag({content:result.outputFiles[0].text})
 const r=await page.evaluate(()=>fixture.probe())
 console.log('Vegetation native color/depth/reflection',JSON.stringify(r))
 assert.ok(r.first.n>100&&r.second.n>100)
 assert.ok(r.colorMotion>40&&r.depthMotion>40&&r.reflectionMotion>40)
 assert.ok(r.depthAlignment.every(n=>n<8),'alpha cutout + live depth align with visible wind')
 assert.ok(r.rebaseDifference<8,'rebased scene samples identical world wind')
 assert.equal(r.staticDifference,0)
 assert.ok(r.shadowChanged>10,'native shadow receiver changes from actual wind depth');assert.deepEqual(r.shadowErrors,[0,0])
 assert.equal(r.first.draws,r.second.draws);assert.equal(r.first.triangles,r.second.triangles)
 for(const row of [r.first,r.second,r.depthFirst,r.depthSecond,r.fog])assert.equal(row.error,0)
 assert.deepEqual(errors,[])
}finally{await browser.close()}
