// Actual game menu/renderer, followed by a same-authority DOM A/B using the
// exact previous property update expressions for the migrated stable fields.
// Production HTML also opens through its ordinary UI without test API.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
const out=resolve(process.env.SNAP_DIR||'dist/hud-bindings-proof')
mkdirSync(out,{recursive:true})
const games=process.env.HUD_GAMES?.split(',')??['divina','titanic']
if(!games.length||games.some(game=>!['divina','titanic'].includes(game)))throw Error('Invalid HUD_GAMES')
const results=[]
async function entry(p,game,production){
  const data={...fresh('HUD prova',true),chapter:0,seeds:{0:234890}}
  await p.addInitScript(({game,data,k})=>{
    if(game==='divina'){
      localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
      localStorage.setItem('comedia.settings',JSON.stringify({quality:0,vol:0,music:0,voices:false,motion:false}))
    }
    Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
    const raf=window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>raf(function pending(t){if(window.hudFreeze)raf(pending);else fn(t)})
  },{game,data,k:key(data.name,data.free)})
  const html=game==='divina'?(production?'index.html':'test-index.html'):(production?'titanic.html':'test-titanic.html')
  await p.goto(pathToFileURL(resolve('dist',html)).href)
  if(game==='divina'){
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.getByRole('button',{name:'Abrir atlas de HUD prova',exact:true}).click()
    await p.locator('.card').first().click()
    await p.waitForFunction(()=>!document.querySelector('#hud').hidden&&document.querySelector('#loading').hidden)
  }else{
    // The existing Titanic browser proof enters through this stable native
    // menu button. Verify its visible label/readiness before dispatch.
    await p.waitForFunction(()=>!document.querySelector('#primary').disabled&&document.querySelector('#primary').textContent==='Iniciar resgate')
    const start=p.locator('#primary');assert.ok(await start.isVisible());await start.click()
    await p.waitForFunction(()=>!document.querySelector('#hud').hidden)
  }
  await p.waitForFunction(game=>{
    const root=document.querySelector('#hud')
    return game==='divina'?!!root.querySelector('#place').textContent&&!!root.querySelector('#hp > i').style.width:
      !!root.querySelector('#destination').textContent&&!!root.querySelector('#life').style.width
  },game)
}
for(const game of games)for(const production of [false,true]){
  // Native software Chromium can retain graphics buffers between contexts;
  // use a fresh process per real entry as campaign bridge proofs already do.
  const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  const p=await newNativeAudioPage(browser,{viewport:{width:900,height:568},offline:true})
  p.setDefaultTimeout(120000)
  const errors=[],network=[]
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  try{
  console.log('Opening HUD',game,production?'production':'test')
  await entry(p,game,production)
  assert.equal(await p.evaluate(()=>typeof window.lab),production?'undefined':'object')
  if(!production){
    const before=await p.evaluate(game=>game==='divina'?[lab.game.p.x,lab.game.p.z]:[lab.game.boat.x,lab.game.boat.z],game)
    await p.keyboard.down('KeyW');if(game==='divina')await p.keyboard.down('ShiftLeft')
    try{
      await p.waitForFunction(({game,before})=>{
        const a=game==='divina'?lab.game.p:lab.game.boat
        return Math.hypot(a.x-before[0],a.z-before[1])>.15
      },{game,before})
    }finally{await p.keyboard.up('KeyW');if(game==='divina')await p.keyboard.up('ShiftLeft')}
    const receipt=await p.evaluate(game=>{
      window.hudFreeze=true
      const $=id=>document.getElementById(id),g=lab.game,a=game==='divina'?g.p:g.boat
      const authority=()=>JSON.stringify([a.x,a.y,a.z,a.hp,a.energy,a.mana,a.speed,g.time,g.integrity,g.people,g.target?.id])
      const original=authority()
      const read=()=>game==='divina'?[
        $('place').textContent,$('task').textContent,$('poisoned').hidden,$('cross').classList.contains('hit'),
        $('cross').classList.contains('precision'),...['hp','mp','ep'].map(id=>$(id).firstElementChild.style.width)
      ]:[
        ...['mission','count','clock','speed','destination','range','radio'].map(id=>$(id).textContent),
        $('life').style.width,$('radio').hidden,$('prompt').hidden
      ]
      lab.hudBindingProbe()
      const repeated=lab.hudBindingProbe(),candidate=read()
      window.hudReceipt={candidate,repeated,original,authority,read}
      return {candidate,repeated,authoritySame:authority()===original,position:[a.x,a.z]}
    },game)
    assert.equal(receipt.repeated.writes,0)
    assert.equal(receipt.repeated.unchanged,game==='divina'?8:10)
    assert.ok(receipt.authoritySame)
    const candidate=await p.screenshot({path:join(out,game+'-candidate.png'),animations:'disabled'})
    // Legacy oracle performs exactly the old field writes on the SAME
    // actual simulation snapshot, without another tick or frame.
    const oracle=await p.evaluate(game=>{
      const $=id=>document.getElementById(id),g=lab.game
      const label=(el,text)=>{if(el.textContent!==text)el.textContent=text}
      const show=(id,on)=>{const el=$(id);if(el.hidden===!!on)el.hidden=!on}
      if(game==='divina'){
        const p=g.p
        label($('place'),'I'+'  ·  '+g.region.name);label($('task'),g.goal)
        show('poisoned',!!g.creaturePoison?.active(p,'poison'))
        $('cross').classList.toggle('hit',p.hit>0);$('cross').classList.toggle('precision',g.view.aim)
        for(const [id,value] of [['hp',p.hp/p.max],['mp',p.mana/100],['ep',p.energy/100]])$(id).firstElementChild.style.width=value*100+'%'
      }else{
        const b=g.boat,format=t=>String(Math.floor(t/60)).padStart(2,'0')+'∶'+String(Math.floor(t%60)).padStart(2,'0')
        $('mission').textContent=g.training?'TREINO':g.pending.length?'RESGATE':'DESEMBARQUE'
        $('count').textContent=g.people+' / 9 a bordo';$('clock').textContent=g.training?'Tempo livre':format(Math.ceil(240-g.time))
        $('life').style.width=g.integrity+'%';$('speed').textContent=b.speed.toFixed(1).replace('.',',')+' m/s'
        $('destination').textContent=g.target.name;$('range').textContent=Math.round(g.range)+' m'
        $('radio').hidden=g.time>g.until||(g.range<14&&!(g.time<g.weatherUntil));$('radio').textContent=g.message
        $('prompt').hidden=g.range>=19
      }
      return {legacy:hudReceipt.read(),authoritySame:hudReceipt.authority()===hudReceipt.original}
    },game)
    assert.deepEqual(oracle.legacy,receipt.candidate);assert.ok(oracle.authoritySame)
    const legacy=await p.screenshot({path:join(out,game+'-legacy-oracle.png'),animations:'disabled'})
    // An unchanged native raster is stronger than equal DOM properties.
    assert.ok(candidate.equals(legacy),'same-state HUD screenshot changed: '+game)
    results.push({game,production,receipt,legacySame:true,identicalRaster:true})
  }else{
    await p.keyboard.down('KeyW');try{await p.waitForTimeout(1200)}finally{await p.keyboard.up('KeyW')}
    await p.screenshot({path:join(out,game+'-production.png'),animations:'disabled'})
    results.push({game,production,lab:false,offline:true})
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('Native HUD',game,production?'production':'same-state A/B','PASS')
  writeFileSync(join(out,'report.json'),JSON.stringify(results,null,2))
  }catch(error){console.error('HUD entry failure',game,production,errors,await p.evaluate(()=>({ready:document.readyState,lab:typeof window.lab,primary:document.querySelector('#primary')?.textContent,intro:document.querySelector('#intro')?.textContent})).catch(()=>null));throw error}
  finally{await browser.close()}
}
