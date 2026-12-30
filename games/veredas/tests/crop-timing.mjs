import assert from 'node:assert/strict'
import {advanceBed} from '../src/farming.js'

// Read-only oracle for the existing fixed-tick crop model. The live browser
// must still actually simulate through this tick; no state injection.
export function expectedCropMaturity(seed,bed,climatology,maxSeconds=180){
 if(!bed?.planted||!Number.isSafeInteger(bed.last)||bed.last%60!==0||!Number.isInteger(maxSeconds)||maxSeconds<1)throw RangeError('Invalid crop timing oracle')
 const forecast=structuredClone(bed),finish=forecast.last+maxSeconds*60
 while(forecast.growth<1&&forecast.last<finish)advanceBed(seed,forecast,forecast.last+60,climatology)
 if(forecast.growth!==1)throw Error('Crop did not reach maturity within simulated budget: '+JSON.stringify(forecast))
 return {tick:forecast.last,bed:forecast}
}


// Both actual browser scenarios use the same physical forecast, not
// independent arbitrary wall-time sleeps. A midpoint and maturity replay
// must match the live bed; wall time only detects an unresponsive renderer.
export async function waitForPredictedCrop(page,{seed,bed,climatology,returnTick,wallBudgetMs=360000}){
 const forecast=expectedCropMaturity(seed,bed,climatology)
 console.log('crop forecast after return',returnTick,bed.growth,forecast.tick)
 const wallDeadline=Date.now()+wallBudgetMs
 async function checkCropAt(due,ripe=false){
  await page.waitForFunction(({due,ripe})=>{const s=veredas.state(),bed=s.beds[0];return (ripe?bed.growth===1:bed.last>=due)||s.tick>due+120},
   {due,ripe},{timeout:Math.max(1,wallDeadline-Date.now())})
  const s=await page.evaluate(()=>veredas.state()),actual=s.beds[0]
  assert(actual.last>=due&&actual.last<=due+120,'actual crop missed its predicted simulation deadline')
  const replay=structuredClone(bed);advanceBed(seed,replay,actual.last,climatology)
  assert.deepEqual(actual,replay,'actual crop history must equal the deterministic forecast at its real tick')
  if(ripe)assert.equal(actual.growth,1,'actual crop failed to mature by the predicted simulation tick')
  else assert(actual.growth>bed.growth,'crop made no expected progress')
  console.log('Crop timing receipt',JSON.stringify({stage:ripe?'maturity':'midpoint',due,last:actual.last,tick:s.tick,growth:actual.growth,moisture:actual.moisture}))
 }
 const midway=Math.floor((bed.last+forecast.tick)/120)*60
 if(midway>bed.last&&midway<forecast.tick)await checkCropAt(midway)
 await checkCropAt(forecast.tick,true)
 return forecast
}
