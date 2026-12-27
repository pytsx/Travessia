// Only static markup is injected. Imported labels use textContent/Option.
export const markup = `
<div class="hs-bar">
  <strong>Composição</strong>
  <input id="hand-id" aria-label="ID da composição" maxlength="48" spellcheck="false">
  <label>v<input id="hand-revision" type="number" min="1" aria-label="Versão da composição"></label>
  <button id="hand-new">Nova</button>
  <button id="hand-undo" aria-label="Desfazer" title="Desfazer (Ctrl Z)">↶</button>
  <button id="hand-redo" aria-label="Refazer" title="Refazer (Ctrl Shift Z)">↷</button>
  <span class="hs-spacer"></span>
  <select id="hand-library" aria-label="Composições registradas"></select>
  <button id="hand-register" title="Registrar esta versão no navegador">Registrar</button>
  <button id="hand-open">Importar</button><input id="hand-file" type="file" hidden accept=".json">
  <label id="hand-destination">Projeto<input id="hand-key" maxlength="48" value="gesto" size="12"></label>
  <button id="hand-project">Salvar no projeto</button>
  <button id="hand-return">Voltar à cena</button>
  <button id="hand-save" class="primary">Salvar JSON</button>
</div>
<div class="hs-work">
  <aside class="hs-shelf">
    <div class="hs-row"><h2>Catálogo</h2><span id="hand-count"></span></div>
    <input id="hand-search" type="search" placeholder="Buscar gesto…" aria-label="Buscar gesto">
    <select id="hand-category" aria-label="Categoria">
      <option value="">Todas as categorias</option><option>Dupla</option>
      <option>Mão</option><option>Dedos</option><option>Punho</option><option>Minhas poses</option>
    </select>
    <div id="hand-list"></div>
    <button id="hand-addpose">＋ Criar pose</button>
  </aside>
  <div class="hs-center">
    <div class="hs-row hs-tools">
      <select id="hand-model" aria-label="Modelo">
        <option value="man">Rig masculino</option><option value="woman">Rig feminino</option>
      </select>
      <label><input id="hand-detail" type="checkbox" checked> Detalhe</label>
      <label>Ângulo <input id="hand-angle" type="range" min="-1.4" max="1.4" step=".01" value=".42"></label>
      <span class="hs-spacer"></span>
      <button id="hand-pin" title="Guardar uma referência temporária">Fixar A</button>
      <button id="hand-compare" disabled>A / B</button>
    </div>
    <div id="hand-screen"></div>
    <div class="hs-views"><span>1ª pessoa</span><span>3ª pessoa</span></div>
    <div class="hs-row hs-note"><strong id="hand-status" role="status"></strong><span id="hand-warning"></span></div>
  </div>
  <aside id="hand-inspector">
    <div class="hs-row"><h2>Propriedades</h2><button id="hand-remove" title="Remover clipe">Excluir</button></div>
    <fieldset id="hand-fields">
      <strong id="hand-title"></strong>
      <div class="hs-grid">
        <label>Mão<select id="hand-hand"><option value="both">Ambas</option><option value="l">Esquerda</option><option value="r">Direita</option></select></label>
        <label>Prioridade<input id="hand-priority" type="number" min="-100" max="100"></label>
        <label>Início · s<input id="hand-start" type="number" min="0" step=".05" max="60"></label>
        <label>Duração · s<input id="hand-duration" type="number" min=".05" step=".05" max="60"></label>
        <label>Velocidade<input id="hand-speed" type="number" min=".1" max="4" step=".1"></label>
        <label>Curva<select id="hand-curve"><option value="smooth">Suave</option><option value="linear">Linear</option></select></label>
        <label>Entrada · s<input id="hand-fadeIn" type="number" min="0" step=".05"></label>
        <label>Saída · s<input id="hand-fadeOut" type="number" min="0" step=".05"></label>
      </div>
      <label class="hs-gain">Intensidade <output id="hand-weight"></output>
        <input id="hand-intensity" type="range" min="0" max="1" step=".01">
      </label>
      <div class="hs-row"><strong>Máscara</strong><button id="hand-all">Restaurar</button></div>
      <div id="hand-mask"></div>
    </fieldset>
    <p id="hand-help">Selecione um gesto no catálogo para adicioná-lo no cursor.</p>
  </aside>
</div>
<div class="hs-bottom">
  <div id="hand-transport" class="hs-row"></div>
  <div class="hs-row hs-options">
    <h2>Linha do tempo</h2><span id="hand-summary"></span>
    <button id="hand-mark">＋ Marco</button><span class="hs-spacer"></span>
    <label>Ritmo <input type="number" min=".1" max="4" step=".1" id="hand-rate">×</label>
    <label>Liberação <input type="number" min=".04" max="3" step=".02" id="hand-release">s</label>
    <label>Zoom <input id="hand-zoom" type="range" min="1" max="4" step=".25" value="1"></label>
  </div>
  <div id="hand-timeline"></div>
</div>
<dialog id="hand-poseDialog">
  <form id="hand-poseForm">
    <h2>Pose personalizada</h2>
    <div class="hs-grid">
      <label>Identificador<input id="hand-poseId" required pattern="[a-z][a-z0-9\\-]{0,47}"></label>
      <label>Pose de base<select id="hand-base"></select></label>
    </div>
    <p>Ajustes em radianos, relativos à amostra nativa. Cada junta conserva os valores ao trocar de seleção.</p>
    <label>Articulação<select id="hand-joint"></select></label>
    <div id="hand-adjust"></div>
    <div class="hs-row"><button type="button" id="hand-back">Voltar</button>
      <button class="primary">Adicionar ao catálogo</button></div>
  </form>
</dialog>
<dialog id="hand-markerDialog">
  <form id="hand-markerForm"><h2>Marco da sequência</h2>
    <label>Identificador<input id="hand-markerId" required pattern="[a-z][a-z0-9\\-]{0,47}"></label>
    <label>Posição · s<input id="hand-at" type="number" required min="0" step="any"></label>
    <div class="hs-row"><button id="hand-close" type="button">Voltar</button>
      <button id="hand-delete" type="button">Excluir</button><button class="primary">Salvar marco</button></div>
  </form>
</dialog>`
