import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined })
try {
  const page = await browser.newPage({ offline: true })
  const bundle = await build({
    entryPoints: ['engine/src/acoustics.js'],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: 'audioTest',
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const result = await page.evaluate(async () => {
    async function run(x, { yaw = 0, blocked = false, room = 0, mute = false } = {}) {
      const ctx = new OfflineAudioContext(2, 48000, 48000)
      const bus = audioTest.spatialAudio(ctx.destination, { limit: 2, blocked: () => blocked })
      const buffer = ctx.createBuffer(1, 14400, 48000)
      const samples = buffer.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.sin(i * 0.4) * 0.4
      bus.setListener(
        {
          position: { x: 0, y: 0, z: 0 },
          quaternion: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
        },
        room,
      )
      const first = bus.play(buffer)
      bus.play(buffer, { level: 0 })
      const id = bus.play(buffer)
      if (
        bus.count !== 2 ||
        bus.setSource(first, { x, y: 0, z: 0 }) ||
        !bus.setSource(id, { x, y: 0, z: 0 })
      )
        throw Error('voice pool')
      bus.mute(mute)
      const out = await ctx.startRendering()
      function energy(channel, start = 5500, end = 14000) {
        return out
          .getChannelData(channel)
          .subarray(start, end)
          .reduce((a, b) => a + b * b, 0)
      }
      bus.dispose()
      return [energy(0), energy(1), energy(yaw === Math.PI ? 0 : 1, 16000, 41000)]
    }
    return {
      right: await run(2),
      left: await run(2, { yaw: Math.PI }),
      turn: await run(2, { yaw: 2 * Math.PI }),
      far: await run(40),
      wall: await run(2, { blocked: true }),
      cave: await run(2, { room: 0.44 }),
      leftTail: await run(2, { room: 0.44, yaw: Math.PI }),
      mute: await run(2, { mute: true }),
    }
  })
  const { right, left, turn, far, wall, cave, mute } = result
  assert.ok(
    right[1] > 10 * right[0] && left[0] > 10 * left[1] && turn[1] > 10 * turn[0],
    JSON.stringify(result),
  )
  assert.ok(far[1] < right[1] * 0.05 && wall[1] < right[1] * 0.1)
  assert.ok(result.leftTail[2] > 0.001 && cave[2] > 0.001 && right[2] < 0.001)
  assert.deepEqual(mute, [0, 0, 0])
  const semantic=await page.evaluate(async()=>{
    const ctx=new OfflineAudioContext(2,48000,48000),bus=audioTest.spatialAudio(ctx.destination,{limit:2})
    const asset=ctx.createBuffer(1,14400,48000),samples=asset.getChannelData(0)
    for(let i=0;i<samples.length;i++)samples[i]=Math.sin(i*.4)*.4
    const cues=audioTest.createAudioCues(bus,{
      test:{category:'effects',priority:2,asset:()=>asset,options:{duration:.3}},
      absent:{category:'effects',priority:1,asset:()=>null}
    },{limit:2})
    bus.setListener({position:{x:0,y:0,z:0},quaternion:{x:0,y:0,z:0,w:1}})
    const event={id:'contact:1',cue:'test',emitter:'contact',position:{x:2,y:0,z:0},at:0}
    const first=cues.emit(event),repeat=cues.emit({...event})
    const missing=cues.emit({id:'missing',cue:'absent',emitter:'contact',position:{x:0,z:0},at:0})
    cues.translate(-4,0,0)
    const before=cues.stats(),out=await ctx.startRendering()
    const energy=channel=>out.getChannelData(channel).subarray(1000,12000).reduce((sum,v)=>sum+v*v,0)
    const result={first:first.status,repeat:repeat.status,missing:missing.status,before,left:energy(0),right:energy(1)}
    cues.dispose();result.remaining=bus.count;bus.dispose();return result
  })
  assert.deepEqual([semantic.first,semantic.repeat,semantic.missing,semantic.before.emitted,semantic.before.duplicate,semantic.remaining],['played','duplicate','missing',1,1,0])
  assert.ok(semantic.left>10*semantic.right&&semantic.left>.001,JSON.stringify(semantic))
  console.log('Semantic cue · accepted once, unavailable asset safe, rebase, native audio energy and cleanup OK',JSON.stringify(semantic))
  console.log(
    'Web Audio offline · giro, distância, obstáculo, reverberação, teto de fontes e silêncio OK',
  )
} finally {
  await browser.close()
}
