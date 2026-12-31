import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {assertResearchReleaseFence,assertWaterPreviewFence} from '../build.mjs'
const meta=inputs=>({outputs:{'veredas.js':{inputs:Object.fromEntries(inputs.map(([p,n])=>[p,{bytesInOutput:n}]))}}})
test('Veredas release refuses emitted research implementation and traced source, not dead parsed modules or ordinary voxel authority',()=>{
 const native='engine/src/voxel-world.js'
 const paths=['engine/src/surface-basin.js','engine/src/surface-basin-view.js','games/veredas/src/conserved-basin-pilot.js','games/veredas/src/conserved-basin-presentation.js']
 assert.deepEqual([...assertResearchReleaseFence(meta([[native,211],...paths.map(p=>[p,0])]))],[native])
 for(const p of paths)assert.throws(()=>assertResearchReleaseFence(meta([[p,1]])),/Pesquisa de água/)
 assert.throws(()=>assertResearchReleaseFence(meta([[native,211]]),'research:water-basin:v1:'),/Identidade de pesquisa/)
})

test('dedicated vessel preview contains only its physical runtime, never the controlled test source',()=>{
 const paths=['engine/src/surface-basin.js','engine/src/surface-basin-view.js','games/veredas/src/conserved-basin-runtime.js','games/veredas/src/conserved-basin-vessel.js','games/veredas/src/conserved-basin-vessel-ui.js']
 const good=meta(paths.map(p=>[p,1]))
 assert.equal(assertWaterPreviewFence(good).size,paths.length)
 for(const p of paths)assert.throws(()=>assertResearchReleaseFence(meta([[p,1]])),/Pesquisa de água/)
 assert.throws(()=>assertWaterPreviewFence(meta([...paths.map(p=>[p,1]),['games/veredas/src/conserved-basin-pilot.js',1]])),/Fonte de teste/)
 assert.throws(()=>assertWaterPreviewFence(good,'veredas-native-pilot-explicit-40L-v1'),/Fonte de teste/)
 assert.throws(()=>assertWaterPreviewFence(good,'controlledSource'),/Fonte de teste/)
 assert.throws(()=>assertWaterPreviewFence(meta(paths.slice(1).map(p=>[p,1]))),/sem runtime/)
})

test('preview boot independently awaits each module, then constructs one runtime',async()=>{
 const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8')
 const begin=source.indexOf("const {createVesselPilot}=await import(")
 const end=source.indexOf('\n  }else if(__TEST__',begin)
 assert(begin>=0&&end>begin)
 // Execute the exact boot branch with Promise-returning stand-ins for
 // import(), so a missing ASI boundary fails before any renderer exists.
 const body=source.slice(begin,end).replaceAll("import(","loadModule(")
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor
 const run=new AsyncFunction('loadModule','game','data',`let basinPilot,mountVesselUI;${body};return {basinPilot,mountVesselUI}`)
 const game={},record={},runtime={},mount=()=>{},called=[]
 const result=await run(async path=>{
  called.push(path)
  if(path==='./conserved-basin-vessel.js')return {createVesselPilot(g,r){assert.equal(g,game);assert.equal(r,record);return runtime}}
  if(path==='./conserved-basin-vessel-ui.js')return {mountVesselUI:mount}
  assert.fail(path)
 },game,{surfaceBasinPilot:record})
 assert.deepEqual(called,['./conserved-basin-vessel.js','./conserved-basin-vessel-ui.js'])
 assert.equal(result.basinPilot,runtime);assert.equal(result.mountVesselUI,mount)
})

test('cultivation is a separately fenced opt-in preview with a distinct save slot',()=>{
 const paths=['engine/src/surface-basin.js','engine/src/surface-basin-view.js','games/veredas/src/conserved-basin-runtime.js','games/veredas/src/conserved-basin-vessel.js','games/veredas/src/conserved-basin-vessel-ui.js','games/veredas/src/conserved-basin-soil.js']
 const good=meta(paths.map(p=>[p,1])),slot='research:water-cultivation:v1:'
 assert.equal(assertWaterPreviewFence(good,slot,{cultivation:true}).size,paths.length)
 assert.throws(()=>assertWaterPreviewFence(good,'',{cultivation:true}),/sem contrato/)
 assert.throws(()=>assertWaterPreviewFence(meta(paths.slice(0,-1).map(p=>[p,1])),slot,{cultivation:true}),/sem contrato/)
 assert.throws(()=>assertWaterPreviewFence(good,slot),/Slot de cultivo/)
 assert.throws(()=>assertResearchReleaseFence(good),/Pesquisa de água/)
})

test('network of basins is a separate release-fenced preview with a different physical save',()=>{
 const paths=['engine/src/surface-basin.js','engine/src/surface-basin-view.js','games/veredas/src/conserved-basin-runtime.js','games/veredas/src/conserved-basin-vessel.js','games/veredas/src/conserved-basin-vessel-ui.js','games/veredas/src/conserved-basin-soil.js','games/veredas/src/conserved-basin-network.js','games/veredas/src/conserved-basin-domain.js']
 const good=meta(paths.map(p=>[p,1])),slot='research:water-network:v1:'
 assert.equal(assertWaterPreviewFence(good,slot,{network:true}).size,paths.length)
 assert.throws(()=>assertWaterPreviewFence(good,'',{network:true}),/sem contrato/)
 assert.throws(()=>assertWaterPreviewFence(good,slot),/Rede de água/)
 assert.throws(()=>assertResearchReleaseFence(good),/Pesquisa de água/)
})
