import {workCell,walkPosition,chopTree,pressResourceSequence} from './input.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const stage=Number(process.argv[2]), dir=process.env.VEREDAS_PROOF??'games/veredas/evidence/v2'
mkdirSync(dir,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
 args:['--enable-unsafe-swiftshader','--enable-webgl','--enable-precise-memory-info']})
try {
 const page=await b.newPage({viewport:{width:1100,height:700},offline:true})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.setDefaultTimeout(60000)
 await page.goto(pathToFileURL('dist/test-veredas.html').href)
 await page.waitForFunction(()=>window.veredas?.state().player.grounded)
 const click=id=>page.locator('#'+id).click()
 const pin=i=>page.locator('[data-id="0:0:'+i+'"]').click()
 const point=(x,z)=>page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
 const move=async(x,z)=>{const p=await point(x,z);await page.mouse.move(p.x,p.y);return p}
 const use=async(x,z)=>{
   const p=await move(x,z)
   if(stage>=3){
     await page.waitForTimeout(850)
     console.log('before',p,await page.evaluate(p=>[document.elementFromPoint(p.x,p.y)?.id,veredas.selection()],p))
   }
   await page.mouse.click(p.x,p.y)
   console.log('after',await page.locator('#message').textContent())
 }
 await pressResourceSequence(page,[0,1,2,4,5].map(i=>'0:0:'+i),60000)
 await click('inventory')
 for(const k of ['axe','hoe','pick'])await click('craft-'+k)
 await page.keyboard.press('Escape')
 await click('axe')
 await chopTree(page,'0:0:3')
 await click('hoe')
 await workCell(page,3,5.25,'hoe')
 await walkPosition(page,3,3)
 await page.waitForFunction(()=>veredas.state().matter.carried.length===1)
 if(stage===1)await click('inventory')
 if(stage===3){await move(3,1.5);await page.waitForFunction(()=>veredas.selection()?.cells.length===1)}
 if(stage>=4){
   await click('inventory')
   for(let i=0;i<4;i++)await click('craft-board')
   await page.keyboard.press('Escape')
   await click('architect')
   await page.waitForTimeout(850)
   await move(.75,2.25)
   await page.waitForTimeout(700)
   console.log('estimate',await page.locator('#estimate').textContent())
   await page.waitForFunction(()=>veredas.estimate()===6)
 }
 await page.waitForFunction(()=>veredas.metrics().frames.length>=24)
 await page.waitForTimeout(500)
 await page.screenshot({path:dir+'/step-'+stage+'.jpg',quality:85})
 const {frames,heap,renderer,regions}=await page.evaluate(()=>veredas.metrics())
 const stats=a=>{const r=a.slice().sort((x,y)=>x-y),q=p=>r[Math.ceil(r.length*p)-1]??null
   return {count:r.length,p50:q(.5),p95:q(.95),p99:q(.99)}}
 const result={stage,renderer,heap,viewport:page.viewportSize(),fps:frames.length*1000/frames.reduce((n,f)=>n+f.dt,0),
   ...Object.fromEntries(['dt','cpu','triangles','calls','native','active'].map(k=>[k,stats(frames.map(f=>f[k]))])),
   regionMeshMs:stats(regions.filter(q=>!q.edit).map(q=>q.ms)),editMeshMs:stats(regions.filter(q=>q.edit).map(q=>q.ms))}
 assert.deepEqual(errors,[])
 assert.ok(result.editMeshMs.count>0)
 console.log(result)
 writeFileSync(dir+'/step-'+stage+'.json',JSON.stringify(result,null,2)+'\n')
}finally{await b.close()}
