import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Official default proof against the real game entrypoint and legacy save key.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.MASTERY_PROOF_DIR??'dist/mastery-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true});page.setDefaultTimeout(120000)
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto(pathToFileURL('dist/test-index.html').href,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
 const name='Defeat mastery native',key='comedia.1.livre.defeat mastery native',otherKey='comedia.1.livre.outro perfil'
 const old={...fresh(name,true),chapter:0,seeds:{0:234890},gifts:{ranks:{ice:1,fire:2},practice:{ice:7},points:4,rewards:['old-reward']}}
 const other=JSON.stringify(fresh('Outro perfil',true))
 await page.evaluate(({key,old,otherKey,other})=>{localStorage.setItem(key,JSON.stringify(old));localStorage.setItem(otherKey,other);localStorage.setItem('comedia.names',JSON.stringify([old.name,'Outro perfil']))},{key,old,otherKey,other})
 async function enter(){await page.waitForFunction(()=>window.lab);await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined});await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.locator('#name').fill(name);await page.getByRole('button',{name:'Abrir atlas de '+name,exact:true}).click();await page.locator('.card').nth(0).click();await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)}
 const assertNativeSink=async()=>{
  const sink=await page.evaluate(()=>({native:lab.audio.ctx instanceof AudioContext,silent:lab.audio.ctx?.sinkId?.type==='none'}))
  assert.deepEqual(sink,{native:true,silent:true})
 }
 await enter()
 await assertNativeSink()
 const legacy=await page.evaluate(()=>({fire:lab.game.book.rank('fire'),ice:lab.game.book.progress('ice'),rewards:lab.game.book.profile.rewards,queued:lab.rankQueued}));assert.equal(legacy.fire,2);assert.equal(legacy.ice.legacyCredit,7);assert.equal(legacy.ice.defeats,0);assert.ok(legacy.rewards.includes('old-reward'));assert.equal(legacy.queued,false)
 const setup=async(sublevel)=>page.evaluate(sublevel=>{
  const g=lab.game,p=g.p;if(!g.defeatMastery||!g.book.mastery)throw Error('pilot missing')
  // Seed a near-boundary permanent profile only, not a grant or a kill.
  // Real resident mobs and real mouse conjuration produce the defeat.
  const targets=g.alive.filter(m=>!m.boss);if(targets.length<2)throw Error('requires two living resident enemies')
  let angle=p.yaw,clear=false
  for(let i=0;i<12;i++){
    const a=p.yaw+i*Math.PI/6
    if(targets.slice(0,2).every((m,j)=>{const q=a+j*.8;Object.assign(m,{x:p.x+Math.sin(q)*(1.7+j*.25),z:p.z-Math.cos(q)*(1.7+j*.25)});return g.canSee(p,m)})){angle=a;clear=true;break}
  }
  if(!clear)throw Error('no clear pair')
  p.yaw=angle;p.pitch=-.03
  for(const m of targets){m.hp=Math.max(m.hp,1000);m.stun=25;m.wait=25;m.wind=m.swing=m.hurt=0;m.aegis=0}
  targets[0].hp=20
  g.book.profile.ranks.ice=1;if(sublevel!==1)g.book.profile.mastery.ice={rank:1,sublevel,defeats:7,legacyCredit:0};g.book.cooldowns.delete('ice');p.mana=100;g.equip('ice');g.loadout.reset();p.charge=0
  if(!window.__masteryNative){const events=[],send=g.send;g.send=(type,data)=>{if(type==='abilityRankChanged'||type==='abilitySublevelChanged')events.push({type,...data});return send.call(g,type,data)};window.__masteryNative={events,send,target:targets[0]}}else window.__masteryNative.target=targets[0]
  return {kills:g.data.kills,spells:g.data.spells,stage:g.book.sublevel('ice'),id:targets[0].id}
 },sublevel)
 const one=await setup(1);await page.mouse.click(430,260)
 await page.waitForFunction(()=>lab.game.book.sublevel('ice')===2&&window.__masteryNative.events.length===1)
 const first=await page.evaluate(()=>({rank:lab.game.book.rank('ice'),sublevel:lab.game.book.sublevel('ice'),rankQueued:lab.rankQueued,events:__masteryNative.events.slice(),kills:lab.game.data.kills,spells:lab.game.data.spells,hp:__masteryNative.target.hp,toast:document.querySelector('#toast').textContent,toastVisible:!document.querySelector('#toast').hidden}))
 assert.equal(first.rank,1);assert.equal(first.rankQueued,false);assert.equal(first.events[0].type,'abilitySublevelChanged');assert.equal(first.kills,one.kills+1);assert.equal(first.spells,one.spells+1);assert.equal(first.hp,0);assert.match(first.toast,/Geada · I\.2/);assert.ok(first.toastVisible)
 await page.screenshot({path:out+'/01-sublevel.png'});console.log('Native sublevel',first)
 const saved=await page.evaluate(({key,otherKey})=>({profile:JSON.parse(localStorage.getItem(key)),other:localStorage.getItem(otherKey)}),{key,otherKey});assert.equal(saved.profile.gifts.mastery.ice.sublevel,2);assert.equal(saved.profile.gifts.ranks.fire,2);assert.equal(saved.other,other)
 await page.reload({waitUntil:'domcontentloaded'});await enter();await assertNativeSink();const reload=await page.evaluate(()=>({rank:lab.game.book.rank('ice'),sublevel:lab.game.book.sublevel('ice'),progress:lab.game.book.progress('ice'),queued:lab.rankQueued,toast:document.querySelector('#toast').textContent}));assert.equal(reload.rank,1);assert.equal(reload.sublevel,2);assert.equal(reload.progress.legacyCredit,0);assert.equal(reload.queued,false);assert.doesNotMatch(reload.toast,/Proficiência aumentou/);console.log('Native migrated reload',reload)
 const two=await setup(3);await page.mouse.click(430,260)
 await page.waitForFunction(()=>lab.rankVignette?.elapsed>.3&&lab.game.book.rank('ice')===2)
 const before=await page.evaluate(()=>({time:lab.game.time,rank:lab.game.book.rank('ice'),sublevel:lab.game.book.sublevel('ice'),events:__masteryNative.events.slice(),kills:lab.game.data.kills,spells:lab.game.data.spells,hp:__masteryNative.target.hp,visible:!document.querySelector('#rankup').hidden}))
 assert.equal(before.sublevel,1);assert.equal(before.events.length,1);assert.equal(before.events[0].type,'abilityRankChanged');assert.equal(before.kills,two.kills+1);assert.equal(before.spells,two.spells+1);assert.equal(before.hp,0);assert.ok(before.visible)
 await page.screenshot({path:out+'/02-major.png'})
 await page.waitForFunction(()=>!lab.rankQueued&&lab.game.time>0)
 const resumed=await page.evaluate(()=>({time:lab.game.time,earned:lab.game.book.progress('ice').earned,events:__masteryNative.events.length,rank:lab.game.book.rank('ice')}));assert.equal(resumed.rank,2);assert.equal(resumed.earned,0);assert.equal(resumed.events,1);assert.ok(resumed.time>=before.time);assert.deepEqual(errors,[]);console.log('Native major resumed',resumed)
}finally{await browser.close()}
