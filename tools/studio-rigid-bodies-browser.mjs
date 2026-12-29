import {openStudioWorkspace,studioDrawer,studioPane,studioControl,studioChoose,studioCommand,studioTerrainClick,studioInsert,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
// Real built Studio file / offline Chromium, no simulation imports or debug
// hooks. Use the same document importer, inspector, step/reset and save controls.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = [], external = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  page.on('request', req => { if (/^https?:/.test(req.url())) external.push(req.url()) })
  await openStudioWorkspace(page)
  await page.locator('#lab-status').getByText(/Plano de 64/).waitFor()
  const authored = { version: 1, world: 'travessia-studio', relief: 'flat', seed: 42, amplitude: 3, entities: [
    { id: 1, kind: 'block', x: 0, y: 0, z: 0, scale: 1, yaw: 0, solid: true, dynamic: true },
    { id: 2, kind: 'block', x: 0, y: 2, z: 0, scale: 1, yaw: 0, solid: true, dynamic: true },
    { id: 3, kind: 'ball', x: 0, y: 4, z: 0, scale: 1, yaw: 0, solid: true },
  ] }
  await page.setInputFiles('#lab-file', { name: 'rigid-stack.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(authored)) })
  await page.getByText('Mundo carregado.').waitFor()
  await studioChoose(page,'2')
  assert.ok(await page.isChecked('#lab-dynamic'))
  await page.uncheck('#lab-dynamic')
  assert.equal(await page.isChecked('#lab-dynamic'), false)
  await page.click('#lab-undo')
  // Undo reconstructs the simulated world, restoring the authored flag.
  await studioChoose(page,'2')
  assert.ok(await page.isChecked('#lab-dynamic'))
  await studioChoose(page,'3')
  assert.equal(await page.locator('#lab-dynamic-field').isVisible(), false)
  const count = async () => {
    const text = await page.locator('#lab-metrics').textContent()
    const match = /([0-9]+) contatos/.exec(text)
    assert.ok(match, 'Real simulation metric must include the contact count')
    return Number(match[1])
  }
  const step = async frames => {
    // Invoke only the real, enabled button; the application owns fixed time.
    // No direct call to a simulation/test model in the browser.
    await (await studioControl(page,'#lab-step','world')).evaluate((button, frames) => {
      for (let i = 0; i < frames; i++) {
        if (button.disabled || !button.isConnected) throw Error('Fixed-step control unavailable')
        button.click()
      }
    }, frames)
    return count()
  }
  assert.equal(await count(), 0)
  const contacts = await step(360)
  assert.ok(contacts >= 3, 'Terrain and stacked body contacts must come from the actual engine on the offline entry')
  // Simulated poses must not become saved/undo document transforms.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#lab-save')])
  const saved = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.deepEqual(saved.entities, authored.entities)
  assert.equal(saved.relief, authored.relief)
  await (await studioControl(page,'#lab-reset','world')).click()
  assert.equal(await count(), 0)
  assert.equal(await step(360), contacts, 'Same document and fixed steps replay the same contact count')
  // A regular Studio scene switch remains isolated from the native games.
  await studioGameDocument(page)
  await studioSceneDocument(page)
  assert.equal(await page.locator('#lab-selection option').count(), 4)
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  console.log('Studio Rapier offline: authored stack, fixed-step contacts, dynamic inspector, undo, export/reset replay and game-scene isolation OK')
} finally { await browser.close() }
