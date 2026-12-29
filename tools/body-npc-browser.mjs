import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const reach=process.argv.includes('--reach')
const dir=reach?'dist/live-reach':process.argv.includes('--live')?'dist/live':'dist/npc'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,timeout:180000,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const issues=[]
async function open(file){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900},acceptDownloads:true})
  page.setDefaultTimeout(45000)
  page.on('pageerror',err=>{issues.push(err.message);console.error(err)})
  page.on('console',m=>{
    if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text())){
      issues.push(m.text());console.error(m.text().slice(0,600))
    }
  })
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  await page.goto(pathToFileURL(file).href)
  return page
}
async function download(page,selector,name){
  // Some offline hosts disable downloads. Read the actual Blob in that
  // environment, and restore both browser methods after every export.
  if(process.argv.includes('--blob')){
    const bytes=await page.evaluate(async selector=>{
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
    await writeFile(dir+'/'+name,Buffer.from(bytes))
    return
  }
  const [d]=await Promise.all([page.waitForEvent('download'),page.click(selector)])
  await d.saveAs(dir+'/'+name)
}
async function seek(page,tick,player=false){
  return page.evaluate(({tick,player})=>{
    const slider=document.querySelector(player?'#npc-phase':'#body-editor-phase')
    slider.value=String(tick/1800)
    slider.dispatchEvent(new Event('input',{bubbles:true}))
    return [document.querySelector('#npc-take').textContent,document.querySelector(player?'#state':'#body-editor-support').textContent]
  },{tick,player})
}
async function sample(page,t,player=false){
  return page.evaluate(({t,player})=>{
    const slider=document.querySelector(player?'#npc-phase':'#body-editor-phase')
    slider.value=String(t/13)
    slider.dispatchEvent(new Event('input',{bubbles:true}))
    const canvas=document.querySelector(player?'canvas':'#body-screen canvas')
    const url=canvas.toDataURL('image/jpeg',.92)
    return {t,status:document.querySelector(player?'#state':'#body-editor-support').textContent,
      bytes:url.length,width:canvas.width,height:canvas.height}
  },{t,player})
}
// Capture the reopened editor, including its transport and live keys.
async function recordEditor(page){
  const encoder=spawn('ffmpeg',['-y','-v','error','-framerate','30','-f','image2pipe','-c:v','mjpeg','-i','pipe:0',
    '-an','-c:v','libx264','-threads','3','-preset','fast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart',
    dir+'/Travessia-Controle-Studio.mp4'],{stdio:['pipe','inherit','inherit']})
  const closed=once(encoder,'close')
  try{
    for(let i=1;i<=1000;i+=2){
      const row=await seek(page,i)
      if(i%120===1)console.log(i,row)
      const data=await page.screenshot({type:'jpeg',quality:95})
      if(!encoder.stdin.write(data))await once(encoder.stdin,'drain')
    }
    assert.deepEqual(issues,[])
  }finally{encoder.stdin.end()}
  assert.equal((await closed)[0],0)
}

let page
try{
  page=await open('dist/studio.html')
  await page.waitForSelector('#ws:not([inert])')
  await page.screenshot({path:dir+'/start.png'})
  await page.locator('#ws-project-files button',{hasText:'NPC físico'}).click()
  await page.waitForSelector('#body-editor-play')
  await page.waitForFunction(()=>document.querySelector('#body-editor-phase')?.valueAsNumber>.01)
  await page.click('#body-editor-play')
  const doc=async()=>JSON.parse(await page.inputValue('#body-editor-json'))
  if(process.argv.includes('--live')){
    await page.selectOption('#npc-action','free')
    await page.selectOption('#npc-terrain','steps')
    await page.selectOption('#npc-site','shoulder_r')
    await page.fill('#npc-speed','0.75')
    await page.click('#body-screen canvas')
    await page.keyboard.down('w')
    await page.waitForFunction(()=>document.querySelector('#body-editor-phase').valueAsNumber>.025)
    await page.keyboard.up('w')
    await page.keyboard.down('a')
    const held=await page.inputValue('#body-editor-phase')
    await page.waitForFunction(held=>document.querySelector('#body-editor-phase').valueAsNumber>+held+.01,held)
    await page.keyboard.up('a')
    await page.click('#npc-surprise')
    await page.waitForFunction(()=>document.querySelector('#npc-take').textContent.includes('N·s'))
    await page.click('#body-editor-play')
    const live=await doc()
    console.log(live.commands)
    assert.ok(live.commands.some(c=>c.move===1)&&live.commands.some(c=>c.turn===1))
    assert.equal(live.commands.at(-1).move,0)
    assert.equal(live.commands.at(-1).turn,0)
    assert.ok(live.commands.at(-1).force>=5)
    assert.equal(live.commands[0].speed,.75)
    assert.equal(live.commands.at(-1).site,'shoulder_r')
    await page.screenshot({path:dir+'/live.png'})
    await writeFile(dir+'/surpresa.json',JSON.stringify(live,null,2))
    const time=live.commands.at(-1).tick+15
    await seek(page,1)
    const snap=await seek(page,time)
    await page.fill('#body-editor-key','npc-surpresa')
    await page.click('#body-editor-store')
    await page.click('#npc-clear')
    assert.equal((await doc()).commands,undefined)
    await page.click('#body-editor-undo')
    assert.deepEqual((await doc()).commands,live.commands)
    // Author precise, repeatable inputs using the same editor controls.
    await page.click('#npc-clear')
    for(const [t,key,down] of [[15,'w',1],[140,'w',0],[172,'a',1],[262,'a',0],[304,'w',1],[450,'w',0]]){
      await seek(page,t)
      if(down)await page.keyboard.down(key)
      else await page.keyboard.up(key)
    }
    await seek(page,484)
    await page.selectOption('#npc-site','shoulder_l')
    await page.click('#npc-push')
    if(reach)await page.check('#npc-reach')
    const scripted=await doc()
    assert.equal(scripted.commands.at(-1).site,'shoulder_l')
    assert.deepEqual(scripted.commands.map(c=>c.tick),[15,140,172,262,304,450,484])
    await writeFile(dir+'/degraus.json',JSON.stringify(scripted,null,2))
    await page.fill('#body-editor-key','npc-degraus')
    await page.click('#body-editor-store')
    await page.click('#body-editor-return')
    await download(page,'#lab-save','projeto.json')
    await page.close()
    page=await open('dist/studio.html')
    await page.waitForSelector('#ws:not([inert])')
    await page.setInputFiles('#lab-file',dir+'/projeto.json')
    await page.click('#ws-timeline')
    await page.locator('#ws-project-files button',{hasText:'npc-surpresa'}).click()
    await page.waitForSelector('#npc-force')
    assert.deepEqual(await doc(),live)
    assert.deepEqual(await seek(page,time),snap)
    await page.locator('#ws-project-files button',{hasText:'npc-degraus'}).click()
    await page.waitForFunction(()=>JSON.parse(document.querySelector('#body-editor-json').value)?.commands?.length===7)
    assert.deepEqual(await doc(),scripted)
    if(reach)assert.ok(scripted.npc.adaptiveReach&&await page.isChecked('#npc-reach'))
    if(process.argv.includes('--record'))await recordEditor(page)
    const ticks=[88,160,222,346,520,555,735,1000]
    const samples=[]
    for(const t of ticks){
      samples.push(await seek(page,t))
      if(t===88||t===520||t===555)await page.screenshot({path:dir+'/editor-'+t+'.png'})
    }
    console.log(samples)
    await download(page,'#npc-export','Travessia-NPC-Livre.html')
    await page.close()
    page=await open(dir+'/Travessia-NPC-Livre.html')
    await page.waitForSelector('#npc-phase')
    for(const [i,tick] of ticks.entries())assert.deepEqual(await seek(page,tick,true),samples[i])
    await seek(page,1,true)
    await page.click('canvas')
    await page.keyboard.press('Space')
    await page.waitForFunction(()=>document.querySelector('#state').textContent.includes('RAPIER'))
    await page.screenshot({path:dir+'/player.png'})
    assert.deepEqual(issues,[])
    console.log('Offline live roundtrip OK')
    if(reach){
      await page.close()
      page=await open('dist/studio.html')
      await page.waitForSelector('#ws:not([inert])')
      await page.locator('#ws-project-files button',{hasText:'NPC físico'}).click()
      await page.waitForSelector('#body-editor-play')
      await page.waitForFunction(()=>document.querySelector('#body-editor-phase')?.valueAsNumber>.01)
      await page.click('#body-editor-play')
      await page.selectOption('#npc-action','free')
      await page.selectOption('#npc-terrain','flat')
      await page.check('#npc-reach')
      await page.selectOption('#npc-site','pelvis')
      await seek(page,40)
      await page.fill('#npc-force','48')
      await page.fill('#npc-angle','45')
      await page.click('#npc-push')
      const scenario=await doc()
      console.log(scenario.npc,scenario.commands)
      assert.equal(!!scenario.npc.adaptiveReach,true)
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
      console.log('Lateral OK',proof.at(-1))
      assert.deepEqual(issues,[])
    }
  }else{
    const initial=await doc()
    await writeFile(dir+'/npc.json',JSON.stringify(initial,null,2))
    await download(page,'#npc-export','NPC-fisico.html')
    const samples=[]
    for(const t of [0,.35,1.3,2.8,3.35,4.75,5,5.6,6.4,7.1,8,8.6,9.5,11,12.9]){
      const row=await sample(page,t)
      console.log(row.t,row.status,row.bytes)
      assert.ok(row.bytes>5000)
      samples.push(row)
      if([1.3,3.35,5.6,8.6].includes(t))await page.screenshot({path:dir+'/studio-'+t+'.png'})
    }
    await writeFile(dir+'/samples.json',JSON.stringify(samples,null,2))
    assert.match(samples[0].status,/Apoiado.*2 apoios/)
    assert.ok(samples.some(r=>/Queda.*100 N·s.*RAPIER/.test(r.status)))
    assert.ok(samples.some(r=>/Levantando|Retomando/.test(r.status)))
    assert.match(samples.at(-1).status,/2 apoios.*KCC/)
    await page.selectOption('#npc-terrain','steps')
    await sample(page,1.4)
    await page.screenshot({path:dir+'/steps.png'})
    await page.check('#npc-overlay')
    await page.screenshot({path:dir+'/contacts.png'})
    await sample(page,5.62)
    assert.match(await page.textContent('#npc-live'),/Ombro.*\nCotovelo|Cotovelo.*\nOmbro/)
    await page.screenshot({path:dir+'/reaction.png'})
    await page.uncheck('#npc-overlay')
    await page.selectOption('#npc-action','point')
    await page.selectOption('#body-editor-model','woman')
    assert.equal((await doc()).npc.model,'woman')
    assert.equal((await doc()).steps[1].action,'point')
    await page.click('#body-editor-undo')
    await page.click('#body-editor-undo')
    assert.equal((await doc()).npc.action,'route')
    await page.selectOption('#npc-terrain','slope')
    await sample(page,.4)
    await page.screenshot({path:dir+'/slope.png'})
    await page.selectOption('#npc-direction','right')
    await page.selectOption('#body-segment','neck_01')
    await page.fill('#body-mass','6')
    await page.click('#body-apply')
    const edited=await doc()
    assert.equal(edited.articulation.segments[1].mass,6)
    assert.equal(edited.npc.terrain,'slope')
    assert.equal(edited.npc.direction,'right')
    await page.click('#body-editor-undo')
    assert.equal((await doc()).articulation.segments[1].mass,initial.articulation.segments[1].mass)
    await page.click('#body-editor-redo')
    assert.deepEqual(await doc(),edited)
    await page.fill('#body-editor-key','corpo-piloto')
    await page.click('#body-editor-store')
    console.log(await page.textContent('#body-editor-status'))
    assert.match(await page.textContent('#body-editor-status'),/Salva no projeto/)
    const expected=await sample(page,3.2)
    await page.click('#body-editor-return')
    await download(page,'#lab-save','project.json')
    const world=JSON.parse(await readFile(dir+'/project.json','utf8'))
    assert.deepEqual(world.studioRecipes.items.find(x=>x.key==='corpo-piloto').data,edited)
    await page.close()
    page=await open('dist/studio.html')
    await page.waitForSelector('#ws:not([inert])')
    await page.setInputFiles('#lab-file',dir+'/project.json')
    await page.click('#ws-timeline')
    await page.locator('#ws-project-files button',{hasText:'corpo-piloto'}).click()
    await page.waitForSelector('#npc-terrain')
    assert.deepEqual(await doc(),edited)
    assert.deepEqual(await sample(page,3.2),expected)
    await download(page,'#npc-export','player.html')
    await page.close()
    page=await open(dir+'/player.html')
    await page.waitForSelector('#npc-phase')
    assert.equal(await page.locator('#ws').count(),0)
    assert.equal((await sample(page,3.2,true)).status,expected.status)
    await page.screenshot({path:dir+'/player.png'})
    await page.close()
    page=await open(dir+'/NPC-fisico.html')
    await page.waitForSelector('#npc-phase')
    for(const t of [3.35,5.6,8.6,12.9]){
      const exported=await sample(page,t,true)
      assert.equal(exported.status,samples.find(s=>s.t===t).status)
      assert.ok(exported.bytes>5000)
    }
    assert.deepEqual(issues,[])
    console.log('Offline roundtrip OK')
  }
} catch(error){
  if(page&&!page.isClosed())await page.screenshot({path:dir+'/failure.png',timeout:10000}).catch(()=>{})
  throw error
} finally {await browser.close()}
