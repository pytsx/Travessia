import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
// Real authored terrain and trusted input in the default Studio workspace
// and independently exported offline Play runtime; no injected body/normal.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {blank} from '../studio/world.js'

const release=process.env.STUDIO_SLOPE_RELEASE==='1'
const source=resolve(release?'dist/studio.html':'dist/test-workspace.html')
const dir=await mkdtemp(join(tmpdir(),'studio-slope-'))
const errors=[],network=[]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
async function open(file){
  const p=await browser.newPage({offline:true,viewport:{width:1366,height:768},acceptDownloads:true})
  p.setDefaultTimeout(120000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())})
  p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await p.goto(pathToFileURL(file).href);return p
}
const doc={...blank(),relief:'hills',seed:42,amplitude:8,playerSpawn:{version:1,x:-20,z:-15,yaw:0},models:{}}
const save=async p=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const reticle=async p=>p.locator('.studio-crosshair').evaluate(n=>({left:n.style.left,top:n.style.top}))
const shifted=()=>{const n=document.querySelector('.studio-crosshair');return !!n.style.left&&Math.hypot(parseFloat(n.style.left)-50,parseFloat(n.style.top)-50)>1}
const centered=()=>{const n=document.querySelector('.studio-crosshair');return !n.style.left&&!n.style.top}
const motion=p=>p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
const pose=p=>p.locator('#lab-canvas').evaluate(n=>n.dataset.playCamera?JSON.parse(n.dataset.playCamera):null)
async function verifyPlay(p,auto=false){
  const embedded=auto?await publishedSnapshot(p,doc):null
  if(!auto)await p.click('#lab-play')
  await p.locator('#lab-player-motion').waitFor({state:'visible'})
  await p.waitForFunction(shifted)
  const standing=await reticle(p),start=await motion(p),cam=await pose(p)
  assert.ok(Math.abs(Number(start.x)+20)<.1&&Math.abs(Number(start.z)+15)<.1)
  assert.equal(start.grounded,'true')
  if(!release){
    assert.ok(cam.support&&Math.hypot(cam.slope.pitch,cam.slope.roll)>.02)
    assert.ok(cam.reticle&&cam.aim.length===3)
    assert.equal(cam.third,false)
  }else assert.equal(cam,null)
  await p.locator('#lab-canvas').focus()
  // Compare POV and reduced-motion at the same known native support. Walking
  // can legitimately leave this slope and reach a flatter patch.
  await p.keyboard.press('KeyV');await p.waitForFunction(centered)
  if(!release){const third=await pose(p);assert.equal(third.third,true);assert.deepEqual(third.slope,{pitch:0,roll:0})}
  await p.keyboard.press('KeyV');await p.waitForFunction(shifted)
  await p.emulateMedia({reducedMotion:'reduce'});await p.waitForFunction(centered)
  if(!release)assert.deepEqual((await pose(p)).slope,{pitch:0,roll:0})
  await p.emulateMedia({reducedMotion:'no-preference'});await p.waitForFunction(shifted)
  console.log('Same support POV/motion PASS',auto?'offline':'Studio',standing)
  await p.locator('#lab-canvas').focus()
  console.log('before trusted walk',auto?'offline':'Studio',await motion(p),await p.evaluate(()=>document.activeElement.id))
  await p.keyboard.down('KeyW')
  try{await p.waitForFunction(z=>Number(document.querySelector('#lab-player-motion').dataset.z)<z-1,Number(start.z))}
  finally{await p.keyboard.up('KeyW')}
  const walked=await motion(p)
  console.log('trusted walk PASS',auto?'offline':'Studio',walked)
  assert.ok(Number(walked.z)<-16)
  await leaveStudioOrPublished(p)
  assert.deepEqual(await reticle(p),{left:'',top:''})
  if(auto)await publishedSnapshot(p,doc,embedded);else assert.deepEqual(await save(p),doc)
  console.log('exit/save PASS',auto?'offline':'Studio')
  return {standing,start,walked,cam}
}
try{
  const p=await open(source);await p.waitForSelector('#ws')
  await p.setInputFiles('#lab-file',{name:'inclinado.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))})
  await p.getByText('Mundo carregado.',{exact:true}).waitFor()
  assert.deepEqual(await save(p),doc)
  const editor=await verifyPlay(p)
  const [d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')])
  const file=join(dir,'inclinado.html');await d.saveAs(file);await p.close()
  const q=await open(file)
  assert.equal(await q.locator('#ws').count(),0)
  const offline=await verifyPlay(q,true);await q.close()
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('Actual Studio slope and standalone offline PASS',JSON.stringify({editor,offline,errors,network}))
}finally{await browser.close();await rm(dir,{recursive:true,force:true})}
