// Ownership metadata only. Signed samples, interpolation and volume remain
// entirely in voxel-world. A lease is a sparse min constraint on the permanent
// field. Min is idempotent and commutative, including equal/coincident cuts.
import { stimulusLimits } from './physical-stimuli.js'
import { data, fields, freeze, integer } from './attributes/contract.js'

export const maxLeases=8
export const maxSnapshotText=262144
const ownerId=/^[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}\/[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,63}$/
const check=value=>{if(!value)throw RangeError('Invalid signed voxel ownership')}
const byOwner=(a,b)=>a.owner<b.owner?-1:a.owner>b.owner?1:0
export function timeline(tick,seen,leases){
  return {tick,seen:[...seen].sort(),leases:[...leases.values()].sort(byOwner)}
}

export function readTimeline(input,{recipe,coords,editable,maxId,maxDeltas,revision}){
  try{
    const row=data(input,maxDeltas*5+stimulusLimits.operations+128)
    fields(row,'timeline',['tick','seen','leases'])
    const {tick,seen,leases}=row
    check(recipe.brush&&integer(tick,1,stimulusLimits.tick)&&Array.isArray(seen)&&
      integer(seen.length,1,Math.min(revision,stimulusLimits.operations))&&
      seen.every((id,i)=>typeof id==='string'&&ownerId.test(id)&&(!i||seen[i-1]<id))&&
      Array.isArray(leases)&&leases.length<=maxLeases)
    let total=0
    for(const [i,lease] of leases.entries()){
      fields(lease,'lease',['owner','start','expires','material','cuts'])
      const {owner,start,expires,material,cuts}=lease
      check(seen.includes(owner)&&(!i||leases[i-1].owner<owner)&&integer(start,1,tick)&&
        integer(expires,start+1,Math.min(stimulusLimits.tick,start+stimulusLimits.durationTicks))&&
        recipe.materials.includes(material)&&Array.isArray(cuts)&&cuts.length>0)
      total+=cuts.length
      check(total<=maxDeltas)
      const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
      for(const [j,pair] of cuts.entries()){
        check(Array.isArray(pair)&&pair.length===2)
        const [id,d]=pair
        check(integer(id,0,maxId)&&editable(...coords(id))&&(!j||cuts[j-1][0]<id)&&
          integer(d,-768,444)&&Math.abs(d)>=32)
        coords(id).forEach((v,k)=>{lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v)})
      }
      check(hi.every((v,k)=>v-lo[k]<=9))
    }
    return {tick,seen:new Set(seen),leases:new Map(leases.map(l=>[l.owner,freeze(l)]))}
  }catch{throw RangeError('Invalid signed voxel ownership')}
}

export function composeCuts(permanent,leases,baseAt){
  if(!leases.size)return permanent
  const result=new Map(permanent)
  for(const {cuts} of leases.values())for(const [id,cap] of cuts){
    const base=baseAt(id),[d,m]=result.get(id)??base
    if(cap>=d)continue
    if(cap===base[0]&&m===base[1])result.delete(id)
    else result.set(id,Object.freeze([cap,m]))
  }
  return result
}
export function effectiveChanges(ids,before,after){
  const changes=new Set()
  for(const id of ids){
    const a=before.get(id),b=after.get(id)
    if(a?.[0]!==b?.[0]||a?.[1]!==b?.[1])changes.add(id)
  }
  return changes
}
export function intersectsCut(regions,leases,boundsFor){
  for(const {cuts} of leases.values()){
    const b=boundsFor(cuts.map(p=>p[0]))
    if(regions.some(({bounds:a})=>a.min.every((v,i)=>v<=b.max[i]&&a.max[i]>=b.min[i])))return true
  }
  return false
}
