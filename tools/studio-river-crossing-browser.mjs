import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blank} from '../studio/world.js'
import {environmentDefaults} from '../studio/environment.js'
import {defaultRiverCrossing} from '../engine/src/river-crossing.js'
import {terrainProfileField} from '../studio/terrain-profile.js'
const production=process.env.STUDIO_RIVER_RELEASE==='1',target=production?'dist/studio.html':'dist/test-workspace.html'
const profile=JSON.parse(await readFile('tests/fixtures/selva-terrain-profile-v1.json','utf8'))
const out=process.env.STUDIO_RIVER_OUTPUT?resolve(process.env.STUDIO_RIVER_OUTPUT):await mkdtemp(resolve(tmpdir(),'travessia-river-browser-'));await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const errors=[],network=[]
async function page(file=target){const p=await browser.newPage({offline:true,viewport:{width:1200,height:820},acceptDownloads:true});p.setDefaultTimeout(180000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,600))});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});return p}
const motion=async p=>p.locator('#lab-player-motion').evaluate(o=>Object.fromEntries(Object.entries(o.dataset).map(([k,v])=>[k,['mode','grounded'].includes(k)?v:Number(v)])))
const river=async p=>p.locator('#lab-river-crossing-runtime').evaluate(o=>({...o.dataset}))
const load=async(p,doc)=>{await p.locator('#lab-file').setInputFiles({name:'river.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
const save=async(p,file)=>{const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);if(file)await d.saveAs(file);return JSON.parse(await readFile(await d.path(),'utf8'))}
const comparable=d=>{const{models={},entities,...rest}=d;return {...rest,entities:entities.map(e=>e.kind==='glb'?{...e,asset:models[e.asset]}:e)}}
async function play(p,x,z){await p.click('#lab-play');await p.locator('#lab-player-position').waitFor({state:'visible'});await p.waitForFunction(({x,z})=>{const p=document.querySelector('#lab-player-motion').dataset;return Math.abs(Number(p.x)-x)<.1&&Math.abs(Number(p.z)-z)<.1},{x,z});await p.locator('#lab-canvas').focus();return motion(p)}
async function hold(p,key,condition,arg){await p.keyboard.down(key);try{await p.waitForFunction(condition,arg)}finally{await p.keyboard.up(key)}}
const zBelow=(z)=>Number(document.querySelector('#lab-player-motion').dataset.z)<z
const xBelow=(x)=>Number(document.querySelector('#lab-player-motion').dataset.x)<x
async function tickAfter(p,n){const t=(await motion(p)).tick;await p.waitForFunction(t=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=t,t+n)}
async function escape(p){await p.keyboard.press('Escape');if(await p.locator('#ws').count())await p.waitForSelector('#ws:not([data-play])');else await p.getByText('Modo de edição.').waitFor()}
async function screenshot(p,name){if(process.env.STUDIO_RIVER_OUTPUT)await p.screenshot({path:resolve(out,name+'.png')})}
async function publish(p,name){const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const file=resolve(out,name+'.html');await d.saveAs(file);return file}
const fixture={...blank(),environment:{...environmentDefaults,mode:'outdoor',weather:'clear',hour:11,hdr:false},terrainProfile:profile,playerSpawn:{version:1,x:0,z:24.5,yaw:0},entities:[{id:1,kind:'block',x:0,z:5.5,y:0,yaw:0,scale:.8,solid:true}]}
try{
 const p=await page();await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world');await p.locator('#lab-save').waitFor();await load(p,fixture)
 await p.locator('#lab-river-crossing-mount summary').click();await p.fill('#lab-river-crossing-columns','128');await p.fill('#lab-river-crossing-rows','24');await p.click('#lab-river-crossing-apply');await p.waitForFunction(()=>document.querySelector('#lab-river-crossing-runtime').dataset.active==='true');const recipe={...defaultRiverCrossing,columns:128,rows:24};assert.deepEqual((await save(p)).riverCrossing,recipe)
 await p.fill('#lab-river-crossing-rows','0');await p.click('#lab-river-crossing-apply');assert.ok((await p.locator('#lab-river-crossing-error').inputValue().catch(()=>p.locator('#lab-river-crossing-error').innerText())).length>0);assert.deepEqual((await save(p)).riverCrossing,recipe)
 await p.locator('#lab-river-crossing-mount summary').click();await p.click('#lab-undo');await p.waitForFunction(()=>!document.querySelector('#lab-river-crossing-runtime').dataset.active);await p.click('#lab-redo');await p.waitForFunction(()=>document.querySelector('#lab-river-crossing-runtime').dataset.active==='true');const authored=await save(p);assert.deepEqual(authored.riverCrossing,recipe)
 await load(p,authored);assert.deepEqual(comparable(await save(p)),comparable(authored));await play(p,0,24.5);await hold(p,'KeyW',zBelow,17);const middle=await motion(p);assert.equal(middle.waterDepth,0);assert.equal(middle.grounded,'true');assert.ok(Math.abs(middle.feetHeight-middle.groundHeight)<.06);await p.waitForFunction(()=>document.querySelector('#lab-river-crossing-runtime').dataset.reflection==='1');const reflection=await river(p);assert.equal(reflection.depthVertices,String(129*25));await screenshot(p,'bridge-native');
 await hold(p,'KeyW',zBelow,7.9);const crossed=await motion(p);assert.ok(crossed.z<8);await p.keyboard.down('KeyW');try{await tickAfter(p,100)}finally{await p.keyboard.up('KeyW')}const wall=await motion(p);assert.ok(wall.z>6.15&&wall.z<6.7&&wall.speed<.3,JSON.stringify(wall));await escape(p);assert.deepEqual(comparable(await save(p)),comparable(authored));console.log('native center crossing and wall',JSON.stringify({middle,crossed,wall,reflection}))
 const stand={...fixture,entities:[],riverCrossing:recipe,playerSpawn:{version:1,x:0,z:16,yaw:0}}
 await load(p,stand);await play(p,0,16);await hold(p,'KeyD',()=>Number(document.querySelector('#lab-player-motion').dataset.waterDepth)>.18);const wet=await motion(p);await tickAfter(p,90);const drift=await motion(p);assert.ok(drift.x>wet.x+.025,JSON.stringify({wet,drift}));assert.ok(drift.waterDepth>.1);await screenshot(p,'river-native');await hold(p,'KeyA',xBelow,1.85);const stairs=await motion(p);assert.equal(stairs.waterDepth,0);assert.equal(stairs.grounded,'true');await escape(p);console.log('native river and side stair',JSON.stringify({wet,drift,stairs}))
 // Separate authored neutral seed and zero current, no gameplay dependencies.
 const altProfile={...profile,seed:771,water:{...profile.water,current:[0,0]}},af=terrainProfileField(altProfile),alt={...stand,terrainProfile:altProfile,playerSpawn:{version:1,x:0,z:af.crossing+8.5,yaw:0}};await load(p,alt);await play(p,0,af.crossing+8.5);await hold(p,'KeyW',zBelow,af.crossing-8.1);const alternate=await motion(p);assert.ok(alternate.z<af.crossing-8);assert.equal((await river(p)).current,'0,0');await escape(p)
 await load(p,blank());assert.equal((await save(p)).riverCrossing,undefined);assert.equal((await river(p)).active,undefined)
 // Actual user authored scene uses exact source coordinates, no duplicate GLB
 // bridge. The production export is made through ordinary UI, not a fixture.
 const source=process.env.STUDIO_RIVER_SCENE?JSON.parse(await readFile(process.env.STUDIO_RIVER_SCENE,'utf8')):authored
 await load(p,source);const saved=await save(p,resolve(out,'Selva-Escura-Studio-rio-verificado.json'));assert.deepEqual(comparable(saved).entities,comparable(source).entities);assert.deepEqual(saved.riverCrossing,source.riverCrossing);assert.deepEqual(saved.terrainProfile,source.terrainProfile);assert.deepEqual(saved.playerSpawn,source.playerSpawn)
 await play(p,source.playerSpawn.x,source.playerSpawn.z);await hold(p,'KeyW',zBelow,source.playerSpawn.z-1);const sceneWalk=await motion(p);await screenshot(p,'Selva-rio-entrada');await escape(p);assert.deepEqual(comparable(await save(p)),comparable(saved));const file=await publish(p,'Selva-Escura-rio-jogavel');await p.close()
 const q=await page(file);await q.locator('#lab-player-position').waitFor({state:'visible'});assert.deepEqual(comparable(await q.locator('#travessia-world').evaluate(n=>JSON.parse(n.textContent))),comparable(saved));await q.locator('#lab-canvas').focus();await hold(q,'KeyW',zBelow,source.playerSpawn.z-1);const offline=await motion(q);assert.ok(offline.z<source.playerSpawn.z-1);assert.equal((await river(q)).active,'true');await screenshot(q,'Selva-rio-offline');await q.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);const proof={target,middle,crossed,wall,reflection,wet,drift,stairs,alternate,sceneWalk,offline,entities:saved.entities.length,errors,network,file};await writeFile(resolve(out,'proof.json'),JSON.stringify(proof,null,2));console.log('Native Studio river crossing/save/reopen/Play/export PASS',JSON.stringify(proof))
}catch(error){console.error('River proof failure',error.stack);for(const context of browser.contexts())for(const p of context.pages()){try{console.error('status',await p.locator('#lab-status').innerText(),'motion',await motion(p),'river',await river(p));await screenshot(p,'failure')}catch{}}console.error({errors,network});throw error}finally{await browser.close();if(!process.env.STUDIO_RIVER_OUTPUT)await rm(out,{recursive:true,force:true})}
