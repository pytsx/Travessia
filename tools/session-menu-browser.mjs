// Trusted native production entry; no test hooks or synthetic gameplay. An
// optional BASELINE_DIR allows the unchanged product to prove DOM parity.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
const out=resolve(process.env.SNAP_DIR||'dist/session-menu-proof')
mkdirSync(out,{recursive:true})
const sets=process.env.BASELINE_DIR?[['baseline',resolve(process.env.BASELINE_DIR)],['candidate',resolve('dist')]]:[['candidate',resolve('dist')]]
const lifecycleProof=process.env.HOST_LIFECYCLE==='1'
const gameList=process.env.MENU_GAMES?.split(',')??['divina','titanic']
assert.ok(gameList.length&&gameList.every(game=>['divina','titanic'].includes(game)))
const results=process.env.MENU_RESUME_RECEIPTS==='1'?JSON.parse(readFileSync(join(out,'receipts.json'),'utf8')):{}
for(const [revision,dir] of sets)for(const game of gameList){
  if(results[revision+'-'+game])continue
  const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  try{
    const page=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
    page.setDefaultTimeout(120000)
    const errors=[],network=[],snapshots=[]
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
    page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
    const data={...fresh('Menu prova',true),chapter:0,seeds:{0:234890}}
    await page.addInitScript(({game,data,k,lifecycleProof})=>{
      if(game==='divina'){
        localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
        localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false}))
      }
      Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
      window.menuTrusted=[]
      if(lifecycleProof){
        window.lifecycleKeys=[];window.lifecycleAudio=[]
        for(const type of ['keydown','keyup'])document.addEventListener(type,e=>window.lifecycleKeys.push({type,code:e.code,trusted:e.isTrusted,target:e.target.id,time:e.timeStamp}),true)
        const Native=globalThis.AudioContext
        globalThis.AudioContext=new Proxy(Native,{construct(target,args,newTarget){const context=Reflect.construct(target,args,newTarget);window.lifecycleAudio.push(context);return context}})
      }
      document.addEventListener('click',e=>{
        const b=e.target.closest?.('button');if(b)window.menuTrusted.push({text:b.textContent.trim(),trusted:e.isTrusted})
      },true)
    },{game,data,k:key(data.name,data.free),lifecycleProof})
    await page.goto(pathToFileURL(join(dir,game==='divina'?'index.html':'titanic.html')).href)
    assert.equal(await page.evaluate(()=>typeof window.lab),'undefined')
    const clicked=label=>page.getByRole('button',{name:label,exact:true}).click()
    // Titanic has decorative CSS generated symbols in accessible names.
    // Use its stable native button IDs, assert the exact visible text, and
    // retain Playwright's normal trusted user click (not DOM .click()).
    const clickId=async(id,label)=>{
      const button=page.locator('#'+id)
      assert.equal((await button.textContent()).trim(),label)
      console.log('Menu click',revision,game,id)
      await button.click()
    }
    const playing=()=>page.waitForFunction(()=>!document.querySelector('#hud').hidden)
    const pause=async()=>{await page.keyboard.press('KeyP');await page.waitForFunction(game=>!(document.querySelector(game==='divina'?'#overlay':'#panel').hidden),game)}
    const lifecycleReceipts=[]
    const checkFocus=async expected=>{if(lifecycleProof)assert.equal(await page.evaluate(()=>document.activeElement.id),expected)}
    const checkAudio=async expected=>{if(!lifecycleProof)return;await page.waitForFunction(expected=>window.lifecycleAudio.length>0&&window.lifecycleAudio.every(c=>c.state===expected),expected,{timeout:10000});lifecycleReceipts.push({audio:expected})}
    const saveKey=key(data.name,data.free)
    const savedState=()=>page.evaluate(k=>{const d=JSON.parse(localStorage.getItem(k));return {name:d.name,chapter:d.chapter,free:d.free,seeds:d.seeds,kills:d.kills,deaths:d.deaths,spells:d.spells}},saveKey)
    async function receipt(label){
      // Sample the actual completed CSS focus/hover transitions on both
      // revisions, rather than comparing two different points of the .2s shift.
      if(lifecycleProof)await page.evaluate(async()=>{
        const buttons=[...document.querySelectorAll('#panel button')]
        for(const button of buttons)button.getBoundingClientRect()
        await Promise.all(buttons.flatMap(button=>button.getAnimations()).filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})))
      })
      const r=await page.evaluate(game=>{
        const $=id=>document.getElementById(id)
        const visual=b=>{
          const r=b.getBoundingClientRect(),style=getComputedStyle(b)
          return {box:[r.x,r.y,r.width,r.height].map(Math.round),color:style.color,background:style.backgroundColor,
            font:style.fontFamily,size:style.fontSize,display:style.display,role:b.getAttribute('role'),aria:b.getAttribute('aria-label')}
        }
        if(game==='divina')return {title:$('panel').querySelector('h2').textContent,subtitle:$('panel').querySelector('.eyebrow').textContent,
          buttons:[...$('panel').querySelectorAll('button.btn')].map(b=>({label:b.textContent.trim(),primary:b.classList.contains('primary'),disabled:b.disabled,html:b.innerHTML,visual:visual(b)})),
          panelClass:$('panel').className,visible:!$('overlay').hidden,hudVisible:!$('hud').hidden}
        return {title:$('title').textContent,subtitle:$('eyebrow').textContent,intro:$('intro').textContent,
          buttons:['primary','secondary','instructions','diagnostic'].map(id=>({label:$(id).textContent,hidden:$(id).hidden,disabled:$(id).disabled,html:$(id).innerHTML,visual:visual($(id))})),
          visible:!$('panel').hidden,hudVisible:!$('hud').hidden,focus:document.activeElement.id}
      },game)
      snapshots.push({label,...r})
      await page.screenshot({path:join(out,revision+'-'+game+'-'+label+'.png'),animations:'disabled'})
      return r
    }
    if(game==='divina'){
      await clicked('Modo livre');await clicked('Abrir atlas de Menu prova')
      await page.locator('.card').first().click();await playing()
      if(lifecycleProof){await checkFocus('world');await checkAudio('running');await page.keyboard.down('KeyW')}
      await pause()
      await checkAudio('suspended')
      const state=await receipt('pause')
      assert.equal(state.title,'Pausa')
      assert.deepEqual(state.buttons.map(b=>b.label),['Continuar','Livro dos dons','Carta da região','Atlas','Controles','Opções','Exportar diagnóstico','Voltar ao menu'])
      assert.deepEqual(state.buttons.map(b=>b.primary),[true,false,false,false,false,false,false,false])
      assert.ok(state.visible&&!state.hudVisible)
      await clicked('Controles');await page.waitForFunction(()=>document.querySelector('#panel h2').textContent==='Controles')
      await receipt('controls')
      await page.locator('#panel button.btn').filter({hasText:'Voltar'}).click();await page.waitForFunction(()=>document.querySelector('#panel h2').textContent==='Pausa')
      const savedBefore=lifecycleProof?await savedState():null
      await clicked('Continuar');await playing()
      if(lifecycleProof){await checkFocus('world');await checkAudio('running');await page.keyboard.up('KeyW')}
      await pause();await checkAudio('suspended');await receipt('resume-pause')
      if(lifecycleProof)assert.deepEqual(await savedState(),savedBefore)
      await clicked('Voltar ao menu');await page.waitForFunction(()=>!document.querySelector('#home').hidden)
    }else{
      await page.waitForFunction(()=>!document.querySelector('#primary').disabled&&document.querySelector('#primary').textContent==='Iniciar resgate')
      const home=await receipt('home');assert.equal(home.title,'Titanic')
      await clickId('instructions','Como pilotar');assert.ok(await page.locator('#help').isVisible())
      await clickId('back','Voltar');await clickId('secondary','Treinar sem limite de tempo');await playing()
      if(lifecycleProof){await checkFocus('sea');await checkAudio('running');await page.keyboard.down('KeyW');await page.waitForFunction(()=>parseFloat(document.querySelector('#speed').textContent.replace(',','.'))>=1)}
      await pause()
      await checkAudio('suspended')
      const state=await receipt('pause')
      assert.equal(state.title,'Em pausa');assert.equal(state.subtitle,'Treinamento');assert.equal(state.focus,'primary')
      assert.deepEqual(state.buttons.slice(0,2).map(b=>b.label),['Continuar','Voltar ao início'])
      assert.ok(state.visible&&!state.hudVisible)
      const pausedSpeed=lifecycleProof?await page.locator('#speed').textContent():null
      await clickId('primary','Continuar');await playing()
      if(lifecycleProof){await checkFocus('sea');await checkAudio('running');await page.waitForFunction(initial=>parseFloat(document.querySelector('#speed').textContent.replace(',','.'))<parseFloat(initial.replace(',','.')),pausedSpeed,{timeout:12000});lifecycleReceipts.push({pausedSpeed,resumedHeldKeySpeed:await page.locator('#speed').textContent()});await page.keyboard.up('KeyW')}
      await pause();await checkAudio('suspended');assert.equal((await receipt('resume-pause')).subtitle,'Treinamento')
      await clickId('secondary','Voltar ao início');await page.waitForFunction(()=>document.querySelector('#title').textContent==='Titanic')
      await clickId('primary','Iniciar resgate');await playing()
      await pause();assert.equal((await receipt('rescue-pause')).subtitle,'Vigília no Atlântico')
    }
    const clicks=await page.evaluate(()=>window.menuTrusted)
    assert.ok(clicks.length>=(game==='divina'?7:6)&&clicks.every(c=>c.trusted))
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    if(revision==='candidate'&&results['baseline-'+game]){
      // Browser focus on the initial home may differ depending on timing.
      // The pause state must retain original focus and button semantics.
      const comparable=rows=>rows.map(row=>row.label==='home'?{...row,focus:undefined}:row)
      assert.deepEqual(comparable(snapshots),comparable(results['baseline-'+game].snapshots))
    }
    if(lifecycleProof){const keys=await page.evaluate(()=>window.lifecycleKeys);assert.ok(keys.every(k=>k.trusted));assert.deepEqual(keys.filter(k=>k.code==='KeyW').map(k=>k.type),['keydown','keyup']);lifecycleReceipts.push({keys})}
    results[revision+'-'+game]={snapshots,clicks,errors,network,normalOfflineEntry:true,lifecycleReceipts}
    writeFileSync(join(out,'receipts.json'),JSON.stringify(results,null,2))
    console.log('Native session menu PASS',revision,game,clicks.length)
  }finally{await browser.close()}
}
