// Optional host adapter. Both renderer materials and construction geometry
// remain owned by their native public modules; the scene owns the leases.
import {buildArchitecture,finishes,planArchitecture} from '@travessia/engine/architecture'
import {surfaceRecipe,surfaceBytes} from '@travessia/engine/pbr-surfaces'
const record=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const fail=()=>{throw RangeError('Invalid architecture surface binding v1')}
export function validateSurfaceBinding(plan,definition){
  if(!record(definition)||definition.version!==1||Object.keys(definition).some(k=>!['version','slots'].includes(k))||!record(definition.slots))fail()
  const used=new Set(plan.parts.flatMap(p=>p.cap?[p.slot,p.cap.slot]:[p.slot]))
  const result={}
  for(const [slot,recipe] of Object.entries(definition.slots)){
    if(!Object.hasOwn(finishes,slot)||!used.has(slot))fail()
    const resolved=surfaceRecipe(recipe)
    // Keep the original architecture cast-shadow/alpha policy coherent.
    // Glass is the only transparent batch of this version. No refraction.
    if(slot!=='glass'&&resolved.opacity!==1)fail()
    result[slot]=resolved
  }
  return Object.freeze({version:1,slots:Object.freeze(result)})
}
export function buildSurfacedArchitecture(doc,definition,{pool,quality=1,...options}={}){
  if(!pool||typeof pool.acquire!=='function')throw TypeError('Host surface pool required')
  surfaceBytes(quality)
  const plan=planArchitecture(doc,options),binding=validateSurfaceBinding(plan,definition)
  const leases=[],materials={},release=()=>{for(const lease of leases.splice(0).reverse())lease.release()}
  let asset,disposed=false
  try{
    for(const [slot,recipe] of Object.entries(binding.slots)){
      const lease=pool.acquire(recipe,quality);leases.push(lease);materials[slot]=lease.material
    }
    asset=buildArchitecture(doc,{...options,materials})
  }catch(error){release();throw error}
  return Object.freeze({root:asset.root,plan:asset.plan,binding,dispose(){
    if(disposed)return;disposed=true
    try{asset.dispose()}finally{release()}
  }})
}
