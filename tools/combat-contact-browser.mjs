import {studioPane,studioDrawer,studioControl,studioInsert} from './studio-workspace-test.mjs'
// Focused actual offline browser proof, also exercised within the canonical
// sword and Studio browser suites. Build test entries and Studio first.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {checkSwordContact} from '../games/divina-comedia/tests/sword-contact-browser.mjs'
import {installNativeSilentSink} from '../games/divina-comedia/tests/native-audio-browser.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],external=[]
async function offlinePage(viewport){
  const p=await browser.newPage({viewport,offline:true});p.setDefaultTimeout(120000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
  return p
}
try{
  if(!process.argv.includes('--studio-only')){
    const p=await offlinePage({width:860,height:520})
    await installNativeSilentSink(p)
    await p.goto(pathToFileURL('dist/test-index.html').href+(process.argv.includes('--articulated')?'?articulated=1':''))
    await p.waitForFunction(()=>window.lab)
    await p.evaluate(()=>{lab.settings.quality=0;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.evaluate(data=>{void lab.begin(data)},{...fresh('Contato nativo',true),chapter:6,seeds:{6:234896}})
    await p.waitForFunction(()=>lab.game?.i===6&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
    await checkSwordContact(p)
    assert.equal(await p.evaluate(()=>{const gl=lab.view.gl.getContext();return gl.getError()===0&&!gl.isContextLost()}),true)
    await p.close()
    console.log('Divina native: contact envelope accepted, actual particles, 1P/3P and wall rejection PASS')
  }
  if(!process.argv.includes('--divina-only')){
    const p=await offlinePage({width:1280,height:800})
    await p.goto(pathToFileURL('dist/test-workspace.html').href)
    await p.waitForSelector('#ws:not([inert])')
    await studioInsert(p,'ball')
    assert.match(await p.locator('#lab-selection option:checked').textContent(),/Esfera/)
    const save=async()=>{
      const [download]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')])
      const data=JSON.parse(await readFile(await download.path(),'utf8'));await download.delete()
      return data
    }
    const authored=await save()
    await studioControl(p,'#lab-fire','world');await p.click('#lab-fire')
    await p.waitForFunction(()=>document.querySelector('#lab-metrics').textContent.includes('impacto em Esfera física'))
    const result=await p.locator('#lab-metrics').textContent()
    assert.match(result,/0 em voo · 1\/1 impactos/)
    await studioControl(p,'#lab-run','world');await p.click('#lab-run')
    assert.deepEqual((await save()).entities,authored.entities)
    await p.click('#lab-reset')
    assert.match(await p.locator('#lab-metrics').textContent(),/0 em voo · 0\/0 impactos/)
    await p.close()
    console.log('Studio native: actual projectile contact in dynamic sphere, one impact, authored document unchanged, reset PASS',result)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
}finally{await browser.close()}
