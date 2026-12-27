import {build} from 'esbuild'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {actorMeshes} from './optimize-actors.mjs'
import {humanCredits} from '@travessia/engine/credits'
const {outputFiles:[out],metafile}=await build({
 entryPoints:['tools/hand-player.js'],bundle:true,write:false,metafile:true,minify:true,target:'es2022',
 loader:{'.gz':'binary','.webp':'dataurl'},plugins:[actorMeshes]
})
if(Object.keys(metafile.inputs).some(p=>/^(studio|games)\//.test(p))) throw Error('Non-standalone player')
const files=['node_modules/three/LICENSE','engine/licenses/Meshoptimizer.txt']
const credits=[humanCredits,...files.map(p=>readFileSync(p,'utf8'))].join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
const source=out.text.replace(/<\/script/gi,'<\\/script')
const html=`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Travessia · Reprodução de mãos</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101518;color:#ecf2f4;font:14px system-ui;--gold:#f2ce91}
main{max-width:min(1280px,166vh);margin:auto;padding:2vw}header,nav,label,section{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
header{margin-bottom:22px}strong{font:22px Georgia;color:var(--gold);margin-right:auto}
section{justify-content:space-around;padding:10px;background:#222b2e;color:#ccdadf}
#screen canvas{display:block;width:100%}button,select,.file{font:inherit;color:inherit;background:#242c31;border:1px solid #384649;border-radius:6px;padding:9px 12px;cursor:pointer}
.primary{background:var(--gold);color:#171d21;font-weight:650}input{accent-color:var(--gold)}
input[type=range]{flex:1}nav{margin:18px 0}output{font-variant-numeric:tabular-nums}
details{white-space:pre-wrap;font-size:12px;color:#a4b1b6}summary{cursor:pointer}#status{color:#aad7cb}
</style>
<main><header><strong>Travessia · Player</strong><span id="title">Carregando…</span>
<select id="busy" aria-label="Mãos ocupadas"><option value="">Mãos livres</option><option value="r">Direita ocupada</option><option value="l">Esquerda ocupada</option><option value="lr">Ambas ocupadas</option></select>
<label class="file" tabindex="0" onkeydown="if(event.key==='Enter')this.click()">Abrir JSON<input type="file" hidden id="file" accept=".json"></label></header>
<section><span>1ª pessoa</span><span>3ª pessoa · detalhe</span></section><div id="screen"></div><nav id="transport"></nav>
<p id="status" role="status"></p><details><summary>Créditos e licenças</summary>${credits}</details></main><script>${source}</script></html>`
mkdirSync('dist',{recursive:true})
writeFileSync('dist/hand-player.html',html)
console.log('dist/hand-player.html',Object.keys(metafile.inputs).length,'inputs, no Studio or game')
