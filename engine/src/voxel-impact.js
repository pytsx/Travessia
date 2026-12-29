// Bounded planning over the field's own signed brush and tetrahedral meter.
// No new meshing, mutation, physics or inventory. Residual grains leave via
// an explicit sink, never as rounding credit available to a second event.
import { stimulusLimits } from './physical-stimuli.js'
import { materialResponse, prototypeResistance } from './physical-materials.js'

const denied = reason => ({denied:true,reason})
const overlap = (a,b) => a.min.every((v,i)=>v<=b.max[i] && a.max[i]>=b.min[i])

// Find an affordable signed radius, always testing the full brush first.
// Integer SDF plateaus are allowed. No rounding *up* to a full sample.
function fit(radius,attempt){
  let low=0,high=radius,best=null
  for(let i=0;i<10;i++){
    const r=i===0?radius:(low+high)/2
    const proposal=attempt(r)
    if(!proposal)high=r
    else{
      if(proposal.effort.volumeM3>0)best=proposal
      if(i===0)break
      low=r
    }
  }
  return best
}

export function planSdfImpact({request,stimulus:s,recipe,dims,values,brush,boundsFor,seen,sample,materialMoistureAt}){
  const key=s.sourceId+'/'+s.eventId
  if(seen.has(key))return denied('duplicate')
  if(seen.size>=stimulusLimits.operations)return denied('quota')
  if(s.mode!=='impact')return denied('unsupported')
  if(!s.energyJ)return denied('insufficient-work')
  const size=recipe.cellSize,radius=s.radiusM/size
  if(radius>3)return denied('brush-budget')
  const centerAt=p=>{
    if(!Array.isArray(p)||p.length!==3||![p[0],p[1],p[2]].every(Number.isFinite))return null
    const point=p.map((x,i)=>x/size+(i===1?0:dims[i]/2))
    return point.every((x,i)=>x-radius>=1&&x+radius<=dims[i]-1)?point:null
  }
  const center=centerAt(s.positionM),transfer=Object.hasOwn(request,'destinationM')
  const destination=transfer?centerAt(request.destinationM):null
  if(!center||transfer&&!destination)return denied('outside')
  // Trusted host state sampled once at the committed physical contact. No
  // per-request moisture override, no change to native restitution/friction.
  const moisture=materialMoistureAt?.(s.positionM,s.tick)
  if(moisture!==undefined&&(!Number.isFinite(moisture)||moisture<0||moisture>1))return denied('invalid-material-state')
  if(transfer&&sample(...destination.map(Math.round))[0]>0)return denied('solid-destination')
  // Select material from actual removed tetrahedra, never a caller-supplied
  // visual ID. A mixed removal needs a multi-material transport policy.
  const dig=fit(radius,r=>{
    const proposal=brush(values,{mode:'dig',center,radius:r,material:0,strictMaterial:true})
    if(!proposal.effort.volumeM3)return proposal
    const {materials,volumeM3,requiredJ,materialConflict}=proposal.effort
    if(materialConflict||materials.length!==1)return null
    const id=materials[0].id,profile=recipe.mechanics.profiles[id],resistance=prototypeResistance[id]
    if(!resistance)return null
    const response=materialResponse(s,profile,resistance,{availableM3:volumeM3,...(moisture===undefined?{}:{moisture})})
    if(response.kind!=='remove'||volumeM3>response.volumeM3||requiredJ>response.workJ+1e-9)return null
    return {...proposal,id,profile,response}
  })
  if(!dig)return denied('insufficient-work-or-material')
  const {id,profile,response,changed,next}=dig
  const sourceBounds=boundsFor(changed),regions=[{mode:'dig',bounds:sourceBounds}]
  const removedM3=dig.effort.volumeM3
  let depositedM3=0,workJ=dig.effort.requiredJ,final=next,materials=dig.effort.materials
  if(transfer){
    const fill=fit(radius,r=>{
      const p=brush(next,{mode:'fill',center:destination,radius:r,material:recipe.materials.indexOf(id),strictMaterial:true})
      if(p.effort.materialConflict||p.effort.volumeM3>removedM3||workJ+p.effort.requiredJ>response.deliveredJ-response.onsetJ)return null
      if(p.changed.size&&overlap(sourceBounds,boundsFor(p.changed)))return null
      return p
    })
    if(!fill)return denied('no-deposit')
    regions.push({mode:'fill',bounds:boundsFor(fill.changed)})
    for(const sample of fill.changed)changed.add(sample)
    depositedM3=fill.effort.volumeM3
    workJ+=fill.effort.requiredJ
    materials=Object.freeze([...materials,...fill.effort.materials])
    final=fill.next
  }
  const sinkM3=removedM3-depositedM3,density=profile.densityKgM3
  const ledger=Object.freeze({version:1,owner:key,material:id,removedM3,removedKg:removedM3*density,
    depositedM3,depositedKg:depositedM3*density,sinkM3,sinkKg:sinkM3*density,
    inputJ:s.energyJ,...(moisture===undefined?{}:{moisture}),onsetJ:response.onsetJ,workJ,remainingJ:Math.max(0,s.energyJ-response.onsetJ-workJ)})
  const effort=Object.freeze({volumeM3:removedM3+depositedM3,requiredJ:workJ,spentJ:0,materials})
  return {key,next:final,changed,regions,effort,ledger,response}
}
