import {publishedSnapshot,leaveStudioOrPublished} from './studio-published-test.mjs'
import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { blank } from '../studio/world.js'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (entry) => {
    if (entry.type() === 'error') errors.push(entry.text())
  })
  await openStudioWorkspace(page)
  await page
    .locator('#lab-status')
    .getByText(/Plano de 64/)
    .waitFor()
  const command = text => studioCommand(page,text)
  const clickTerrain = () => studioTerrainClick(page)
  await studioInsert(page,'target')
  assert.match(await page.locator('#lab-selection option:checked').textContent(), /Alvo/)
  await (await studioControl(page,'#lab-fire','world')).click()
  await page.waitForFunction(() =>
    document.querySelector('#lab-metrics').textContent.includes('impacto em Alvo'),
  )
  assert.match(await page.locator('#lab-metrics').textContent(), /0 em voo · 1\/1 impactos/)
  await (await studioControl(page,'#lab-reset','world')).click()
  assert.match(await page.locator('#lab-metrics').textContent(), /0 em voo · 0\/0 impactos/)
  await studioPane(page,'inspector')
  await page.fill('#lab-x', '-2')
  await page.press('#lab-x', 'Tab')
  await page.click('#lab-remove')
  await page.click('#ws-confirm')
  await page.click('#lab-undo')
  assert.equal(await page.locator('#lab-selection option').count(), 2)
  await command('add platform 2 1')
  await command('hills 173')
  await command('add ball 3 4')
  await command('impulse -5 -4')
  await (await studioControl(page,'#lab-run','world')).click()
  await (await studioControl(page,'#lab-step','world')).click()
  await command('add actor -2 1')
  await page
    .locator('#lab-selection option:checked')
    .getByText(/Humano/)
    .waitFor({ state: 'attached' })

  await studioPane(page,'inspector')
  await page.selectOption('#lab-actor-model', 'woman')
  await page.selectOption('#lab-actor-action', 'dance')
  await page.selectOption('#lab-actor-outfit','utility')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioActorPoolTest().actors.some(a=>a.outfit==='utility'&&a.panel>0&&a.socket==='spine_03'))
  await (await studioControl(page,'#lab-mannequin','world')).selectOption('woman')
  await (await studioControl(page,'#lab-step','world')).click()
  // A self-contained GLB with one triangle and one embedded buffer.
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: '2.0' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      buffers: [{ byteLength: 36 }],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: 'VEC3',
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
      ],
    }),
  )
  const padded = Math.ceil(json.length / 4) * 4
  const buffer = Buffer.alloc(28 + padded + 36)
  buffer.writeUInt32LE(0x46546c67, 0)
  buffer.writeUInt32LE(2, 4)
  buffer.writeUInt32LE(buffer.length, 8)
  buffer.writeUInt32LE(padded, 12)
  buffer.writeUInt32LE(0x4e4f534a, 16)
  buffer.fill(0x20, 20, 20 + padded)
  json.copy(buffer, 20)
  buffer.writeUInt32LE(36, 20 + padded)
  buffer.writeUInt32LE(0x004e4942, 24 + padded)
  ;[0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((n, i) => buffer.writeFloatLE(n, 28 + padded + i * 4))
  await page.setInputFiles('#lab-glb', {
    name: 'triangle.glb',
    mimeType: 'model/gltf-binary',
    buffer,
  })
  await page.getByText('Clique no terreno para inserir o modelo. Esc cancela.').waitFor()
  await clickTerrain()
  assert.match(await page.locator('#lab-selection option:checked').textContent(), /GLB/)
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#lab-save')])
  const file = await download.path()
  const world = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(world.seed, 173)
  assert.equal(world.model, 'woman')
  const npc = world.entities.find(e => e.kind === 'actor')
  assert.deepEqual([npc.model,npc.action,npc.outfit], ['woman','dance','utility'])
  assert.equal(world.entities.length, 5)
  assert.equal(Object.keys(world.models).length, 1)
  const [published] = await Promise.all([page.waitForEvent('download'), page.click('#lab-publish')])
  const standalone = await browser.newPage({ offline: true, viewport: { width: 1100, height: 780 } })
  standalone.on('pageerror', error => errors.push(error.message))
  const html = (await published.path()) + '.html'
  await published.saveAs(html)
  await standalone.goto(pathToFileURL(html).href)
  await standalone.waitForFunction(() => {
    const status = document.querySelector('#lab-status')
    return status?.hasAttribute('data-error') || status?.textContent.includes('Controle o jogador')
  })
  assert.equal(await standalone.textContent('#lab-status'), 'Controle o jogador da Travessia dentro deste mundo.')
  const embedded=await publishedSnapshot(standalone,world)
  assert.equal(embedded.document.entities.length,5)
  assert.equal(await standalone.locator('#titanic, #divina-comedia').count(), 0)
  await standalone.keyboard.press('KeyV')
  await leaveStudioOrPublished(standalone)
  const returned=await publishedSnapshot(standalone,world,embedded)
  assert.equal(returned.document.model,'woman')
  assert.equal(returned.document.seed,173)
  await standalone.waitForFunction(()=>document.querySelector('#lab-canvas').__studioActorPoolTest().actors.some(a=>a.outfit==='utility'&&a.panel>0))
  await standalone.close()
  await command('flat')
  await page.setInputFiles('#lab-file', file)
  await page.getByText('Mundo carregado.').waitFor()
  assert.equal(await page.inputValue('#lab-relief'), 'hills')
  await page.waitForFunction(()=>document.querySelector('#lab-canvas').__studioActorPoolTest().actors.some(a=>a.outfit==='utility'&&a.panel>0))
  await page.click('#lab-play')
  await page.getByText('Controle o jogador da Travessia dentro deste mundo.').waitFor()
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => {
    const z = document.querySelector('#lab-player-position').value.split(' Z ')[1]
    return Number(z) < 6.3
  })
  await page.keyboard.up('KeyW')
  await page.keyboard.press('KeyV')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => Number(document.querySelector('#lab-player-position').value.split('Altura ')[1]?.split(' ')[0]) > 0.2)
  if (process.env.STUDIO_PLAYER_SCREENSHOT) await page.screenshot({ path: process.env.STUDIO_PLAYER_SCREENSHOT })
  await page.keyboard.press('Escape')
  await page.getByText('Modo de edição.').waitFor()
  await studioGameDocument(page)
  await studioSceneDocument(page)
  assert.equal(await page.locator('#lab-selection option').count(), 6)
  // Real authored actors, not a surrogate: same rig survives transform/action
  // edits, a compatible deleted rig is reused, and unused capacity is retired.
  const poolState=()=>page.locator('#lab-canvas').evaluate(c=>c.__studioActorPoolTest())
  const entity=(id,model='woman')=>({id,kind:'actor',model,action:'idle',x:id%10,z:2,y:0,yaw:0,scale:1,solid:true})
  const load=async(entities)=>{
    await page.setInputFiles('#lab-file',{name:'actors.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...blank(),entities}))})
    await page.getByText('Mundo carregado.',{exact:true}).waitFor()
    await page.waitForFunction(expected=>{
      const actual=document.querySelector('#lab-canvas').__studioActorPoolTest().actors
      return actual.length===expected.length&&expected.every(e=>actual.some(a=>a.id===e.id&&a.x===e.x&&a.action===e.action&&a.model===e.model))
    },entities)
  }
  await load([entity(1),entity(2),entity(3,'man')])
  const prepared=await poolState()
  await load([{...entity(1),x:4,action:'dance'},entity(2),entity(3,'man')])
  const edited=await poolState()
  assert.deepEqual(edited.actors.map(a=>[a.id,a.uuid]),prepared.actors.map(a=>[a.id,a.uuid]))
  assert.equal(edited.stats.creates,prepared.stats.creates)
  await load([entity(1),entity(3,'man')])
  assert.equal((await poolState()).stats.free,1)
  await load([entity(1),entity(4),entity(3,'man')])
  const reissued=await poolState()
  assert.equal(reissued.actors.find(a=>a.id===4).uuid,prepared.actors.find(a=>a.id===2).uuid)
  assert.equal(reissued.stats.creates,prepared.stats.creates)
  assert.equal(reissued.stats.reuses,prepared.stats.reuses+1)
  await load([])
  const empty=await poolState()
  assert.equal(empty.stats.capacity,0)
  assert.equal(empty.stats.creates,empty.stats.retires)
  assert.ok(empty.disposedResources>0)
  console.log('Studio actor pool actual rebind/reuse/retirement PASS',JSON.stringify({prepared:prepared.stats,reissued:reissued.stats,empty:empty.stats}))
  assert.deepEqual(errors, [])
  if (process.env.STUDIO_SCREENSHOT) await page.screenshot({ path: process.env.STUDIO_SCREENSHOT })
  console.log('Studio 3D: edição, projétil, física, relevo, GLB e recuperação offline OK')
} finally {
  await browser.close()
}
