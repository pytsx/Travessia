// Actual uninstrumented production Studio and exported offline scene. Same
// native E interaction and read-only accepted contact/body-position HUD.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {blank} from '../studio/world.js'
const out=resolve(process.env.STUDIO_RIGID_OUTPUT??'dist/studio-rigid-properties-proof');await mkdir(out,{recursive:true})
const root=await mkdtemp(join(tmpdir(),'studio-rigid-properties-'))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[],results=[]
async function open(path){const p=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1280,height:860}});p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(path)).href);return p}
async function load(p,doc){await p.setInputFiles('#lab-file',{name:'rigid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function download(p,id){return (await Promise.all([p.waitForEvent('download'),p.click(id)]))[0]}
const save=async p=>JSON.parse(await readFile(await (await download(p,'#lab-save')).path(),'utf8'))
const select=async(p,id)=>{await p.click('[data-entity="'+id+'"]');await p.click('#ws-inspector')}
async function value(p,key,n){const input=p.locator('#lab-rigid-'+key);await input.fill(String(n));await input.press('Tab')}
const hint=p=>p.locator('#lab-player-interaction').evaluate(n=>({...n.dataset}))
const tick=p=>p.locator('#lab-player-motion').evaluate(n=>Number(n.dataset.tick))
async function push(p,name,{standalone=false}={}){
 if(!standalone)await p.click('#lab-play')
 await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
 await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='1')
 const start=await tick(p);await p.locator('#lab-canvas').focus();await p.keyboard.down('KeyE')
 try{await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.committed)===1)}finally{await p.keyboard.up('KeyE')}
 await p.waitForFunction(n=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=n,start+90,{polling:100})
 const result=await hint(p);assert.equal(result.committed,'1');assert.equal(result.lastTarget,'1');assert.ok(Number(result.z)<5.4,JSON.stringify(result));results.push({name,start,end:await tick(p),result})
 await p.locator('#lab-canvas').screenshot({path:join(out,name+'.png')})
 if(!standalone){await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])')}
 return Number(result.z)
}
try{
 console.log('author: open');const p=await open(process.env.STUDIO_RIGID_TARGET??'dist/studio.html');await p.waitForSelector('#ws:not([inert])')
 const source={...blank(),models:{},entities:[{id:1,kind:'block',x:0,y:0,z:5.4,scale:1,yaw:0,solid:true,dynamic:true}]};await load(p,source);await select(p,1)
 console.log('author: panel');await p.getByText('Propriedades físicas',{exact:true}).click();assert.equal(await p.inputValue('#lab-rigid-mass'),'');assert.deepEqual(await save(p),source)
 await value(p,'mass',1);await value(p,'friction',0);await value(p,'restitution',.15)
 const light=await save(p);assert.deepEqual(light.entities[0].rigidProperties,{version:1,mass:1,friction:0,restitution:.15})
 await value(p,'mass',101);assert.match(await p.textContent('#lab-rigid-properties-error'),/Massa/);assert.deepEqual(await save(p),light)
 await p.click('#lab-dynamic');await p.waitForSelector('#lab-status[data-error]');assert.equal(await p.isChecked('#lab-dynamic'),true);assert.deepEqual(await save(p),light)
 await p.locator('#lab-rigid-properties-reset').click();assert.deepEqual(await save(p),source);await p.click('#lab-undo');assert.deepEqual(await save(p),light)
 console.log('play: light');const a=await push(p,'light');assert.deepEqual(await save(p),light)
 await select(p,1);if(!await p.locator('#lab-rigid-mass').isVisible())await p.getByText('Propriedades físicas',{exact:true}).click();await value(p,'mass',4)
 console.log('play: heavy');const heavy=await save(p);const b=await push(p,'heavy');assert.ok(b>a+.15,JSON.stringify({a,b}));assert.deepEqual(await save(p),heavy)
 await load(p,heavy);assert.deepEqual(await save(p),heavy)
 const html=join(root,'rigid-offline.html');await (await download(p,'#lab-publish')).saveAs(html);await p.close()
 console.log('offline: reopen');const q=await open(html);const doc=await q.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent));assert.deepEqual(doc,heavy)
 const c=await push(q,'heavy-offline',{standalone:true});assert.ok(Math.abs(c-b)<.2,JSON.stringify({b,c}));await q.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);console.log('Actual authored native mass, exact offline roundtrip',JSON.stringify(results))
}finally{await writeFile(join(out,'report.json'),JSON.stringify({results,errors,network},null,2));await browser.close();await rm(root,{recursive:true,force:true})}
