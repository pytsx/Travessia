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
