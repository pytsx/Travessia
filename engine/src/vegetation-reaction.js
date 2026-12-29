import { fixedStep } from './core.js'
import { physicalStimulus, stimulusLimits } from './physical-stimuli.js'
import { advanceOverdampedAxis } from './elastic-response.js'

const MAX = 256, EMPTY = Object.freeze([])
const TYPES = Object.freeze(['grass','bush','tree'])
const ID_PATTERN = /^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}$/
const validId = id => typeof id === 'string' && ID_PATTERN.test(id)
const range = (n,a,b) => Number.isFinite(n) && n >= a && n <= b
const check = v => { if (!v) throw new RangeError('Invalid vegetation reaction') }
const canonicalProfiles=new WeakSet()
export function defineVegetationReactionProfile(p){if(canonicalProfiles.has(p))return p
  check(p!=null && typeof p==='object')
  const {massKg,attackRate,recoveryRate,maxDeflectionM,pressureM,maxSpeedMps,maxImpulseNs,impactEnergyLimitJ=null} = p
  check(range(massKg,.001,500) && range(recoveryRate,.1,80) && range(attackRate,.2,100) &&
    attackRate > recoveryRate+.01 && range(maxDeflectionM,.001,2) && range(pressureM,0,maxDeflectionM) &&
    range(maxSpeedMps,.01,10) && range(maxImpulseNs,.001,1000)&&(impactEnergyLimitJ===null||range(impactEnergyLimitJ,.000001,1e9)))
  // Effective tip mass/stiffness/damping for presentation, not measured plant mass.
  const result=Object.freeze({massKg,attackRate,recoveryRate,stiffnessNpm:massKg*attackRate*recoveryRate,
    dampingNsPm:massKg*(attackRate+recoveryRate),maxDeflectionM,pressureM,maxSpeedMps,maxImpulseNs,...(impactEnergyLimitJ===null?{}:{impactEnergyLimitJ}),
    a:Math.exp(-attackRate*fixedStep),b:Math.exp(-recoveryRate*fixedStep)});canonicalProfiles.add(result);return result
}
const profile=defineVegetationReactionProfile
export const vegetationProfiles = Object.freeze({
  grass:profile({massKg:.045,attackRate:24,recoveryRate:6,maxDeflectionM:.26,pressureM:.18,maxSpeedMps:2.2,maxImpulseNs:.08}),
  bush:profile({massKg:.3,attackRate:20,recoveryRate:7,maxDeflectionM:.45,pressureM:.22,maxSpeedMps:1.8,maxImpulseNs:.35}),
  tree:profile({massKg:4,attackRate:15,recoveryRate:4,maxDeflectionM:.16,pressureM:.04,maxSpeedMps:1,maxImpulseNs:4}),
})
const unit = d => d != null && d.length===3 && Number.isFinite(d[0]) && Number.isFinite(d[1]) &&
  Number.isFinite(d[2]) && Math.abs(Math.hypot(d[0],d[1],d[2])-1)<=1e-6
const keyOf = s => s.sourceId+'/'+s.eventId
const tickOK = tick => Number.isSafeInteger(tick) && tick>=0 && tick<=stimulusLimits.tick

// A horizontal radial/conical impact over the existing spherical energy packet.
// The host enumerates actual spatial authoring rows; no world scan or VFX inference.
// Coarse grass strata distribute the visible response rather than spending the whole
// packet on adjacent blades. Caps apply before visibility/native contact queries.
export function vegetationAreaCandidates(input,{halfAngleRad,heightM,query,visible}){
 const s=physicalStimulus(input)
 check(s.mode==='impact'&&range(halfAngleRad,.01,Math.PI)&&range(heightM,.01,8)&&typeof query==='function'&&typeof visible==='function')
 const [x,y,z]=s.positionM,[fx,,fz]=s.direction,n=Math.hypot(fx,fz)
 check(n>1e-6)
 const cos=Math.cos(halfAngleRad),rad=s.radiusM,pools=[new Map(),new Map(),new Map()],caps=[48,16,8]
 let scanned=0,occluded=0
 const offer=(id,profile,px,py,pz,owner=null,structuralProfile=null)=>{
  if(scanned>=8192)return;scanned++
  const t=TYPES.indexOf(profile);check(t>=0&&typeof id==='string'&&Number.isFinite(px)&&Number.isFinite(py)&&Number.isFinite(pz))
  const dx=px-x,dz=pz-z,dy=py-y,h2=dx*dx+dz*dz,d2=h2+dy*dy
  if(d2>=rad*rad||Math.abs(dy)>heightM||h2<.000001)return
  const h=Math.sqrt(h2);if(halfAngleRad<Math.PI&&(dx*fx+dz*fz)/(h*n)<cos)return
  check(validId(id));const distance=Math.sqrt(d2)
  // Radial direction in world space. Preserve one packet and one group/plant.
  // Effective interception area, calibrated in relative square metres, not mass.
  const falloff=1-distance/rad,weight=falloff*falloff*[.02,.25,1][t],key=t===0?Math.floor(px)*2000001+Math.floor(pz):id
  const old=pools[t].get(key)
  if(!old||weight>old.weight||weight===old.weight&&id<old.id)pools[t].set(key,{id,profile,weight,dx,dz,h,px,py,pz,owner,structuralProfile})
 }
 query(x,z,rad,offer)
 const candidates=[]
 for(let t=0;t<3;t++){
  // Test at most twice each acceptance quota. No expensive raycast for
  // every grass row. Out-of-budget plants remain untouched.
  const ranked=[...pools[t].values()].sort((a,b)=>b.weight-a.weight||(a.id<b.id?-1:a.id>b.id?1:0))
  let count=0
  for(let i=0;i<Math.min(ranked.length,caps[t]*2)&&count<caps[t];i++){
   const c=ranked[i]
   if(!visible(s.positionM,{x:c.px,y:c.py,z:c.pz},c.owner)){occluded++;continue}
   candidates.push({id:c.id,profile:c.profile,weight:c.weight,direction:[c.dx/c.h,0,c.dz/c.h],structuralProfile:c.structuralProfile});count++
  }
 }
 return {candidates,scanned,occluded}
}

export function createVegetationReaction({capacity=MAX,receiptCapacity=stimulusLimits.operations,
  initialTick=0,profiles=vegetationProfiles,allowStructuralProfiles=false}={}) {
  check(Number.isSafeInteger(capacity)&&range(capacity,1,MAX)&&typeof allowStructuralProfiles==='boolean'&&Number.isSafeInteger(receiptCapacity)&&
    range(receiptCapacity,1,stimulusLimits.operations)&&tickOK(initialTick)&&profiles!=null&&typeof profiles==='object')
  const types=Object.keys(profiles);check(types.length<=32&&TYPES.every(name=>types.includes(name))&&types.every(validId));const ps=types.map(name=>profile(profiles[name]))
  const x=new Float64Array(capacity*3),v=new Float64Array(capacity*3),target=new Float64Array(capacity*3)
  const type=new Uint8Array(capacity),ids=new Array(capacity).fill(null),active=new Map(),receipts=new Map(),structural=allowStructuralProfiles?new Array(capacity).fill(null):null
  const order=new Int16Array(MAX),slots=new Int16Array(MAX),weights=new Float64Array(MAX)
  const stateBytes=x.byteLength+v.byteLength+target.byteLength+type.byteLength+order.byteLength+slots.byteLength+weights.byteLength
  let last=initialTick,open=0,revision=0,disposed=false
  const slotProfile=i=>structural?.[i]??ps[type[i]]
  function live(){check(!disposed)}
  // Validate ALL input before changing state, stable sort without a per-tick array.
  function validate(candidates,pressure){
    check(Array.isArray(candidates)&&candidates.length<=MAX)
    for(let n=0;n<candidates.length;n++){
      const c=candidates[n],p=types.indexOf(c?.profile)
      check(validId(c?.id)&&p>=0&&range(c.weight,0,1)&&(pressure?unit(c.direction):c.direction===undefined||unit(c.direction))&&(c.structuralProfile==null||allowStructuralProfiles&&canonicalProfiles.has(c.structuralProfile))&&(c.impulseScale===undefined||!pressure&&candidates.length===1&&range(c.impulseScale,0,1)))
      const old=active.get(c.id)
      check(old===undefined||type[old]===p&&(structural?.[old]??null)===(c.structuralProfile??null))
      let j=n
      while(j>0&&c.id<candidates[order[j-1]].id){order[j]=order[j-1];j--}
      order[j]=n
    }
    for(let n=1;n<candidates.length;n++)check(candidates[order[n-1]].id!==candidates[order[n]].id)
  }
  function admit(c){
    const old=active.get(c.id)
    if(old!==undefined)return old
    for(let i=0;i<capacity;i++)if(ids[i]===null){
      ids[i]=c.id; type[i]=types.indexOf(c.profile);if(structural)structural[i]=c.structuralProfile??null;active.set(c.id,i)
      return i
    }
    return -1
  }
  function release(i){
    active.delete(ids[i]);ids[i]=null;type[i]=0;if(structural)structural[i]=null
    for(let j=i*3;j<i*3+3;j++)x[j]=v[j]=target[j]=0
  }
  function clampVelocity(j,p){
    const speed=Math.hypot(v[j],v[j+1],v[j+2])
    if(speed>p.maxSpeedMps){const g=p.maxSpeedMps/speed;v[j]*=g;v[j+1]*=g;v[j+2]*=g}
  }
  function begin(tick,grounded=false,candidates=EMPTY){
    live();check(!open&&tickOK(tick)&&tick===last+1&&typeof grounded==='boolean')
    validate(candidates,true)
    target.fill(0);open=tick
    if(!grounded)return 0
    let n=0
    for(let k=0;k<candidates.length;k++){
      const c=candidates[order[k]]
      if(c.weight===0||(c.structuralProfile??ps[types.indexOf(c.profile)]).pressureM===0)continue
      const i=admit(c);if(i<0)continue
      const j=i*3, magnitude=slotProfile(i).pressureM*c.weight
      const norm=Math.hypot(c.direction[0],c.direction[1],c.direction[2])
      target[j]=c.direction[0]*magnitude/norm;target[j+1]=c.direction[1]*magnitude/norm;target[j+2]=c.direction[2]*magnitude/norm;n++
    }
    return n
  }
  // The bus must split total available J across terrain and vegetation.
  // The vegetative resolver does not infer energy from damage or VFX.
  function impact(input,availableJ,candidates=EMPTY){
    live();check(open!==0)
    const s=physicalStimulus(input)
    check(range(availableJ,0,s.energyJ))
    const denied=reason=>({status:'denied',reason,accepted:0,allocatedJ:availableJ,appliedJ:0,unappliedJ:availableJ})
    if(s.mode!=='impact')return denied('unsupported')
    if(s.tick!==open)return denied('stale')
    const key=keyOf(s),signature=JSON.stringify(s)+'/'+availableJ
    if(receipts.has(key))return denied(receipts.get(key)===signature?'duplicate':'conflict')
    if(receipts.size>=receiptCapacity)return denied('quota')
    validate(candidates,false)
    let count=0,totalWeight=0
    if(availableJ>0)for(let k=0;k<candidates.length;k++){
      const c=candidates[order[k]];if(c.weight===0)continue
      const i=admit(c);if(i<0)continue
      slots[count]=i;order[count]=order[k];weights[count++]=c.weight;totalWeight+=c.weight
    }
    // Remember even no-admission packets, so newly resident plants cannot
    // apply previously rejected impulses on replay.
    receipts.set(key,signature)
    if(!count)return denied('no-admission')
    let remaining=availableJ,appliedJ=0

    for(let n=0;n<count;n++){
      const d=candidates[order[n]].direction??s.direction,norm=Math.hypot(...d),dx=d[0]/norm,dy=d[1]/norm,dz=d[2]/norm,j=slots[n]*3,p=slotProfile(slots[n])
      const share=n===count-1?remaining:Math.min(remaining,availableJ*(weights[n]/totalWeight))
      remaining=Math.max(0,remaining-share)
      if(share<=0)continue
      const before=v[j]*v[j]+v[j+1]*v[j+1]+v[j+2]*v[j+2]
      const limit=p.impactEnergyLimitJ,coupled=limit===undefined?share:share*limit/(share+limit),dot=v[j]*dx+v[j+1]*dy+v[j+2]*dz,twice=2*coupled/p.massKg
      if(twice===0)continue
      const root=Math.sqrt(dot*dot+twice)
      // Solve kinetic-energy change, not a second sqrt(2J/m) on existing velocity.
      const requested=dot>=0?twice/(root+dot):root-dot
      // Unknown-momentum energy packet gets a conservative effective-tip
      // impulse bound. Otherwise infinitesimal energy could reverse a fast tip.
      const packetCap=s.impulseNs===null?Math.sqrt(2*p.massKg*coupled):s.impulseNs*(candidates[order[n]].impulseScale??(share/s.energyJ))
      const dv=Math.min(requested,p.maxImpulseNs/p.massKg,packetCap/p.massKg)
      v[j]+=dx*dv;v[j+1]+=dy*dv;v[j+2]+=dz*dv;clampVelocity(j,p)
      const after=v[j]*v[j]+v[j+1]*v[j+1]+v[j+2]*v[j+2]
      appliedJ+=Math.max(0,.5*p.massKg*(after-before))
    }
    appliedJ=Math.min(availableJ,appliedJ)
    return {status:'committed',accepted:count,allocatedJ:availableJ,appliedJ,unappliedJ:availableJ-appliedJ}
  }
  function advance(tick){
    live();check(open!==0&&tick===open)
    let changed=false
    for(let i=0;i<capacity;i++){
      if(ids[i]===null)continue
      const j=i*3,p=slotProfile(i),ox=x[j],oy=x[j+1],oz=x[j+2]
      for(let k=j;k<j+3;k++){
        if(target[k]!==0)x[k]-=target[k]
        advanceOverdampedAxis(x,v,k,p.attackRate,p.recoveryRate,p.a,p.b)
        if(target[k]!==0)x[k]+=target[k]
      }
      const length=Math.hypot(x[j],x[j+1],x[j+2])
      if(length>p.maxDeflectionM){
        const gain=p.maxDeflectionM/length;x[j]*=gain;x[j+1]*=gain;x[j+2]*=gain
        const outward=(x[j]*v[j]+x[j+1]*v[j+1]+x[j+2]*v[j+2])/(p.maxDeflectionM*p.maxDeflectionM)
        if(outward>0){v[j]-=x[j]*outward;v[j+1]-=x[j+1]*outward;v[j+2]-=x[j+2]*outward}
      }
      clampVelocity(j,p)
      if(target[j]===0&&target[j+1]===0&&target[j+2]===0&&
        Math.hypot(x[j],x[j+1],x[j+2])<1e-6&&Math.hypot(v[j],v[j+1],v[j+2])<1e-5)release(i)
      if(x[j]!==ox||x[j+1]!==oy||x[j+2]!==oz)changed=true
    }
    if(changed)revision++
    last=tick;open=0
    return changed
  }
  // Reused host scratch output: no model mutation, no render-slot identity.
  function sample(id,out,offset=0){
    live();check(out!=null&&Number.isSafeInteger(offset)&&offset>=0&&out.length>=offset+3)
    const i=active.get(id)
    if(i===undefined){out[offset]=out[offset+1]=out[offset+2]=0;return false}
    const j=i*3;out[offset]=x[j];out[offset+1]=x[j+1];out[offset+2]=x[j+2];return true
  }
  function kineticJ(id){live();const i=active.get(id);if(i===undefined)return 0;const j=i*3;return  .5*slotProfile(i).massKg*(v[j]*v[j]+v[j+1]*v[j+1]+v[j+2]*v[j+2])}
  function clear(tick){
    x.fill(0);v.fill(0);target.fill(0);ids.fill(null);type.fill(0);structural?.fill(null);active.clear();receipts.clear();open=0;last=tick;revision++
  }
  function reset(tick=last){live();check(!open&&tickOK(tick));clear(tick)}
  function dispose(){if(!disposed){clear(last);disposed=true}}
  function forEachActive(fn){live();if(typeof fn!=='function')throw TypeError('Invalid active visitor');for(let i=0;i<capacity;i++)if(ids[i]!==null){const j=i*3;fn(ids[i],x[j],x[j+1],x[j+2])}}return Object.freeze({begin,impact,advance,sample,forEachActive,kineticJ,reset,dispose,stateBytes,
    get tick(){return last},get revision(){return revision},get activeCount(){return active.size},
    get receiptCount(){return receipts.size},get disposed(){return disposed}})
}
