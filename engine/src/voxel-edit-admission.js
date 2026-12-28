// Host-provided feet-relative-to-world actor capsules and existing native
// rigid object occupancy. This is a conservative edit admission rule, not
// a new solver or collision approximation for movement. No clock/teleport.
export function createVoxelEditAdmission({actors,rigidWorld}={}){
  if(typeof actors!=='function'||rigidWorld!==null&&typeof rigidWorld?.occupiesBounds!=='function')throw TypeError('Voxel edit occupancy host')
  return ({mode,bounds}={})=>{
    if(mode!=='dig'&&mode!=='fill')return false
    const {min,max}=bounds??{}
    if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3||
      ![...min,...max].every(Number.isFinite)||min.some((v,i)=>v>=max[i]))return false
    const current=actors()
    if(!Array.isArray(current)||current.length>120)return false
    for(const a of current){
      const {x,y,z,r,height}=a??{}
      if(![x,y,z,r,height].every(Number.isFinite)||r<=0||height<=0)return false
      const low=[x-r,y,z-r],high=[x+r,y+height,z+r]
      // The proposal already includes a conservative interpolation halo.
      // Touching is denied; neither dig nor fill may intersect a live actor.
      if(low.every((v,i)=>v<=max[i]&&high[i]>=min[i]))return false
    }
    return rigidWorld===null||rigidWorld.occupiesBounds(bounds)===false
  }
}
