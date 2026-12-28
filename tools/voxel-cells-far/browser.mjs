import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
const file=resolve(process.env.CELL_FAR_HTML??'dist/test-voxel-cells-far.html'),out=resolve(process.env.CELL_FAR_OUT??'dist/cell-far-native-proof')
await mkdir(out,{recursive:true})
for(const mode of (process.env.CELL_FAR_CASES??'desktop,mobile').split(',')){
 const touch=mode==='mobile',browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage'],timeout:180000})
 const errors=[],network=[],states=[];let page
 try{
  page=await browser.newPage({offline:true,viewport:touch?{width:390,height:844}:{width:1100,height:700},hasTouch:touch,isMobile:touch,deviceScaleFactor:1})
  page.setDefaultTimeout(60000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL|feedback loop/i.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{window.trustedCellInputs=[];document.addEventListener('pointerdown',e=>{if(e.isTrusted)window.trustedCellInputs.push({id:e.target.id,pointer:e.pointerType})},true)})
  const state=()=>page.evaluate(()=>cellFarReceipt()),click=async id=>{const b=page.locator('#'+id);assert.ok(await b.isEnabled(),id);if(touch)await b.tap();else await b.click()},wait=async(fn,arg)=>{await page.waitForFunction(fn,arg,{polling:60});return state()}
  const observed=(s)=>{assert.equal(s.worker,'function');assert.equal(s.native.ports,s.native.near);assert.equal(s.native.kcc,s.native.near);assert.equal(s.native.rigid,s.native.near);assert.equal(s.native.same,true);assert.equal(s.native.duplicate,false);assert.ok(s.settled&&Number.isSafeInteger(s.native.navIndices));assert.ok(s.native.near?s.native.navIndices>0:s.native.navIndices===0);assert.equal(s.stats.farVisual.duplicateVisible,0);assert.equal(s.stats.farVisual.staleVisible,0);assert.ok(s.stats.residency.attached<=12&&s.stats.farVisual.workerInFlight+s.stats.farVisual.workerPrepared<=1);assert.equal(s.stats.farVisual.workerStatus,'ready');assert.ok(s.draws>0)}
  async function receipt(name,shot=false){const s=await state();observed(s);states.push({name,...s});if(shot)await page.screenshot({path:join(out,mode+'-'+name+'.png')});return s}
  const near=async()=>{await click('near');return wait(()=>{const s=cellFarReceipt();return s.settled&&s.stats.residency.attached===8})}
  const far=async()=>{await click('far');return wait(()=>{const s=cellFarReceipt();return s.settled&&s.stats.residency.attached===0})}
  const cover=()=>wait(()=>{const s=cellFarReceipt();return s.stats.farVisual.coveredAbsent===8&&s.stats.farVisual.workerInFlight===0&&s.stats.farVisual.workerPrepared===0})
  const closed=(s,name,expected)=>{assert.equal(s[name].visualClear,expected);assert.equal(s[name].kccClear,expected);assert.equal(s[name].rigidClear,expected)}
  const absent=(s,name,expected)=>{assert.equal(s[name].visualClear,expected);assert.equal(s[name].kccClear,true);assert.equal(s[name].rigidClear,true);assert.equal(s.native.navIndices,0)}
  const src=[7,6,8],dst=[9,7,8]
  await page.goto(pathToFileURL(file).href)
  await wait(()=>typeof cellFarReceipt==='function'&&cellFarReceipt().held&&cellFarReceipt().draws>0)
  const old=await receipt('old-worker');assert.equal(old.gateReceipt.actualTypedArrays,true);assert.equal(old.gateReceipt.ticket.revision,0);assert.equal(old.stats.farVisual.workerInFlight,1);assert.equal(old.actualResponses,1)
  await near();const initial=await receipt('native-source',true);closed(initial,'sourceRay',false);closed(initial,'destRay',true)
  // Real pointer ray selects a different occupied source after explicit empty destination.
  await click('dest');assert.deepEqual((await state()).selected,dst)
  const screen=(await state()).sourceScreen;if(touch)await page.touchscreen.tap(screen.x,screen.y);else await page.mouse.click(screen.x,screen.y)
  await wait(p=>JSON.stringify(cellFarReceipt().selected)===JSON.stringify(p),src)
  await click('edit');const take=await receipt('take',true);assert.equal(take.snapshot.revision,1);assert.equal(take.cargo[0].ticket,1);assert.equal(take.cargo[0].home,initial.source.home);assert.equal(take.cargo[0].volumeM3,.125);assert.equal(take.cargo[0].massKg,193.75);assert.equal(take.held,true);assert.equal(take.stats.farVisual.workerInFlight,1);closed(take,'sourceRay',true)
  await far();await click('release');await wait(()=>cellFarReceipt().stats.farVisual.workerStale===1);await cover();const openedHole=await receipt('far-hole',true);absent(openedHole,'sourceRay',true);assert.equal(openedHole.stats.farVisual.workerStale,1);assert.equal(openedHole.native.near,0)
  await click('save');const saved=await state();assert.deepEqual(JSON.parse(saved.storage),saved.snapshot)
  const trustedBefore=await page.evaluate(()=>window.trustedCellInputs)
  await page.reload();await wait(()=>typeof cellFarReceipt==='function'&&cellFarReceipt().held)
  await click('open');await cover();const reopened=await receipt('reopen',true);assert.deepEqual(reopened.snapshot,saved.snapshot);assert.deepEqual(reopened.cargo,take.cargo);absent(reopened,'sourceRay',true)
  await near();await click('dest');await click('return');const put=await receipt('transfer',true);assert.equal(put.snapshot.revision,2);assert.equal(put.dest.home,take.cargo[0].home);assert.equal(put.dest.material,take.cargo[0].material);assert.equal(put.dest.massKg,take.cargo[0].massKg);assert.deepEqual(put.cargo,[]);closed(put,'sourceRay',true);closed(put,'destRay',false)
  await far();await cover();const distant=await receipt('far-transfer',true);absent(distant,'sourceRay',true);absent(distant,'destRay',false)
  await near();await click('edit');assert.equal((await state()).cargo[0].ticket,3);await click('source');await click('return');const restored=await receipt('restored',true);assert.equal(restored.snapshot.revision,4);assert.deepEqual(restored.snapshot,{...initial.snapshot,revision:4});assert.deepEqual(restored.source,initial.source);assert.deepEqual(restored.dest,initial.dest);closed(restored,'sourceRay',false);closed(restored,'destRay',true)
  await far();await cover();const final=await receipt('far-restored');absent(final,'sourceRay',false);absent(final,'destRay',true)
  const trustedAfter=await page.evaluate(()=>window.trustedCellInputs);assert.ok(trustedBefore.some(e=>e.id==='world'));assert.ok(trustedBefore.length>=5&&trustedAfter.length>=7)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,mode+'.json'),JSON.stringify({mode,states,trustedBefore,trustedAfter,errors,network},null,2));console.log('Cell/far actual browser',JSON.stringify({mode,oldTicket:old.gateReceipt.ticket,cargo:take.cargo[0],stale:openedHole.stats.farVisual.workerStale,revision:final.snapshot.revision,trusted:trustedBefore.length+trustedAfter.length,errors,network}))
 }catch(error){await writeFile(join(out,mode+'-failed.json'),JSON.stringify({mode,states,errors,network,failure:String(error)},null,2));throw error}
 finally{await browser.close()}
}
