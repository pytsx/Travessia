import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
const output=resolve(process.env.VOXEL_PROOF||'dist/voxel-preview-proof');mkdirSync(output,{recursive:true})
const url=pathToFileURL(process.argv[2]).href
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const receipts=[]
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext(mobile?{viewport:{width:844,height:390},screen:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1}:{viewport:{width:1000,height:650}})
  const page=await context.newPage(),errors=[],network=[]
  page.on('pageerror',e=>{errors.push(String(e));console.log('PAGE ERROR',String(e))});page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE',m.text());if(/GL_INVALID_|WebGL.*Error|THREE.WebGLProgram.*Error/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.goto(url)
  await page.getByRole('button',{name:'Prévia · superfície de areia'}).click({noWaitAfter:true})
  try{await page.waitForFunction(()=>!document.getElementById('hud').hidden&&document.querySelector('#handName').textContent.includes('Ferramenta leve'),{},{timeout:45000})}catch(e){
    console.log('normal diagnostic',JSON.stringify(await page.evaluate(()=>({url:location.href,loading:document.getElementById('loading').hidden,hud:document.getElementById('hud').hidden,hand:document.getElementById('handName').textContent,home:document.getElementById('home').hidden,panel:document.getElementById('panel').innerText.slice(0,500),overlay:document.getElementById('overlay').hidden,lab:typeof window.lab}))),errors,network);throw e
  }
  assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  const before=await page.screenshot({path:join(output,'production-'+(mobile?'mobile':'desktop')+'.jpg'),quality:85})
  if(mobile){
    assert(await page.getByRole('button',{name:'Escavar'}).isVisible())
    assert(await page.getByRole('button',{name:'Preencher'}).isVisible())
    const cdp=await context.newCDPSession(page),stick=await page.getByLabel('Mover',{exact:true}).boundingBox(),x=stick.x+stick.width/2,y=stick.y+stick.height/2
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]})
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y-32,id:1}]})
    await page.waitForTimeout(700)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await page.getByRole('button',{name:'Pausa'}).tap()
  }else{
    assert.equal(await page.locator('.travessia-touch').count(),0)
    await page.keyboard.down('KeyW');await page.waitForTimeout(700);await page.keyboard.up('KeyW');await page.keyboard.press('Escape')
  }
  await page.getByRole('button',{name:'Continuar',exact:true}).waitFor({timeout:15000})
  await page.getByRole('button',{name:'Continuar',exact:true}).click({noWaitAfter:true})
  await page.waitForFunction(()=>!document.getElementById('hud').hidden,{},{timeout:15000})
  if(mobile)await page.getByRole('button',{name:'Pausa'}).tap();else await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Voltar ao menu',exact:true}).click({noWaitAfter:true})
  await page.getByRole('button',{name:'Prévia · caverna de pedra'}).click({noWaitAfter:true})
  try{await page.waitForFunction(()=>!document.getElementById('hud').hidden&&document.querySelector('#handName').textContent.includes('Ferramenta leve'),{},{timeout:45000})}catch(e){
    console.log('normal diagnostic',JSON.stringify(await page.evaluate(()=>({url:location.href,loading:document.getElementById('loading').hidden,hud:document.getElementById('hud').hidden,hand:document.getElementById('handName').textContent,home:document.getElementById('home').hidden,panel:document.getElementById('panel').innerText.slice(0,500),overlay:document.getElementById('overlay').hidden,lab:typeof window.lab}))),errors,network);throw e
  }
  assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
  await page.screenshot({path:join(output,'production-cave-'+(mobile?'mobile':'desktop')+'.jpg'),quality:85})
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  receipts.push({mobile,noQuery:!page.url().includes('?'),noLab:true,visibleToolHUD:true,actualInputPauseResume:true,bothEntries:true,errors,network})
  await context.close()
 }
}finally{writeFileSync(join(output,'production-receipts.json'),JSON.stringify(receipts,null,2));await browser.close()}
console.log('Normal standalone desktop+mobile PASS')
