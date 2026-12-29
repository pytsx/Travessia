// Actual offline menu, actual seeded Selva and normal input; the test build's
// existing lab lets us place the player near an unmodified authored tree and
// observe the paid projectile and terminal receipt. Never inject a shot.
import {prepareCharacters,sweepSolidContact} from '@travessia/engine/character-controller'
import {rockVegetationContact} from '@travessia/engine/vegetation-contact'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
await prepareCharacters()
const out=resolve(process.env.SNAP_DIR||'dist/rock-projectile-contact');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
let page
try{
 page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true});page.setDefaultTimeout(90000)
 const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 const data={...fresh('Cobertura prova',true),origin:'fire',seeds:{0:234890}}
 await page.addInitScript(({data,k})=>{localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})},{data,k:key(data.name,true)})
 await page.goto(pathToFileURL(resolve(process.env.CAMPAIGN_PAGE||'dist/test-index.html')).href)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.getByRole('button',{name:'Abrir atlas de Cobertura prova',exact:true}).click();await page.locator('.card').nth(0).click()
 await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 const box=await page.locator('#world').boundingBox();const x=box.x+box.width/2,y=box.y+box.height/2;await page.mouse.move(x,y)
 const tree=await page.evaluate(()=>{
   const g=lab.game;const roster=JSON.stringify(g.obstacles);let chosen
   // Search actual authored tree and existing dry approach. Keep every solid.
   for(const t of g.obstacles.filter(o=>o.kind==='rock')){
    const {bottom,top,r}=g.motionSolid(t),h=top-bottom;if(h<.8)continue
    for(const distance of [Math.max(3.5,r+2.5,h*.75),Math.max(5,r+3,h*.9),Math.max(7,r+3,h)]){
     const z=t.z+distance,x=t.x,base=g.field.height(x,z),eye=base+1.45,targetY=bottom+h*.55
     if(z>52||z<-52||Math.abs(x)>52||g.field.submerged({x,z},g.time,g.climate.state.swell)>.05)continue
     if([g.field.height(x+.5,z),g.field.height(x-.5,z),g.field.height(x,z+.5),g.field.height(x,z-.5)].some(y=>Math.abs(y-base)>.14))continue
     if(g.obstacles.some(o=>o!==t&&Math.abs(o.x-x)<o.r+.7&&o.z>=t.z-r-.5&&o.z<=z+.7))continue
     if(Math.atan2(top+2-eye,distance)>1.35||Math.atan2(targetY-eye,distance)<-.5)continue
     let clear=true
     for(let j=0;j<=32;j++){
      const f=j/32,at=z-distance*f,y=eye+(targetY-eye)*f
      if(g.field.height(x,at)>y-.25){clear=false;break}
     }
     if(!clear)continue
     chosen={t,x,z,bottom,top,r,roster,targetY,visualTop:g.projectileSolid(t).top};break
    }
    if(chosen)break
   }
   if(!chosen)throw Error('No actual dry authored tree approach')
   const events=[],paths=[],old=g.onProjectileEvent,shoot=g.shoot,projectiles=g.projectiles
   let active=null,clicks=0
   const click=e=>{if(e.isTrusted&&e.button===0)clicks++};document.querySelector('#world').addEventListener('mousedown',click,true)
   g.onProjectileEvent=e=>{old?.(e);if(e.projectile===active)events.push({reason:e.reason,tree:e.target===chosen.t,point:e.point})}
   g.shoot=function(...args){const result=shoot.apply(this,args);if(args[0]===g.p){active=g.shots.at(-1);paths.push({launch:{x:active.x,y:active.y,z:active.z,vx:active.vx,vy:active.vy,vz:active.vz},aimed:!!args[1]})}return result}
   g.projectiles=function(dt){const result=projectiles.call(this,dt);if(active&&this.shots.includes(active))paths.at(-1).samples=(paths.at(-1).samples??[]).concat([{x:active.x,y:active.y,z:active.z}]);return result}
   window.coverageProof={chosen,events,paths,get active(){return active},get clicks(){return clicks},reset(){active=null;events.length=0;paths.length=0},stop(){g.onProjectileEvent=old;g.shoot=shoot;g.projectiles=projectiles;document.querySelector('#world').removeEventListener('mousedown',click,true)}}
   return {kind:chosen.t.kind,x:chosen.t.x,z:chosen.t.z,top:chosen.top,bottom:chosen.bottom,r:chosen.r,approach:[chosen.x,chosen.z],roster:g.obstacles.length,rock:chosen.t,visualTop:chosen.visualTop}
 })
 console.log('Actual authored tree',tree)
 const records={}
 for(const mode of ['trunk','ghost','above']){
   await page.evaluate(mode=>{const g=lab.game,q=coverageProof,p=g.p,c=q.chosen;q.reset();g.shots=[];g.cancelStrike();g.book.cooldowns.clear();g.equip('fire');g.hitFocus.reset();g.playerImpacts.length=0;for(const m of g.mobs){m.stun=20;m.wait=20}
    Object.assign(p,{x:c.x,z:c.z,y:0,support:0,vx:0,vz:0,vy:0,yaw:0,wait:0,cast:0,charge:0,swing:0,mana:100,energy:100,hurt:0,shield:false,guard:0})
    p.pitch=Math.atan2((mode==='trunk'?c.targetY:mode==='ghost'?c.visualTop+.15:c.top+2)-(g.eye(p)-.1),c.z-c.t.z)
    if(g.aim(38,.135,true))throw Error('Actual aim finds an actor, not empty air')
    q.spells=g.data.spells;q.startClicks=q.clicks
   },mode)
   await page.screenshot({path:join(out,mode+'-aim.png')});await page.mouse.click(x,y)
   await page.waitForFunction(()=>coverageProof.active&&(!lab.game.shots.includes(coverageProof.active)||coverageProof.active.z<coverageProof.chosen.t.z-coverageProof.chosen.r-.2))
   const r=await page.evaluate(()=>{const g=lab.game,q=coverageProof;return {paid:g.data.spells-q.spells,clicks:q.clicks-q.startClicks,path:q.paths[0],events:q.events,final:{x:q.active.x,y:q.active.y,z:q.active.z},unchanged:JSON.stringify(g.obstacles)===q.chosen.roster}})
   console.log('Native BEFORE assertions',mode,JSON.stringify(r));writeFileSync(join(out,mode+'-preassert.json'),JSON.stringify(r,null,2));
   assert.equal(r.paid,1);assert.equal(r.clicks,1);assert.equal(r.path.aimed,false);assert.equal(r.unchanged,true)
   if(mode==='trunk'){assert.equal(r.events[0]?.tree,true);assert.equal(r.events[0]?.reason,'wall')}
   else {
    assert.equal(r.events.some(e=>e.tree),false)
    assert.ok(r.path.samples?.some(p=>p.z<tree.z-tree.r),'real trajectory crosses past stone')
    if(mode==='ghost'){
      const a=r.path.launch,dt=(tree.z-tree.r-.5-a.z)/a.vz,b={x:a.x+a.vx*dt,y:a.y+a.vy*dt,z:a.z+a.vz*dt}
      const legacy={x:tree.x,z:tree.z,r:tree.r,bottom:tree.bottom,top:tree.top}
      const old=sweepSolidContact(a,b,[tree.rock],.09,()=>legacy),real=sweepSolidContact(a,b,[tree.rock],.09,rockVegetationContact)
      assert.ok(old,'same actual paid Brasa ray would hit the old invisible cylinder');assert.equal(real,null)
      r.oldImpact={x:old.x,y:old.y,z:old.z};console.log('Ghost contact excluded',r.oldImpact)
    }
   }
   records[mode]=r;await page.screenshot({path:join(out,mode+'-result.png')});console.log('Native',mode,JSON.stringify(r))
 }
 await page.evaluate(()=>coverageProof.stop());assert.deepEqual(errors,[]);assert.deepEqual(network,[]);writeFileSync(join(out,'receipt.json'),JSON.stringify({tree,records,errors,network},null,2))
}finally{await browser.close()}
