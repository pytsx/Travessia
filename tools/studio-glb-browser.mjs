import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {makeGLB, texturedCompressed} from '../tests/fixtures/studio-glb.mjs'

// Run against the actual bundled Studio, not a mocked parser or UI.
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN})
try {
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:800}})
  const remoteRequests=[],errors=[]
  page.on('request',request=>{if(/^https?:/i.test(request.url()))remoteRequests.push(request.url())})
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',entry=>{if(entry.type()==='error')errors.push(entry.text())})
  await openStudioWorkspace(page)
  await page.locator('#lab-status').getByText(/Plano de 64/).waitFor()
  const {doc,bytes}=await texturedCompressed()
  const asset=Buffer.from(makeGLB(doc,bytes))
  const upload=buffer=>page.setInputFiles('#lab-glb',{name:'meshopt-texture.glb',mimeType:'model/gltf-binary',buffer})
  await upload(asset)
  await page.getByText('Clique no terreno para inserir o modelo. Esc cancela.').waitFor()
  await studioTerrainClick(page)
  assert.match(await page.locator('#lab-selection option:checked').textContent(),/GLB/)
  const save=async()=>{
    const [download]=await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
    const file=await download.path()
    return {file,world:JSON.parse(await readFile(file,'utf8'))}
  }
  const first=await save()
  assert.equal(first.world.entities.length,1)
  assert.deepEqual(Object.values(first.world.models).map(v=>Buffer.from(v,'base64')),[asset])
  // An actual foreign resource is refused before the browser can load it.
  const hostile=structuredClone(doc)
  hostile.images[0]={uri:'https://outside.invalid/texture.png'}
  await upload(Buffer.from(makeGLB(hostile,bytes)))
  await page.locator('#lab-status').getByText(/malhas e texturas embutidas/).waitFor()
  const afterRejected=await save()
  assert.deepEqual(afterRejected.world,first.world)
  await page.setInputFiles('#lab-file',first.file)
  await page.getByText('Mundo carregado.').waitFor()
  const reopened=await save()
  assert.equal(reopened.world.entities.length,1)
  assert.deepEqual(Object.values(reopened.world.models).map(v=>Buffer.from(v,'base64')),[asset])
  assert.equal(remoteRequests.length,0,'Standalone import must never issue HTTP(S) requests')
  assert.deepEqual(errors,[])
  console.log('Studio GLB: real Meshopt + embedded PNG import, rejected external URL, save/reopen offline OK')
} finally {
  await browser.close()
}
