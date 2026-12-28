// Reproducible silent screen recording. Only the camera and the cadence of
// the KCC fixed step are controlled. UI buttons perform every actual edit.
import { launch, url } from './browser.mjs'
import { mkdir, link } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const browser = await launch()
const base = 'dist/frames-' + Date.now()
await mkdir(base, { recursive: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.waitForFunction(() => window.cedro)
  let frame = 0
  const file = () => base + '/' + String(frame++).padStart(5, '0') + '.jpg'
  async function take(count = 1) {
    const first = file()
    await page.screenshot({ path: first, type: 'jpeg', quality: 94 })
    for (let i = 1; i < count; i++) await link(first, file())
  }
  const info = () => page.evaluate(() => cedro.state())
  const angle = (a, b, t, yaw = 0) => page.evaluate((v) => cedro.view(...v), [a, b, t, yaw])
  async function caption(text) {
    await page.evaluate((t) => {
      const tag = document.querySelector('#note') ?? document.createElement('div')
      tag.id = 'note'
      tag.style.cssText =
        'position:fixed;top:150px;left:3%;font-size:16px;font-weight:550;max-width:290px;color:#eff9e7;line-height:1.45;padding:11px 16px;border-left:3px solid #baf398;background:#101b20dc;border-radius:0 9px 9px 0;pointer-events:none'
      tag.textContent = t
      document.body.append(tag)
    }, text)
    console.log(frame, text)
  }
  async function click(id) {
    await page.locator('#' + id).click()
    await page.mouse.move(20, 30)
  }
  async function orbit(from, to, count, yaw1 = 0, yaw2 = 0) {
    for (let i = 1; i <= count; i++) {
      const x = i / count,
        t = x * x * (3 - 2 * x)
      await angle(from, to, t, yaw1 + (yaw2 - yaw1) * t)
      await take()
    }
  }
  await click('a')
  await caption('A   ·   Campo atual com pincel esférico')
  await angle('whole', 'whole', 0, 0.31)
  await take(22)
  await orbit('whole', 'whole', 30, 0.31, 0)
  await click('b')
  await caption('B   ·   Mesma gruta, agora com células de 0,5 m')
  await take(36)
  await click('seam')
  await caption('01   ·   Uma célula na fronteira de oito regiões')
  await orbit('whole', 'seam', 38)
  await take(16)
  await click('primary')
  await caption('02   ·   A matéria sai do terreno e fica em mãos.')
  await take(34)
  await click('save')
  await caption('03   ·   Salvar durante o transporte')
  const cargo = (await info()).cargo
  await take(31)
  await click('return')
  await caption('04   ·   Retorno exato à origem')
  const back = await info()
  assert.equal(back.snapshot.deltas.length, 0)
  assert.equal(back.snapshot.carried.length, 0)
  await take(42)
  await click('open')
  assert.deepEqual((await info()).cargo, cargo)
  await caption('05   ·   Reabrir a retirada recupera a mesma matéria.')
  await take(42)
  await click('target')
  await caption('06   ·   Destino a 1,5 m da origem')
  await take(26)
  await click('primary')
  assert.equal((await info()).snapshot.deltas.length, 2)
  await caption('07   ·   Mesma massa e mesmo material, em outra célula')
  await take(18)
  await orbit('seam', 'seam', 28, 0, 0.2)
  await click('roof')
  await caption('08   ·   O teto da gruta tem uma só camada neste ponto.')
  await orbit('seam', 'roof', 24, 0.2, 0)
  await take(16)
  await click('primary')
  await caption('09   ·   Uma abertura na malha e na colisão')
  await take(36)
  await click('walk')
  await caption('10   ·   Travessia pelo túnel com o controlador nativo')
  for (let i = 0; i < 62; i++) {
    await page.evaluate(() => cedro.walk(4))
    await take()
  }
  const end = await info()
  assert.ok(end.player.x < -2 && end.player.grounded)
  await click('whole')
  await caption('Gruta do Cedro   ·   Travessia')
  await orbit('whole', 'whole', 28, 0.34, 0)
  await take(20)
  assert.deepEqual(errors, [])
  assert.equal((await info()).glError, 0)
  console.log('Frames', frame, 'last native x', end.player.x)
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-framerate',
    '24',
    '-i',
    base + '/%05d.jpg',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '17',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-an',
    'dist/Travessia-Celulas.mp4',
  ])
} finally {
  await browser.close()
}
