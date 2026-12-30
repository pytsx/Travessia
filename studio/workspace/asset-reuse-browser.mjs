// Actual editor, trusted file inputs and native JSON/HTML downloads.
// No lab mutation. Models are valid GLB; padding drives the existing byte
// budget without requiring expensive geometry or textures.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
import {triangle,document,makeGLB} from '../../tests/fixtures/studio-glb.mjs'
import {studioTerrainClick} from '../../tools/studio-workspace-test.mjs'
const MiB=1048576
const doc=document(),bin=new Uint8Array(10*MiB);bin.set(new Uint8Array(triangle.buffer));doc.buffers[0].byteLength=bin.length
const a=Buffer.from(makeGLB(doc,bin))
const altered=bin.slice();new Float32Array(altered.buffer)[3]=1.5
const b=Buffer.from(makeGLB(doc,altered))
assert(a.length*4>36*MiB);assert.equal(a.length,b.length);assert(!a.equals(b))
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1366,height:768}})
page.setDefaultTimeout(110000)
const errors=[],network=[]
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
const hash=async id=>{
 const [d]=await Promise.all([page.waitForEvent('download'),page.click(id)])
 try{return await readFile(await d.path(),'utf8')}finally{await d.delete()}
}
const save=async()=>JSON.parse(await hash('#lab-save'))
const waitLoaded=()=>page.waitForFunction(()=>document.querySelector('#lab-status')?.textContent==='Mundo carregado.'&&!document.querySelector('#lab-save')?.disabled)
async function load(value){
 // A new visible status before reopening prevents a stale success match.
 await hash('#lab-save')
 await page.setInputFiles('#lab-file',{name:'mesmo-mundo.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))})
 await waitLoaded()
}
async function upload(bytes){
 await page.setInputFiles('#lab-glb',{name:'mesmo-nome.glb',mimeType:'model/gltf-binary',buffer:bytes})
 await page.getByText('Clique no terreno para inserir o modelo. Esc cancela.').waitFor()
 await studioTerrainClick(page)
}
try{
 await page.goto(pathToFileURL(process.env.STUDIO_ASSET_REUSE_HTML??'dist/studio.html').href)
 await page.waitForSelector('#ws:not([inert])')
 await upload(a);const first=await save()
 assert.equal(first.entities.length,1)
 const aid=first.entities[0].asset;assert.equal(first.models[aid],a.toString('base64'))
 for(let i=0;i<4;i++){
  await load(first);assert.deepEqual(await save(),first)
 }
 await upload(b);const second=await save()
 assert.equal(second.entities.length,2)
 const bid=second.entities[1].asset;assert.notEqual(aid,bid)
 assert.equal(second.models[bid],b.toString('base64'))
 await upload(a);const third=await save();assert.equal(third.entities.length,3);assert.equal(third.entities[2].asset,aid)
 assert.equal(Object.keys(third.models).length,2)
 const aliases=structuredClone(third),alias='glb-99999'
 aliases.entities[2].asset=alias;aliases.models[alias]=aliases.models[aid]
 await load(aliases);assert.deepEqual(await save(),third)
 await page.click('#lab-undo');assert.deepEqual(await save(),third)
 await page.click('#lab-redo');assert.deepEqual(await save(),third)
 const html=await hash('#lab-publish')
 const packed=JSON.parse(html.split('id="travessia-world">')[1].split('</script>')[0])
 assert.deepEqual(packed,third)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('PASS · large real model 4 reopens, same filename different bytes, alias dedup, history, offline export')
}finally{await browser.close()}
