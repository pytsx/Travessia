// Real non-test artifacts. No render mutation, no lab; this gate verifies
// actual entrypoints and preserved profile API before selecting a game.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const base=process.env.DIVINA_RELEASE_HTML??'dist/index.html'
const research=process.env.DIVINA_RESEARCH_HTML??'dist/research-preview.html'
const normal=['Mundo aberto','Campanha','Modo livre','Opções','Créditos']
const experimental=['Mundo aberto','Campanha','Modo livre','Selva voxel (experimental)','Selva voxel · 24 m (experimental)','Guardas Dízimos (Max · experimental)','Opções','Créditos']
const denied=['dizimo-body','heightfield-impact','brasa-impact','materialPlayground','voxelStreamed','voxelSelvaBlend','voxelSelvaFar','voxelSelvaStreamedNatural','voxelSelvaNatural','voxelSelvaFine','voxelSelva','voxelWorld']
const fullPath=file=>pathToFileURL(resolve(file))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
 for(const [file,query,menu] of [[base,'profile=1',normal],[base,denied.map(k=>k+'=1').join('&')+'&profile=1&fps=1',normal],[research,'profile=1',experimental],[research,'voxelSelvaFar=1&profile=1',['Prévia · Selva Escura — cobertura distante 24 m','Opções','Créditos']]]){
  const page=await newNativeAudioPage(browser,{offline:true,viewport:{width:800,height:500}})
  try{
   const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
   const url=fullPath(file);url.search=query;await page.goto(url.href)
   await page.waitForFunction(()=>document.querySelectorAll('#menu button').length>0)
   assert.deepEqual(await page.locator('#menu button').allTextContents(),menu)
   assert.deepEqual(await page.evaluate(()=>[typeof window.lab,typeof window.travessiaStats]),['undefined','function'])
   assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  }finally{await page.close()}
 }
 console.log('Release/research actual menu and diagnostics PASS')
}finally{await browser.close()}
