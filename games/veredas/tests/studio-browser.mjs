import {openStudioWorkspace,studioGameDocument} from '../../../tools/studio-workspace-test.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const dir=process.env.VEREDAS_PROOF
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined, args:['--enable-unsafe-swiftshader','--enable-webgl']})
const out=mkdtempSync(join(tmpdir(),'veredas-export-'))
try {
 const page=await b.newPage({acceptDownloads:true,viewport:{width:1440,height:900}})
 page.on('pageerror',e=>console.error(e.message))
 page.setDefaultTimeout(20000)
 await openStudioWorkspace(page)
 await studioGameDocument(page,'Veredas')
 await page.waitForFunction(()=>document.querySelector('#game').value==='veredas' && document.querySelector('#mission').value==='9')
 await page.locator('#seed').fill('188')
 await page.keyboard.press('Tab')
 await page.locator('#mission').fill('24')
 await page.keyboard.press('Tab')
 console.log(await page.evaluate(()=>[document.querySelector('#game').value,document.querySelector('#mission').value,document.querySelector('#seed').value,document.querySelector('#hint').innerText]))
 if(dir){
  mkdirSync(dir,{recursive:true})
  await page.screenshot({path:dir+'/studio.png'})
 }
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#export')])
 const file=join(out,'vale.html')
 console.log('exported',download.suggestedFilename())
 await download.saveAs(file)
 const v=await b.newPage()
 v.on('pageerror',e=>console.error(e.message))
 await v.goto(pathToFileURL(file).href)
 await v.waitForFunction(()=>document.querySelector('#loading').hidden,null,{timeout:60000})
 const result=await v.evaluate(()=>[document.querySelector('#location').textContent,JSON.parse(document.querySelector('#travessia-scene').textContent).mission.seconds])
 console.log('exported runtime',result)
 assert.deepEqual(result,['Vale 188',24])
} finally {
 await b.close()
 rmSync(out,{recursive:true,force:true})
}
