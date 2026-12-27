import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const {
  outputFiles: [bundle],
} = await build({
  entryPoints: ['tools/surface-study/study.js'],
  write: false,
  bundle: true,
  minify: true,
  target: 'es2022',
  format: 'iife',
  loader: { '.webp': 'dataurl', '.gz': 'binary' },
})
const license = readFileSync('node_modules/three/LICENSE', 'utf8')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Travessia · Estudo de materiais</title>
<style>
body{background:#101314;color:#eae6dc;margin:2vh auto;width:min(96%,1320px);font:15px system-ui}nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px}select,button{border:1px solid #505557;color:inherit;font:inherit;background:#202425;padding:8px;border-radius:6px}button{cursor:pointer}#save{margin-left:auto;color:#eec683}canvas{display:block;width:100%;height:auto}p,details{color:#b5b8b7;font-size:13px}pre{white-space:pre-wrap}#state{font:13px monospace;color:#eec683}
</style><nav><select aria-label="Material" id="surface-choice"></select><select id="light" aria-label="Luz"><option>Difusa</option><option>Rasante</option><option>Fria</option></select><select id="view" aria-label="Câmera"><option value="0">Perto</option><option value="1">Longe</option></select><button id="hdr">Inspecionar em HDR</button><button id="save">Salvar receita</button></nav>
<canvas width="1440" height="810" id="out"></canvas><p id="state" role="status">Preparando a cena e os mapas…</p>
<p>Comparação com exposição fixa. O modo HDR usa a exposição automática por captura e serve apenas para inspeção. As fissuras e o desgaste são visuais. Vidro sem refração.</p>
<details><summary>Receita selecionada</summary><pre id="recipe"></pre></details>
<details><summary>Créditos</summary>Pedra original da Divina Comédia · Travessia · pedra.webp, quadrante 2. Referência somente para revisão.<pre>${license}</pre></details>
<script>${bundle.text.replace(/<\/script/gi, '<\\/script')}</script></html>`
mkdirSync('dist', { recursive: true })
writeFileSync('dist/Travessia-Estudo-PBR.html', html)
