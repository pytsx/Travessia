import test from 'node:test'
import assert from 'node:assert/strict'
import {publishedGameHtml} from '../studio/published-game-shell.js'

test('standalone game package contains only native player surface and safely embeds data',()=>{
 const document={version:1,world:'travessia-studio',sessionMenu:{title:'<script>alert(1)</script>'},models:{a:'abc'}}
 const html=publishedGameHtml({document:JSON.stringify(document),style:'body{margin:0}',runtime:'const s="</script>";',licenses:'test </script>'})
 const markup=html.slice(0,html.indexOf('<script'))
 for(const id of ['lab-canvas','lab-authored-hud','lab-authored-session-menu','lab-exit-player','lab-status','lab-audio-enable','lab-player-interaction','lab-operations-trace-mount','lab-controls'])assert.ok(markup.includes(`id="${id}"`),id)
 for(const id of ['lab-tools','lab-menu','lab-command','lab-save','lab-publish','lab-open','lab-file','lab-selection','lab-transform','lab-gizmo','lab-npc-patrol','ws'])assert.ok(!markup.includes(`id="${id}"`),id)
 assert.deepEqual(JSON.parse(html.match(/id="travessia-world">([^<]*)<\/script>/)[1]),document)
 assert.equal((html.match(/<script\b/g)||[]).length,3)
 assert.ok(html.includes('test <\\/script>'))
 assert.ok(html.includes('const s="<\\/script>";'))
 assert.throws(()=>publishedGameHtml({document:'',style:'x',runtime:'x',licenses:''}),SyntaxError)
 assert.throws(()=>publishedGameHtml({document:'{}',style:'x',runtime:'',licenses:''}),/incompleto/)
})

test('normal and instrumented game-only bundles contain no author controls or author modules',async()=>{
 const {publishedGameBundle}=await import('../tools/published-game-bundle.mjs')
 for(const testing of [false,true]){
  const r=await publishedGameBundle(testing)
  const paths=r.inputs.map(([path])=>path)
  for(const file of ['studio/lab.js','studio/viewport.js','studio/player.js','studio/operations-trace.js','studio/authoring/moving-npc.js'])assert.ok(paths.includes(file),file)
  assert.ok(!paths.includes('studio/authoring/moving-npc-panel.js'))
  for(const marker of ['Habilitar patrulha','Aplicar patrulha','Mod menu','Comando desconhecido','Mundo editado.','workspace-ready','Navegação e percepção','Ativar escuta','Desfazer'])assert.ok(!r.runtime.includes(marker),marker)
  assert.equal(r.runtime.includes('__studioActorPoolTest'),testing)
  assert.equal(r.runtime.includes('__studioTransformTest'),testing)
  assert.ok(!r.style.includes('#lab-tools'))
  console.log({testing,bytes:r.bytes,modules:paths.length})
 }
})
