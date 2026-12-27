// Test-only A/B. The real Selva materials/geometry, lights and renderer stay
// intact; only the dedicated architectural stone finish is borrowed.
import {surfacePool,surfaceRecipe,surfaceBytes} from '@travessia/engine/pbr-surfaces'

export const stonePilotRecipe=surfaceRecipe({version:1,preset:'stone',seed:78145,
  color:'#77706c',accent:'#bcb0a6',roughness:.82,metalness:0,relief:.38,
  normal:.85,scale:1.5,variation:.72,dirt:.13,wear:.08,opacity:1})

export function beginStonePilot(view,quality=1){
  if(view?.game?.i!==0||!view.scene||!view.art?.tex?.tiles[1]||!view.animateLevel?.daylight)
    throw Error('A/B restricted to the resident Selva scene')
  const scene=view.scene,rig=view.animateLevel.daylight
  const targets=[]
  scene.traverse(mesh=>{
    const mat=mesh.material
    // Exact dedicated cenarios.js stone material; no terrain shader, flora,
    // generic Art.mat, armor, emissive material or gameplay object is selected.
    if(mesh.isMesh&&mat?.isMeshPhongMaterial&&mat.map===view.art.tex.tiles[1]&&
      mat.shininess===13&&mat.color.getHex()===0x908887&&!mat.transparent&&mesh.geometry?.attributes.uv)
      targets.push({mesh,material:mat})
  })
  if(!targets.length||new Set(targets.map(t=>t.material)).size!==1)throw Error('Expected one dedicated architectural stone material')
  const pool=surfacePool({budgetBytes:surfaceBytes(quality)})
  const start=performance.now(),handle=pool.acquire(stonePilotRecipe,quality)
  const generationMs=performance.now()-start
  let active=false,disposed=false
  function use(value){
    if(disposed)throw Error('Material pilot disposed')
    if(view.scene!==scene)throw Error('Do not change the resident scene during A/B')
    if(active===value)return
    if(value)rig.bindMaterial(handle.material)
    for(const t of targets)t.mesh.material=value?handle.material:t.material
    active=value
    // Use existing layered atmosphere/daylight material hooks and same
    // shadow settings. Refresh cache symmetrically; no shape or physics edits.
    rig.invalidate()
    view.display?.post?.reset()
  }
  function stats(){return {active,disposed,generationMs,quality,targets:targets.length,
    instances:targets.reduce((n,t)=>n+(t.mesh.isInstancedMesh?t.mesh.count:1),0),
    pool:{...pool.stats}}}
  return {use,stats,dispose(){
    if(disposed)return
    // Always restore borrowed stock materials first, including on abort.
    for(const t of targets)t.mesh.material=t.material
    active=false;handle.release();pool.dispose();disposed=true
    rig.invalidate();view.display?.post?.reset()
  }}
}
