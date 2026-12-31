import assert from 'node:assert/strict'

// This gate changes only how the existing native fixed-step proof reaches the
// host. No browser polling timer and no extension of the original 15s window.
export function createHeldNativeGate({timeoutMs=15000}={}){
 let receipt,notify,timer,expired=false
 const waiting=new Promise(resolve=>{notify=resolve})
 return {
  observe(row){if(expired||receipt)return false;receipt=structuredClone(row);notify(receipt);return true},
  async wait({start,spells}){
   try{
    const row=await Promise.race([waiting,new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('Held input native fixed-step receipt timeout'))},timeoutMs)})])
    assert([row.start,row.delivered,row.time].every(Number.isFinite),'nonfinite held clock')
    assert.equal(row.start,start,'held trace start differs')
    assert(row.delivered>=start&&row.time>row.delivered+.04,'native held interval missing after trusted repeat')
    assert(Number.isInteger(row.tickCount)&&row.tickCount>=3,'insufficient native held ticks')
    assert(row.mode==='play'&&!row.queued&&row.rank===2&&row.spells===spells,'unexpected world/cast during held input')
    return row
   }finally{clearTimeout(timer);expired=true}
  }
 }
}
