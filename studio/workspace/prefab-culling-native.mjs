import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile,mkdir,writeFile} from 'node:fs/promises'
import {blank,validate} from '../world.js'
import {environmentDefaults} from '../environment.js'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
const out=process.env.STUDIO_CULL_PROOF??'dist/studio-prefab-cull-proof',errors=[],network=[];await mkdir(out,{recursive:true})
const entities=[],assets=['forest_oak_young','forest_oak_crooked','forest_oak_mature','forest_oak_spreading']
for(let x=-25;x<=25;x+=5)for(let z=-25;z<=20;z+=5)entities.push({id:entities.length+1,kind:'vegetation',asset:assets[((x+z+50)/5)%4],x,z,y:0,yaw:x*7.45,scale:1,solid:false})
const doc={...blank(),entities,relief:'flat',environment:{...environmentDefaults,mode:'outdoor',surface:'forest',hour:15,weather:'clear',hdr:false}};validate(doc)
async function open(file,mode){const p=await browser.newPage({viewport:{width:1366,height:768},offline:true,acceptDownloads:true});p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});await p.goto(pathToFileURL(file).href+'?vfxProof=1'+(mode==='A'?'&vegetationCull=0':''));return p}
const download=async(p,id)=>(await Promise.all([p.waitForEvent('download'),p.click('#'+id)]))[0],save=async p=>JSON.parse(await readFile(await(await download(p,'lab-save')).path(),'utf8'))
async function load(p,data){await p.setInputFiles('#lab-file',{name:'bosque.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await p.waitForFunction(()=>document.querySelector('#lab-status').textContent==='Mundo carregado.'||document.querySelector('#lab-status').hasAttribute('data-error'));assert.equal(await p.locator('#lab-status').getAttribute('data-error'),null)}
const state=p=>p.evaluate(()=>window.__studioVegetationTest.snapshot())
async function capture(p,mode,label){
 const first=await state(p);await p.waitForFunction(frame=>{const a=window.__studioVegetationTest.snapshot();return a.frame>=frame+3&&a.draws?.main.parts>0},first.frame,{polling:100})
 const rows=[]
 for(let i=0;i<3;i++){const row=await state(p);assert.equal(row.enabled,mode==='B');assert.equal(row.gl,0);rows.push(row);await p.waitForFunction(f=>window.__studioVegetationTest.snapshot().frame>f,row.frame,{polling:100})}
 assert(rows.every(r=>r.draws.main.parts===rows[0].draws.main.parts&&r.draws.main.triangles===rows[0].draws.main.triangles))
 await p.screenshot({path:out+'/'+mode+'-'+label+'.png'});console.log('Studio',mode,label,rows[0].draws)
 return rows
}
try{
 const result={},exported=out+'/bosque.html'
 for(const mode of ['A','B']){
  const p=await open('dist/test-workspace.html',mode);await p.waitForSelector('#ws:not([inert])');await load(p,doc)
  await p.waitForFunction(n=>window.__studioVegetationTest?.snapshot().objects.length===n,entities.length)
  const a=await capture(p,mode,'wide')
  await p.click('[data-entity="56"]');await p.click('#ws-focus');const b=await capture(p,mode,'focus')
  assert.equal(await p.evaluate(()=>window.__studioTransformTest.state().selected),56)
  await p.click('[data-entity="78"]');await p.click('#ws-focus');const c=await capture(p,mode,'other')
  const saved=await save(p);assert.deepEqual(saved.entities.map(e=>Object.fromEntries(Object.keys(entities[0]).map(k=>[k,e[k]]))),entities)
  if(mode==='B')await(await download(p,'lab-publish')).saveAs(exported)
  result[mode]={a,b,c,saved};await p.close()
 }
 let savedParts=0,savedTriangles=0
 for(const k of ['a','b','c']){
  const a=result.A[k][0],b=result.B[k][0];assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.cameraQuaternion,b.cameraQuaternion);assert.deepEqual(a.objects,b.objects)
  assert(b.draws.main.parts<=a.draws.main.parts);assert(b.draws.main.triangles<=a.draws.main.triangles);savedParts+=a.draws.main.parts-b.draws.main.parts;savedTriangles+=a.draws.main.triangles-b.draws.main.triangles
 }
 assert(savedParts>0&&savedTriangles>0);assert.deepEqual(result.A.saved,result.B.saved)
 const play=await open(exported,'B');await play.waitForFunction(()=>document.querySelector('#lab-player-position')?.value.includes('X'));assert.deepEqual(await play.evaluate(()=>JSON.parse(document.getElementById('travessia-world').textContent)),result.B.saved)
 await play.waitForFunction(()=>window.__studioVegetationTest?.snapshot().draws?.main.parts>0)
 const production=await capture(play,'B','published');await play.close()
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 await writeFile(out+'/receipt.json',JSON.stringify({savedParts,savedTriangles,result,production,errors,network},null,2));console.log({savedParts,savedTriangles})
}finally{await browser.close()}
