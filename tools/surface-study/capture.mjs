import './build.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const film = process.argv.includes('--film')
const b = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--disable-dev-shm-usage',
  ],
})
try {
  const p = await b.newPage({ offline: true, viewport: { width: 1440, height: 920 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())) errors.push(m.text())
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await p.goto(pathToFileURL('dist/Travessia-Estudo-PBR.html').href)
  await p.waitForFunction(() => window.study?.frame !== undefined, null, { timeout: 150000 })
  const root = 'dist/stone-frames'
  mkdirSync(root, { recursive: true })
  const save = (url, file) => writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'))
  const record = async (i, t, orbit, file) => {
    const { info, url } = await p.evaluate(
      ([i, t, orbit]) => {
        const info = study.frame(i, t, orbit)
        return { info, url: document.querySelector('#out').toDataURL('image/jpeg', 0.96) }
      },
      [i, t, orbit],
    )
    save(url, file)
    assert.equal(info.hdr, false)
    assert.equal(info.pool.materials, 2)
    assert.ok(info.metrics.every((m) => m.calls > 0))
    return info
  }
  if (film) {
    const shots = [
      ['rock', 0],
      ['rock', 1],
      ['rock', 2],
      ['ashlar', 1],
      ['oak', 0],
      ['iron', 2],
    ]
    let j = 0
    for (const [s, [id, i]] of shots.entries()) {
      await p.evaluate((id) => study.prepare(id), id)
      for (let f = 0; f < 48; f++) {
        const x = 0.5 - 0.5 * Math.cos((Math.PI * f) / 47)
        const t = s % 2 ? 1 - x : x
        await record(
          i,
          t,
          Math.sin((s + x) * Math.PI) * 0.75,
          root + '/' + String(j++).padStart(4, '0') + '.jpg',
        )
        if (j % 12 === 0) console.log('Frames', j)
      }
    }
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-framerate',
      '16',
      '-i',
      root + '/%04d.jpg',
      '-frames:v',
      String(j),
      '-c:v',
      'libx264',
      '-threads',
      '3',
      '-crf',
      '16',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      'dist/Travessia-Pedra-AB.mp4',
    ])
  } else {
    const views = []
    for (let i = 0; i < 3; i++)
      for (const t of [0, 1]) {
        views.push(await record(i, t, 0.32, root + '/view-' + i + '-' + t + '.jpg'))
      }
    await p.click('#hdr', { timeout: 120000 })
    const hdr = await p.evaluate(() => study.frame(0, 0))
    assert.ok(hdr.hdr, 'Native HDR required for this check')
    await p.click('#hdr', { timeout: 120000 })
    const { sheet } = await import('./sheet.mjs')
    const samples = await sheet(b, p)
    const final = await p.evaluate(() => study.dispose())
    assert.equal(final.bytes, 0)
    writeFileSync('dist/pbr-frames.json', JSON.stringify({ views, hdr, samples, final }, null, 2))
  }
  assert.deepEqual(errors, [])
  console.log('Offline OK')
} finally {
  await b.close()
}
