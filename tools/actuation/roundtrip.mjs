// Read exact Blob before the browser's downloads policy intervenes.
import {readFileSync,writeFileSync} from 'node:fs'
const s=readFileSync('tools/body-npc-browser.mjs','utf8').replaceAll('\r\n','\n')
const grab=`  const bytes=await page.evaluate(async selector=>{
    const click=HTMLAnchorElement.prototype.click
    let stored
    const create=URL.createObjectURL
    URL.createObjectURL=function(blob){stored=blob;return create.call(URL,blob)}
    HTMLAnchorElement.prototype.click=function(){}
    try{
      document.querySelector(selector).click()
      for(let i=0;i<300&&!stored;i++)await new Promise(ok=>setTimeout(ok,40))
      if(!stored)throw Error('Missing export')
      return Array.from(new Uint8Array(await stored.arrayBuffer()))
    }finally{URL.createObjectURL=create;HTMLAnchorElement.prototype.click=click}
  },selector)
  await writeFile(dir+'/'+name,Buffer.from(bytes))`

// Retain original checks. The ordinary and study builds only differ by
// the explicit experimental motor selection in the latter test bundle.
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const test=process.argv.includes('--study')
const marker='  const [d]=await'
const a=s.indexOf(marker),b=s.indexOf('\n}',a)
assert.ok(a>0&&b>a)
let source=s.slice(0,a)+grab+s.slice(b)
if(test){
  source=source.replace("'dist/live'","'dist/live-study'")
    .replace('  await page.goto',`  await page.addInitScript(()=>{
    window.studyFrames=0
    window.studyOptions={record:()=>{window.studyFrames++}}
  })
  await page.goto`)
    .replace("    console.log(samples)",`    assert.ok(await page.evaluate(()=>window.studyFrames>0))
    console.log(samples)`)
    .replace('    await seek(page,1,true)',`    assert.ok(await page.evaluate(()=>window.studyFrames>0))
    await seek(page,1,true)`)
}
const file='dist/actuation-roundtrip.mjs'
writeFileSync(file,source)
const run=spawnSync(process.execPath,[file,'--live'],{stdio:'inherit'})
assert.equal(run.status,0)
