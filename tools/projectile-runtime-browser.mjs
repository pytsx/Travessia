import {studioPane,studioDrawer,studioControl,studioInsert} from './studio-workspace-test.mjs'
// Native offline check of real Divina input, accepted projectile identity and
// the actual Studio projectile UI. Optional baseline checks gameplay outcomes
// on the pre-runtime build without requiring the new event observation port.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import { checkProjectileRuntime } from '../games/divina-comedia/tests/projectile-runtime-browser.mjs'
import { installNativeSilentSink } from '../games/divina-comedia/tests/native-audio-browser.mjs'
const baseline=process.argv.includes('--baseline')
const build=process.env.PROJECTILE_BUILD??'dist'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const report={},errors=[],external=[]
async function page(size){
  const p=await browser.newPage({viewport:size,offline:true});p.setDefaultTimeout(120000)
  p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,350))})
  p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())})
  return p
}
try{
  if(!process.argv.includes('--studio-only')){
    const p=await page({width:860,height:520});await installNativeSilentSink(p)
    await p.goto(pathToFileURL(build+'/test-index.html').href)
    await p.waitForFunction(()=>window.lab)
    await p.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
    await p.getByRole('button',{name:'Modo livre',exact:true}).click()
    await p.evaluate(data=>{void lab.begin(data)},{...fresh('Projétil nativo',true),chapter:6,seeds:{6:234896}})
    await p.waitForFunction(()=>lab.game?.i===6&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
    Object.assign(report,await checkProjectileRuntime(p,{baseline}))
    assert.equal(await p.evaluate(()=>{const gl=lab.view.gl.getContext();return gl.getError()===0&&!gl.isContextLost()}),true)
    await p.close()
  }
  if(!process.argv.includes('--divina-only')){
    const p=await page({width:1280,height:800})
    await p.goto(pathToFileURL(build+'/test-workspace.html').href)
    await p.waitForSelector('#ws:not([inert])')
    await studioInsert(p,'ball')
    assert.match(await p.locator('#lab-selection option:checked').textContent(),/Esfera/)
    await studioControl(p,'#lab-fire','world');await p.click('#lab-fire')
    await p.waitForFunction(()=>document.querySelector('#lab-metrics').textContent.includes('impacto em Esfera física'))
    const result=await p.locator('#lab-metrics').textContent()
    assert.match(result,/0 em voo · 1\/1 impactos/)
    await studioControl(p,'#lab-run','world');await p.click('#lab-run');await p.click('#lab-reset')
    assert.match(await p.locator('#lab-metrics').textContent(),/0 em voo · 0\/0 impactos/)
    report.studio=result;await p.close()
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[])
  console.log('Native projectile runtime PASS',JSON.stringify(report))
}finally{await browser.close()}
