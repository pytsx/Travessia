// Exercise real map strokes, the history inspector, undo/redo and publication.
// No Studio test port is required. Both editor and game run offline.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {blank,makeWorld} from '../world.js'
import {workspaceHtml} from './bundle.mjs'

const dir=process.env.GENESIS_PROOF??'dist/genesis'
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-accelerated-2d-canvas']})
const errors=[]
async function open(file,width=1280,height=800){
  const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width,height}})
  p.setDefaultTimeout(165000)
  p.on('pageerror',e=>{console.log('Error',e.message);errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,192))})
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await p.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'})
  return p
}
let p
const download=async id=>(await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]
const save=async()=>JSON.parse(await readFile(await (await download('#lab-save')).path(),'utf8'))
const snapshot=name=>p.screenshot({path:dir+'/'+name+'.png'})
const settled=()=>p.waitForFunction(()=>!document.querySelector('#eco-panel').hasAttribute('aria-busy'))
async function paint(kind,points,radius){
  await p.click('#eco-'+kind)
  if(radius)await p.locator('#eco-radius').evaluate((el,r)=>{el.value=r;el.dispatchEvent(new Event('input'))},radius)
  const box=await p.locator('#eco-map').boundingBox()
  for(const [i,[x,z]] of points.entries()){
    await p.mouse.move(box.x+(.5+x/64)*box.width,box.y+(.5+z/64)*box.height,{steps:i?6:1})
    if(!i)await p.mouse.down()
  }
  await p.mouse.up()
  await settled()
  console.log(kind,await p.locator('#eco-message').textContent())
}
try{
  p=await open('dist/studio.html')
  await p.waitForSelector('#ws:not([inert])')
  const initial={...blank(),relief:'hills',amplitude:1.85,
    playerSpawn:{version:1,x:-1.3,z:7,yaw:0},
    publicationProfile:{version:1,title:'Vale da Gênese',mode:'clean',showControls:true}}
  await p.setInputFiles('#lab-file',{name:'Vale.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(initial))})
  await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.')
  await p.click('#ws-ecology')
  await paint('forest',[[-20,14],[-17,-10],[-14,-18],[12,-21],[21,-16],[21,4]],13)
  await paint('river',[[-30,-4],[-13,-2],[0,-6],[8,-4],[20,6],[31,8]],3)
  await paint('meadow',[[-4,13],[12,10],[17,2]],10)
  await paint('marsh',[[9,-5],[15,-1]],5)
  await paint('stone',[[-8,8],[-4,5],[-4,0]],3.5)
  await paint('raise',[[-20,-20],[-7,-22]],9)
  await paint('reserve',[[13,18]],4)
  await paint('mark',[[5,2]])
  await p.locator('#eco-biome').evaluate(e=>{e.value='humid';e.dispatchEvent(new Event('change'))})
  await settled()
  const before=await save()
  assert.equal(before.ecology.strokes.length,7)
  assert.equal(before.entities.length,1)
  await p.click('#eco-genesis')
  await p.waitForSelector('#gn-apply:enabled',{timeout:25000})
  const bounds=await p.locator('#gn-landscape').boundingBox(),side=await p.locator('.gn-tools').boundingBox()
  assert(bounds.x+bounds.width<=side.x+1)
  console.log('Chronology',await p.locator('#gn-result').textContent())
  await p.fill('#gn-age','100000')
  await p.locator('#gn-age').press('Tab')
  assert.equal(await p.locator('#gn-frame').getAttribute('max'),'16')
  await p.fill('#gn-age','240');await p.locator('#gn-age').press('Tab')
  assert.equal(await p.locator('#gn-frame').getAttribute('max'),'15')
  await p.click('#gn-map')
  await p.selectOption('#gn-layer','moisture')
  await snapshot('moisture')
  await p.click('#gn-perspective')
  await p.click('#gn-play');await p.click('#gn-play')
  assert.equal(await p.locator('#gn-play').textContent(),'Reproduzir')
  await p.locator('#gn-frame').press('Home')
  assert.equal(await p.locator('#gn-phase').textContent(),'Rocha exposta')
  await snapshot('rocks')
  await p.locator('#gn-frame').press('End')
  assert.equal(await p.locator('#gn-phase').textContent(),'Cobertura atual')
  await snapshot('panorama')
  await p.click('#gn-apply')
  await p.waitForSelector('#lab-genesis',{state:'detached'})
  const doc=await save()
  assert.equal(doc.ecology.genesis.age,240)
  assert.deepEqual(doc.entities,before.entities)
  const {field}=makeWorld(doc)
  const trees=field.ecology.points.filter(o=>o.layer===0).length
  assert(trees>0&&field.ecology.river.courses.length===1)
  console.log('Applied',trees,field.ecology.points.length)
  await writeFile(dir+'/Vale.json',JSON.stringify(doc,null,2))
  await p.click('#lab-undo')
  assert.deepEqual(await save(),before)
  await p.click('#lab-redo')
  assert.deepEqual(await save(),doc)
  console.log('History OK')
  await snapshot('formed')
  const game=await download('#lab-publish')
  await game.saveAs(dir+'/Vale.html')
  const data=gzipSync(Buffer.from(JSON.stringify(doc))).toString('base64')
  const html=await workspaceHtml(await readFile('dist/studio.html','utf8'),[{name:'Vale da Gênese',data}])
  await writeFile(dir+'/Studio.html',html)
  await p.close()
  p=await open(dir+'/Vale.html',960,600)
  const waitGame=()=>p.waitForFunction(()=>document.getElementById('lab-player-motion')?.dataset.carried!==undefined)
  await waitGame()
  assert.deepEqual(await p.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent)),doc)
  assert.equal(await p.locator('#eco-genesis,#ws').count(),0)
  await snapshot('published')
  const motion=()=>p.locator('#lab-player-motion').evaluate(n=>({...n.dataset}))
  console.log('Published',await motion())
  const {x,z}=await motion()
  assert(field.ecology.interact({x:Number(x),z:Number(z)},'take'))
  await p.keyboard.press('h')
  await p.waitForFunction(()=>document.getElementById('lab-player-motion').dataset.carried==='1')
  await p.reload();await waitGame()
  assert.equal((await motion()).carried,'1')
  console.log('Rock retained')
  await p.close()
  p=await open(dir+'/Studio.html')
  await p.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.')
  assert.deepEqual(await save(),doc)
  const canvases=()=>p.locator('#lab-panel canvas').evaluateAll(nodes=>nodes.map(n=>n.id).sort())
  assert.deepEqual(await canvases(),['lab-canvas'])
  await p.click('#ws-ecology')
  assert.deepEqual(await canvases(),['eco-map','lab-canvas'])
  await p.click('#eco-genesis')
  await p.waitForSelector('#gn-apply:enabled')
  await snapshot('packaged')
  await p.click('#gn-cancel')
  await p.waitForSelector('#lab-genesis',{state:'detached'})
  await p.click('#eco-view')
  assert.deepEqual(await canvases(),['lab-canvas'])
  await p.click('#eco-plan')
  assert.deepEqual(await canvases(),['eco-map','lab-canvas'])
  assert.deepEqual(errors,[])
  console.log('Packaged Studio OK')
}catch(e){
  console.log(errors,await p?.locator('#gn-status,#lab-status,#eco-message').allTextContents().catch(()=>[]))
  await snapshot('issue').catch(()=>{})
  throw e
}finally{await browser.close()}
