// Offline player packaging only. The compiled script uses the shared native
// host; never serialize the editor's live DOM, style sheets or author routes.
const shell=`<header id="studio-bar"><strong>Travessia</strong><button id="lab-exit-player" type="button" hidden>Voltar ao menu</button></header>
<main id="lab-panel" data-published-game="true">
 <canvas id="lab-canvas" aria-label="Mundo 3D da Travessia" tabindex="0"></canvas>
 <div class="studio-crosshair" aria-hidden="true">+</div>
 <div id="lab-authored-hud" aria-label="HUD do jogador" hidden></div>
 <div id="lab-authored-session-menu" hidden></div>
 <div class="studio-bottom">
  <output id="lab-status" role="status"></output>
  <button id="lab-audio-enable" type="button" hidden>Ativar sons</button>
  <output id="lab-audio-runtime" aria-label="Diagnóstico de áudio" hidden></output>
  <output id="lab-performance" aria-label="Inspeção de receitas" hidden></output>
  <output id="lab-player-position" hidden></output>
  <output id="lab-player-motion" aria-label="Movimento do jogador" hidden></output>
  <output id="lab-player-interaction" aria-label="Interação contextual" hidden></output>
  <span id="lab-operations-trace-mount"></span>
  <output id="lab-player-transition" aria-label="Travessia de segmentos" hidden></output>
  <output id="lab-player-navigation" aria-label="Diagnóstico de navegação" hidden></output>
  <output id="lab-world-sectors" hidden></output>
  <output id="lab-river-crossing-runtime" hidden></output>
  <small id="lab-controls"></small>
 </div>
</main>`
const scriptText=s=>s.replace(/<\/script/gi,'<\\/script')
const dataText=s=>s.replaceAll('<','\\u003c')
export function publishedGameHtml({document,style,runtime,licenses}){
  if(![document,style,runtime,licenses].every(v=>typeof v==='string')||!runtime.trim()||!style.trim())throw TypeError('Pacote de jogo incompleto.')
  // Validate text shape: the existing author serializer owns world validation.
  JSON.parse(document)
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mundo da Travessia</title><style>'+style.replace(/<\/style/gi,'<\\/style')+'</style></head><body>'+shell+
    '<script type="application/json" id="travessia-world">'+dataText(document)+'</script><script type="text/plain" id="studio-dependency-licenses">'+scriptText(licenses)+'</script><script id="studio-runtime">'+scriptText(runtime)+'</script></body></html>'
}
