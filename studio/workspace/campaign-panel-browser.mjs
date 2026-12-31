// Real Studio navigation and visibility; no internal UI state writes.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
const out=resolve(process.env.CAMPAIGN_PANEL_DIR??'dist/campaign-panel-proof')
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const p=await browser.newPage({viewport:{width:1280,height:720},offline:true,acceptDownloads:true})
p.setDefaultTimeout(60000)
const errors=[],requests=[],states=[];let stage='setup'
p.on('pageerror',e=>errors.push(e.message));p.on('crash',()=>errors.push('page crash'));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
async function save(){
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')])
 return JSON.parse(await readFile(await file.path(),'utf8'))
}
async function expect(tag,visible){
 stage=tag
 // Capture the hidden form flag and actual displayed DOM independently.
 const row=await p.evaluate(()=>{
  const story=document.querySelector('#lab-story'),inspector=document.querySelector('#ws-inspector-page'),right=document.querySelector('#ws-right'),button=document.querySelector('#ws-story')
  return {formOpen:!story.hidden,inspector:!inspector.hidden,right:!right.hidden,displayed:!!story.getClientRects().length,pressed:button.getAttribute('aria-pressed')}
 })
 states.push({tag,...row});assert.equal(row.displayed,visible);assert.equal(row.pressed,String(visible))
 await p.screenshot({path:join(out,tag+'.png')})
 return row
}
try{
 await p.goto(pathToFileURL(resolve(process.env.STUDIO_HTML??'dist/studio.html')).href);await p.waitForSelector('#ws:not([inert])');await p.click('#ws-panels')
 stage='create';await p.click('#ws-story');await p.waitForSelector('#story-start:visible');await p.click('#story-start')
 await p.waitForSelector('#story-menu:visible')
 const source=await save()
 await expect('01-campaign',true)
 // This is the exact native navigation sequence that failed in #449.
 await p.click('#ws-world');await p.waitForSelector('#ws-world-page:visible')
 const hidden=await expect('02-world',false);assert.equal(hidden.formOpen,true)
 await p.click('#ws-story');await p.waitForSelector('#story-menu:visible');await expect('03-return-one-click',true)
 await p.click('#ws-story');await expect('04-explicit-toggle-close',false)
 await p.click('#ws-story');await expect('05-explicit-toggle-open',true)
 await p.click('#ws-hide-right');await expect('06-hidden-right',false)
 await p.click('#ws-story');await p.waitForSelector('#story-menu:visible');await expect('07-reveal-one-click',true)
 await p.click('#ws-world');await expect('08-world-again',false)
 await p.click('#lab-chapters button:first-child');await p.waitForSelector('#story-menu:visible');await expect('09-chapter-navigation',true)
 assert.deepEqual(await save(),source)
 // Narrow layout: selecting left hides the right panel but not its form.
 await p.setViewportSize({width:900,height:720})
 await p.waitForSelector('#ws-show-left:visible');await p.click('#ws-show-left')
 await expect('10-narrow-left',false)
 await p.click('#ws-story');await p.waitForSelector('#story-menu:visible');await expect('11-narrow-campaign',true)
 assert.deepEqual(await save(),source)
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:true,states,errors,requests},null,2)+'\n');console.log('Studio normal Campaign navigation one-click and actual aria state PASS')
}catch(error){
 await p.screenshot({path:join(out,'failure.png')}).catch(()=>{})
 await writeFile(join(out,'receipt.json'),JSON.stringify({passed:false,stage,error:String(error),states,errors,requests},null,2)+'\n');throw error
}finally{await browser.close()}

