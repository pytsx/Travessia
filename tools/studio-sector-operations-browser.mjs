import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {studioPane,studioControl,studioDrawer,studioChoose} from './studio-workspace-test.mjs'
// Actual existing Studio authored operations + 256m physical residence.
// Production mode has no test hook, no coordinate injection or synthetic facts.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {blank} from '../studio/world.js'
const release=process.env.STUDIO_SECTOR_RELEASE==='1'||(process.env.STUDIO_SECTOR_RELEASE!=='0'&&!existsSync('dist/test-workspace.html')),out=resolve(process.env.STUDIO_SECTOR_OUTPUT||'dist/studio-sector-operations-proof-'+(release?'release':'test'));await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[],network=[];let currentPage,stage='startup',farProof=null
async function page(file){const p=await newNativeAudioPage(browser,{offline:true,viewport:{width:1280,height:860},acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(resolve(file)).href,{waitUntil:'domcontentloaded'});currentPage=p;return p}
const e=(id,x,z,extra={})=>({id,kind:'block',x,z,y:0,yaw:0,scale:1,solid:true,...extra})
const source={...blank(),worldSize:256,movementProfile:'action',entities:[e(1,0,.2,{dynamic:true}),e(2,2.4,4.8),e(3,2.4,6.1),e(4,100,0,{kind:'ball',y:1})]}
async function load(p,doc){await p.locator('#lab-file').setInputFiles({name:'sector-operations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});await p.getByText('Mundo carregado.',{exact:true}).waitFor()}
async function save(p){const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-save')]);return JSON.parse(await readFile(await d.path(),'utf8'))}
const pose=p=>p.locator('#lab-player-motion').evaluate(o=>({...o.dataset}))
const interaction=p=>p.locator('#lab-player-interaction').evaluate(o=>({...o.dataset,text:o.value}))
const progress=(p,n)=>p.waitForFunction(n=>document.querySelector('#ops-runtime')?.textContent.includes(n+' / 3'),n,{polling:100})
const ready=(p,id)=>p.waitForFunction(id=>document.querySelector('#lab-player-interaction').dataset.target===String(id),id)
const idle=p=>p.waitForFunction(()=>{const s=document.querySelector('#lab-player-motion').dataset;return s.mode==='idle'||Number(s.waterDepth)>.1&&Number(s.speed)<.25}) // physical basin current persists after input release
// Real input only. A repeat inside the default 250ms gesture window is
// a real dash, not a small placement nudge. Preserve the action profile.
const releases=new WeakMap()
async function directionDown(p,key){const elapsed=Date.now()-(releases.get(p)?.get(key)??0);if(elapsed<300)await p.waitForTimeout(300-elapsed);await p.keyboard.down(key)}
async function directionUp(p,key){await p.keyboard.up(key);if(!releases.has(p))releases.set(p,new Map());releases.get(p).set(key,Date.now())}
async function walk(p,key,axis,goal,greater=true){await directionDown(p,key);try{await p.waitForFunction(({axis,goal,greater})=>{const n=Number(document.querySelector('#lab-player-motion').dataset[axis]);return greater?n>=goal:n<=goal},{axis,goal,greater},{polling:50})}finally{await directionUp(p,key)}}
// Course corrections are bounded, based on the public live HUD, no teleport,
// synthetic facts, changes to current or retries of accepted E.
async function acquire(p,id,x,z){
 for(let i=0;i<24;i++){
  const s=await pose(p),dx=x-Number(s.x),dz=z-Number(s.z)
  if((await interaction(p)).target===String(id)&&Math.abs(dx)<.45&&Math.abs(dz)<.45)return
  const axis=Math.abs(dx)>=Math.abs(dz)?'x':'z',diff=axis==='x'?dx:dz,key=axis==='x'?(diff>0?'KeyD':'KeyA'):(diff>0?'KeyS':'KeyW')
  await directionDown(p,key);try{const t=Number((await pose(p)).tick);await p.waitForFunction(t=>Number(document.querySelector('#lab-player-motion').dataset.tick)>=t,t+Math.max(2,Math.min(8,Math.ceil(Math.abs(diff)*10))),{polling:50})}finally{await directionUp(p,key)}
  await idle(p)
 }
 const final=await pose(p),target=await interaction(p)
 if(target.target===String(id)&&Math.abs(x-Number(final.x))<.45&&Math.abs(z-Number(final.z))<.45)return
 assert.fail('Real target acquisition failed: '+JSON.stringify({id,goal:{x,z},pose:final,interaction:target}))
}
async function audioEnable(p){await p.locator('#lab-audio-enable').focus();await p.keyboard.press('Enter');await p.waitForFunction(()=>document.querySelector('#lab-audio-runtime').dataset.enabled==='true');await p.locator('#lab-canvas').focus()}
const audio=p=>p.locator('#lab-audio-runtime').evaluate(o=>({...o.dataset}))
async function play(p,{cancel=false,label='play'}={}){
 stage=label+':ready';await p.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor();await audioEnable(p);await progress(p,0)
 await p.waitForFunction(()=>/1 corpos ativos \/ 1 suspensos/.test(document.querySelector('#lab-player-position').value))
 stage=label+':approach';console.log(stage);
 // Reach the actual submerged dynamic crate using real input, then release.
 await walk(p,'KeyW','z',1.75,false);await idle(p);await acquire(p,1,-.12,1.55)
 stage=label+':push';console.log(stage);const before=await pose(p);assert.ok(Number(before.z)>0)
 if(cancel){await p.keyboard.down('KeyE');await p.keyboard.press('Tab');await p.keyboard.up('KeyE');await p.waitForTimeout(350);assert.equal(Number((await interaction(p)).committed),0);assert.equal((await audio(p)).emitted,'0');await p.locator('#lab-canvas').focus();await acquire(p,1,-.12,1.55)}
 await p.keyboard.down('KeyE');await p.keyboard.down('KeyE');try{await progress(p,1)}finally{await p.keyboard.up('KeyE')}
 await p.waitForFunction(()=>Number(document.querySelector('#lab-player-interaction').dataset.z)<0)
 const pushed=await interaction(p);assert.equal(Number(pushed.committed),1);assert.ok(Number(pushed.z)<0)
 await p.waitForFunction(()=>document.querySelector('#lab-audio-runtime').dataset.emitted==='1')
 const acceptedAudio=await audio(p);assert.equal(acceptedAudio.emitted,'1')
 stage=label+':wall';console.log(stage);
 // Return to the exact established real-wall fixture, then use side route.
 await walk(p,'KeyS','z',7.05);await idle(p);await walk(p,'KeyD','x',2.2);await idle(p)
 await p.waitForFunction(()=>document.querySelector('#lab-player-interaction').dataset.target==='')
 await p.keyboard.press('KeyE');await p.waitForTimeout(300);assert.equal(Number((await interaction(p)).committed),1);assert.equal((await interaction(p)).checkpoints,'')
 const denied=await pose(p)
 await walk(p,'KeyD','x',3.05);await walk(p,'KeyW','z',6.9,false);await idle(p)
 await acquire(p,2,3.65,6.55)
 stage=label+':switch';console.log(stage);assert.equal(Number((await pose(p)).dashCount),0,'harness must not trigger a movement gesture');await ready(p,2);await p.keyboard.down('KeyE');await p.keyboard.down('KeyE');try{await progress(p,2)}finally{await p.keyboard.up('KeyE')}
 assert.equal(Number((await interaction(p)).committed),2);assert.equal((await interaction(p)).checkpoints,'2')
 await p.keyboard.press('KeyE');await p.waitForTimeout(200);assert.equal(Number((await interaction(p)).committed),2);assert.equal((await audio(p)).emitted,'1')
 stage=label+':marker';console.log(stage);
 // Move behind wall, around it and across actual water/terrain seam to marker.
 await walk(p,'KeyS','z',7.6);await idle(p);await walk(p,'KeyA','x',1.45,false);await idle(p)
 await walk(p,'KeyW','z',-1.1,false);await progress(p,3)
 const crossed=await pose(p);assert.ok(Number(crossed.z)<-1&&Number(crossed.waterDepth)>.15);assert.match(await p.locator('#ops-runtime').textContent(),/Objetivos concluídos/)
 assert.match(await p.locator('#ops-runtime').getAttribute('title'),/Mover a caixa.*Empurrar[\s\S]*Ativar o checkpoint/)
 await p.keyboard.press('KeyV');await p.screenshot({path:resolve(out,label+'.png')})
 let native
 if(!release){native=await p.locator('#lab-canvas').evaluate(c=>({dynamic:c.__studioRigidResidenceTest(),water:c.__studioEnvironmentTest()}));assert.equal(native.dynamic.terrain.render,native.dynamic.rigidTerrain);assert.ok(native.dynamic.terrain.peak<=12);assert.equal(native.water.water.reflection,1);assert.ok(native.water.water.pulses>0);assert.equal(native.dynamic.states.find(s=>s.id===4).active,false)}
 stage=label+':return';console.log(stage);await walk(p,'KeyS','z',.75);const returned=await pose(p);assert.ok(Number(returned.z)>0);assert.equal(Number((await interaction(p)).committed),2);assert.equal(Number((await pose(p)).dashCount),0,'no unintended dash from harness')
 await leaveStudioOrPublished(p);return {before,pushed,denied,crossed,returned,acceptedAudio,native}
}
try{
 stage='author';console.log(stage);let p=await page(release?'dist/studio.html':'dist/test-workspace.html');await p.waitForSelector('#ws:not([inert])');await studioPane(p,'world');await load(p,source)
 await p.getByText('Ambiente e iluminação',{exact:true}).click();await p.selectOption('#lab-env-mode','outdoor');await p.selectOption('#lab-env-weather','clear');await p.check('#lab-water-enabled');await p.fill('#lab-water-z','0');await p.press('#lab-water-z','Tab')
 await p.locator('#ops-panel summary').click();const field=id=>p.locator('#ops-'+id)
 async function addTarget(id,label){await field('kind').selectOption('interaction');await field('entity').selectOption(String(id));await field('label').fill(label);await field('add').click();await field('status').filter({hasText:'Etapas salvas'}).waitFor()}
 await addTarget(1,'Mover a caixa');await addTarget(2,'Ativar o checkpoint');await field('kind').selectOption('reach');await field('x').fill('1.6');await field('z').fill('-1.4');await field('radius').fill('1');await field('label').fill('Chegar ao marco');await field('add').click()
 await p.getByText('Áudio espacial',{exact:true}).click();await p.click('#lab-audio-add-cue');await p.locator('#lab-audio-asset').selectOption('bell');await p.click('#lab-audio-add-emitter');await p.locator('#lab-audio-trigger').selectOption('push');assert.equal(await p.locator('#lab-audio-target').inputValue(),'1')
 const authored=await save(p);assert.equal(authored.worldSize,256);assert.equal(authored.operations.objectives.length,3);assert.equal(authored.audio.emitters[0].trigger,'push');assert.equal(authored.water.z,0)
 await load(p,authored);assert.deepEqual(await save(p),authored)
 if(!release){
   const inspect=()=>p.locator('#lab-canvas').evaluate(c=>c.__studioRigidResidenceTest())
   const focus=async id=>{await studioChoose(p,id);await p.click('#ws-focus');await p.waitForFunction(id=>document.querySelector('#lab-canvas').__studioRigidResidenceTest().states.find(s=>s.id===id)?.active,id)}
   await focus(1);const initial=await inspect();await focus(4);const distant=await inspect();assert.equal(distant.states.find(s=>s.id===1).active,false);await focus(1);const resumed=await inspect();assert.equal(resumed.states.find(s=>s.id===4).active,false);assert.deepEqual(resumed.states.find(s=>s.id===1).state.translation,initial.states.find(s=>s.id===1).state.translation);farProof={initial,distant,resumed}
 }
 stage='play';console.log(stage);await p.click('#lab-play');const played=await play(p,{cancel:true,label:'01-play'});assert.deepEqual(await save(p),authored)
 const[d]=await Promise.all([p.waitForEvent('download'),p.click('#lab-publish')]);const html=resolve(out,'sector-operations-world.html');await d.saveAs(html);await p.close()
 stage='export';console.log(stage);p=await page(html);const embedded=await publishedSnapshot(p,authored);const exported=await play(p,{label:'02-export'});await publishedSnapshot(p,authored,embedded)
 assert.equal(await p.locator('#lab-canvas').evaluate(c=>typeof c.__studioRigidResidenceTest),release?'undefined':'function')
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(resolve(out,'proof.json'),JSON.stringify({authored,played,exported,farProof,release,errors,network},null,2));console.log('Studio 256m native dynamic/water/action/LOS/objective/audio seam and offline roundtrip PASS',played,exported)
}catch(error){console.log('Failure stage',stage,errors,await currentPage?.evaluate(()=>({status:document.querySelector('#lab-status')?.textContent,pose:{...document.querySelector('#lab-player-motion')?.dataset},interaction:{...document.querySelector('#lab-player-interaction')?.dataset},objective:document.querySelector('#ops-runtime')?.textContent,sector:document.querySelector('#lab-player-position')?.value,audio:{...document.querySelector('#lab-audio-runtime')?.dataset}})).catch(()=>null));await currentPage?.screenshot({path:resolve(out,'failure.png')}).catch(()=>{});throw error}finally{await browser.close()}
