import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
// Actual editor import/place/enable/run/save/undo, not a fake consumer.
import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
function plant(weighted){
 // Small test-only authored leaf/plant card with explicit root/mid/tip
 // weights; no new distributed asset, no dependency on Divina's pack.
 const p=[-.07,0,0,.07,0,0,-.37,.6,0,.37,.6,0,-.055,1.2,0,.055,1.2,0]
 const indices=[0,1,2,2,1,3,2,3,4,4,3,5],weights=[0,0,.5,.5,1,1]
 const bytes=Buffer.alloc(p.length*4+indices.length*2+(weighted?weights.length*4:0))
 p.forEach((v,i)=>bytes.writeFloatLE(v,i*4));indices.forEach((v,i)=>bytes.writeUInt16LE(v,p.length*4+i*2));if(weighted)weights.forEach((v,i)=>bytes.writeFloatLE(v,p.length*4+indices.length*2+i*4))
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,...(weighted?{_BEND:2}:{})},indices:1,material:0}]}],
  materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.15,.65,.18,1],metallicFactor:0,roughnessFactor:.8}}],
  buffers:[{byteLength:bytes.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:p.length*4,target:34962},{buffer:0,byteOffset:p.length*4,byteLength:indices.length*2,target:34963},...(weighted?[{buffer:0,byteOffset:p.length*4+indices.length*2,byteLength:weights.length*4,target:34962}]:[])],
  accessors:[{bufferView:0,componentType:5126,count:p.length/3,type:'VEC3',min:[-.37,0,0],max:[.37,1.2,0]},
   {bufferView:1,componentType:5123,count:indices.length,type:'SCALAR'},...(weighted?[{bufferView:2,componentType:5126,count:weights.length,type:'SCALAR'}]:[])]}
 const json=Buffer.from(JSON.stringify(doc)),padded=Math.ceil(json.length/4)*4
 const buffer=Buffer.alloc(28+padded+bytes.length)
 buffer.writeUInt32LE(0x46546c67,0);buffer.writeUInt32LE(2,4);buffer.writeUInt32LE(buffer.length,8)
 buffer.writeUInt32LE(padded,12);buffer.writeUInt32LE(0x4e4f534a,16);buffer.fill(0x20,20,20+padded);json.copy(buffer,20)
 buffer.writeUInt32LE(bytes.length,20+padded);buffer.writeUInt32LE(0x004e4942,24+padded);bytes.copy(buffer,28+padded)
 return buffer
}
try{
 const page=await browser.newPage({offline:true,viewport:{width:1280,height:800}}),errors=[]
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await openStudioWorkspace(page)
 await page.locator('#lab-status').getByText(/Plano de 64/).waitFor()
 const snapshot=()=>page.evaluate(()=>__studioVegetationTest.snapshot())
 for(const [i,weighted] of [true,false].entries()){
   await page.setInputFiles('#lab-glb',{name:weighted?'weighted-plant.glb':'static-plant.glb',mimeType:'model/gltf-binary',buffer:plant(weighted)})
   await page.getByText('Clique no terreno para inserir o modelo. Esc cancela.').waitFor()
   await studioTerrainClick(page,.47+i*.043,.5)
   await page.getByRole('checkbox',{name:/Vento de vegetação/}).check()
   await page.locator('#lab-wind-status').getByText(weighted?/1 malha/:/permanece estático/).waitFor()
   const s=await snapshot();assert.equal(s.objects.at(-1).weighted,weighted?1:0);assert.equal(s.gl,0)
 }
 // Both real GLBs occupy authored scene positions. Turn simulation preview
 // on, verify the actual bounded clock and framebuffer, keep no physics edit.
 const before=await snapshot()
 await (await studioControl(page,'#lab-run','world')).click()
 await page.waitForFunction(t=>__studioVegetationTest.snapshot().time>t+1.0,before.time)
 await (await studioControl(page,'#lab-run','world')).click()
 const after=await snapshot()
 assert.ok(after.time>before.time);assert.equal(after.objects.filter(v=>v.weighted===1).length,1)
 assert.equal(after.objects.filter(v=>v.weighted===0).length,1);assert.ok(after.objects.every(v=>v.visible));assert.equal(after.gl,0)
 if(process.env.STUDIO_VEGETATION_SCREENSHOT)await page.screenshot({path:process.env.STUDIO_VEGETATION_SCREENSHOT})
 const [download]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
 const doc=JSON.parse(await readFile(await download.path(),'utf8'));assert.equal(doc.entities.length,2);assert.ok(doc.entities.every(e=>e.kind==='glb'&&e.wind===true))
 // The weighted plant alone consumes the real shared range policy.
 const weightedId=String(after.objects.find(v=>v.weighted===1).id)
 await studioChoose(page,weightedId)
 for(const axis of ['x','z']){await page.fill('#lab-'+axis,'-28');await page.press('#lab-'+axis,'Tab')}
 await page.waitForFunction(id=>!__studioVegetationTest.snapshot().objects.find(v=>String(v.id)===id).visible,weightedId)
 await page.click('#ws-focus')
 await page.waitForFunction(id=>__studioVegetationTest.snapshot().objects.find(v=>String(v.id)===id).visible,weightedId)
 await page.click('#lab-undo')
 assert.equal((await snapshot()).objects.find(v=>String(v.id)===weightedId).weighted,1)
 assert.deepEqual(errors,[])
 console.log('Actual Studio weighted GLB + static fallback',JSON.stringify({before,after}))
}finally{await browser.close()}
