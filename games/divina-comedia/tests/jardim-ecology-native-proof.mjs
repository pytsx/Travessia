// Actual normal campaign renderer, identical authored location and lighting.
// Histories are real saved fixed-step campaigns (campaign-moss-history.mjs).
// For causal A/B only the optional colonization record is changed between
// equal-time snapshots; no shader, material, tree geometry or field override.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.MOSS_PROOF_DIR??'dist/jardim-ecology-proof';mkdirSync(out,{recursive:true})
const data=JSON.parse(readFileSync(out+'/history-checkpoints.json'))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
// 360s snapshots compare same actual weather/terrain/memory state apart from
// independently acquired moss record. 720s recovery/continued analogously.
const dry={...data.wet,levels:{...data.wet.levels,5:{...data.wet.levels[5],mossEvolution:data.dry.levels[5].mossEvolution}}}
const allCases=[['baseline',data.wet,false,180],['wet',data.wet,true,180],['dry',dry,true,180]]
const cases=process.env.MOSS_CASES?allCases.filter(r=>process.env.MOSS_CASES.split(',').includes(r[0])):allCases
let chosen
try{for(const [name,checkpoint,enable,seconds] of cases){
 const page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true});page.setDefaultTimeout(150000)
 const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{window.rawRAF=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>rawRAF(t=>{if(!window.mossFixtureFrozen)f(t)})})
 const url=new URL(pathToFileURL(!enable&&process.env.MOSS_BASELINE_HTML?process.env.MOSS_BASELINE_HTML:'dist/test-index.html'));if(!enable&&!process.env.MOSS_BASELINE_HTML){url.searchParams.set('mossEvolution','0');url.searchParams.set('treeMoss','0')};if(process.env.MOSS_MATTER==='2')url.searchParams.set('matter','2');await page.goto(url.href);await page.waitForFunction(()=>window.lab)
 await page.evaluate(d=>{lab.settings.quality=1;lab.settings.depthOfField=false;lab.settings.motionBlur=false;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(d)},checkpoint)
 await page.waitForFunction(()=>lab.game?.i===5&&document.querySelector('#loading').hidden)
 if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space')
 await page.waitForFunction(()=>lab.game.mode==='play')
 const r=await page.evaluate(async({name,enable,chosen,records,perf,reopen})=>{
  window.mossFixtureFrozen=true;const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext(),evo=g.mossHabitat
  if(!!evo!==enable)throw Error('Wrong production visit');
  // Same normal climate controls and actual fixed ticks for common readable
  // daylight. Do not alter moss gains, entities or material data.
  g.climate.set('clear');if(g.climate.state.hour<8||g.climate.state.hour>=16)g.climate.advance();for(let i=0;i<180;i++)g.tick(1/60);if(g.mode!=='play'||g.climate.state.day<.75||g.climate.state.rain>.02)throw Error('Common daylight fixture not attained: '+JSON.stringify(g.climate.state));
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const cell=(x,z)=>Math.floor((z+80)/10)*16+Math.floor((x+80)/10)
  const wet=new Map(records.wet.levels[5].mossEvolution.rows.map(r=>[r[0],r[4]])),dry=new Map(records.dry.levels[5].mossEvolution.rows.map(r=>[r[0],r[4]]))
  const rows=g.scenery.filter(s=>s.kind==='tree'||s.kind==='cypress').map(source=>({source,obstacle:g.obstacles.find(o=>['kind','x','z','r','h','spin'].every(k=>o[k]===source[k]))})),choices=[]
  // Select once by genuine history contrast, existing habitual substrate,
  // canopy shelter and a low-slope camera segment certified by native LOS.
  // The camera is diagnostic, not a teleport of the playing character.
  for(const row of rows){
   const o=row.source,k=cell(o.x,o.z),difference=wet.get(k)-dry.get(k);if(o.h<5||o.r<.4||difference<.1)continue
   const f=g.climate.field,cl=f.climatology??f.baseline,h=cl?.sampleAt?.(o.x,o.z)?.humidity??f.habitatHumidity(o.x,o.z)
   if(h<.4)continue
   const shelter=rows.filter(t=>Math.hypot(t.source.x-o.x,t.source.z-o.z)<10).length
   for(const theta of [1.57,1,.5,2.2,0,3.14,4.7]){
    const distance=Math.max(3.2,o.r+2.5),x=o.x+Math.cos(theta)*distance,z=o.z+Math.sin(theta)*distance,y=g.field.height(x,z)+1.2
    const slope=Math.max(...[.25,.5,.75,1].map(t=>Math.abs(g.field.height(o.x+(x-o.x)*t,o.z+(z-o.z)*t)-o.y)))
    if(slope>.7||!g.character.clearSegment({x,y,z},{x:o.x,y:o.y+.8,z:o.z},row.obstacle))continue
    choices.push({tree:o,theta,x,y,z,score:difference*h*(1+.06*Math.min(shelter,8))});break
   }
  }
  choices.sort((a,b)=>b.score-a.score)
  const picked=chosen?choices.find(q=>q.tree.x===chosen[0]&&q.tree.z===chosen[1]&&q.theta===chosen[2]):choices[0]
  if(!picked)throw Error('missing native reachable authored owner')
  const {tree,x,y,z,theta}=picked
  cam.position.set(x,y,z);cam.lookAt(tree.x,tree.y+.75,tree.z);cam.updateMatrixWorld(true)
  // Let budgeted grass/vegetation streaming settle at the diagnostic camera,
  // independent of the asynchronous startup frame count in each page.
  v.age=3.1;for(let i=0;i<64;i++)v.animateLevel(3.1,0,cam);d.post?.reset();d.present(v.scene,undefined,undefined,cam);let worldCounts=null;const render=gl.render;gl.render=function(root,eye){const r=render.call(this,root,eye);if(root===v.scene&&gl.getRenderTarget()?.texture?.name==='Linear HDR')worldCounts={...gl.info.render};return r};d.present(v.scene,undefined,undefined,cam);gl.render=render
  const counts=Object.fromEntries(Object.entries(worldCounts??gl.info.render).filter(([k])=>k!=='frame')),memory={...gl.info.memory},actualPrograms=(gl.info.programs??[]).filter(p=>p.getUniforms().map.mossEvolutionField)
  const uniform=actualPrograms.length,field=evo?.field.factors,idx=cell(tree.x,tree.z)
  if(enable&&!uniform)throw Error('Morphology program did not consume evolution field')
  if(!enable&&uniform)throw Error('Static variant unexpectedly uses evolution uniform')
  const png=gl.domElement.toDataURL('image/png')
  // Observe existing native uniform uploads for one representative render;
  // no extra shader, texture or forced GPU query in the timed series.
  const locations=new Set(actualPrograms.map(p=>p.getUniforms().map.mossEvolutionField.addr)),upload=ctx.uniform4fv;let uniformUploads=0,uniformBytes=0
  ctx.uniform4fv=function(location,values,...rest){if(locations.has(location)){uniformUploads++;uniformBytes+=values.byteLength??values.length*4}return upload.call(this,location,values,...rest)}
  try{d.present(v.scene,undefined,undefined,cam)}finally{ctx.uniform4fv=upload}
  if(enable&&(!uniformUploads||uniformBytes!==1024*uniformUploads))throw Error('Unexpected packed uniform upload: '+JSON.stringify({uniformUploads,uniformBytes}))
  const activeAttributes=Math.max(0,...actualPrograms.map(p=>Object.keys(p.getAttributes()).length))
  const times=[],gpu=[],ext=ctx.getExtension('EXT_disjoint_timer_query_webgl2'),queries=[]
  if(perf)for(let i=0;i<45;i++){
   await new Promise(resolve=>window.rawRAF(resolve))
   let query;if(ext&&queries.length<16){query=ctx.createQuery();ctx.beginQuery(ext.TIME_ELAPSED_EXT,query)}
   const a=performance.now();d.present(v.scene,undefined,undefined,cam);times.push(performance.now()-a)
   if(query){ctx.endQuery(ext.TIME_ELAPSED_EXT);queries.push(query)}
   for(let j=queries.length-1;j>=0;j--){const q=queries[j];if(ctx.getQueryParameter(q,ctx.QUERY_RESULT_AVAILABLE)){if(!ctx.getParameter(ext.GPU_DISJOINT_EXT))gpu.push(ctx.getQueryParameter(q,ctx.QUERY_RESULT)/1e6);ctx.deleteQuery(q);queries.splice(j,1)}}
  }
  for(const q of queries)ctx.deleteQuery(q)
  const quantiles=a=>{a.sort((x,y)=>x-y);return a.length?{n:a.length,p50:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],p99:a[Math.floor(a.length*.99)]}:null}
  let persisted=null;if(name==='wet'&&reopen){g.save();persisted=Object.keys(localStorage).map(k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}}).find(d=>d?.name===g.data.name&&!d.free);if(!persisted||JSON.stringify(persisted.levels[5].mossEvolution)!==JSON.stringify(g.data.levels[5].mossEvolution))throw Error('Actual save missing moss checkpoint')}
  return {persisted,name,tree:[tree.x,tree.z,theta],cell:idx,actualFactor:field?.[idx]??1,clock:g.weatherEpoch+g.time,savedFactor:records[ name==='baseline'?'wet':name]?.levels[5].mossEvolution.rows.find(r=>r[0]===idx)?.[4],camera:[...cam.position,...cam.quaternion],hour:g.climate.state.hour,rain:g.climate.state.rain,counts,memory,uniform,uniformUploads,uniformBytes,activeAttributes,vertexUniformLimit:ctx.getParameter(ctx.MAX_VERTEX_UNIFORM_VECTORS),attribLimit:ctx.getParameter(ctx.MAX_VERTEX_ATTRIBS),timerAvailable:!!ext,timing:quantiles(times),gpuTiming:quantiles(gpu),glError:ctx.getError(),png,roster:evo?.stats.resident??0}
 },{name,enable,chosen,records:data,perf:!process.env.MOSS_VISUAL_ONLY&&!process.env.MOSS_SKIP_TIMING&&(name==='baseline'||name==='wet'),reopen:!process.env.MOSS_VISUAL_ONLY})
 const persisted=r.persisted;delete r.persisted;chosen??=r.tree;assert.deepEqual(r.tree,chosen);assert.equal(r.glError,0);if(enable){assert.equal(r.roster,checkpoint.levels[5].mossEvolution.rows.length);assert(Math.abs(r.actualFactor-r.savedFactor)<.05,'Bounded real advancement during daylight setup')}
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(out+'/'+name+'.png',Buffer.from(r.png.split(',')[1],'base64'));delete r.png;results.push(r);writeFileSync(out+'/native-receipt.json',JSON.stringify(results,null,2));console.log('Moss actual native',JSON.stringify(r));if(persisted){await page.reload();await page.waitForFunction(()=>window.lab);await page.evaluate(d=>{lab.settings.quality=1;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(d)},persisted);await page.waitForFunction(()=>lab.game?.i===5&&document.querySelector('#loading').hidden);if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space');await page.waitForFunction(()=>lab.game.mode==='play');const reopened=await page.evaluate(k=>{window.mossFixtureFrozen=true;const m=lab.game.mossHabitat;return {factor:m.field.factors[k],resident:m.stats.resident}},r.cell);assert.equal(reopened.resident,r.roster);assert(Math.abs(reopened.factor-r.actualFactor)<.0251);r.reopened=reopened;console.log('Actual browser save/reopen PASS',JSON.stringify(reopened));writeFileSync(out+'/native-receipt.json',JSON.stringify(results,null,2))};await page.close()
 }
 const [base,wet,dryResult]=allCases.map(([name])=>results.find(r=>r.name===name))
 if(base&&wet){assert.deepEqual(base.camera,wet.camera);assert.deepEqual(base.counts,wet.counts);assert.equal(base.memory.textures,wet.memory.textures)}
 if(wet&&dryResult){assert.deepEqual(wet.camera,dryResult.camera);assert(wet.actualFactor>dryResult.actualFactor+.09)}
 console.log('Native selected real campaign evolution/PBR proofs PASS',results.map(r=>r.name))
}finally{await browser.close()}
