// Native authored GLB + procedural territory + atomic invalid import. The CPU
// oracle reads the real downloaded JSON and actual admitted collider bytes;
// browser assertions compare the live map count, project and published runtime.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {blank,validate,makeWorld,simulate} from '../world.js'
import {loadGLB} from '../glb.js'
import {environmentDefaults} from '../environment.js'
import {document,makeGLB} from '../../tests/fixtures/studio-glb.mjs'
import {publishedSnapshot} from '../../tools/studio-published-test.mjs'
const out=resolve(process.env.ECO_GLB_OUT??'dist/ecology-glb-protection');await mkdir(out,{recursive:true})
const box={shape:'box',height:1.2,halfX:4,halfZ:2.5}
const bytes=(generator='ecology-test-one')=>{const d=document();d.asset.generator=generator;d.asset.extras={travessia:{collider:box}};return Buffer.from(makeGLB(d))}
const raw=bytes(),source={...blank(),environment:{...environmentDefaults,mode:'outdoor',surface:'procedural'},entities:[{id:1,kind:'glb',asset:'glb-1',x:0,y:0,z:0,scale:2,yaw:0,solid:true}],models:{'glb-1':raw.toString('base64')}}
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output'],timeout:180000})
const ctx=await browser.newContext({offline:true,viewport:{width:1440,height:900},acceptDownloads:true});let p,stage='setup';const errors=[],requests=[],receipt={}
const click=id=>p.locator('#'+id).click();const shot=name=>p.screenshot({path:join(out,name+'.png')})
async function open(file){p=await ctx.newPage();p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href)}
const settled=()=>p.waitForFunction(()=>!document.getElementById('eco-panel').hasAttribute('aria-busy'))
const save=async()=>{const [d]=await Promise.all([p.waitForEvent('download'),click('lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const load=async(data,ok=true)=>{await p.setInputFiles('#lab-file',{name:'ecologia.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),ok?null:'');return (await p.locator('#lab-status').textContent())}
const go=async(points)=>{const b=await p.locator('#eco-map').boundingBox();for (const [i,[x,z]] of points.entries()){await p.mouse.move(b.x+(.5+x/64)*b.width,b.y+(.5+z/64)*b.height,{steps:i?8:1});if(!i)await p.mouse.down()}await p.mouse.up();await settled()}
const paint=async(kind,points)=>{await click('eco-'+kind);await go(points)}
const oracle=async(data)=>{const registry=new Map();for(const [id,base64] of Object.entries(data.models)){const b=Buffer.from(base64,'base64');registry.set(id,{model:await loadGLB(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),bytes:b})}const {models,...doc}=data,terrain=makeWorld(validate(doc,registry),null,null,{assets:registry});const physics=simulate(doc,terrain,registry);try{const c=physics.colliders().find(e=>e.id===1),inside=o=>o.layer<=1&&Math.abs(o.x-c.x)<c.halfX&&Math.abs(o.z-c.z)<c.halfZ;const fallback=makeWorld(doc);const old=fallback.field.ecology.points.filter(inside).length,after=terrain.field.ecology.points.filter(inside).length;assert.ok(old>0);assert.equal(after,0);assert.equal(terrain.field.height(3,0),0);assert.equal(c.halfX,8);assert.equal(c.halfZ,5);return {old,after,points:terrain.field.ecology.points.length,identity:terrain.field.ecology.checkpoint().identity,collider:[c.halfX,c.halfZ]}}finally{physics.dispose()}}
try{
 await open(process.env.STUDIO_HTML??'dist/studio.html');await p.waitForSelector('#ws:not([inert])');await click('ws-panels');await load(source);await click('ws-ecology')
 stage='paint-and-manual';await paint('forest',[[-14,0],[14,0]]);await paint('stone',[[-14,-4],[14,-4]]);await paint('reserve',[[12,-10]]);await click('eco-mark');await go([[13,8]])
 const before=await save();assert.equal(before.entities.length,2);assert.equal(before.entities[1].asset,'forest_oak_spreading');assert.equal(before.entities[1].id,2);assert.deepEqual(before.models,source.models);assert.equal(before.ecology.strokes.length,3)
 const count=await p.locator('#eco-summary').getAttribute('data-points');receipt.paint=await oracle(before);assert.equal(+count,receipt.paint.points);await shot('01-painted-catalogue')
 await click('eco-advance');await settled();await p.waitForFunction(()=>document.querySelector('#eco-summary').textContent.includes('Dia 15'));const rain=await save();assert.deepEqual(rain.entities,before.entities);assert.deepEqual(rain.models,before.models)
 await click('lab-undo');assert.deepEqual(await save(),before);await click('lab-redo');assert.deepEqual(await save(),rain)
 stage='river-rejected';await click('eco-river');await p.locator('#eco-radius').press('Home');await go([[-29,-4],[0,-4],[22,-4]]);const feedback=await p.locator('#eco-message').textContent();assert.match(feedback,/proteção|reserva|margem/);assert.deepEqual(await save(),rain);receipt.river={feedback,unchanged:true};await shot('02-river-denied')
 stage='staged-import-rejected';await click('eco-close');const bad={...rain,entities:[rain.entities[0]],models:{'glb-1':bytes('ecology-test-two-staged').toString('base64')},ecology:{...rain.ecology,history:[],strokes:[{kind:'river',points:[[-29,-4],[0,-4],[22,-4]],radius:1,strength:1,softness:.4,erase:false}]}}
 // Without the admitted physical descriptor the old route accepts this.
 assert.ok(makeWorld(validate(bad)).field.ecology.river);const denied=await load(bad,false);assert.match(denied,/proteção|reserva|margem/);assert.deepEqual(await save(),rain);receipt.import={feedback:denied,unchanged:true,newBytes:true};await shot('03-import-denied')
 stage='reopen-and-play';await load(rain);assert.deepEqual(await save(),rain);await click('ws-ecology');const check=await oracle(rain);assert.equal(+(await p.locator('#eco-summary').getAttribute('data-points')),check.points);await click('eco-view');await shot('04-landscape');await click('lab-play');await p.waitForSelector('#ws[data-play]');await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.day==='15');await shot('05-play');await p.keyboard.press('Escape');await p.waitForSelector('#ws:not([data-play])');assert.deepEqual(await save(),rain)
 stage='export-play';const [html]=await Promise.all([p.waitForEvent('download'),click('lab-publish')]);const file=join(out,'jogo.html');await html.saveAs(file);await p.close();await open(file);const snapshot=await publishedSnapshot(p,rain);assert.equal(await p.locator('#ws').count(),0);await p.waitForFunction(()=>document.querySelector('#lab-player-motion')?.dataset.day==='15');await shot('06-published');receipt.export={document:snapshot.sha256,day:15,expectedPoints:check.points,identity:check.identity};assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);receipt.passed=true;console.log('PASS: native imported footprint, manual oak and reserve, climate/history, river/import refusal, Play/export')
}catch(e){receipt.passed=false;receipt.stage=stage;receipt.error=String(e);await shot('failure').catch(()=>{});throw e}finally{await writeFile(join(out,'receipt.json'),JSON.stringify({...receipt,errors,requests},null,2));await browser.close()}
