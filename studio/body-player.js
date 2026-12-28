import { npcInput } from './npc-input.js'
import { actors } from '@travessia/engine/humans'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { presentationControls } from '@travessia/engine/presentation-controls'
import { bodyStage, bindProfile } from './body-stage.js'
import { compileNpc } from './body-npc.js'
import { physicalSummary } from './body-inspector.js'

// Use the bundled native runtime already shipped by the Studio. This
// read-only document carries no workspace, other projects or game payloads.
export function exportNpcPlayer(doc){
  compileNpc(doc)
  const data=JSON.stringify(doc).replaceAll('<','\\u003c')
  const runtime=document.getElementById('studio-runtime').textContent
  const page=`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Travessia · NPC físico</title>
<style>
*{box-sizing:border-box}body{margin:0;display:grid;height:100dvh;grid-template-rows:1fr auto;background:#19222a;color:#d7eaf1;font:14px system-ui}
canvas{display:block;width:100%;height:100%;min-height:0;position:absolute}main{position:relative;overflow:hidden}
footer{padding:16px 4vw}nav{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:10px}
button{border:1px solid #435458;padding:7px 13px;background:#243443;color:inherit;border-radius:6px;cursor:pointer}
.primary{background:#266970}input[type=range]{flex:1;accent-color:#e6b775}output{font-variant-numeric:tabular-nums}
</style><main><canvas></canvas></main><footer><output id="state">Preparando o corpo…</output><nav></nav></footer>
<script type="application/json" id="travessia-npc">${data}</script>
${document.getElementById('studio-dependency-licenses')?.outerHTML??''}
<script id="studio-runtime">${runtime}</script></html>`
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([page],{type:'text/html;charset=utf-8'}))
  a.download='Travessia-NPC.html'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

export async function playNpc(data){
  const spec=compileNpc(JSON.parse(data))
  const library=await actors()
  await prepareCharacters()
  const model=spec.npc.model
  bindProfile(library,model,spec.articulation)
  const stage=bodyStage(document.querySelector('canvas'),library)
  let last=-1
  const controls=presentationControls(document.querySelector('nav'),{prefix:'npc',render({elapsed,cancelled}){
    if(cancelled)elapsed=0
    if(last<0||elapsed<last){stage.reset(spec,model,false);last=0}
    stage.advanceTo(elapsed)
    last=elapsed
    const result=stage.render()
    input.show(result.articulation)
    document.getElementById('state').textContent=physicalSummary(result.articulation)
  }})
  const input=npcInput(document.querySelector('footer'),controls,{ticks:()=>stage.ticks,active:()=>true,
    balance(on){
      spec.preventive=on
      input.bind(spec)
      last=-1
      controls.seek(0)
    }})
  input.bind(spec)
  controls.load({duration:spec.duration})
  controls.play()
  addEventListener('pagehide',()=>{input.dispose();controls.dispose();stage.dispose()},{once:true})
}
