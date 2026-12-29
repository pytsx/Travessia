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

// Same release build. Only the Studio document changes.
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const test=process.argv.includes('--study')
const marker='  const [d]=await'
const a=s.indexOf(marker),b=s.indexOf('\n}',a)
assert.ok(a>0&&b>a)
let source=s.slice(0,a)+grab+s.slice(b)
if(test)source=source.replace("'dist/live'","'dist/live-study'")
  .replace('    const scripted=await doc()',`    await page.check('#npc-reach')
    const scripted=await doc()
    assert.equal(scripted.npc.adaptiveReach,true)`)
  .replace('    assert.deepEqual(await doc(),scripted)',`    assert.deepEqual(await doc(),scripted)
    assert.ok(await page.isChecked('#npc-reach'))`)
const marker2="    console.log('Offline live roundtrip OK')"
assert.ok(source.includes(marker2))
source=source.replace(marker2,marker2+`
    await page.close()
    page=await open('dist/studio.html')
    await page.waitForSelector('#ws:not([inert])')
    await page.locator('#ws-project-files button',{hasText:'NPC físico'}).click()
    await page.waitForSelector('#body-editor-play')
    await page.waitForFunction(()=>document.querySelector('#body-editor-phase')?.valueAsNumber>.01)
    await page.click('#body-editor-play')
    await page.selectOption('#npc-action','free')
    await page.selectOption('#npc-terrain','flat')
    if(${test})await page.check('#npc-reach')
    await page.selectOption('#npc-site','pelvis')
    await seek(page,40)
    await page.fill('#npc-force','48')
    await page.fill('#npc-angle','45')
    await page.click('#npc-push')
    const scenario=await doc()
    console.log(scenario.npc,scenario.commands)
    assert.equal(!!scenario.npc.adaptiveReach,${test})
    assert.deepEqual(scenario.commands.map(c=>[c.tick,c.force,c.angle]),[[40,48,45]])
    await writeFile(dir+'/lateral.json',JSON.stringify(scenario,null,2))
    const pair=[80,130,300,460,555,950],proof=[]
    for(const t of pair)proof.push(await seek(page,t))
    await download(page,'#npc-export','Lateral.html')
    await page.close()
    page=await open(dir+'/Lateral.html')
    await page.waitForSelector('#npc-phase')
    for(const [i,t] of pair.entries())assert.deepEqual(await seek(page,t,true),proof[i])
    await writeFile(dir+'/lateral-proof.json',JSON.stringify(proof,null,2))
    console.log('Lateral OK',proof.at(-1))`)
if(process.argv.includes('--lateral')){
  const first=source.indexOf("    await page.selectOption('#npc-action','free')")
  const next=source.indexOf(marker2)
  assert.ok(first>0&&next>first)
  source=source.slice(0,first)+source.slice(next+marker2.length)
}
const file='dist/actuation-roundtrip.mjs'
writeFileSync(file,source)
const run=spawnSync(process.execPath,[file,'--live'],{stdio:'inherit'})
assert.equal(run.status,0)
