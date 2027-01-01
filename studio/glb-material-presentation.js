import {modelSurfaceSlotMeshes} from '@travessia/engine/assets'

// The native renderer owns the surface pool. Imported models retain their
// decoded resources; this owner only replaces explicitly authored materials
// on a single cloned instance and releases its own leases.
export function mountImportedSurfaceMaterials(instance,entity,library,pool){
 const links=(library?.bindings??[]).filter(link=>link.kind==='surface'&&link.target===entity.id)
 if(!links.length)return null
 if(entity.kind!=='glb'||entity.wind===true||instance.animate)throw Error('Material procedural exige uma superfície importada estática.')
 const ids=new Set(),meshes=new Set(),plans=[]
 // Validate every slot before taking a single lease or changing a mesh.
 for(const link of links){
  if(ids.has(link.anchor))throw Error('Vínculo de superfície importada repetido.')
  ids.add(link.anchor)
  const targets=modelSurfaceSlotMeshes(instance.root,link.anchor)
  const previous=targets.map(mesh=>{
   if(meshes.has(mesh))throw Error('Superfícies importadas sobrepostas.')
   meshes.add(mesh)
   return {mesh,material:mesh.material}
  })
  plans.push({link,previous})
 }
 const leases=[],applied=[]
 let disposed=false
 function dispose(){
  if(disposed)return
  disposed=true
  try{for(const {mesh,material} of applied.reverse())mesh.material=material}
  finally{for(const lease of leases.reverse())lease.release()}
 }
 try{
  // Resource acquisition is staged first, so a budget rejection leaves all
  // native donor/sibling and this instance's prior material references intact.
  for(const plan of plans){plan.lease=pool.acquire(plan.link.data,1);leases.push(plan.lease)}
  for(const plan of plans)for(const previous of plan.previous){
   applied.push(previous);previous.mesh.material=plan.lease.material
  }
  return Object.freeze({dispose})
 }catch(error){dispose();throw error}
}
