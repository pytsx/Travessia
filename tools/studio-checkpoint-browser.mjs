// Explicit sandbox checkpoint on actual authored Studio document. The editor
// document is independently re-opened after browser reload, not auto-saved.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage({offline:true,viewport:{width:1100,height:740}})
  const issues=[]
  page.on('pageerror',e=>issues.push(e.message));page.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
  page.setDefaultTimeout(120000)
  const url=pathToFileURL('dist/test-workspace.html').href
  const entity=(id,kind,x,z)=>({id,kind,x,z,y:0,scale:1,yaw:0,solid:true})
  const document={version:1,world:'travessia-studio',relief:'flat',seed:42,amplitude:3,entities:[entity(1,'block',6,-16),entity(2,'block',6,16),entity(3,'ball',4,0)]}
  async function open(){
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.waitForSelector('#ws:not([inert])')
    await page.setInputFiles('#lab-file',{name:'checkpoint-world.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(document))})
    await page.getByText('Mundo carregado.').waitFor()
  }
  const savedDocument=async()=>{const [f]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')]);return JSON.parse(await readFile(await f.path(),'utf8'))}
  const enter=async(checkpoint)=>{
    await page.click('#ws-world');const player=page.locator('#ws-world-page details').filter({has:page.locator('#lab-transition-preview')});if(!(await player.getAttribute('open')!==null))await player.locator(':scope > summary').click();await page.check('#lab-transition-preview')
    await page.locator('#lab-transition-checkpoint').setChecked(checkpoint)
    await page.click('#lab-play')
    await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
    await page.waitForFunction(()=>!!window.document.querySelector('#lab-player-transition').dataset.state)
  }
  const checkpoint=()=>page.evaluate(()=>{
    const keys=Object.keys(sessionStorage).filter(k=>k.startsWith('travessia.checkpoint.travessia-studio/'))
    return keys.map(key=>({key,raw:sessionStorage.getItem(key),data:JSON.parse(sessionStorage.getItem(key))}))
  })
  await open()
  const original=await savedDocument()
  await enter(false);assert.deepEqual(await checkpoint(),[])
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
  await enter(true)
  await page.keyboard.down('KeyW')
  await page.waitForFunction(()=>{const s=JSON.parse(window.document.querySelector('#lab-player-transition').dataset.state);return s.current==='negative'&&s.active.length===1})
  await page.keyboard.up('KeyW')
  const [before]=await checkpoint()
  assert.ok(before);assert.equal(before.data.payload.zone,'negative');assert.ok(before.data.payload.z<0)
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
  assert.deepEqual(await savedDocument(),original)
  await open() // new browser document; sessionStorage lives only in this tab
  assert.deepEqual(await checkpoint(),[before])
  await enter(true)
  const after=await page.locator('#lab-player-transition').evaluate(n=>JSON.parse(n.dataset.state))
  assert.equal(after.current,'negative')
  const z=Number(await page.locator('#lab-player-motion').evaluate(n=>n.dataset.z))
  assert.ok(Math.abs(z-before.data.payload.z)<.6,'checkpoint restored native player rather than default spawn')
  await page.keyboard.press('Escape');await page.waitForSelector('#ws:not([data-play])');await page.locator('#ws-mode span').getByText('Edição',{exact:true}).waitFor()
  assert.deepEqual(await savedDocument(),original)
  assert.deepEqual(issues,[])
  console.log('Studio checkpoint native: opt-in only, same-tab reload restored real body/segment, editor JSON unchanged',z)
}finally{await browser.close()}
