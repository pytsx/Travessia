import {build} from 'esbuild'
import {writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {join} from 'node:path'

// Read only. A normal game build has no reference to this hook.
export async function watch(page){
  const {outputFiles}=await build({
    stdin:{contents:"import {observer} from './tools/body-campaign/observer.mjs';globalThis.bodyObserver=observer",resolveDir:process.cwd()},
    bundle:true,format:'iife',write:false,minify:true,
  })
  await page.addInitScript({content:outputFiles[0].text})
  await page.addInitScript(()=>{window.loads=[];window.bodyLog=(id,r)=>loads.push({id,...r})})
}
export async function saveLoads(page,out){
  const trace=await page.evaluate(()=>JSON.stringify(window.loads))
  writeFileSync(join(out,'loads.json.gz'),gzipSync(trace,{level:1}))
}
