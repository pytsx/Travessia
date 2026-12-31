// Acceptance on loopback with any outside request treated as a failure. The vote below is an
// automated UI fixture. It never feeds the released research checkpoints.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'

const out=process.env.OUT??'dist/motor-ui'
mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-audio-output']})
const trainer=spawn(process.env.PYTHON??'python3',['-B','tools/motor/trainer.py','--no-browser',
  '--studio',process.env.HTML??'dist/studio.html','--store',out+'/history'],{stdio:['ignore','pipe','inherit']})
const launch=await Promise.race([once(trainer.stdout,'data'),once(trainer,'exit')])
const url=String(launch[0]).trim()
if(!url.startsWith('http://127.0.0.1:')){await b.close();throw Error('Falha ao abrir o Studio local')}
const p=await b.newPage({offline:false,viewport:{width:1500,height:930},acceptDownloads:true})
const errors=[],frames=[]
p.on('response',async r=>{if(r.status()>=400)console.error(r.url(),r.status(),await r.text().catch(()=>''))})
p.on('pageerror',err=>{console.error(err);errors.push(err.message)})
p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(url+'/'))errors.push(r.url())})
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,140))})
p.setDefaultTimeout(120000)
const ui=k=>p.locator('[data-m="'+k+'"]')
const snap=async k=>p.screenshot({path:out+'/'+k+'.png'})
const ready=()=>p.waitForFunction(()=>!document.querySelector('[data-m=compare]').disabled&&document.querySelector('[data-m=info]').textContent.includes('passos a'))
const seek=t=>ui('tick').evaluate((el,t)=>{el.value=t;el.dispatchEvent(new Event('input'))},t)
async function save(k,file){
  const [d]=await Promise.all([p.waitForEvent('download'),ui(k).click()])
  await d.saveAs(out+'/'+file)
  return JSON.parse(readFileSync(out+'/'+file))
}
const cdp=await p.context().newCDPSession(p)
cdp.on('Page.screencastFrame',({data,sessionId,metadata})=>{
  cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  const f=String(frames.length).padStart(5,'0')+'.jpg'
  writeFileSync(out+'/'+f,Buffer.from(data,'base64'));frames.push({f,t:metadata.timestamp})
})
try{
  await p.goto(url)
  await p.waitForSelector('#ws:not([inert])')
  await p.locator('#ws-project-files button',{hasText:'Aprendizado motor'}).click()
  await ready()
  if(process.env.FILM)await cdp.send('Page.startScreencast',{format:'jpeg',quality:91,everyNthFrame:1})
  console.log('A/B',await ui('metrics').innerText())
  await ui('pin').click()
  await seek(0);await ui('play').click()
  await p.waitForFunction(()=>document.querySelector('[data-m=tick]').valueAsNumber>410)
  await ui('peak').click();await ui('overlay').check()
  await snap('peak')
  await seek(41);await ui('from').click();await ui('next').click()
  await p.mouse.move(873,452);await p.mouse.down();await p.mouse.move(924,438,{steps:4});await p.mouse.up()
  await seek(395);await ui('to').click()
  await p.locator('[data-vote=A]').click()
  await ui('reason').selectOption({label:'Interpenetração'})
  await ui('consent').check();await ui('submit').click()
  await snap('vote')
  const before=await save('export','before.json')
  await ui('train').click();await ui('pause').click()
  await p.waitForFunction(()=>document.querySelector('[data-m=train]').textContent==='Retomar')
  console.log('paused',await ui('status').innerText())
  await snap('paused')
  await ui('train').click()
  await p.waitForFunction(()=>document.querySelector('[data-m=count]').textContent.startsWith('1 '))
  await ready()
  console.log('resumed',await ui('status').innerText())
  for(let k=2;k<=6&&!(await ui('status').textContent()).includes('Novo checkpoint');k++){
    await ui('train').click()
    await p.waitForFunction(n=>document.querySelector('[data-m=count]').textContent.startsWith(n+' '),k)
    await ready()
    console.log('round',k,await ui('status').innerText())
  }
  await ui('peak').click();await snap('checkpoint')
  assert.match(await ui('status').textContent(),/Novo checkpoint/)
  const trained=await save('export','trained.json')
  assert.match(await ui('parity').innerText(),/erro máx. 0/)
  await ui('undo').click();await ready()
  const reverted=await save('export','reverted.json')
  assert.notDeepEqual(reverted,trained)
  await snap('reverted')
  await ui('archive').click();await ready()
  const id=await ui('a').inputValue()
  await ui('b').selectOption(id);await ready()
  assert.deepEqual(await save('export','restored.json'),trained)
  await ui('a').selectOption('-1');await ready()
  await ui('validate').click()
  await p.waitForFunction(()=>document.querySelector('[data-m=status]').textContent.includes('Validação concluída'))
  await ready()
  assert.equal(await ui('pin').isDisabled(),true)
  assert.equal(await ui('consent').isDisabled(),true)
  await snap('validation')
  const study=await save('save','study.json')
  const after=await save('export','after.json')
  assert.equal(study.reviews.length,1)
  assert.deepEqual(study.rounds[0].preference.ids,[study.reviews[0].id])
  assert.equal(study.rounds[0].results.flat().length,3)
  assert.deepEqual(study.policies[study.selected],after)
  await ui('load').click();await ui('file').setInputFiles(out+'/study.json')
  await p.waitForFunction(()=>document.querySelector('[data-m=status]').textContent.includes('Estudo reaberto'))
  await ready()
  assert.deepEqual(await save('export','reopened.json'),after)
  await ui('reviewLog').locator('button').first().click()
  await p.waitForFunction(()=>document.querySelector('[data-m=info]').textContent.includes('Replay conferido'))
  await snap('replay')
  console.log('checked',await ui('info').innerText())
  await ui('import').click();await ui('file').setInputFiles(out+'/after.json')
  await p.waitForFunction(n=>document.querySelector('[data-m=b]').selectedOptions[0].textContent.startsWith('v'+n+' '),after.generation)
  await ready()
  await ui('apply').click()
  await p.waitForSelector('#npc-action:visible')
  const doc=async()=>JSON.parse(await p.inputValue('#body-editor-json'))
  assert.deepEqual((await doc()).npc.motorPolicy,after)
  await p.fill('#body-editor-key','ensaio-motor')
  await p.click('#body-editor-store')
  assert.match(await p.locator('#body-editor-status').innerText(),/Salva no projeto/)
  await snap('applied')
  await p.click('#body-editor-play')
  await p.waitForTimeout(5300)
  await snap('play')
  const result={source:'automated-test-only',before:before.generation,after:after.generation,
    changes:study.rounds.map(r=>r.change),score:study.rounds.map(r=>r.scores),validation:study.validations,fit:study.rounds[0].preference,
    range:[study.reviews[0].from,study.reviews[0].to],saved:true,reopened:true,replay:true,reverted:true,parity:study.rounds.at(-1).parity,errors}
  console.log(result)
  writeFileSync(out+'/receipt.json',JSON.stringify(result,null,2))
  assert.deepEqual(errors,[])
}finally{
  if(process.env.FILM){
    await cdp.send('Page.stopScreencast').catch(()=>{})
    writeFileSync(out+'/frames.json',JSON.stringify(frames))
  }
  console.log('last',await ui('info').textContent({timeout:500}).catch(()=>''),await ui('status').textContent({timeout:500}).catch(()=>''))
  trainer.kill();await snap('last');await b.close()
}
