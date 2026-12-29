import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {blank} from '../studio/world.js'
import {terrainProfilePreset} from '../studio/terrain-profile-panel.js'
const target=process.env.STUDIO_TERRAIN_RELEASE==='1'?'dist/studio.html':'dist/test-workspace.html'
const profile=JSON.parse(await readFile('tests/fixtures/selva-terrain-profile-v1.json','utf8'))
const scene=process.env.STUDIO_TERRAIN_SCENE?JSON.parse(await readFile(process.env.STUDIO_TERRAIN_SCENE,'utf8')):{...blank(),terrainProfile:profile,playerSpawn:{version:1,x:0,z:43,yaw:0},entities:[{id:1,kind:'block',x:0,z:59,y:0,yaw:0,scale:1,solid:false}]}
const dir=await mkdtemp(resolve(tmpdir(),'travessia-terrain-browser-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function page(file){const p=await browser.newPage({offline:true,viewport:{width:1200,height:820},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p}
const load=async(p,doc)=>{await p.locator('#lab-file').setInputFiles({name:'terrain.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const save=async p=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
async function walk(p,start){
 await p.click('#lab-play');await p.locator('#lab-player-position').waitFor({state:'visible'})
 await p.waitForFunction(z=>Math.abs(Number(document.querySelector('#lab-player-motion').dataset.z)-z)<.05,start)
 const first=await p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}))
 await p.locator('#lab-canvas').focus()
 await p.keyboard.down('KeyW');try{await p.waitForFunction(z=>Number(document.querySelector('#lab-player-motion').dataset.z)<z-1,start)}finally{await p.keyboard.up('KeyW')}
 const after=await p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}))
 await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')
 return {first,after}
}
try{
 const p=await page(target);await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world');await p.locator('#lab-save').waitFor()
 await load(p,scene);await p.locator('#lab-terrain-profile > summary').click();await p.fill('#lab-terrain-profile-sample-x','0');await p.fill('#lab-terrain-profile-sample-z','16');await p.click('#lab-terrain-profile-diagnose');const sample=await p.locator('#lab-terrain-profile-sample').evaluate(o=>({...o.dataset}));assert.equal(sample.width,'144');assert.ok(Number(sample.bed)<0&&Number(sample.walk)>1);await p.locator('#lab-terrain-profile > summary').click();assert.equal(await p.locator('#lab-world-size').isDisabled(),true)
 const saved=await save(p);assert.deepEqual(saved.terrainProfile,profile);assert.deepEqual(saved.playerSpawn,scene.playerSpawn);assert.equal(saved.entities.length,scene.entities.length)
 const first=await walk(p,43)
 await p.screenshot({path:resolve(dir,'selva.png')})
 const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const html=resolve(dir,'selva.html');await d.saveAs(html);await p.close()
 const reopened=await page(html);await reopened.locator('#lab-player-position').waitFor({state:'visible'});await reopened.waitForFunction(()=>Math.abs(Number(document.querySelector('#lab-player-motion').dataset.z)-43)<.05)
 await reopened.locator('#lab-canvas').focus();await reopened.keyboard.down('KeyW');try{await reopened.waitForFunction(()=>Number(document.querySelector('#lab-player-motion').dataset.z)<42)}finally{await reopened.keyboard.up('KeyW')}
 const exported=await reopened.locator('#lab-player-motion').evaluate(o=>({...o.dataset}));await reopened.close()
 const q=await page(target);await q.waitForSelector('#ws:not([inert])');await studioPane(q,'world');await q.locator('#lab-save').waitFor();const alt={...blank(),terrainProfile:terrainProfilePreset('hills'),playerSpawn:{version:1,x:0,z:7,yaw:0}}
 await q.locator('#lab-terrain-profile > summary').click();await studioControl(q,'#lab-terrain-profile-json','world');await q.fill('#lab-terrain-profile-json',JSON.stringify(alt.terrainProfile));await q.click('#lab-terrain-profile-read-json');assert.equal((await save(q)).terrainProfile,undefined);await q.click('#lab-terrain-profile-apply');await q.locator('#lab-terrain-profile > summary').click();await q.locator('#lab-player-spawn-mount summary').click();await q.fill('#lab-spawn-x','0');await q.fill('#lab-spawn-z','7');await q.fill('#lab-spawn-yaw','0');await q.click('#lab-spawn-apply');assert.deepEqual((await save(q)).playerSpawn,alt.playerSpawn);assert.deepEqual((await save(q)).terrainProfile,alt.terrainProfile);const alternate=await walk(q,7);await load(q,blank());assert.equal((await save(q)).terrainProfile,undefined);assert.equal((await save(q)).playerSpawn,undefined);assert.equal(await q.locator('#lab-world-size').isEnabled(),true);await q.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('Native authored terrain/save/reopen/export PASS',JSON.stringify({entities:scene.entities.length,first,exported,alternate,errors,network,target,dir}))
 if(process.env.STUDIO_TERRAIN_PROOF)await writeFile(process.env.STUDIO_TERRAIN_PROOF,JSON.stringify({entities:scene.entities.length,first,exported,alternate,errors,network,target,dir},null,2))
}finally{await browser.close();if(!process.env.STUDIO_TERRAIN_PROOF)await rm(dir,{recursive:true,force:true})}
