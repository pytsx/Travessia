import {randomStream} from '@travessia/engine/motor-learning'
const domains={train:100000,validation:200000,blind:300000}
export function condition(split,i,fast=false){
  if(!Object.hasOwn(domains,split)||!Number.isInteger(i)||i<0||i>=100000)throw RangeError('Partição inválida')
  const seed=domains[split]+i,r=randomStream(seed)
  const range=(a,b)=>a+(b-a)*r()
  const kinds=['walk','oblique','rear','side','slope','steps','double','barrier','balance','shoulder','brake','turn']
  const kind=kinds[i%kinds.length]
  const angle={rear:180,walk:165,side:90,oblique:-45,turn:140,brake:178}[kind]??0
  return {seed,split,kind,model:r()>.5?'man':'woman',force:kind==='balance'?0:Math.floor(range(44,125))+({train:.125,validation:.375,blind:.625})[split],
    angle:range(angle-15,angle+15)*(r()>.5?-1:1),walk:['walk','turn','shoulder','brake','balance','steps'].includes(kind),
    terrain:['slope','steps'].includes(kind)?kind:'flat',slope:range(-16,16),obstacle:kind==='barrier'?range(.12,.65):0,
    stepHeight:range(.07,.15),mass:range(.87,1.18),scale:range(.95,1.06),friction:range(.5,1.25),speed:fast?range(.72,split==='blind'?3.6:3.15):range(.72,1.55),...(fast?{fast:true}:{}),
    site:kind==='shoulder'?'shoulder_r':kind==='double'?'chest':'pelvis',repeat:kind==='double',turn:kind==='turn'?1:0}
}

// Frozen benchmarks. A reviewed frame from these panels never becomes a
// training example. Keep the full generator here for both UI and headless.
export const panels=Object.freeze({historical:72000,outside:24000,fresh:45000,shift:3600})
export function benchmark(panel,j){
  if(!Object.hasOwn(panels,panel)||!Number.isInteger(j)||j<0||j>=48)throw RangeError('Ensaio reservado inválido')
  const c=condition('blind',panels[panel]+343*j,true)
  if(panel==='historical'||panel==='fresh')return c
  const high=Math.floor(j/12)%2
  return {...c,mass:high?1.27:.79,scale:high?1.1:.91,
    slope:Math.sign(c.slope)*19,stepHeight:.18,speed:c.walk?3.32+j%7*.04:c.speed}
}
export function isBenchmark(c){
  return c?.split==='blind'&&Object.entries(panels).some(([key,start])=>{
    const index=(c.seed-300000-start)/343
    return Number.isInteger(index)&&index>=0&&index<48&&JSON.stringify(c)===JSON.stringify(benchmark(key,index))
  })
}
