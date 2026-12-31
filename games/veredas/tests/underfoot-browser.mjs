// Actual controls only. Test probes read authoritative terrain, selection, and work receipts.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pressControl,waitForVoxelFrame,pressResourceSequence} from './input.mjs'
const out=process.env.VEREDAS_PROOF;if(out)mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--enable-webgl','--enable-unsafe-swiftshader']})
const errors=[],network=[],receipt=[]
try{
 for(const tool of ['hoe','pick']){
  const context=await browser.newContext({viewport:{width:1280,height:800},offline:true}),page=await context.newPage()
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  page.setDefaultTimeout(60000)
  const state=()=>page.evaluate(()=>veredas.state()),click=id=>pressControl(page,'#'+id,60000)
  const capture=async name=>{const s=await state();if(out)await page.screenshot({path:out+'/'+tool+'-'+name+'.jpg',quality:91});return s}
  const aim=async(x,z)=>{
   const q=await page.evaluate(([x,z])=>veredas.screen(x,z),[x,z])
   assert(q&&await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id==='world',q),'Target framing obstructed')
   await page.mouse.move(q.x,q.y);await waitForVoxelFrame(page,x,z,'dig')
   const s=await page.evaluate(()=>veredas.presentedSelection())
   assert(s.allowed,s.reason);const preview=await page.evaluate(()=>veredas.workPreview());console.log('AIM',JSON.stringify({requested:[x,z],q,selection:s,preview,player:(await state()).player}));assert(preview.ok,JSON.stringify(preview))
   return {q,s}
  }
  const strike=async({q,s},revision)=>{
   await page.mouse.click(q.x,q.y)
   await page.waitForFunction(v=>veredas.workRecord()?.revision===v&&veredas.workRecord()?.finishTick!=null,revision)
   const r=await page.evaluate(()=>veredas.workRecord()),lots=await page.evaluate(()=>veredas.lots())
   assert(r.committed);assert.equal(r.finishReason,'complete');assert.equal(r.cell,s.cells[0].home)
   assert.equal(lots.length,revision+1);assert.equal(lots.at(-1).home,r.cell);assert.equal(lots.at(-1).volumeM3,.75**3)
   return {r,lots}
  }
  await page.goto(pathToFileURL('dist/test-veredas.html').href)
  await page.waitForFunction(()=>window.veredas?.state().player.grounded)
  await pressResourceSequence(page,[0,1,2,4,5].map(i=>'0:0:'+i),60000)
  await click('inventory');await click('craft-hoe');await click('craft-pick');await page.keyboard.press('Escape');await click(tool)
  await page.keyboard.press('KeyV');await page.waitForTimeout(300)
  const before=await capture('before'),a=await aim(before.player.x,before.player.z)
  assert(a.s.cells[0].center[0]===Math.round(before.player.x/a.s.size)&&a.s.cells[0].center[2]===Math.round(before.player.z/a.s.size))
  const first=await strike(a,before.matter.revision);assert(first.r.supportRemoval);assert(!first.r.bracedEscape);assert.equal(first.r.recoveryReason,'support-lost');assert(first.r.finishTick-first.r.startTick<108)
  await page.waitForFunction(y=>veredas.state().player.y<y-.5,before.player.y)
  const fall=await capture('fall');assert(!fall.player.grounded);assert(fall.player.y<before.player.y-.5)
  await page.waitForFunction(t=>veredas.state().tick>=t+100,fall.tick)
  const stuck=await capture('braced'),b=await aim(stuck.player.x,stuck.player.z+.5)
  const second=await strike(b,before.matter.revision+1);assert(second.r.bracedEscape)
  await page.waitForFunction(()=>veredas.state().player.grounded)
  const widened=await capture('widened')
  await page.keyboard.down('Space');await page.keyboard.down('KeyS')
  try{await page.waitForFunction(z=>veredas.state().player.z>z+1.6,before.player.z)}finally{await page.keyboard.up('Space');await page.keyboard.up('KeyS')}
  await page.waitForFunction(()=>veredas.state().player.grounded)
  const escaped=await capture('escaped');assert(escaped.player.y>before.player.y-.1)
  await click('save');await page.reload();await page.waitForFunction(()=>window.veredas?.state().player.grounded)
  const reopened=await state();assert.deepEqual(reopened.matter,escaped.matter)
  receipt.push({tool,before,first,fall,stuck,second,widened,escaped,reopened})
  await context.close()
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('UNDERFOOT native browser PASS',receipt.map(q=>({tool:q.tool,before:q.before.player,fall:q.fall.player,escaped:q.escaped.player})))
}finally{if(out)writeFileSync(out+'/receipt.json',JSON.stringify({receipt,errors,network},null,2));await browser.close()}
