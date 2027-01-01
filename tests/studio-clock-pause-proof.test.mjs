import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assertStudioPauseSamples,assertStudioResumeSample,observeStudioPauseClock} from '../studio/workspace/clock-pause-proof.mjs'

const motion=(tick,label='Executar')=>({tick,x:1.25,z:6,feetHeight:.1,grounded:true,label})
test('paused clock receipt requires three equivalent actual diagnostic samples and the stop label',()=>{
 const row=motion(60)
 assert.deepEqual(assertStudioPauseSamples([row,{...row},{...row}]),row)
 for(const invalid of [[row,row],[row,row,motion(61)],[row,row,{...row,x:2}],
  [row,row,{...row,z:7}],[row,row,{...row,feetHeight:.2}],[row,row,{...row,grounded:false}],
  [row,row,{...row,label:'Pausar'}],[row,row,{...row,tick:NaN}]]){
  assert.throws(()=>assertStudioPauseSamples(invalid))
 }
})
test('resumption requires a later native tick and at most six ticks on the first resumed render',()=>{
 const paused=motion(60)
 for(let delta=1;delta<=6;delta++)
  assert.equal(assertStudioResumeSample(paused,motion(60+delta,'Pausar'),motion(61+delta,'Pausar')),delta)
 for(const [first,later] of [[motion(60,'Pausar'),motion(61,'Pausar')],[motion(67,'Pausar'),motion(68,'Pausar')],
  [motion(59,'Pausar'),motion(61,'Pausar')],[motion(61),motion(62,'Pausar')],
  [motion(61,'Pausar'),motion(61,'Pausar')],[motion(61,'Pausar'),motion(62)]]){
  assert.throws(()=>assertStudioResumeSample(paused,first,later))
 }
})
test('the optional native journey uses separate blank clock and lethal campaign fixtures, preserving bytes and trusted input',()=>{
 const source=readFileSync(new URL('../studio/workspace/campaign-death-browser.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n')
 assert.match(source,/await load\(clockDocument,'Pausa.json'\)[\s\S]*?await author\.waitForSelector\('#ws\[data-play\]'\)[\s\S]*?observeStudioPauseClock\(author\)[\s\S]*?await author\.click\('#ws-pause'\)[\s\S]*?textContent==='Executar'[\s\S]*?await pauseClock\.paused\(\)[\s\S]*?await author\.click\('#ws-pause'\)[\s\S]*?pauseClock\.resumed\(\)[\s\S]*?await author\.keyboard\.press\('Escape'\)/)
 assert.match(source,/assert\.equal\(await save\(author,'clock-after'\),clockBaseline\)[\s\S]*?assert\.equal\(await save\(author,'clock-reopened'\),clockBaseline\)[\s\S]*?await load\(doc,'Vigilia.json'\)/)
 assert.match(source,/await moveToDeath\(author,false\)[\s\S]*?assert\.equal\(await save\(author,'author-after-death'\),baseline\)/)
 assert.match(source,/await moveToDeath\(game,true\)[\s\S]*?assert\.deepEqual\(await rawSaves\(game\),predecessor\)[\s\S]*?await game\.locator\('#lab-session-action-play'\)\.click\(\)[\s\S]*?assert\.deepEqual\(await rawSaves\(game\),predecessor\)/)
 assert.doesNotMatch(source,/localStorage\.(?:setItem|removeItem)|sessionStorage\.(?:setItem|removeItem)/)
})
test('observer protocol orders readiness, pause capture, first/later resume receipt and cleanup',async()=>{
 const calls=[],paused=motion(60),first=motion(65,'Pausar'),later=motion(66,'Pausar')
 const evaluations=[undefined,motion(59,'Pausar'),[paused,paused,paused],first,later,undefined]
 const page={
  async evaluate(fn){calls.push(['evaluate',fn.toString()]);return evaluations.shift()},
  async waitForFunction(fn,arg){calls.push(['wait',fn.toString(),arg])}
 }
 const proof=await observeStudioPauseClock(page)
 await assert.rejects(proof.resumed(),/pause must be measured/)
 await proof.paused()
 assert.deepEqual(await proof.resumed(),{paused,first,later,delta:5,pausedRenders:3})
 await proof.dispose()
 assert.equal(evaluations.length,0)
 const waits=calls.filter(row=>row[0]==='wait')
 assert.equal(waits.length,4);assert.equal(waits[1][2],59);assert.equal(waits[3][2],65)
 assert.match(calls[0][1],/requestAnimationFrame/)
 assert.match(calls[0][1],/MutationObserver/)
 assert.match(calls.at(-1)[1],/dispose/)
})
