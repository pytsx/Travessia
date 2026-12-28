import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
export async function checkDiagnostics(page, game) {
  await page.waitForFunction(() => document.querySelector('[data-travessia-fps]')?.hidden === false)
  const download = page.waitForEvent('download')
  await page.keyboard.press('F9')
  const file = await download
  const report = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(report.game, game)
  assert.equal(report.version,2);assert.equal(report.revision,4);assert.deepEqual(report.gpuPasses,{})
  assert.ok(report.detailed)
  assert.ok(report.quantiles.samples>0&&report.quantiles.samples<=report.quantiles.capacity)
  assert.ok(report.p50FrameMs<=report.p95FrameMs&&report.p95FrameMs<=report.p99FrameMs)
  assert.equal(report.budget.denominator,report.frames)
  assert.equal(report.budget.targets[1].above,report.missed)
  assert.equal(report.renderGroups.reduce((sum,g)=>sum+g.frames,0),report.frames)
  assert.equal(report.renderGroups.reduce((sum,g)=>sum+g.missed,0),report.missed)
  assert.ok(report.renderGroups.some(g=>g.context.quality!=null&&g.context.width>0&&g.context.internalWidth>0))
  assert.ok(report.resources.count>0,'bounded sampled native renderer resources')
  assert.ok(report.resources.samples.length<=16)
  assert.ok(report.resources.samples.some(s=>s.estimate?.rendererCounts?.geometries>=0))
  assert.ok(report.gpu.count===0?report.gpu.mean===null:report.gpu.mean>=0)
  for (const k of ['WebGL: limpeza principal', 'principal: frustum', 'principal: seleção de instâncias', 'sombras: seleção'])
    assert.ok(k in report.totalsMs, k)
  const softwareHiZ = new URL(page.url()).searchParams.get('hiz') === '1'
  for (const pass of ['principal', 'reflexos']) {
    if (pass === 'principal' || (pass + ': frustum') in report.totalsMs)
      assert.equal((pass + ': pirâmide de oclusão') in report.totalsMs, softwareHiZ, pass)
  }
  if (game === 'divina-comedia') {
    for (const k of ['npcVivos', 'projeteisAtivos', 'projeteisHostis', 'avisosAtaque', 'particulasAtivas'])
      assert.ok(k in report.last.events, k)
  }
  assert.ok(report.frames > 0)
  for (const k of ['entrada', 'personagens', 'cena', 'sombras', 'reflexos', 'HUD'])
    assert.ok(k in report.totalsMs, k)
  assert.equal(report.missed, report.stalls.length + report.dropped)
}
